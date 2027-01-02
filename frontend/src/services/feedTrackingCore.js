export function resolveFeedTrackingEnabled({ setting, mode, dev, hostname }) {
  const localOrStaging = dev || mode === 'staging' || ['localhost', '127.0.0.1', '[::1]'].includes(hostname);
  return setting === 'true' || (setting !== 'false' && !localOrStaging);
}

export function sendFeedInteraction(session, itemType, itemId, eventType, { enabled, request }) {
  if (!enabled || !session || !itemId) return;
  const { feedSessionId } = session;
  const dedupeKey = `${feedSessionId}:${itemType}:${itemId}:${eventType}`;
  if (session.sent.has(dedupeKey)) return;
  session.sent.add(dedupeKey);
  try {
    Promise.resolve(request({ itemType, itemId, eventType, feedSessionId, dedupeKey }))
      .catch(() => { session.sent.delete(dedupeKey); });
  } catch {
    session.sent.delete(dedupeKey);
  }
}

export function watchFeedImpression(card, { observe, schedule, cancel, isHidden, onVisibilityChange, isRecorded, record }) {
  let timer;
  let visible = false;
  let disposed = false;
  const clear = () => {
    if (timer !== undefined) cancel(timer);
    timer = undefined;
  };
  const update = () => {
    clear();
    if (!visible || isHidden() || isRecorded()) return;
    timer = schedule(() => {
      timer = undefined;
      if (!disposed && visible && !isHidden() && !isRecorded()) record();
    }, 1000);
  };
  const stopObserver = observe(card, (entries) => {
    for (const entry of entries) {
      const next = entry.isIntersecting && entry.intersectionRatio >= 0.5;
      if (next !== visible) {
        visible = next;
        update();
      }
    }
  });
  const stopVisibility = onVisibilityChange(update);
  return () => {
    disposed = true;
    clear();
    stopObserver();
    stopVisibility();
  };
}
