import { apiPost } from '../api/client';
import { resolveFeedTrackingEnabled, sendFeedInteraction } from './feedTrackingCore';

export function isFeedTrackingEnabled() {
  return resolveFeedTrackingEnabled({
    setting: import.meta.env.VITE_FEED_TRACKING_ENABLED,
    mode: import.meta.env.MODE,
    dev: import.meta.env.DEV,
    hostname: window.location.hostname,
  });
}

export function createFeedTrackingSession() {
  const feedSessionId = globalThis.crypto?.randomUUID?.() || 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (char) => {
    const value = Math.floor(Math.random() * 16);
    return (char === 'x' ? value : (value & 3) | 8).toString(16);
  });
  return { feedSessionId, sent: new Set() };
}

export function trackFeedInteraction(session, itemType, itemId, eventType) {
  sendFeedInteraction(session, itemType, itemId, eventType, {
    enabled: isFeedTrackingEnabled(),
    request: (body) => apiPost('/feed/interactions', body),
  });
}
