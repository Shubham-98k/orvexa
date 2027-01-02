const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isUuid = (value) => typeof value === 'string' && uuid.test(value);

export function validateFeedInteraction(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  const { itemType, itemId, eventType, feedSessionId, dedupeKey } = body;
  if (!['post', 'discussion', 'knowledge'].includes(itemType) ||
      !isUuid(itemId) || !isUuid(feedSessionId) ||
      !['impression', 'open', 'like', 'save'].includes(eventType) ||
      typeof dedupeKey !== 'string' || !/^[\x21-\x7e]{1,128}$/.test(dedupeKey)) return null;
  return { itemType, itemId, eventType, feedSessionId, dedupeKey };
}
