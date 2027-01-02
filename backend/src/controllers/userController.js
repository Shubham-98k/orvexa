import {
  findUserById,
  getPublicProfileByUsername,
  getUserFollowers,
  getUserFollowing,
  searchUsers as searchUsersRepo,
  toggleUserFollow,
  updateUserPrivacy,
  updateUserProfile,
} from '../repositories/userRepo.js';

/**
 * GET /api/users/me
 * Explicitly return the authenticated user's full account information.
 */
export async function getMe(req, res) {
  try {
    const user = await findUserById(req.user.id);
    if (!user) return res.status(404).json({ error: 'User not found' });
    res.json(user);
  } catch (err) {
    res.status(500).json({ error: 'Server error', details: err.message });
  }
}

/**
 * GET /api/users/:username
 * Public profile lookup with visible content and follow status.
 */
export async function getUserByUsername(req, res) {
  try {
    const username = req.params.username.toLowerCase().trim();
    const profile = await getPublicProfileByUsername(username, req.user?.id ?? null);
    if (!profile) return res.status(404).json({ error: 'User not found' });

    const { user, posts, discussions, knowledge } = profile;
    res.json({
      user: {
        id: user.id,
        username: user.username,
        displayName: user.displayName,
        headline: user.headline,
        bio: user.bio,
        initials: user.initials,
        avatarColor: user.avatarColor,
        avatar: user.avatar,
        platformRole: user.platformRole,
        followersCount: user.followersCount || 0,
        followingCount: user.followingCount || 0,
        createdAt: user.createdAt,
        isFollowing: Boolean(user.isFollowing),
        isSelf: req.user ? req.user.id === user.id : false,
      },
      posts,
      discussions,
      knowledge,
    });
  } catch (err) {
    res.status(500).json({ error: 'Server error', details: err.message });
  }
}

/**
 * POST /api/users/:userId/follow
 * Atomically toggle a follow relationship and refresh both counters.
 */
export async function toggleFollowUser(req, res) {
  try {
    const targetUserId = req.params.userId;
    const currentUserId = req.user.id;

    if (targetUserId === currentUserId) {
      return res.status(400).json({ error: 'You cannot follow yourself' });
    }

    const result = await toggleUserFollow(currentUserId, targetUserId);
    if (!result) return res.status(404).json({ error: 'User not found' });

    res.json(result);
  } catch (err) {
    res.status(500).json({ error: 'Failed to toggle follow', details: err.message });
  }
}

/**
 * GET /api/users
 * Search users with bounded pagination.
 */
export async function searchUsers(req, res) {
  try {
    const rawPage = Number.parseInt(req.query.page, 10);
    const rawLimit = Number.parseInt(req.query.limit, 10);
    const page = Number.isSafeInteger(rawPage) && rawPage > 0 ? rawPage : 1;
    const limit = Number.isSafeInteger(rawLimit) && rawLimit > 0 ? Math.min(50, rawLimit) : 20;
    const rawSearch = typeof req.query.q === 'string'
      ? req.query.q.trim().replace(/^@+/, '').trim()
      : '';
    const searchText = rawSearch || null;

    const users = await searchUsersRepo({
      searchText,
      viewerId: req.user?.id ?? null,
      limit,
      offset: (page - 1) * limit,
    });

    res.json({ users });
  } catch (err) {
    res.status(500).json({ error: 'User search failed', details: err.message });
  }
}

/**
 * PATCH /api/users/me
 * Update authenticated user profile fields.
 */
export async function updateProfile(req, res) {
  try {
    const { displayName, headline, bio, avatar } = req.body;
    const updates = {};
    if (displayName !== undefined) updates.displayName = displayName.trim().slice(0, 80);
    if (headline !== undefined) updates.headline = headline.trim().slice(0, 120);
    if (bio !== undefined) updates.bio = bio.trim().slice(0, 500);
    if (avatar !== undefined) updates.avatar = avatar;

    const user = await updateUserProfile(req.user.id, updates);
    if (!user) return res.status(404).json({ error: 'User not found' });
    res.json(user);
  } catch (err) {
    res.status(400).json({ error: 'Update failed', details: err.message });
  }
}

export async function updateAccountPrivacy(req, res, next) {
  try {
    const body = req.body || {};
    const updates = {};
    if (body.profileVisibility !== undefined) {
      if (!['public', 'followers', 'private'].includes(body.profileVisibility)) {
        return res.status(400).json({ error: 'Choose a valid profile visibility option' });
      }
      updates.profileVisibility = body.profileVisibility;
    }
    if (body.whoCanMessageMe !== undefined) {
      if (!['everyone', 'peopleIFollow', 'nobody'].includes(body.whoCanMessageMe)) {
        return res.status(400).json({ error: 'Choose a valid message permission option' });
      }
      updates.whoCanMessageMe = body.whoCanMessageMe;
    }
    if (body.readReceipts !== undefined) {
      if (typeof body.readReceipts !== 'boolean') {
        return res.status(400).json({ error: 'Read receipts must be a boolean value' });
      }
      updates.readReceipts = body.readReceipts;
    }
    if (!Object.keys(updates).length) {
      return res.status(400).json({ error: 'No valid privacy settings were provided' });
    }
    const user = await updateUserPrivacy(req.user.id, updates);
    if (!user) return res.status(404).json({ error: 'User not found' });
    res.json({ privacy: user.privacy });
  } catch (err) {
    next(err);
  }
}
/**
 * GET /api/users/:id/followers
 * Paginated list of visible followers for a user.
 */
export async function getFollowers(req, res) {
  try {
    const targetUserId = req.params.id;
    const rawPage = Number.parseInt(req.query.page, 10);
    const rawLimit = Number.parseInt(req.query.limit, 10);
    const page = Number.isSafeInteger(rawPage) && rawPage > 0 ? rawPage : 1;
    const limit = Number.isSafeInteger(rawLimit) && rawLimit > 0 ? Math.min(50, rawLimit) : 20;

    const { items, total } = await getUserFollowers({
      targetUserId,
      viewerId: req.user?.id ?? null,
      limit,
      offset: (page - 1) * limit,
    });

    res.json({ items, total, page, limit });
  } catch (err) {
    res.status(500).json({ error: 'Failed to load followers', details: err.message });
  }
}

/**
 * GET /api/users/:id/following
 * Paginated list of visible accounts a user is following.
 */
export async function getFollowing(req, res) {
  try {
    const targetUserId = req.params.id;
    const rawPage = Number.parseInt(req.query.page, 10);
    const rawLimit = Number.parseInt(req.query.limit, 10);
    const page = Number.isSafeInteger(rawPage) && rawPage > 0 ? rawPage : 1;
    const limit = Number.isSafeInteger(rawLimit) && rawLimit > 0 ? Math.min(50, rawLimit) : 20;

    const { items, total } = await getUserFollowing({
      targetUserId,
      viewerId: req.user?.id ?? null,
      limit,
      offset: (page - 1) * limit,
    });

    res.json({ items, total, page, limit });
  } catch (err) {
    res.status(500).json({ error: 'Failed to load following', details: err.message });
  }
}