import {
  countUnreadNotifications,
  getNotificationsForUser,
  markAllNotificationsRead,
  markNotificationRead,
} from '../repositories/notificationRepo.js';
import {
  getUserNotificationPreferences,
  updateUserNotificationPreferences,
} from '../repositories/userRepo.js';

const defaultPreferences = {
  replies: true,
  likes: true,
  follows: true,
  mentions: true,
};

const getExcludedTypes = (preferences) => {
  const excludedTypes = [];
  if (preferences.replies === false) excludedTypes.push('comment', 'contribution');
  if (preferences.likes === false) excludedTypes.push('like');
  if (preferences.follows === false) excludedTypes.push('follow', 'circle_join');
  if (preferences.mentions === false) excludedTypes.push('mention');
  return excludedTypes;
};

export const getNotifications = async (req, res, next) => {
  try {
    const preferences = await getUserNotificationPreferences(req.user.id) ?? defaultPreferences;
    const [notifications, unreadCount] = await Promise.all([
      getNotificationsForUser(req.user.id, getExcludedTypes(preferences)),
      countUnreadNotifications(req.user.id),
    ]);

    res.json({ notifications, unreadCount });
  } catch (err) {
    next(err);
  }
};

export const createMarkAsReadController = (markRead = markNotificationRead) => async (req, res, next) => {
  try {
    const updated = await markRead(req.user.id, req.params.id);
    if (!updated) return res.status(404).json({ error: 'Notification not found' });
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
};

export const markAsRead = createMarkAsReadController();

export const markAllAsRead = async (req, res, next) => {
  try {
    await markAllNotificationsRead(req.user.id);
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
};

export const getNotificationPreferences = async (req, res, next) => {
  try {
    const preferences = await getUserNotificationPreferences(req.user.id);
    res.json({ preferences: preferences ?? defaultPreferences });
  } catch (err) {
    next(err);
  }
};

export const updateNotificationPreferences = async (req, res, next) => {
  try {
    const updates = {};
    for (const key of Object.keys(defaultPreferences)) {
      if (typeof req.body[key] === 'boolean') updates[key] = req.body[key];
    }

    const preferences = await updateUserNotificationPreferences(req.user.id, updates);
    res.json({ preferences: preferences ?? defaultPreferences });
  } catch (err) {
    next(err);
  }
};
