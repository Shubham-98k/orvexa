import { publishCommentEvents } from './commentEvents.js';
import { addKnowledgeComment, toggleCommentLike } from '../repositories/commentRepo.js';

export const likeComment = type => async (req, res, next) => {
  try {
    const result = await toggleCommentLike(type, req.params.rootId, req.params.commentId, req.user.id);
    if (!result) return res.status(404).json({ error: 'Comment unavailable' });
    res.json(publishCommentEvents(req, result));
  } catch (error) {
    next(error);
  }
};

export async function commentOnKnowledge(req, res, next) {
  const body = typeof req.body?.body === 'string' ? req.body.body.trim() : '';
  if (!body || body.length > 10000) return res.status(400).json({ error: 'Write a comment of 1 to 10,000 characters.' });
  try {
    const result = await addKnowledgeComment(req.params.articleId, req.user.id, body, req.body.parentReplyId);
    if (!result) return res.status(404).json({ error: 'Article or parent comment unavailable' });
    res.status(201).json(publishCommentEvents(req, result));
  } catch (error) {
    next(error);
  }
}
