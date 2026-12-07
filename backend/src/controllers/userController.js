import { User } from '../models/User.js';
import { Post } from '../models/Post.js';
import { Discussion } from '../models/Discussion.js';
import { KnowledgeArticle } from '../models/KnowledgeArticle.js';
import { PostReply } from '../models/PostReply.js';
import { DiscussionContribution } from '../models/DiscussionContribution.js';
import { getCircleContentFilter } from '../services/circleAccessService.js';

/**
 * GET /api/users/me
 * Explicitly return authenticated user's full account information
 */
export async function getMe(req, res) {
  try {
    const user = await User.findById(req.user._id).select(
      '-passwordHash -resetPasswordToken -resetPasswordExpires -emailVerificationToken'
    );
    if (!user) return res.status(404).json({ error: 'User not found' });
    res.json(user);
  } catch (err) {
    res.status(500).json({ error: 'Server error', details: err.message });
  }
}

/**
 * GET /api/users/:username
 * Public profile lookup by username with real counts and follow status.
 */
export async function getUserByUsername(req, res) {
  try {
    const username = req.params.username.toLowerCase().trim();
    const user = await User.findOne({ username }).select(
      'username displayName headline bio initials avatarColor avatar platformRole followersCount followingCount followers createdAt'
    );
    if (!user) return res.status(404).json({ error: 'User not found' });
    const circleAccess = await getCircleContentFilter(req.user?._id);

    // Fetch user's public posts, discussions, and knowledge articles
    const [posts, discussions, knowledge] = await Promise.all([
      Post.find({
        $and: [
          { $or: [{ authorName: user.displayName }, { authorId: user._id }], status: 'published' },
          circleAccess,
        ],
      })
        .sort({ createdAt: -1 })
        .limit(20)
        .lean(),
      Discussion.find({
        $and: [
          { $or: [{ authorName: user.displayName }, { authorId: user._id }], status: { $nin: ['removed', 'closed'] } },
          circleAccess,
        ],
      })
        .sort({ createdAt: -1 })
        .limit(20)
        .lean(),
      KnowledgeArticle.find({
        $and: [
          { $or: [{ authorName: user.displayName }, { authorId: user._id }], status: 'published' },
          circleAccess,
        ],
      })
        .sort({ publishedAt: -1, createdAt: -1 })
        .limit(20)
        .lean(),
    ]);

    const postIds = posts.map((p) => p._id);
    const discIds = discussions.map((d) => d._id);
    const [replyCounts, contribCounts] = await Promise.all([
      postIds.length > 0
        ? PostReply.aggregate([
            { $match: { postId: { $in: postIds } } },
            { $group: { _id: '$postId', count: { $sum: 1 } } },
          ])
        : Promise.resolve([]),
      discIds.length > 0
        ? DiscussionContribution.aggregate([
            { $match: { discussionId: { $in: discIds }, status: 'active' } },
            { $group: { _id: '$discussionId', count: { $sum: 1 } } },
          ])
        : Promise.resolve([]),
    ]);
    const replyMap = new Map(replyCounts.map((r) => [r._id.toString(), r.count]));
    const contribMap = new Map(contribCounts.map((c) => [c._id.toString(), c.count]));

    const enrichedPosts = posts.map((p) => {
      const realReplies = replyMap.get(p._id.toString()) ?? 0;
      const hasLiked = req.user
        ? Boolean(p.likes?.some((l) => l.toString() === req.user._id.toString()))
        : false;
      return {
        ...p,
        authorAvatar: user.avatar || '',
        authorUsername: user.username || '',
        hasLiked,
        isLiked: hasLiked,
        likeCount: Math.max(p.likeCount || 0, Array.isArray(p.likes) ? p.likes.length : 0),
        commentCount: realReplies,
        commentsCount: realReplies,
      };
    });

    const enrichedDiscussions = discussions.map((d) => {
      const realContribs = contribMap.get(d._id.toString()) ?? 0;
      const votes = Math.max(d.votes || 0, Array.isArray(d.voters) ? d.voters.length : 0);
      const hasUpvoted = req.user
        ? Boolean(d.voters?.some((v) => v.toString() === req.user._id.toString()))
        : false;
      return {
        ...d,
        authorAvatar: user.avatar || '',
        authorUsername: user.username || '',
        votes,
        voteCount: votes,
        hasUpvoted,
        contributionCount: realContribs,
        commentsCount: realContribs,
      };
    });

    const enrichedKnowledge = knowledge.map((k) => {
      const helpful = Math.max(
        k.helpfulCount || 0,
        k.helpfulVotes || 0,
        Array.isArray(k.helpfulVoters) ? k.helpfulVoters.length : 0
      );
      const hasVotedHelpful = req.user
        ? Boolean(k.helpfulVoters?.some((v) => v.toString() === req.user._id.toString()))
        : false;
      return {
        ...k,
        authorAvatar: user.avatar || '',
        authorUsername: user.username || '',
        helpfulCount: helpful,
        helpfulVotes: helpful,
        hasVotedHelpful,
      };
    });

    const isFollowing = req.user
      ? user.followers?.some((f) => f.toString() === req.user._id.toString())
      : false;

    res.json({
      user: {
        _id: user._id,
        id: user._id,
        username: user.username,
        displayName: user.displayName,
        headline: user.headline,
        bio: user.bio,
        initials: user.initials,
        avatarColor: user.avatarColor,
        avatar: user.avatar,
        platformRole: user.platformRole,
        followersCount: user.followersCount || user.followers?.length || 0,
        followingCount: user.followingCount || 0,
        createdAt: user.createdAt,
        isFollowing,
        isSelf: req.user ? req.user._id.toString() === user._id.toString() : false,
      },
      posts: enrichedPosts,
      discussions: enrichedDiscussions,
      knowledge: enrichedKnowledge,
    });
  } catch (err) {
    res.status(500).json({ error: 'Server error', details: err.message });
  }
}

/**
 * POST /api/users/:userId/follow
 * Real follow/unfollow toggle
 */
export async function toggleFollowUser(req, res) {
  try {
    const targetUserId = req.params.userId;
    const currentUserId = req.user._id;

    if (targetUserId === currentUserId.toString()) {
      return res.status(400).json({ error: 'You cannot follow yourself' });
    }

    const targetUser = await User.findById(targetUserId);
    const currentUser = await User.findById(currentUserId);

    if (!targetUser) return res.status(404).json({ error: 'User not found' });

    const isFollowing = targetUser.followers?.some((f) => f.toString() === currentUserId.toString());

    if (isFollowing) {
      // Unfollow
      targetUser.followers = targetUser.followers.filter((f) => f.toString() !== currentUserId.toString());
      targetUser.followersCount = Math.max(0, targetUser.followers.length);
      currentUser.following = currentUser.following.filter((f) => f.toString() !== targetUserId.toString());
      currentUser.followingCount = Math.max(0, currentUser.following.length);
    } else {
      // Follow
      if (!targetUser.followers) targetUser.followers = [];
      targetUser.followers.push(currentUserId);
      targetUser.followersCount = targetUser.followers.length;
      if (!currentUser.following) currentUser.following = [];
      currentUser.following.push(targetUserId);
      currentUser.followingCount = currentUser.following.length;
    }

    await Promise.all([targetUser.save(), currentUser.save()]);

    res.json({
      isFollowing: !isFollowing,
      followersCount: targetUser.followersCount,
    });
  } catch (err) {
    res.status(500).json({ error: 'Failed to toggle follow', details: err.message });
  }
}

/**
 * GET /api/users
 * Real search for people/users
 */
export async function searchUsers(req, res) {
  try {
    const { q, page = 1, limit = 20 } = req.query;
    let query = {};

    if (q && q.trim()) {
      const regex = new RegExp(q.trim(), 'i');
      query = {
        $or: [{ username: regex }, { displayName: regex }, { headline: regex }],
      };
    }

    const skip = (Math.max(1, parseInt(page, 10)) - 1) * Math.min(50, parseInt(limit, 10));

    const users = await User.find(query)
      .select('username displayName headline bio initials avatarColor avatar platformRole followersCount')
      .sort({ followersCount: -1, createdAt: -1 })
      .skip(skip)
      .limit(Math.min(50, parseInt(limit, 10)))
      .lean();

    const mapped = users.map((u) => ({
      ...u,
      isFollowing: req.user ? u.followers?.some((f) => f.toString() === req.user._id.toString()) : false,
    }));

    res.json({ users: mapped });
  } catch (err) {
    res.status(500).json({ error: 'User search failed', details: err.message });
  }
}

/**
 * PATCH /api/users/me
 * Update authenticated user profile fields
 */
export async function updateProfile(req, res) {
  try {
    const { displayName, headline, bio, avatar } = req.body;

    const updates = {};
    if (displayName !== undefined) updates.displayName = displayName.trim().slice(0, 80);
    if (headline !== undefined) updates.headline = headline.trim().slice(0, 120);
    if (bio !== undefined) updates.bio = bio.trim().slice(0, 500);
    if (avatar !== undefined) updates.avatar = avatar;

    const user = await User.findByIdAndUpdate(
      req.user._id,
      { $set: updates },
      { new: true, runValidators: true }
    ).select('-passwordHash -resetPasswordToken -resetPasswordExpires -emailVerificationToken');

    if (!user) return res.status(404).json({ error: 'User not found' });

    res.json(user);
  } catch (err) {
    res.status(400).json({ error: 'Update failed', details: err.message });
  }
}
