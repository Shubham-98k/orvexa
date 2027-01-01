import VoteControls from '../discussion/VoteControls';
import { useNavigate } from 'react-router-dom';
import { useState } from 'react';
import LanternFeedItem from './LanternFeedItem';
import { apiPost } from '../../api/client';

export default function DiscussionCard({ discussion, onOpenDetail, circleActions }) {
  const navigate = useNavigate();
  const [override, setOverride] = useState(null);
  const activeOverride = override?.id === discussion.id ? override : null;

  const saved = activeOverride?.saved ?? Boolean(discussion.isSaved || discussion.saved);

  const handleSave = async () => {
    try {
      const res = await apiPost(`/discussions/${discussion.id}/save`, {});
      setOverride({ id: discussion.id, saved: Boolean(res?.saved) });
    } catch {
      // Keep the last confirmed server state; a failed request is not a toggle.
    }
  };

  const contributionCount =
    discussion.contributionCount !== undefined
      ? discussion.contributionCount
      : discussion.commentsCount || 0;

  return (
    <LanternFeedItem
      circleActions={circleActions}
      itemId={discussion.id}
      targetType="discussion"
      circleId={discussion.circleId}
      authorName={discussion.authorName || discussion.author?.displayName || 'Orvexa Member'}
      authorInitials={discussion.authorInitials || discussion.authorName?.slice(0, 2).toUpperCase() || 'OP'}
      authorColor={discussion.authorColor || 'purple'}
      authorAvatar={discussion.authorAvatar || discussion.author?.avatar || ''}
      authorUsername={discussion.authorUsername || discussion.author?.username || ''}
      createdAt={discussion.createdAt}
      imageUrl={discussion.imageUrl || discussion.coverImage}
      badgeLabel={discussion.category || 'Discussion'}
      title={discussion.title}
      body={discussion.body}
      voteControls={<VoteControls key={discussion.id} discussionId={discussion.id} item={discussion} compact />}
      commentCount={contributionCount}
      isSaved={saved}
      onOpenDetail={() => onOpenDetail?.(discussion)}
      onComment={() => navigate(`/discussions/${discussion.id}#contributions`)}
      onSave={handleSave}
    />
  );
}
