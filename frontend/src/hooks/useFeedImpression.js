import { useCallback, useEffect, useRef } from 'react';
import { isFeedTrackingEnabled, trackFeedInteraction } from '../services/feedTracking';
import { watchFeedImpression } from '../services/feedTrackingCore';

export function useFeedImpression({ postId, session, authenticated }) {
  const cardRef = useRef(null);
  const track = useCallback((eventType) => {
    if (authenticated) trackFeedInteraction(session, 'post', postId, eventType);
  }, [authenticated, session, postId]);
  const trackOpen = useCallback(() => track('open'), [track]);

  useEffect(() => {
    const card = cardRef.current;
    if (!card || !postId || !session || !authenticated || !isFeedTrackingEnabled() ||
        typeof IntersectionObserver === 'undefined') return undefined;
    return watchFeedImpression(card, {
      observe: (element, callback) => {
        const observer = new IntersectionObserver(callback, { threshold: [0, 0.5] });
        observer.observe(element);
        return () => observer.disconnect();
      },
      schedule: (callback, delay) => window.setTimeout(callback, delay),
      cancel: (timer) => window.clearTimeout(timer),
      isHidden: () => document.hidden,
      onVisibilityChange: (callback) => {
        document.addEventListener('visibilitychange', callback);
        return () => document.removeEventListener('visibilitychange', callback);
      },
      isRecorded: () => session.sent.has(`${session.feedSessionId}:post:${postId}:impression`),
      record: () => track('impression'),
    });
  }, [postId, session, authenticated, track]);

  return { cardRef, trackOpen, track };
}
