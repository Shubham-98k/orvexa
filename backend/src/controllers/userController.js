import {
  findUserById,
  getPublicProfileByUsername,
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

/**
 * PATCH /api/users/me
 * Update the authenticated user's profile.
 */
export async function updateProfile(req, res) {
  try {
    // Get profile fields from the request body.
    const { displayName, headline, bio, avatar, interests } = req.body;

    // Store only the fields that the user actually wants to update.
    const updates = {};

    if (displayName !== undefined) {
      if (typeof displayName !== 'string') {
        return res.status(400).json({ error: 'Invalid display name' });
      }
      updates.displayName = displayName.trim().slice(0, 80);
    }

    if (headline !== undefined) {
      if (typeof headline !== 'string') {
        return res.status(400).json({ error: 'Invalid headline' });
      }
      updates.headline = headline.trim().slice(0, 120);
    }

    if (bio !== undefined) {
      if (typeof bio !== 'string') {
        return res.status(400).json({ error: 'Invalid bio' });
      }
      updates.bio = bio.trim().slice(0, 500);
    }

    if (avatar !== undefined) {
      updates.avatar = avatar;
    }

    // Validate interests only when the request contains this field.
    if (interests !== undefined) {
      if (!Array.isArray(interests)) {
        return res.status(400).json({
          error: 'Interests must be an array',
        });
      }

      if (!interests.every((item) => typeof item === 'string')) {
        return res.status(400).json({
          error: 'Every interest must be a string',
        });
      }

      // Remove extra spaces and ignore empty values.
      const cleanedInterests = interests
        .map((interest) => interest.trim())
        .filter((interest) => interest.length > 0);

      // Remove duplicates without considering letter case.
      // Example: React and react are treated as duplicates.
      const uniqueInterests = [];
      const seenInterests = new Set();

      for (const interest of cleanedInterests) {
        const normalized = interest.toLowerCase();

        if (!seenInterests.has(normalized)) {
          seenInterests.add(normalized);
          uniqueInterests.push(interest);
        }
      }

      updates.interests = uniqueInterests;
    }

    // Update only the authenticated user's own account.
    const user = await updateUserProfile(req.user.id, updates);

    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    res.json(user);
  } catch (err) {
    console.error('Profile update failed:', err);

    res.status(400).json({
      error: 'Update failed',
      details: err.message,
    });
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
