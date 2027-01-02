import formatCommentTime from '../../utils/formatCommentTime';
import { ThreadList, ReportAction, useThreads } from '../common/ThreadActions';
import VoteControls from './VoteControls';
import { useState, useEffect, useRef } from 'react';
import { X, Bot, Send, Pencil, Trash2, Flag, Check, XCircle, Bookmark } from 'lucide-react';
import Avatar from '../common/Avatar';
import { apiGet, apiPost, apiPatch, apiDelete } from '../../api/client';
import { useAuth } from '../../hooks/useAuth';
import ReportModal from '../common/ReportModal';

const getId = (value) => value?.id || value;

const isSameUser = (author, user) => {
  const authorId = getId(author);
  const userId = getId(user);
  return authorId != null && userId != null && String(authorId) === String(userId);
};

export default function DiscussionDetailModal({ discussion, onClose, onOpenAiStudio, onDiscussionUpdate }) {
  const { user } = useAuth();
  const [discussionData, setDiscussionData] = useState(discussion);
  const [contributions, setContributions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [replyBody, setReplyBody] = useState('');
  const [inputBody, setInputBody] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [editingContributionId, setEditingContributionId] = useState(null);
  const [editBody, setEditBody] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);
  const [deletingContributionId, setDeletingContributionId] = useState(null);
  const threads = useThreads(contributions);
  const [reportingDiscussion, setReportingDiscussion] = useState(false);
  const [replyingToContribution, setReplyingToContribution] = useState(null);
  const contributionInputRef = useRef(null);
  const [isSaved, setIsSaved] = useState(Boolean(discussion.isSaved || discussion.saved));

  useEffect(() => {
    if (discussion?.id) {
      setLoading(true);
      apiGet(`/discussions/${discussion.id}`)
        .then((res) => {
          if (res?.discussion) {
            setDiscussionData(res.discussion);
            onDiscussionUpdate?.(res.discussion);
            setIsSaved(Boolean(res.discussion.isSaved || res.discussion.saved));
          }
          if (res?.contributions) {
            setContributions(res.contributions);
          }
        })
        .catch(() => {})
        .finally(() => setLoading(false));
    }
  }, [discussion, onDiscussionUpdate]);

  useEffect(() => {
    if (discussion?.id) {
      requestAnimationFrame(() => contributionInputRef.current?.focus());
    }
  }, [discussion?.id]);

  const handleSave = async () => {
    try {
      const res = await apiPost(`/discussions/${discussion.id}/save`, {});
      setIsSaved(Boolean(res.saved));
      setDiscussionData((current) => ({
        ...(current || {}),
        isSaved: Boolean(res.saved),
        saved: Boolean(res.saved),
      }));
    } catch {
      // Leave the save state unchanged when the request fails.
    }
  };

  const handleAddContribution = async (e, parent = null) => {
    e.preventDefault();
    const body = (parent ? replyBody : inputBody).trim();
    if (!body || submitting) return;

    try {
      setSubmitting(true);
      const res = await apiPost(`/discussions/${discussion.id}/contributions`, {
        body,
        parentContributionId: parent?.id || null,
      });
      if (res?.contribution) {
        threads.reveal(res.contribution.id);
        setContributions((prev) => [...prev, res.contribution]);
        if (parent) {
          setReplyBody('');
          setReplyingToContribution(null);
        } else setInputBody('');
        const updatedDiscussion = {
          ...discussionData,
          contributionCount: res.contributionCount ?? res.commentsCount ?? discussionData.contributionCount + 1,
          contributorCount: res.contributorCount ?? res.contributorsCount ?? discussionData.contributorCount,
        };
        setDiscussionData(updatedDiscussion);
        onDiscussionUpdate?.(updatedDiscussion);
      }
    } catch (err) {
      alert(err.message || 'Unable to post contribution.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleUpdateContribution = async (e, contributionId) => {
    e.preventDefault();
    if (!editBody.trim()) return;

    try {
      setSavingEdit(true);
      const res = await apiPatch(
        `/discussions/${discussion.id}/contributions/${contributionId}`,
        { body: editBody.trim() }
      );
      if (res?.contribution) {
        setContributions((prev) => prev.map((contribution) => (
          contribution.id === contributionId ? res.contribution : contribution
        )));
        setEditingContributionId(null);
        setEditBody('');
      }
    } catch (err) {
      alert(err.message || 'Unable to edit contribution.');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDeleteContribution = async (contributionId) => {
    if (!window.confirm('Delete this contribution?')) return;

    try {
      setDeletingContributionId(contributionId);
      const res = await apiDelete(
        `/discussions/${discussion.id}/contributions/${contributionId}`
      );
      setContributions((prev) => prev.filter((contribution) => contribution.id !== contributionId));
      const updatedDiscussion = {
        ...discussionData,
        contributionCount: res.contributionCount ?? Math.max(0, contributions.length - 1),
        contributorCount: res.contributorCount ?? discussionData.contributorCount,
      };
      setDiscussionData(updatedDiscussion);
      onDiscussionUpdate?.(updatedDiscussion);
    } catch (err) {
      alert(err.message || 'Unable to delete contribution.');
    } finally {
      setDeletingContributionId(null);
    }
  };

  const totalContributions = discussionData.contributionCount !== undefined
    ? discussionData.contributionCount
    : contributions.length;

  const totalContributors = discussionData.contributorCount !== undefined
    ? discussionData.contributorCount
    : new Set(contributions.map((c) => c.authorName)).size;

  const renderContribution = (contribution, parent, mention) => (
        <div key={contribution.id} className="space-y-1.5 [overflow-wrap:anywhere]">
          <div className="flex items-center justify-between text-xs">
            <div className="flex items-center gap-2 font-bold text-[#17213f] dark:text-white">
              <Avatar
                src={contribution.authorAvatar}
                initials={contribution.authorInitials || contribution.authorName?.slice(0, 2).toUpperCase() || 'OP'}
                color={contribution.authorColor || 'blue'}
                size="size-8 text-xs"
              />
              <span>{contribution.authorName}</span>
            <span className="text-[10px] text-[#9298a7] dark:text-slate-400">
              {formatCommentTime(contribution.createdAt)}
            </span>
            </div>
          </div>
          {isSameUser(contribution.authorId, user) ? (
            <div className="flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => {
                  setEditingContributionId(contribution.id);
                  setEditBody(contribution.body);
                }}
                className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#737b8d] dark:text-slate-400 hover:text-[#3f5ce8] dark:hover:text-indigo-400"
                aria-label="Edit contribution"
              >
                <Pencil className="h-3 w-3" /> Edit
              </button>
              <button
                type="button"
                onClick={() => handleDeleteContribution(contribution.id)}
                disabled={deletingContributionId === contribution.id}
                className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#c65d59] dark:text-red-400 hover:text-red-700 disabled:opacity-50"
                aria-label="Delete contribution"
              >
                <Trash2 className="h-3 w-3" />
                {deletingContributionId === contribution.id ? 'Deleting…' : 'Delete'}
              </button>
            </div>
          ) : null}
          {editingContributionId === contribution.id ? (
            <form onSubmit={(e) => handleUpdateContribution(e, contribution.id)} className="space-y-2">
              <textarea
                value={editBody}
                onChange={(e) => setEditBody(e.target.value)}
                rows={3}
                required
                autoFocus
                className="w-full px-3 py-2 rounded-lg border border-[#e9e9ed] dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-[#17213f] dark:text-white focus:outline-none focus:border-[#3f5ce8]"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setEditingContributionId(null);
                    setEditBody('');
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[10px] font-bold text-[#737b8d] dark:text-slate-400 hover:bg-[#f0f0f4] dark:hover:bg-slate-700"
                >
                  <XCircle className="h-3 w-3" /> Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingEdit || !editBody.trim()}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[10px] font-bold text-white bg-[#3f5ce8] hover:bg-[#324ecc] disabled:opacity-60"
                >
                  <Check className="h-3 w-3" /> {savingEdit ? 'Saving…' : 'Save'}
                </button>
              </div>
            </form>
          ) : (
            <p className="text-sm text-[var(--ink-2)] leading-relaxed whitespace-pre-line">{mention && <strong className="text-[var(--accent-ink)]">@{parent.authorName} </strong>}{contribution.body}</p>
          )}
          <div className="flex flex-wrap items-center gap-x-3">
          <VoteControls discussionId={discussion.id} item={contribution} comment compact
            onChange={update => setContributions(items => items.map(item =>
              item.id === contribution.id ? { ...item, ...update } : item
            ))} />
          <button
            type="button"
            onClick={() => {
              setReplyingToContribution(contribution);
              setReplyBody('');
            }}
            className="text-[10.5px] font-bold text-[#3f5ce8] dark:text-indigo-400 hover:text-[#324ecc]"
          >
            Reply
          </button>
          <ReportAction item={contribution} circleId={discussionData.circleId} />
          </div>
          {replyingToContribution?.id === contribution.id && (
            <form onSubmit={e => handleAddContribution(e, contribution)} className="flex gap-3 items-center text-xs">
              <input autoFocus required className="min-w-0 flex-1 p-2 rounded-lg bg-[var(--surface-2)]"
                placeholder={'Reply to ' + contribution.authorName} value={replyBody}
                onChange={e => setReplyBody(e.target.value)} />
              <button type="button" onClick={() => setReplyingToContribution(null)}>Cancel</button>
              <button disabled={submitting || !replyBody.trim()} className="text-[var(--accent-ink)]">Send</button>
            </form>
          )}
        </div>
  );

  return (
    <div
      onClick={(e) => e.target === e.currentTarget && onClose()}
      className="fixed inset-0 bg-[#17213f]/40 backdrop-blur-xs flex items-center justify-center p-4 z-50 animate-in fade-in duration-200 font-sans"
    >
      <div className="bg-white dark:bg-slate-900 rounded-3xl p-6 sm:p-7 w-full max-w-2xl max-h-[88vh] overflow-y-auto shadow-2xl border border-[#e9e9ed] dark:border-slate-800 space-y-5">
        <div className="flex items-start justify-between gap-4 pb-2 border-b border-[#f0f0f2] dark:border-slate-800">
          <div className="flex items-center gap-2">
            <span className="bg-[#fff0ee] dark:bg-red-950/40 text-[#bd625e] dark:text-red-300 px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase">
              {discussionData.category || 'General'}
            </span>
            <span className="text-xs text-[#8b92a1] dark:text-slate-400">● {discussionData.status || 'open'}</span>
          </div>
          <div className="flex items-center gap-2">
            {user && !isSameUser(discussionData.authorId, user) && (
              <button
                type="button"
                onClick={() => setReportingDiscussion(true)}
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[10px] font-bold text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30"
                aria-label="Report discussion"
              >
                <Flag className="h-3 w-3" />
                Report
              </button>
            )}
            <button onClick={onClose} className="text-[#8b92a1] dark:text-slate-400 hover:text-[#17213f] dark:hover:text-white p-1 rounded-lg" aria-label="Close discussion">
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Origin Post Banner if converted from a post */}
        {discussionData.originPostId && (
          <div className="bg-[#fff8f2] dark:bg-amber-950/30 border border-[#fde4cb] dark:border-amber-900/50 p-3.5 rounded-2xl flex items-center justify-between text-xs text-[#9d501b] dark:text-amber-200">
            <div className="flex items-center gap-2">
              <span className="text-base">↗</span>
              <div>
                <span className="font-bold">Graduated from a community Post</span>
                <span className="text-[11px] text-[#b46c3b] dark:text-amber-300 block">
                  Originally posted by {discussionData.originMetadata?.authorName || discussionData.authorName}. Initial replies were carried over as contributions.
                </span>
              </div>
            </div>
          </div>
        )}

        <div>
          <h2 className="text-xl sm:text-2xl font-black text-[#17213f] dark:text-white leading-snug">{discussionData.title}</h2>
          <div className="flex items-center gap-2.5 mt-3 pt-2">
            <Avatar
              initials={discussionData.authorInitials || 'OP'}
              color={discussionData.authorColor || 'purple'}
              size="w-7 h-7 text-[10px]"
            />
            <span className="text-xs font-bold text-[#17213f] dark:text-white">{discussionData.authorName}</span>
          </div>
          <p className="text-xs sm:text-sm text-[#4a5265] dark:text-slate-300 mt-3 leading-relaxed whitespace-pre-line bg-[#fafafb] dark:bg-slate-800/70 p-4 rounded-2xl border border-[#f0f0f2] dark:border-slate-800">
            {discussionData.body}
          </p>
        </div>

        <div className="flex items-center justify-between gap-3 pt-2 border-t border-[#f0f0f2] dark:border-slate-800">
          <VoteControls discussionId={discussion.id} item={discussionData} onChange={update => {
            setDiscussionData(current => ({ ...current, ...update }));
            onDiscussionUpdate?.({ ...discussionData, ...update });
          }} />

          <button
            type="button"
            onClick={handleSave}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer ${isSaved ? 'bg-[#eef1ff] text-[#5369ce]' : 'border border-[#e9e9ed] text-[#737b8d]'}`}
          >
            <Bookmark className={`w-3.5 h-3.5 ${isSaved ? 'fill-current' : ''}`} />
            {isSaved ? 'Saved' : 'Save'}
          </button>

          <button
            onClick={() => {
              onClose();
              if (onOpenAiStudio) onOpenAiStudio(discussionData);
            }}
            className="bg-[#8b63d9] hover:bg-[#7a52c7] text-white px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <Bot className="w-3.5 h-3.5" />
            <span>Create Knowledge from this discussion</span>
          </button>
        </div>

        {/* Contributions Thread */}
        <div className="space-y-3 pt-3 border-t border-[#f0f0f2] dark:border-slate-800">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-bold text-[#17213f] dark:text-white uppercase tracking-wider">
              Perspectives ({totalContributions})
            </h4>
            <span className="text-[11px] text-[#737b8d] dark:text-slate-400">
              {totalContributors} {totalContributors === 1 ? 'contributor' : 'contributors'}
            </span>
          </div>

          {/* Contribution Composer */}
          <form onSubmit={e => handleAddContribution(e)} className="pt-2 flex items-center gap-2">
            <input
              ref={contributionInputRef}
              type="text"
              required
              value={inputBody}
              onChange={(e) => setInputBody(e.target.value)}
              placeholder="Add your perspective to this discussion..."
              className="min-w-0 flex-1 px-3.5 py-2.5 rounded-xl border border-[#e9e9ed] dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-[#17213f] dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-[#3f5ce8]"
            />
            <button
              type="submit"
              disabled={submitting}
              className="bg-[#3f5ce8] hover:bg-[#324ecc] text-white px-4 py-2.5 rounded-xl text-xs font-bold cursor-pointer disabled:opacity-60 flex items-center gap-1.5"
            >
              <Send className="w-3.5 h-3.5" />
              <span>{submitting ? '...' : 'Contribute'}</span>
            </button>
          </form>
          {loading ? (
            <div className="py-4 text-center text-xs text-[#8b92a1] dark:text-slate-400">Loading contributions...</div>
          ) : contributions.length === 0 ? (
            <div className="py-6 text-center text-xs text-[#8b92a1] dark:text-slate-400 border border-dashed border-[#e9e9ed] dark:border-slate-700 rounded-xl">
              No contributions yet. Be the first to share a perspective!
            </div>
          ) : (
            <ThreadList threads={threads}>{renderContribution}</ThreadList>
          )}
        </div>
      </div>
      {reportingDiscussion && (
        <ReportModal
          targetType="discussion"
          targetId={discussionData.id}
          circleId={getId(discussionData.circleId)}
          onClose={() => setReportingDiscussion(false)}
        />
      )}
    </div>
  );
}
