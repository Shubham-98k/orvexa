import { useState } from 'react';
import { ThumbsUp, ThumbsDown } from 'lucide-react';
import { useNavigate, useOutletContext } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';
import { apiPost } from '../../api/client';

export default function VoteControls({ discussionId, item, comment = false, compact = false, onChange }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { showToast } = useOutletContext() || {};
  const [pending, setPending] = useState(false);
  const [confirmed, setConfirmed] = useState(null);
  const state = confirmed?.id === item.id ? confirmed : item;
  const score = state.votes ?? state.voteCount ?? 0;
  const selected = state.viewerVote ?? (state.hasUpvoted ? 1 : 0);
  const target = comment ? (item.parentContributionId ? 'reply' : 'comment') : 'discussion';

  async function vote(direction) {
    if (!user) return navigate('/login');
    setPending(true);
    try {
      const path = comment ? '/contributions/' + item.id : '';
      const update = await apiPost(`/discussions/${discussionId}${path}/vote`, { direction });
      setConfirmed({ id: item.id, ...update });
      onChange?.(update);
    } catch {
      if (showToast) showToast('Could not save your vote. Try again.');
      else alert('Could not save your vote. Try again.');
    } finally {
      setPending(false);
    }
  }

  function arrow(direction, Icon, label, color) {
    const active = selected === direction;
    return (
      <button type="button" title={active ? 'Remove vote' : label} aria-label={label + ' ' + target}
        aria-pressed={active} disabled={pending} onClick={() => vote(direction)}
        className={`inline-flex items-center justify-center cursor-pointer disabled:opacity-60 ${compact ? 'size-7' : 'size-9'} ${color}`}>
        <Icon size={compact ? 14 : 17} fill={active ? 'currentColor' : 'none'} />
      </button>
    );
  }

  return (
    <div role="group" aria-label={target + ' votes'} onClick={event => event.stopPropagation()}
      className={`inline-flex shrink-0 items-center rounded-full text-xs font-bold tabular-nums ${compact ? '' : 'bg-[var(--surface-2)]'}
        ${selected === 1 ? 'text-[var(--accent-ink)]' : selected === -1 ? 'text-rose-500' : 'text-[var(--ink-2)]'}`}>
      {arrow(1, ThumbsUp, 'Upvote', 'hover:text-[var(--accent-ink)]')}
      <span aria-live="polite" className="min-w-3 text-center">{score}</span>
      {arrow(-1, ThumbsDown, 'Downvote', 'hover:text-rose-500')}
    </div>
  );
}
