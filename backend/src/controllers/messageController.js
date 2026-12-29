import { enabled, saveImage } from '../services/mediaStorage.js';
import {
  createDirectConversation,
  createMessage,
  getAuthorizedConversation,
  getConversationDetails,
  getDirectMessageRecipient,
  getMessageOwner,
  getConversationRecipients,
  listConversations,
  listMessages,
  markConversationRead as markConversationReadInDb,
  removeMessage,
  setConversationMuted,
  updateMessage as updateMessageRecord,
} from '../repositories/messageRepo.js';

const respondConversationError = (res, result) => {
  if (!result.error) return false;
  res.status(result.status).json({ error: result.error });
  return true;
};

const getConversationAccess = async (conversationId, userId, res, options) => {
  const access = await getAuthorizedConversation(conversationId, userId, options);
  if (respondConversationError(res, access)) return null;
  return access;
};

const emitConversationEvent = async (io, conversation, eventName, payload) => {
  if (!io) return;
  const rooms = await getConversationRecipients(conversation);
  if (rooms.length > 0) io.to(rooms).emit(eventName, payload);
};

export const withinDirectMessageEditWindow = (message, now = Date.now()) => {
  const age = now - new Date(message.createdAt).getTime();
  return age >= 0 && age <= 60_000;
};

export const getConversations = async (req, res, next) => {
  try {
    const conversations = await listConversations(req.user.id);
    res.json({ conversations });
  } catch (err) {
    next(err);
  }
};

export const getConversation = async (req, res, next) => {
  try {
    const access = await getConversationAccess(req.params.conversationId, req.user.id, res);
    if (!access) return;
    const conversation = await getConversationDetails(access.conversation.id);
    res.json({
      conversation,
      isMuted: access.conversation.mutedBy.includes(req.user.id),
    });
  } catch (err) {
    next(err);
  }
};

export const getMessages = async (req, res, next) => {
  try {
    const access = await getConversationAccess(req.params.conversationId, req.user.id, res);
    if (!access) return;
    const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 50));
    const result = await listMessages({
      conversationId: access.conversation.id,
      before: req.query.before,
      limit,
    });
    if (respondConversationError(res, result)) return;
    res.json(result);
  } catch (err) {
    next(err);
  }
};

export const sendMessage = async (req, res, next) => {
  try {
    const access = await getConversationAccess(
      req.params.conversationId,
      req.user.id,
      res,
      { forSend: true }
    );
    if (!access) return;
    const attachments = [];
    if (req.is('image/*')) {
      if (!enabled()) return res.sendStatus(404);
      const url = await saveImage('chat', access.conversation.id, req.body, req.get('Content-Type'), { user: req.user.id });
      attachments.push({ type: 'image', url });
    }
    const message = await createMessage({
      attachments,
      conversation: access.conversation,
      user: req.user,
      body: attachments.length ? 'Photo' : req.body.body,
    });
    await emitConversationEvent(req.app.get('io'), access.conversation, 'new_message', message);
    res.status(201).json({ message });
  } catch (err) {
    if (err.status) return res.status(err.status).json({ error: err.message });
    next(err);
  }
};

export const startConversation = async (req, res, next) => {
  try {
    const recipient = typeof req.body.recipientId === 'string' ? req.body.recipientId.trim() : '';
    if (!recipient) return res.status(400).json({ error: 'Recipient is required' });
    if (recipient === req.user.id) {
      return res.status(400).json({ error: 'Cannot start conversation with yourself' });
    }

    const targetUser = await getDirectMessageRecipient(recipient);
    if (!targetUser) return res.status(404).json({ error: 'Recipient user not found' });
    if (targetUser.id === req.user.id) {
      return res.status(400).json({ error: 'Cannot start conversation with yourself' });
    }

    const conversationId = await createDirectConversation(req.user.id, targetUser.id);
    const conversation = await getConversationDetails(conversationId);
    res.status(201).json({ conversation });
  } catch (err) {
    next(err);
  }
};

export const updateMessage = async (req, res, next) => {
  try {
    const access = await getConversationAccess(
      req.params.conversationId,
      req.user.id,
      res,
      { forSend: true }
    );
    if (!access) return;
    const currentMessage = await getMessageOwner(
      access.conversation.id,
      req.params.messageId
    );
    if (!currentMessage) return res.status(404).json({ error: 'Message not found' });
    if (currentMessage.senderId !== req.user.id) {
      return res.status(403).json({ error: 'Only the sender can edit this message' });
    }
    if (access.conversation.type === 'direct' && !withinDirectMessageEditWindow(currentMessage)) {
      return res.status(403).json({
        error: 'Direct messages can only be edited for one minute after sending',
      });
    }

    const result = await updateMessageRecord({
      conversationId: access.conversation.id,
      messageId: req.params.messageId,
      userId: req.user.id,
      body: req.body.body,
    });
    if (respondConversationError(res, result)) return;
    await emitConversationEvent(
      req.app.get('io'),
      access.conversation,
      'message_updated',
      result.message
    );
    res.json({ message: result.message });
  } catch (err) {
    next(err);
  }
};

export const deleteMessage = async (req, res, next) => {
  try {
    const access = await getConversationAccess(req.params.conversationId, req.user.id, res);
    if (!access) return;
    const message = await getMessageOwner(access.conversation.id, req.params.messageId);
    if (!message) return res.status(404).json({ error: 'Message not found' });

    const isAuthor = message.senderId === req.user.id;
    const isModerator = ['owner', 'admin', 'moderator'].includes(access.membership?.role);
    if (!isAuthor && !isModerator) {
      return res.status(403).json({ error: 'You cannot delete this message' });
    }

    const reason = typeof req.body.reason === 'string' ? req.body.reason.trim().slice(0, 500) : '';
    const result = await removeMessage({
      conversationId: access.conversation.id,
      messageId: req.params.messageId,
      actorId: req.user.id,
      reason,
      isModerated: !isAuthor && isModerator,
    });
    if (respondConversationError(res, result)) return;

    await emitConversationEvent(
      req.app.get('io'),
      access.conversation,
      'message_removed',
      result.message
    );
    if (result.conversation) {
      await emitConversationEvent(
        req.app.get('io'),
        access.conversation,
        'conversation_updated',
        result.conversation
      );
    }
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
};

export const markConversationRead = async (req, res, next) => {
  try {
    const access = await getConversationAccess(req.params.conversationId, req.user.id, res);
    if (!access) return;
    await markConversationReadInDb(access.conversation.id, req.user.id);
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
};

export const muteConversation = async (req, res, next) => {
  try {
    const access = await getConversationAccess(req.params.conversationId, req.user.id, res);
    if (!access) return;
    await setConversationMuted(access.conversation.id, req.user.id, true);
    res.json({ muted: true });
  } catch (err) {
    next(err);
  }
};

export const unmuteConversation = async (req, res, next) => {
  try {
    const access = await getConversationAccess(req.params.conversationId, req.user.id, res);
    if (!access) return;
    await setConversationMuted(access.conversation.id, req.user.id, false);
    res.json({ muted: false });
  } catch (err) {
    next(err);
  }
};
