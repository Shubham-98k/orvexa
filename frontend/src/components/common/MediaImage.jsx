import { useEffect, useState } from 'react';
import { API_BASE } from '../../api/client';

const managed = /^\/media\/(content|avatar|circle|branding|chat|saved)\/[a-f0-9-]{36}\/[a-f0-9-]{36}\.(jpeg|png|webp)$/;

export default function MediaImage({ src, ...props }) {
  if (!managed.test(src)) return <img src={src} {...props} />;
  return <StoredImage key={src} src={src} {...props} />;
}

function StoredImage({ src, ...props }) {
  const [image, setImage] = useState(null);
  useEffect(() => {
    const controller = new AbortController();
    let url;
    fetch(API_BASE + src, {
      credentials: 'include',
      signal: controller.signal,
      redirect: 'error',
    }).then(async (response) => {
      if ([429, 503].includes(response.status)) {
        if (!controller.signal.aborted) setImage({ url: '/media-unavailable.svg', paused: true });
        return;
      }
      if (!response.ok) throw new Error('Image unavailable');
      const blob = await response.blob();
      if (controller.signal.aborted) return;
      url = URL.createObjectURL(blob);
      setImage({ url });
    }).catch(() => {
      // Trigger the original image element's error handler.
      if (!controller.signal.aborted) setImage({ url: 'data:,' });
    });
    return () => {
      controller.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [src]);
  return <img {...props} alt={image?.paused ? 'Image temporarily unavailable' : props.alt}
    src={image?.url} />;
}
