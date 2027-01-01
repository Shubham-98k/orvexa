import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUp, Feather } from 'lucide-react';
import { apiPost } from '../../api/client';
import { useAuth } from '../../hooks/useAuth';
import { useCommentTarget } from '../../hooks/useCommentTarget';
import formatCommentTime from '../../utils/formatCommentTime';
import Avatar from '../common/Avatar';
import CommentLike from '../common/CommentLike';
import { ReportAction, ThreadList, useThreads } from '../common/ThreadActions';
import './conversation.css';

const idOf = value => value?.id ?? value;
const byTime = (a, b) => new Date(a.createdAt) - new Date(b.createdAt);

function Portrait({ item, small }) {
  return <Avatar src={item.authorAvatar} color={item.authorColor}
    initials={item.authorInitials || item.authorName?.slice(0, 2).toUpperCase()}
    size={small ? 'size-6 text-[9px] border-2 border-[var(--surface)]' : 'size-9 text-xs'} />;
}

function reveal(node) {
  node?.focus({ preventScroll: true });
  node?.scrollIntoView({ block: 'nearest' });
}

export default function InlinePostComments({
  post, circleId = post.circleId, endpoint = `/posts/${post.id}/replies`,
  replies = [], loading = false, autoFocusTrigger = 0, onReplyAdded,
}) {
  const { user } = useAuth();
  const target = useCommentTarget(!loading);
  const [replyTo, setReplyTo] = useState(null);
  const [latest, setLatest] = useState(false);
  const [likes, setLikes] = useState({});
  const [drafts, setDrafts] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const panel = useRef(null);

  const threads = useThreads(replies, target);
  const { items, roots, groups } = threads;
  const linked = items.get(target);
  const moved = post.convertedToDiscussionId;
  const popularity = item => Number(likes[item.id]?.likeCount ?? item.likeCount ?? 0) + groups.get(item.id).length;
  roots.sort((a, b) => (!latest && popularity(b) - popularity(a)) || byTime(b, a));

  function jump(id) {
    const node = panel.current?.querySelector('#comment-' + CSS.escape(String(id)));
    reveal(node);
  }

  async function submit(event, parentId) {
    event.preventDefault();
    const draft = drafts[parentId] || '';
    if (!draft.trim() || submitting || loading) return;
    setError('');
    setSubmitting(true);
    try {
      const result = await apiPost(endpoint, { body: draft.trim(), parentReplyId: parentId });
      onReplyAdded?.(result.reply, result.replyCount);
      setDrafts(prev => ({ ...prev, [parentId]: '' }));
      if (parentId == null) setLatest(true);
      setReplyTo(null);
      threads.reveal(result.reply.id);
      requestAnimationFrame(() => jump(result.reply.id));
    } catch (err) {
      setError({ id: parentId, message: err.message || 'Could not post your comment.' });
    } finally {
      setSubmitting(false);
    }
  }

  function composer(item) {
    const id = item?.id ?? null;
    const label = item ? 'Reply to ' + item.authorName : 'Add a comment';
    return (
      <form onSubmit={event => submit(event, id)} className="flex flex-wrap items-center gap-2 py-2">
        {!item && <Avatar src={user?.avatar} initials={user?.initials} color={user?.avatarColor} />}
        <div className="flex flex-1 min-w-0 items-center rounded-full bg-[var(--surface-2)] pl-4 p-1.5 focus-within:ring-1 ring-[var(--accent)]">
          <input autoFocus={!!item || (autoFocusTrigger > 0 && !target)} value={drafts[id] || ''} disabled={submitting}
            onChange={e => setDrafts({ ...drafts, [id]: e.target.value })}
            onKeyDown={e => { if (item && e.key === 'Escape') { e.stopPropagation(); setReplyTo(null); } }}
            aria-label={label} placeholder={user ? label + '…' : 'Sign in to comment'}
            className="flex-1 min-w-0 text-sm font-normal outline-none" />
          <button type="submit" aria-label={item ? 'Send reply' : 'Send comment'} disabled={loading || submitting || !drafts[id]?.trim()}
            className="rounded-full bg-[var(--accent)] p-2 text-white disabled:opacity-40"><ArrowUp size={16} /></button>
        </div>
        {item && <button type="button" disabled={submitting} onClick={() => setReplyTo(null)}>Cancel</button>}
        {error && error.id === id && <p role="alert" className="w-full text-red-500">{error.message}</p>}
      </form>
    );
  }

  return (
    <section ref={panel} className="conversation" onClick={e => e.stopPropagation()}>
      <header className="flex flex-wrap items-center gap-2 py-3">
        <h3 className="text-base font-bold">Comments</h3>
        <span className="text-xs text-[var(--muted)]">{replies.length}</span>
        {roots.length > 1 && (
          <div className="ml-auto flex gap-1 rounded-full bg-[var(--surface-2)] p-1">
            {['Popular', 'Latest'].map(label => (
              <button key={label} type="button" aria-pressed={latest === (label === 'Latest')}
                className="rounded-full px-2.5 py-1 aria-pressed:bg-[var(--surface)] aria-pressed:text-[var(--accent-ink)]"
                onClick={() => setLatest(label === 'Latest')}>{label}</button>
            ))}
          </div>
        )}
      </header>
      {moved ? <Link className="text-[var(--accent-ink)]" to={'/discussions/' + moved}>Join Discussion →</Link> : composer(null)}
      {target && !loading && !linked && <p role="status">This comment is no longer available.</p>}
      {loading ? <p role="status">Loading comments…</p> : !roots.length ?
        <p className="py-5 text-[var(--muted)]">Be the first to share your thoughts.</p> :
        <ThreadList threads={threads}>
          {(item, parent, mention) => (
              <article key={item.id} id={'comment-' + item.id} tabIndex={-1}
                className="comment-target flex gap-3">
                <Portrait item={item} small={!!parent} />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <strong className="truncate text-sm">{item.authorName || 'Orvexa Member'}</strong>
                    {post.authorId && idOf(post.authorId) === idOf(item.authorId) &&
                      <span className="flex items-center gap-1 text-[11px] text-[var(--accent-ink)]"><Feather size={12} />Author</span>}
                    <span className="ml-auto text-[var(--muted)] font-normal">{formatCommentTime(item.createdAt)}</span>
                    {!moved && <ReportAction item={item} circleId={circleId}
                      type={endpoint.startsWith('/knowledge/') ? 'knowledge_comment' : 'post_reply'} />}
                  </div>
                  <p className="my-1 text-sm font-normal leading-relaxed text-[var(--ink-2)] whitespace-pre-line [overflow-wrap:anywhere]">
                    {mention && <button type="button" onClick={() => jump(parent.id)}
                      className="mr-1 text-[var(--accent-ink)] hover:underline">@{parent.authorName}</button>}
                    {item.body}
                  </p>
                  {!moved && <div className="flex items-center gap-5 text-[var(--muted)]">
                    <CommentLike comment={{ ...item, ...likes[item.id] }}
                      onChange={value => setLikes(prev => ({ ...prev, [item.id]: value }))} />
                    <button type="button" className="hover:text-[var(--accent-ink)]" disabled={submitting} onClick={() => setReplyTo(item.id)}>Reply</button>
                  </div>}
                  {replyTo === item.id && !moved && composer(item)}
                </div>
              </article>
          )}
        </ThreadList>}
    </section>
  );
}
