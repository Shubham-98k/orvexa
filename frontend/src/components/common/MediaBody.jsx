import MediaImage from './MediaImage';

// The composer also puts the cover image in Markdown. Show it only once.
export default function MediaBody({ text, cover }) {
  if (typeof text !== 'string' || !text.includes('![')) return text;
  const images = /!\[([^\]]*)\]\(((?:\/media\/|data:image\/|https?:\/\/)[^)]+)\)/g;
  const parts = [];
  let offset = 0;
  for (const match of text.matchAll(images)) {
    const [, caption, src] = match;
    parts.push(text.slice(offset, match.index));
    if (src !== cover) {
      parts.push(<MediaImage key={match.index} src={src} alt={caption} className="my-2 max-h-96 max-w-full rounded-xl object-contain" />);
    }
    if (caption && caption !== 'Image') parts.push(caption);
    offset = match.index + match[0].length;
  }
  parts.push(text.slice(offset));
  return parts;
}
