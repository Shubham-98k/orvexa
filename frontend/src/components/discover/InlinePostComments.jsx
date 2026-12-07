import { useState, useRef, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { ChevronDown, CornerDownRight, Send, ArrowRight, MessageSquare } from 'lucide-react';
import Avatar from '../common/Avatar';
import { apiPost } from '../../api/client';
import { useAuth } from '../../hooks/useAuth';

function formatCommentTime(dateInput) {
  if (!dateInput) return 'now';
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(dateInput).getTime()) / 1000));
  if (Number.isNaN(diffSec) || diffSec < 60) return 'now';
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d`;
  const weeks = Math.floor(days / 7);
  if (weeks < 5) return `${weeks}w`;
  const months = Math.floor(days / 30);
  return `${months}mo`;
}

function LinkedInCommentNode({
  reply,
  allReplies,
  postAuthorId,
  convertedToDiscussionId,
  depth = 0,
  parentAuthorName = '',
  replyingToId,
  setReplyingToId,
  onSubmitReply,
  submitting,
  currentUser,
}) {
  const [inlineBody, setInlineBody] = useState('');
  const isReplyingThis = replyingToId === reply._id;

  const childReplies = allReplies.filter((candidate) => {
    const parentId = candidate.parentReplyId?._id || candidate.parentReplyId;
    return parentId?.toString() === reply._id.toString();
  });

  const isPostAuthor =
    Boolean(postAuthorId) &&
    String(reply.authorId?._id || reply.authorId) === String(postAuthorId?._id || postAuthorId);

  return (
    <div className={depth > 0 ? 'mt-3' : 'pt-3'}>
      <div className="flex gap-2.5">
        {/* Left Avatar + Thread connector line */}
        <div className="flex flex-col items-center shrink-0">
          <Avatar
            src={reply.authorAvatar}
            initials={reply.authorInitials || reply.authorName?.slice(0, 2).toUpperCase() || 'OP'}
            color={reply.authorColor || 'blue'}
            size={depth > 0 ? 'w-7 h-7 text-[10px]' : 'w-8 h-8 text-[11px]'}
          />
          {childReplies.length > 0 && (
            <div
              className="w-[1.5px] flex-1 mt-1.5 rounded-full"
              style={{ backgroundColor: 'var(--border-strong)' }}
            />
          )}
        </div>

        {/* Right Comment Content */}
        <div className="flex-1 min-w-0">
          <div
            className="rounded-2xl rounded-tl-sm px-3.5 py-2.5"
            style={{ backgroundColor: 'var(--surface-2)' }}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="text-[13px] font-bold truncate" style={{ color: 'var(--ink)' }}>
                    {reply.authorName || 'Orvexa Member'}
                  </span>
                  {isPostAuthor && (
                    <span
                      className="text-[10px] font-bold px-1.5 py-0.5 rounded"
                      style={{ backgroundColor: 'var(--muted)', color: '#ffffff' }}
                    >
                      Author
                    </span>
                  )}
                </div>
                {reply.authorHeadline && (
                  <div className="text-[11px] truncate" style={{ color: 'var(--muted)' }}>
                    {reply.authorHeadline}
                  </div>
                )}
              </div>

              <span className="text-[11px] shrink-0" style={{ color: 'var(--muted)' }}>
                {formatCommentTime(reply.createdAt)}
              </span>
            </div>

            <p className="mt-1.5 text-[13.5px] leading-relaxed whitespace-pre-line" style={{ color: 'var(--ink-2)' }}>
              {depth > 0 && parentAuthorName && (
                <span className="font-semibold mr-1" style={{ color: 'var(--accent-ink)' }}>
                  @{parentAuthorName}
                </span>
              )}
              {reply.body}
            </p>
          </div>

          {/* Inline Reply trigger */}
          {!convertedToDiscussionId && (
            <div className="flex items-center gap-3 px-2 pt-1 text-[11.5px] font-semibold" style={{ color: 'var(--muted)' }}>
              <button
                type="button"
                onClick={() => {
                  setReplyingToId(isReplyingThis ? null : reply._id);
                  setInlineBody('');
                }}
                className="hover:underline flex items-center gap-1 cursor-pointer"
                style={{ color: isReplyingThis ? 'var(--accent-ink)' : 'var(--muted)' }}
              >
                <CornerDownRight className="w-3 h-3" />
                <span>Reply</span>
              </button>
              {childReplies.length > 0 && (
                <span>
                  {childReplies.length} {childReplies.length === 1 ? 'reply' : 'replies'}
                </span>
              )}
            </div>
          )}

          {/* Nested reply composer */}
          {isReplyingThis && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!inlineBody.trim()) return;
                const ok = await onSubmitReply(inlineBody, reply._id);
                if (ok) {
                  setInlineBody('');
                  setReplyingToId(null);
                }
              }}
              className="mt-2 flex items-center gap-2"
            >
              <Avatar
                src={currentUser?.avatar}
                initials={currentUser?.initials || 'OP'}
                color={currentUser?.avatarColor || 'purple'}
                size="w-7 h-7 text-[10px]"
              />
              <input
                type="text"
                autoFocus
                value={inlineBody}
                onChange={(e) => setInlineBody(e.target.value)}
                placeholder={`Reply to ${reply.authorName || 'comment'}...`}
                className="flex-1 min-w-0 rounded-lg border px-3.5 py-1.5 text-[13px] focus:outline-none"
                style={{
                  backgroundColor: 'var(--surface)',
                  borderColor: 'var(--border-strong)',
                  color: 'var(--ink)',
                }}
              />
              <button
                type="submit"
                disabled={submitting || !inlineBody.trim()}
                className="px-3 py-1.5 rounded-lg text-[12px] font-bold text-white disabled:opacity-50 cursor-pointer shrink-0"
                style={{ backgroundColor: 'var(--accent)' }}
              >
                {submitting ? '...' : 'Reply'}
              </button>
            </form>
          )}

          {/* Nested child replies */}
          {childReplies.length > 0 && (
            <div className="mt-1">
              {childReplies.map((child) => (
                <LinkedInCommentNode
                  key={child._id}
                  reply={child}
                  allReplies={allReplies}
                  postAuthorId={postAuthorId}
                  convertedToDiscussionId={convertedToDiscussionId}
                  depth={depth + 1}
                  parentAuthorName={reply.authorName}
                  replyingToId={replyingToId}
                  setReplyingToId={setReplyingToId}
                  onSubmitReply={onSubmitReply}
                  submitting={submitting}
                  currentUser={currentUser}
                />
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default function InlinePostComments({
  post,
  replies = [],
  loading = false,
  autoFocusTrigger = 0,
  onReplyAdded,
}) {
  const { user } = useAuth();
  const [commentText, setCommentText] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [replyingToId, setReplyingToId] = useState(null);
  const [sortOrder, setSortOrder] = useState('relevant'); // 'relevant' | 'newest'
  const [showAllComments, setShowAllComments] = useState(false);
  const [error, setError] = useState('');
  const composerInputRef = useRef(null);

  useEffect(() => {
    if (autoFocusTrigger > 0) {
      const t = setTimeout(() => {
        composerInputRef.current?.focus({ preventScroll: true });
      }, 120);
      return () => clearTimeout(t);
    }
    return undefined;
  }, [autoFocusTrigger]);

  const handleSubmit = async (bodyText, parentId = null) => {
    const trimmed = bodyText.trim();
    if (!trimmed) return false;
    setError('');

    try {
      setSubmitting(true);
      const res = await apiPost(`/posts/${post._id}/replies`, {
        body: trimmed,
        parentReplyId: parentId,
      });
      if (res?.reply) {
        onReplyAdded?.(res.reply, res.replyCount);
      }
      return true;
    } catch (err) {
      setError(err.message || 'Sign in to add a comment.');
      return false;
    } finally {
      setSubmitting(false);
    }
  };

  const topLevel = replies.filter((r) => !r.parentReplyId);
  const sortedTopLevel =
    sortOrder === 'newest'
      ? [...topLevel].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
      : topLevel;

  const visibleTopLevel = showAllComments ? sortedTopLevel : sortedTopLevel.slice(0, 2);
  const hiddenCount = Math.max(0, sortedTopLevel.length - visibleTopLevel.length);

  return (
    <div
      className="mt-4 pt-4 border-t space-y-3"
      style={{ borderColor: 'var(--border)' }}
      onClick={(e) => e.stopPropagation()}
    >
      {/* Converted to Discussion Banner */}
      {post.convertedToDiscussionId ? (
        <div
          className="rounded-xl p-3 flex items-center justify-between gap-3 border"
          style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)' }}
        >
          <div className="flex items-center gap-2 min-w-0">
            <MessageSquare className="w-4 h-4 shrink-0" style={{ color: 'var(--accent)' }} />
            <span className="text-[12.5px] font-semibold truncate" style={{ color: 'var(--ink)' }}>
              Moved to a Discussion
            </span>
          </div>
          <Link
            to={`/discussions/${post.convertedToDiscussionId}`}
            className="inline-flex items-center gap-1 px-3 py-1 rounded-lg text-[12px] font-bold text-white shrink-0"
            style={{ backgroundColor: 'var(--accent)' }}
          >
            <span>Join Discussion</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      ) : (
        /* LinkedIn-style Rounded Pill Comment Composer */
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const ok = await handleSubmit(commentText, null);
            if (ok) setCommentText('');
          }}
          className="flex items-center gap-2.5"
        >
          <Avatar
            src={user?.avatar}
            initials={user?.initials || 'OP'}
            color={user?.avatarColor || 'purple'}
            size="w-8 h-8 text-[11px]"
          />
          <div
            className="flex-1 flex items-center gap-2 rounded-lg border px-4 py-2 transition-colors"
            style={{
              backgroundColor: 'var(--surface)',
              borderColor: 'var(--border-strong)',
            }}
          >
            <input
              ref={composerInputRef}
              type="text"
              value={commentText}
              onChange={(e) => setCommentText(e.target.value)}
              placeholder={user ? 'Add a comment...' : 'Sign in to add a comment...'}
              className="flex-1 min-w-0 bg-transparent text-[13.5px] focus:outline-none"
              style={{ color: 'var(--ink)' }}
            />
            {commentText.trim() && (
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-1 px-3 py-1 rounded-lg text-[12px] font-bold text-white cursor-pointer disabled:opacity-50"
                style={{ backgroundColor: 'var(--accent)' }}
              >
                <Send className="w-3 h-3" />
                <span>{submitting ? 'Posting' : 'Post'}</span>
              </button>
            )}
          </div>
        </form>
      )}

      {error && (
        <p className="text-[12px] font-medium text-red-600 px-1">{error}</p>
      )}

      {/* Sort Row */}
      {!loading && sortedTopLevel.length > 0 && (
        <div className="flex items-center justify-between pt-1">
          <button
            type="button"
            onClick={() => setSortOrder((s) => (s === 'relevant' ? 'newest' : 'relevant'))}
            className="inline-flex items-center gap-1 text-[12.5px] font-semibold cursor-pointer"
            style={{ color: 'var(--muted)' }}
          >
            <span>{sortOrder === 'relevant' ? 'Most relevant' : 'Newest first'}</span>
            <ChevronDown className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Loading Skeleton for Comments */}
      {loading ? (
        <div className="space-y-3 pt-1" aria-label="Loading comments">
          {[0, 1].map((idx) => (
            <div key={idx} className="flex gap-2.5">
              <div className="w-8 h-8 rounded-full lantern-skeleton shrink-0" />
              <div className="flex-1 space-y-1.5 rounded-2xl p-3" style={{ backgroundColor: 'var(--surface-2)' }}>
                <div className="h-3 w-28 rounded lantern-skeleton" />
                <div className="h-3 w-full rounded lantern-skeleton" />
                <div className="h-3 w-2/3 rounded lantern-skeleton" />
              </div>
            </div>
          ))}
        </div>
      ) : sortedTopLevel.length === 0 ? (
        <p className="text-[12.5px] py-2 text-center" style={{ color: 'var(--muted)' }}>
          No comments yet. Be the first to share your thoughts!
        </p>
      ) : (
        <div>
          {visibleTopLevel.map((reply) => (
            <LinkedInCommentNode
              key={reply._id}
              reply={reply}
              allReplies={replies}
              postAuthorId={post.authorId}
              convertedToDiscussionId={post.convertedToDiscussionId}
              depth={0}
              replyingToId={replyingToId}
              setReplyingToId={setReplyingToId}
              onSubmitReply={handleSubmit}
              submitting={submitting}
              currentUser={user}
            />
          ))}

          {hiddenCount > 0 && (
            <button
              type="button"
              onClick={() => setShowAllComments(true)}
              className="mt-3 text-[13px] font-semibold hover:underline cursor-pointer flex items-center gap-1.5"
              style={{ color: 'var(--ink-2)' }}
            >
              <span>See {hiddenCount} more {hiddenCount === 1 ? 'comment' : 'comments'}</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}
