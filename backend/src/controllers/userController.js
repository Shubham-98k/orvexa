
import { publishCommentEvents } from './commentEvents.js';
import {
  findUserById,
  getPublicProfileByUsername,
  searchUsers as searchUsersRepo,
  getPeopleSuggestions as getPeopleSuggestionsRepo,
  toggleUserFollowWithNotifications,
  updateUserPrivacy,
  updateUserProfile,
  setProfilePin,
} from '../repositories/userRepo.js';

/**
 * GET /api/users/me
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
 * GET /api/users/suggestions
 */
export async function getPeopleSuggestions(req, res) {
  try {
    const rawLimit = Number.parseInt(req.query.limit, 10);
    const limit =
      Number.isSafeInteger(rawLimit) && rawLimit > 0
        ? Math.min(rawLimit, 20)
        : 10;

    const users = await getPeopleSuggestionsRepo({
      viewerId: req.user.id,
      limit,
    });

    res.json({ users });
  } catch (err) {
    console.error('Failed to load people suggestions:', err);
    res.status(500).json({ error: 'Failed to load people suggestions' });
  }
}

/**
 * POST /api/users/:userId/follow
 */
export async function toggleFollowUser(req, res) {
  try {
    const targetUserId = req.params.userId;
    const currentUserId = req.user.id;

    if (targetUserId === currentUserId) {
      return res.status(400).json({ error: 'You cannot follow yourself' });
    }

    const result = await toggleUserFollowWithNotifications(currentUserId, targetUserId);
    if (!result) return res.status(404).json({ error: 'User not found' });

    res.json(publishCommentEvents(req, result));
  } catch (err) {
    console.error('Failed to toggle follow:', err);
    res.status(500).json({ error: 'Failed to toggle follow' });
  }
}

/**
 * GET /api/users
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
 */
export async function updateProfile(req, res) {
  try {
    const { displayName, headline, bio, avatar } = req.body;
    const updates = {};
    if (displayName !== undefined) updates.displayName = displayName.trim().slice(0, 80);
    if (headline !== undefined) updates.headline = headline.trim().slice(0, 120);
    if (bio !== undefined) updates.bio = bio.trim().slice(0, 500);
    if (avatar !== undefined) {
      const prefix = `/media/avatar/${req.user.id}/`;
      if (avatar !== '' && (typeof avatar !== 'string' || !avatar.startsWith(prefix) ||
          !/^[a-f0-9-]{36}\.(jpeg|png|webp)$/.test(avatar.slice(prefix.length)))) {
        return res.status(400).json({ error: 'Upload your profile photo to media storage first.' });
      }
      updates.avatar = avatar;
    }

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

export async function updateProfilePin(req, res) {
  try {
    const { type, id } = req.body;
    if (!await setProfilePin(req.user.id, type, id)) {
      return res.status(400).json({ error: 'Choose an available contribution of your own.' });
    }
    res.json({ type, id });
  } catch (err) {
    res.status(400).json({ error: 'Could not update your pin.' });
  }
}
