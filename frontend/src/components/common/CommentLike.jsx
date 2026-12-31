import { useState } from 'react';
import { Heart } from 'lucide-react';
import { useNavigate, useOutletContext } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';
import { apiPost } from '../../api/client';

export default function CommentLike({ comment, onChange }) {
  const [confirmed, setConfirmed] = useState(null);
  const [pending, setPending] = useState(false);
  const { user } = useAuth();
  const navigate = useNavigate();
  const { showToast } = useOutletContext() || {};
  const { hasLiked = false, likeCount = 0 } = confirmed ?? comment;
  const target = comment.parentReplyId ? 'reply' : 'comment';

  async function toggle() {
    if (!user) return navigate('/login');
    const path = comment.articleId ? `/knowledge/${comment.articleId}/comments` : `/posts/${comment.postId}/replies`;
    setPending(true);
    try {
      const result = await apiPost(`${path}/${comment.id}/like`, {});
      setConfirmed(result);
      onChange?.(result);
    } catch (error) {
      (showToast || window.alert)(error.message || 'Could not update like');
    } finally {
      setPending(false);
    }
  }

  return (
    <button type="button" aria-pressed={hasLiked} disabled={pending} onClick={toggle}
      aria-label={`${hasLiked ? 'Unlike' : 'Like'} ${target}, ${likeCount} likes`}
      className={`inline-flex items-center gap-1.5 py-1.5 text-xs font-semibold cursor-pointer hover:text-rose-500 disabled:opacity-50 ${hasLiked ? 'text-rose-500' : 'text-[var(--muted)]'}`}>
      <Heart size={14} fill={hasLiked ? 'currentColor' : 'none'} />
      {hasLiked ? 'Liked' : 'Like'}{likeCount > 0 && <span>{likeCount}</span>}
    </button>
  );
}
