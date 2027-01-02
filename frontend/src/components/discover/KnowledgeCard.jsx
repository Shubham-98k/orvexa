import { useNavigate } from 'react-router-dom';
import { useState } from 'react';
import LanternFeedItem from './LanternFeedItem';
import { apiPost } from '../../api/client';

export default function KnowledgeCard({ article, onOpenReader, circleActions }) {
  const navigate = useNavigate();
  const [override, setOverride] = useState(null);
  const activeOverride = override?.id === article.id ? override : null;

  const helpful = activeOverride?.helpful ?? (article.helpfulCount ?? article.helpfulVotes ?? 0);
  const voted = activeOverride?.voted ?? Boolean(article.hasVotedHelpful);
  const saved = activeOverride?.saved ?? Boolean(article.isSaved || article.saved);

  const handleHelpful = async () => {
    try {
      const res = await apiPost(`/knowledge/${article.id}/helpful`, {});
      setOverride({ id: article.id, helpful: res.helpfulCount, voted: res.helpful, saved });
    } catch {
      // A failed request leaves the last confirmed vote and count unchanged.
    }
  };

  const handleSave = async () => {
    try {
      const res = await apiPost(`/knowledge/${article.id}/save`, {});
      setOverride({ id: article.id, helpful, voted, saved: Boolean(res?.saved) });
    } catch {
      // Keep the confirmed saved state unchanged; a failed request is not a toggle.
    }
  };

  const readLabel = article.readTime || (article.readTimeMinutes ? `${article.readTimeMinutes} min` : '');

  return (
    <LanternFeedItem
      circleActions={circleActions}
      itemId={article.id}
      targetType="knowledge"
      circleId={article.circleId}
      authorName={article.authorName || article.author?.displayName || 'Orvexa Member'}
      authorInitials={article.authorInitials || article.authorName?.slice(0, 2).toUpperCase() || 'OP'}
      authorColor={article.authorColor || 'green'}
      authorAvatar={article.authorAvatar || article.author?.avatar || ''}
      authorUsername={article.authorUsername || article.author?.username || ''}
      createdAt={article.createdAt}
      imageUrl={article.coverImage || article.imageUrl}
      badgeLabel={readLabel}
      title={article.title}
      body={article.summary || article.excerpt || (typeof article.body === 'string' ? article.body : '')}
      likeCount={helpful}
      isLiked={voted}
      commentCount={article.commentCount ?? 0}
      isSaved={saved}
      onOpenDetail={() => onOpenReader?.(article)}
      onComment={() => navigate(`/knowledge/${article.id}#comments`)}
      onLike={handleHelpful}
      onSave={handleSave}
    />
  );
}
