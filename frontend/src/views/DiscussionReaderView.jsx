import { useReaderBack } from '../hooks/usePageHistory';
import formatCommentTime from '../utils/formatCommentTime';
import { ThreadList, ReportAction, useThreads } from '../components/common/ThreadActions';
import { useCommentTarget } from '../hooks/useCommentTarget';
import VoteControls from '../components/discussion/VoteControls';
import MediaBody from '../components/common/MediaBody';
import MediaImage from '../components/common/MediaImage';
import { useState, useEffect } from 'react';
import { Link, useLocation, useParams, useNavigate, useOutletContext } from 'react-router-dom';
import {
  ArrowLeft,
  BookOpen, ArrowDownWideNarrow,
  MessageSquare,
  MoreHorizontal, Link2,
  Trash2,
  Edit3,
  Check,
  Flag,
} from 'lucide-react';
import Avatar from '../components/common/Avatar';
import ReportModal from '../components/common/ReportModal';
import { apiGet, apiPost, apiPatch, apiDelete } from '../api/client';
import { useAuth } from '../hooks/useAuth';

function Byline({ item, author = false, comment = false }) {
  const name = item.authorName || 'Orvexa member';
  const date = new Date(item.createdAt);
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
      {item.authorUsername ? (
        <Link className="font-bold hover:underline" to={'/profile/' + encodeURIComponent(item.authorUsername)}>{name}</Link>
      ) : <strong>{name}</strong>}
      {author && <span className="text-[var(--accent-ink)] font-bold">Author</span>}
      {item.isMigratedFromPost && <span>Migrated</span>}
      <time className="text-[var(--muted)]" dateTime={item.createdAt} title={date.toLocaleString()}>
        · {comment ? formatCommentTime(item.createdAt) : date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: date.getFullYear() === new Date().getFullYear() ? undefined : 'numeric' })}
      </time>
    </div>
  );
}

function Portrait({ item }) {
  return <Avatar src={item.authorAvatar} initials={item.authorInitials || item.authorName?.slice(0, 2).toUpperCase()}
    color={item.authorColor} size="w-8 h-8 text-xs" />;
}

function Composer({ onPost, pending, replyTo, onClose }) {
  const [text, setText] = useState('');
  const [expanded, setExpanded] = useState(Boolean(replyTo));
  function close() {
    setText('');
    setExpanded(false);
    onClose?.();
  }
  return (
    <form className="border border-[var(--border-strong)] rounded-2xl focus-within:border-[var(--accent)] bg-[var(--surface-2)]"
      onSubmit={async event => {
        event.preventDefault();
        if (!pending && text.trim() && await onPost(text, replyTo?.id)) close();
      }}>
      <textarea autoFocus={Boolean(replyTo)} rows={expanded ? 3 : 1}
        aria-label={replyTo ? 'Reply to ' + replyTo.authorName : 'Add a comment'}
        placeholder={replyTo ? 'Reply to ' + replyTo.authorName : 'Share your perspective…'}
        value={text} disabled={pending} onFocus={() => setExpanded(true)}
        onChange={event => setText(event.target.value)}
        onKeyDown={event => {
          if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) event.currentTarget.form.requestSubmit();
        }}
        className="block w-full resize-none bg-transparent px-4 py-3 text-sm outline-none" />
      {expanded && (
        <div className="flex justify-end gap-3 px-3 pb-3 text-xs font-bold">
          <button type="button" disabled={pending} onClick={close}>Cancel</button>
          <button disabled={pending || !text.trim()} className="bg-[var(--accent)] text-white rounded-full px-4 py-2 disabled:opacity-50">
            {replyTo ? 'Reply' : 'Comment'}
          </button>
        </div>
      )}
    </form>
  );
}

function Contribution({ circleId, item, mention, authorId, pending, onPost }) {
  const { discussionId } = useParams();
  const [replying, setReplying] = useState(false);
  return (
    <article id={'comment-' + item.id} tabIndex={-1} className="comment-target flex gap-3 scroll-mt-24">
      <Portrait item={item} />
      <div className="flex-1 min-w-0">
        <div className="flex justify-between items-center">
          <Byline comment item={item} author={(item.authorId?.id || item.authorId) === authorId} />
          <ReportAction item={item} circleId={circleId} />
        </div>
        <p className="text-sm leading-relaxed whitespace-pre-wrap text-[var(--ink-2)]">
          {mention && <span className="font-semibold text-[var(--accent-ink)]">@{mention} </span>}
          {item.body}
        </p>
        <div className="flex items-center gap-4 -ml-1 mt-1">
          <VoteControls discussionId={discussionId} item={item} comment compact />
          <button className="text-xs font-semibold py-2 text-[var(--muted)] hover:text-[var(--accent-ink)]"
            aria-expanded={replying} onClick={() => setReplying(!replying)}>Reply</button>
        </div>
        {replying && <Composer replyTo={item} pending={pending} onPost={onPost} onClose={() => setReplying(false)} />}
      </div>
    </article>
  );
}

export default function DiscussionReaderView() {
  const { discussionId } = useParams();
  return <DiscussionPage key={discussionId} discussionId={discussionId} />;
}

function DiscussionPage({ discussionId }) {
  const goBack = useReaderBack();
  const { hash } = useLocation();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { showToast } = useOutletContext?.() || { showToast: () => {} };

  const [discussion, setDiscussion] = useState(null);
  const [contributions, setContributions] = useState([]);
  const [loading, setLoading] = useState(true);
  const target = useCommentTarget(!loading && Boolean(discussion));
  const threads = useThreads(contributions, target);
  useEffect(() => {
    if (!loading && hash === '#contributions') {
      document.getElementById('contributions')?.scrollIntoView({ block: 'start' });
    }
  }, [hash, loading, discussionId]);

  const [sort, setSort] = useState('newest');

  const [submitting, setSubmitting] = useState(false);

  // Edit Discussion state
  const [isEditing, setIsEditing] = useState(false);
  const [editTitle, setEditTitle] = useState('');
  const [editBody, setEditBody] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);
  const [reportingDiscussion, setReportingDiscussion] = useState(false);

  const isDiscussionOwner = Boolean(
    user &&
    discussion?.authorId &&
    String(user.id) === String(discussion.authorId?.id || discussion.authorId)
  );

  useEffect(() => {
    if (!discussionId) return;

    apiGet(`/discussions/${discussionId}`)
      .then((res) => {
        if (res?.discussion) {
          setDiscussion(res.discussion);
          setContributions(res.contributions || []);
        }
      })
      .catch((err) => {
        alert(err.message || 'Discussion not found');
        navigate('/discover');
      })
      .finally(() => setLoading(false));
  }, [discussionId, navigate]);

  const handleDeleteDiscussion = async () => {
    if (!window.confirm('Are you sure you want to delete this discussion?')) return;
    try {
      await apiDelete(`/discussions/${discussionId}`);
      showToast?.('Discussion deleted');
      navigate('/discover');
    } catch (err) {
      alert(err.message || 'Failed to delete discussion');
    }
  };

  const handleSaveEditDiscussion = async () => {
    if (!editTitle.trim() || !editBody.trim()) return;
    try {
      setSavingEdit(true);
      const res = await apiPatch(`/discussions/${discussionId}`, {
        title: editTitle.trim(),
        body: editBody.trim(),
      });
      if (res?.discussion) {
        setDiscussion((prev) => ({ ...prev, ...res.discussion }));
        setIsEditing(false);
        showToast?.('Discussion updated');
      }
    } catch (err) {
      alert(err.message || 'Failed to update discussion');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleCreateKnowledge = async () => {
    if (!user) {
      navigate('/login');
      return;
    }
    try {
      const res = await apiPost(`/discussions/${discussionId}/knowledge-drafts`, {});
      if (res?.draft?.id) {
        showToast?.('Knowledge studio opened from discussion');
        navigate(`/knowledge/studio/${res.draft.id}`);
      }
    } catch (err) {
      alert(err.message || 'Could not initialize knowledge draft');
    }
  };

  const handleSubmitContribution = async (bodyText, parentId = null) => {
    const body = bodyText.trim();
    if (!body) return;
    if (!user) {
      navigate('/login');
      return;
    }

    try {
      setSubmitting(true);
      const res = await apiPost(`/discussions/${discussionId}/contributions`, {
        body,
        parentContributionId: parentId,
      });

      if (res?.contribution) {
        threads.reveal(res.contribution.id);
        setContributions((current) => [...current, res.contribution]);
        setDiscussion((prev) => ({
          ...prev,
          commentsCount: (prev?.commentsCount || 0) + 1,
          contributorsCount: res.contributorsCount ?? prev?.contributorsCount ?? 0,
        }));
        showToast?.(parentId ? 'Reply posted' : 'Comment posted');
      }
      return Boolean(res?.contribution);
    } catch (err) {
      alert(err.message || 'Failed to add contribution');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="max-w-4xl mx-auto space-y-6 pb-16 py-4" aria-busy="true" aria-label="Loading Discussion">
        <div className="flex items-center justify-between pb-3 border-b border-[#f0f0f2] dark:border-slate-800">
          <div className="lantern-skeleton h-4 w-32 rounded-full" />
          <div className="lantern-skeleton h-8 w-28 rounded-xl" />
        </div>
        <div className="bg-white dark:bg-slate-900 border border-[#e9e9ed] dark:border-slate-800 rounded-3xl p-6 space-y-4">
          <div className="flex items-center gap-2.5">
            <div className="lantern-skeleton w-9 h-9 rounded-full" />
            <div className="space-y-1.5">
              <div className="lantern-skeleton h-3.5 w-32 rounded-full" />
              <div className="lantern-skeleton h-2.5 w-20 rounded-full" />
            </div>
          </div>
          <div className="lantern-skeleton h-7 w-2/3 rounded-xl" />
          <div className="lantern-skeleton h-4 w-full rounded-full" />
          <div className="lantern-skeleton h-4 w-4/5 rounded-full" />
        </div>
        <div className="space-y-3">
          {[1, 2].map((idx) => (
            <div key={idx} className="bg-white dark:bg-slate-900 border border-[#e9e9ed] dark:border-slate-800 rounded-2xl p-4 space-y-2.5">
              <div className="lantern-skeleton h-3.5 w-28 rounded-full" />
              <div className="lantern-skeleton h-3.5 w-full rounded-full" />
              <div className="lantern-skeleton h-3.5 w-5/6 rounded-full" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (!discussion) return null;

  const { roots, groups, items } = threads;
  roots.sort((a, b) => {
    if (sort === 'replies') {
      const diff = (groups.get(b.id)?.length || 0) - (groups.get(a.id)?.length || 0);
      if (diff) return diff;
    }
    return (sort === 'oldest' ? 1 : -1) * (Date.parse(a.createdAt) - Date.parse(b.createdAt));
  });


  const pill = 'inline-flex items-center gap-2 px-3.5 py-2.5 text-xs font-bold rounded-full bg-[var(--surface-2)] hover:brightness-110';
  const menuItem = 'w-full flex gap-2 items-center p-3 text-left hover:bg-[var(--surface-2)]';

  return (
    <div className="reader-page discussion-reader max-w-3xl mx-auto pt-5 pb-20 text-[var(--ink)] [overflow-wrap:anywhere]">
      <article className="rounded-2xl bg-[var(--surface)] p-4 sm:p-6 mb-6">
        <div className="flex items-center gap-3">
          <button type="button" onClick={goBack} className="rounded-full p-2 bg-[var(--surface-2)] hover:text-[var(--accent-ink)]" aria-label="Back" title="Back">
            <ArrowLeft size={18} />
          </button>
          <Portrait item={discussion} />
          <div className="flex-1 min-w-0">
            <Byline item={discussion} />
            <span className="text-xs font-semibold text-[var(--accent-ink)]">{discussion.category || 'General'}</span>
          </div>
          <details className="relative" onBlur={event => {
            if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false;
          }} onKeyDown={event => {
            if (event.key === 'Escape') event.currentTarget.open = false;
          }}>
            <summary aria-label="Discussion options" className="cursor-pointer list-none p-2 rounded-full hover:bg-[var(--surface-2)]">
              <MoreHorizontal size={20} />
            </summary>
            <div className="absolute right-0 top-full w-52 z-20 shadow-lg bg-[var(--surface)] border border-[var(--border)] rounded-xl overflow-hidden text-xs font-semibold"
              onClick={event => { event.currentTarget.closest('details').open = false; }}>
              <button className={menuItem} onClick={handleCreateKnowledge}><BookOpen size={16} />Create knowledge draft</button>
              {isDiscussionOwner ? (
                <>
                  <button className={menuItem} onClick={() => {
                    setEditTitle(discussion.title || '');
                    setEditBody(discussion.body || '');
                    setIsEditing(true);
                  }}><Edit3 size={16} />Edit discussion</button>
                  <button className={menuItem + ' text-red-500'} onClick={handleDeleteDiscussion}><Trash2 size={16} />Delete discussion</button>
                </>
              ) : user && discussion.authorId && (
                <button className={menuItem} onClick={() => setReportingDiscussion(true)}><Flag size={16} />Report discussion</button>
              )}
            </div>
          </details>
        </div>
        <div className="mt-4 space-y-3">
        {isEditing ? (
          <div className="p-4 rounded-2xl border border-indigo-200 dark:border-indigo-800 bg-indigo-50/40 dark:bg-indigo-950/20 space-y-3">
            <div className="text-xs font-bold text-indigo-700 dark:text-indigo-300">Edit Discussion</div>
            <input
              type="text"
              value={editTitle}
              onChange={(e) => setEditTitle(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-slate-900 dark:text-white"
            />
            <textarea
              rows={4}
              value={editBody}
              onChange={(e) => setEditBody(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white leading-relaxed resize-none"
            />
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setIsEditing(false)}
                className="px-3 py-1.5 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={savingEdit || !editTitle.trim() || !editBody.trim()}
                onClick={handleSaveEditDiscussion}
                className="px-3.5 py-1.5 rounded-xl text-xs font-bold bg-[#3f5ce8] hover:bg-[#324ecc] text-white cursor-pointer disabled:opacity-50 flex items-center gap-1"
              >
                <Check className="w-3.5 h-3.5" />
                <span>{savingEdit ? 'Saving...' : 'Save Changes'}</span>
              </button>
            </div>
          </div>
        ) : (
          <>
            <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight leading-snug">{discussion.title}</h1>
            {discussion.imageUrl && <MediaImage src={discussion.imageUrl} alt={discussion.title} className="mx-auto max-w-full max-h-96 object-contain rounded-xl" />}
            {discussion.body && (
              <div className="text-[15px] leading-relaxed whitespace-pre-line text-[var(--ink-2)]">
                <MediaBody text={discussion.body} cover={discussion.imageUrl} />
              </div>
            )}
          </>
        )}
        </div>
        <div className="flex flex-wrap items-center gap-2 mt-5 pt-4 border-t border-[var(--border)]">
          <VoteControls discussionId={discussionId} item={discussion} />
          <button className={pill} onClick={() => document.querySelector('#contributions textarea')?.focus()}>
            <MessageSquare size={16} />{contributions.length} {contributions.length === 1 ? 'comment' : 'comments'}
          </button>
          <button className={pill} onClick={async () => {
            try {
              await navigator.clipboard.writeText(window.location.href.split('#')[0]);
              showToast?.('Discussion link copied');
            } catch {
              window.prompt('Copy discussion link', window.location.href);
            }
          }}><Link2 size={16} />Copy link</button>
        </div>
      </article>
      <section id="contributions" className="scroll-mt-24 rounded-2xl bg-[var(--surface)] px-4 sm:px-6 pt-4 pb-3 sm:pt-5">
        <div className="flex items-center justify-between mb-4">
          <h2 className="font-bold text-base">Perspectives <span className="text-[var(--muted)] font-medium">{contributions.length}</span></h2>
          <label className="flex items-center gap-1.5 text-xs font-semibold">
            <ArrowDownWideNarrow size={16} />
            <select aria-label="Sort comments" value={sort} onChange={event => setSort(event.target.value)} className="bg-transparent py-2 cursor-pointer">
              <option value="newest">Newest</option>
              <option value="oldest">Oldest</option>
              <option value="replies">Most replies</option>
            </select>
          </label>
        </div>
        <Composer pending={submitting} onPost={handleSubmitContribution} />
        {target && !items.has(target) && <p role="status">This comment is no longer available.</p>}
        {!roots.length && <p className="text-center py-8 text-sm text-[var(--muted)]">Be the first to comment.</p>}
        <ThreadList threads={threads}>
          {(item, parent, mention) => (
            <Contribution key={item.id} circleId={discussion.circleId} item={item}
              mention={mention && parent.authorName} authorId={discussion.authorId?.id || discussion.authorId}
              pending={submitting} onPost={handleSubmitContribution} />
          )}
        </ThreadList>
      </section>
      {reportingDiscussion && (
        <ReportModal
          targetType="discussion"
          targetId={discussion.id}
          circleId={discussion.circleId?.id || discussion.circleId}
          onClose={() => setReportingDiscussion(false)}
        />
      )}
    </div>
  );
}
