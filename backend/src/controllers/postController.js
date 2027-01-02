import { publishCommentEvents } from './commentEvents.js';
import {
  addPostReply as addPostReplyRecord,
  convertPostToDiscussion as convertPostToDiscussionRecord,
  createPost as createPostRecord,
  deletePost as deletePostRecord,
  getPostDetail,
  getPostReplies as getPostRepliesRecord,
  getPosts as getPostsRecord,
  moderateDeletePost as moderateDeletePostRecord,
  togglePostLike,
  togglePostSave,
  updatePost as updatePostRecord,
} from '../repositories/postRepo.js';
import { getFollowedUserIds } from '../repositories/feedRepo.js';

const respondError = (res, result) => {
  if (!result?.error) return false;
  const { error, status, code, discussionId } = result;
  res.status(status).json({
    error,
    ...(code ? { code } : {}),
    ...(discussionId ? { discussionId } : {}),
  });
  return true;
};

export const getPosts = async (req, res, next) => {
  try {
    const { mode, tag, circle } = req.query;
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const limit = Math.min(50, Math.max(1, Number.parseInt(req.query.limit, 10) || 20));
    if (mode === 'following' && !req.user) {
      return res.status(401).json({
        error: 'Please log in to view posts from people you follow.',
        code: 'AUTHENTICATION_REQUIRED',
      });
    }
    let followingIds = null;
    if (mode === 'following') {
      followingIds = await getFollowedUserIds(req.user.id);
      if (!followingIds.length) return res.json({ posts: [] });
    }
    const posts = await getPostsRecord({
      viewerId: req.user?.id ?? null,
      followingIds,
      tag: tag && tag !== 'All' ? String(tag) : null,
      circleName: circle ? String(circle) : null,
      mode: String(mode || 'latest'),
      limit,
      offset: (page - 1) * limit,
    });
    res.json({ posts });
  } catch (err) {
    next(err);
  }
};

export const getPostById = async (req, res, next) => {
  try {
    const result = await getPostDetail(req.params.postId, req.user?.id ?? null);
    if (!result) return res.status(404).json({ error: 'Post not found' });
    res.json(result);
  } catch (err) {
    next(err);
  }
};

export const createPost = async (req, res, next) => {
  try {
    const result = await createPostRecord({ ...req.body, user: req.user });
    if (respondError(res, result)) return;
    res.status(201).json({ post: result.post });
  } catch (err) {
    next(err);
  }
};

export const toggleLikePost = async (req, res, next) => {
  try {
    const result = await togglePostLike(req.params.postId, req.user.id);
    if (!result) return res.status(404).json({ error: 'Post not found' });
    res.json(publishCommentEvents(req, result));
  } catch (err) {
    next(err);
  }
};

export const getPostReplies = async (req, res, next) => {
  try {
    const result = await getPostRepliesRecord(req.params.postId, req.user.id);
    if (!result) return res.status(404).json({ error: 'Post not found' });
    res.json(result);
  } catch (err) {
    next(err);
  }
};

export const addPostReply = async (req, res, next) => {
  try {
    const result = await addPostReplyRecord({
      postId: req.params.postId,
      user: req.user,
      body: req.body.body,
      parentReplyId: req.body.parentReplyId || null,
    });
    if (respondError(res, result)) return;
    res.status(201).json({
      ...publishCommentEvents(req, result),
      reply: {
        ...result.reply,
        authorAvatar: req.user.avatar || '',
        authorUsername: req.user.username || '',
        authorHeadline: req.user.headline || '',
      },
    });
  } catch (err) {
    next(err);
  }
};

export const savePost = async (req, res, next) => {
  try {
    const result = await togglePostSave(req.params.postId, req.user.id);
    if (!result) return res.status(404).json({ error: 'Post not found' });
    res.json(result);
  } catch (err) {
    next(err);
  }
};

export const deletePost = async (req, res, next) => {
  try {
    const result = await deletePostRecord(req.params.postId, req.user.id);
    if (respondError(res, result)) return;
    res.json(result);
  } catch (err) {
    next(err);
  }
};

export const moderateDeletePost = async (req, res, next) => {
  try {
    const isStaff = ['admin', 'moderator'].includes(req.user?.platformRole);
    if (!isStaff) return res.status(403).json({ error: 'Moderation privileges required' });
    const result = await moderateDeletePostRecord({
      postId: req.params.postId,
      actor: req.user,
      reason: typeof req.body?.reason === 'string' ? req.body.reason : '',
    });
    if (respondError(res, result)) return;
    res.json(result);
  } catch (err) {
    next(err);
  }
};

export const updatePost = async (req, res, next) => {
  try {
    if (req.body?.body !== undefined &&
        (typeof req.body.body !== 'string' || !req.body.body.trim())) {
      return res.status(400).json({ error: 'Post body cannot be blank.' });
    }
    const result = await updatePostRecord(req.params.postId, req.user.id, req.body || {});
    if (respondError(res, result)) return;
    res.json({ success: true, post: result.post });
  } catch (err) {
    next(err);
  }
};

export const convertPostToDiscussion = async (req, res, next) => {
  try {
    const result = await convertPostToDiscussionRecord({
      postId: req.params.postId,
      user: req.user,
      customTitle: req.body?.title,
      customCategory: req.body?.category,
    });
    if (respondError(res, result)) return;
    res.status(result.alreadyConverted ? 200 : 201).json(result);
  } catch (err) {
    next(err);
  }
};
