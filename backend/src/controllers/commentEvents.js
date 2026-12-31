// Never include recipient IDs in the response to the actor.
export function publishCommentEvents(req, { notifiedUsers = [], ...payload }) {
  const io = req.app?.get('io');
  if (io && notifiedUsers.length) {
    io.to(notifiedUsers.map(id => 'user:' + id)).emit('notification_created');
  }
  return payload;
}
