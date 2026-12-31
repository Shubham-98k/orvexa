import { useLayoutEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from './useAuth';

// Keep bounded, in-memory snapshots per history entry. Never persist feed content to disk.
const entries = new Map();
function save(key, values) {
  entries.set(key, { ...entries.get(key), ...values });
  if (entries.size > 40) entries.delete(entries.keys().next().value);
}

function useEntryKey() {
  const { key, state } = useLocation();
  const { user } = useAuth();
  return (user?.id || 'guest') + ':' + (state?.postOverlay?.sourceKey || key);
}

export function usePageState(name, initial) {
  const key = useEntryKey();
  const [value, setValue] = useState(() => entries.get(key)?.[name] ?? initial);
  useLayoutEffect(() => { save(key, { [name]: value }); }, [key, name, value]);
  return [value, setValue];
}

export function useReaderBack(fallback = '/discover') {
  const navigate = useNavigate();
  return () => {
    if (window.history.state?.idx > 0) navigate(-1);
    else navigate(fallback, { replace: true });
  };
}

export function usePageScroll() {
  const key = useEntryKey();
  const { hash, pathname } = useLocation();
  useLayoutEffect(() => {
    const previous = history.scrollRestoration;
    history.scrollRestoration = 'manual';
    return () => { history.scrollRestoration = previous; };
  }, []);

  useLayoutEffect(() => {
    const position = entries.get(key)?.position;
    const remember = () => save(key, { position: { y: window.scrollY } });
    remember();
    function capture(event) {
      const card = event.target.closest?.('[data-feed-item]');
      if (card) save(key, { position: { y: window.scrollY, item: card.dataset.feedItem, top: card.getBoundingClientRect().top } });
    }

    const controller = new AbortController();
    const observer = new ResizeObserver(restore);
    function stop() {
      observer.disconnect();
      controller.abort();
    }
    function restore() {
      const card = position.item && document.querySelector('[data-feed-item="' + CSS.escape(position.item) + '"]');
      const y = card ? window.scrollY + card.getBoundingClientRect().top - position.top : position.y;
      window.scrollTo({ top: y, behavior: 'instant' });
    }
    // Lists grow after the API response and image layout. Stop correcting as soon as the user moves.
    if (position && !hash) {
      restore();
      observer.observe(document.body);
      for (const event of ['wheel', 'touchstart', 'pointerdown', 'keydown']) {
        window.addEventListener(event, stop, { signal: controller.signal, passive: true });
      }
    } else if (!hash) {
      window.scrollTo({ top: 0, behavior: 'instant' });
    }
    const timer = setTimeout(stop, 5000);
    window.addEventListener('scroll', remember, { passive: true });
    document.addEventListener('click', capture, true);
    return () => {
      clearTimeout(timer);
      stop();
      window.removeEventListener('scroll', remember);
      document.removeEventListener('click', capture, true);
    };
  }, [key, hash, pathname]);
}
