import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';

export function useCommentTarget(ready) {
  const { hash } = useLocation();
  const id = hash.startsWith('#comment-') ? hash.slice(9) : null;
  useEffect(() => {
    if (!ready || !id) return;
    const frame = requestAnimationFrame(() => {
      const node = document.getElementById('comment-' + id);
      if (!node) return;
      node.focus({ preventScroll: true });
      node.scrollIntoView({ block: 'center' });
    });
    return () => cancelAnimationFrame(frame);
  }, [id, ready]);
  return id;
}
