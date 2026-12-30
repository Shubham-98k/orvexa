import { useEffect, useState } from 'react';
import { API_BASE, getAuthToken } from '../../api/client';

const managed = /^\/media\/(content|avatar|circle|branding|chat|saved)\/[a-f0-9-]{36}\/[a-f0-9-]{36}\.(jpeg|png|webp)$/;

export default function MediaImage({ src, ...props }) {
  if (!managed.test(src)) return <img src={src} {...props} />;
  return <StoredImage key={src} src={src} token={getAuthToken()} {...props} />;
}

function StoredImage({ src, token, ...props }) {
  const [image, setImage] = useState(null);
  useEffect(() => {
    const controller = new AbortController();
    let url;
    fetch(API_BASE + src, {
      headers: token ? { Authorization: 'Bearer ' + token } : {},
      signal: controller.signal,
      redirect: 'error',
    }).then(async (response) => {
      if ([429, 503].includes(response.status)) {
        if (!controller.signal.aborted) setImage({ token, url: '/media-unavailable.svg', paused: true });
        return;
      }
      if (!response.ok) throw new Error('Image unavailable');
      const blob = await response.blob();
      if (controller.signal.aborted) return;
      url = URL.createObjectURL(blob);
      setImage({ token, url });
    }).catch(() => {
      // Trigger the original image element's error handler.
      if (!controller.signal.aborted) setImage({ token, url: 'data:,' });
    });
    return () => {
      controller.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [src, token]);
  return <img {...props} alt={image?.paused ? 'Image temporarily unavailable' : props.alt}
    src={image?.token === token ? image.url : undefined} />;
}
