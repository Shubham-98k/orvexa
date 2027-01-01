export function notificationLink({ type, targetType, targetId, commentId, actorUsername }) {
  if (type === 'follow' && actorUsername) return '/profile/' + encodeURIComponent(actorUsername);
  if (!targetId || type === 'moderation' || type === 'content_deleted') return null;
  if (targetType === 'circle') return '/circles/' + encodeURIComponent(targetId);
  const path = { post: 'posts', discussion: 'discussions', knowledge: 'knowledge' }[targetType];
  if (!path || (!commentId && !['like', 'upvote', 'knowledge_published'].includes(type))) return null;
  return `/${path}/${targetId}` + (commentId ? '#comment-' + commentId : '');
}

export function notificationLabel(notification) {
  if (notification.type === 'follow') return 'View profile';
  if (notification.commentId) return 'View in thread';
  return 'View ' + (notification.targetType === 'knowledge' ? 'article' : notification.targetType);
}
