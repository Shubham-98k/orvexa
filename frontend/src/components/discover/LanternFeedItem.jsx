import MediaBody from '../common/MediaBody';
import MediaImage from '../common/MediaImage';
import { useState, useRef, useEffect, useLayoutEffect, useContext } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  Send,
  Heart,
  MessageCircle,
  Bookmark,
  Flag,
  MoreVertical,
  Copy,
  ExternalLink,
  Edit3,
  Trash2,
  Pin,
  PinOff,
  CircleMinus,
  GitBranch,
  Sparkles,
  X,
} from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import Avatar from '../common/Avatar';
import ReportModal from '../common/ReportModal';
import InlinePostComments from './InlinePostComments';
import { apiGet, apiPost } from '../../api/client';
import FeedLayoutContext from '../../context/FeedLayoutContext';

function formatRelativeShort(dateInput) {
  if (!dateInput) return 'recently';
  const now = Date.now();
  const then = new Date(dateInput).getTime();
  if (Number.isNaN(then)) return 'recently';
  const diffSec = Math.max(0, Math.floor((now - then) / 1000));
  if (diffSec < 60) return 'now';
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d`;
  const weeks = Math.floor(days / 7);
  if (weeks < 5) return `${weeks}w`;
  const months = Math.floor(days / 30);
  if (months < 12) return `${months}mo`;
  const years = Math.floor(days / 365);
  return `${years}y`;
}

function formatRelativeAgo(dateInput) {
  const short = formatRelativeShort(dateInput);
  if (short === 'now' || short === 'recently') return short;
  return `${short} ago`;
}

function formatNumber(num) {
  const n = Number(num) || 0;
  return n.toLocaleString();
}

const TYPE_BADGE_STYLES = {
  post: { label: 'Post' },
  discussion: { label: 'Discussion' },
  knowledge: { label: 'Knowledge' },
};

function InteractionErrors({ state, onLike, onSave }) {
  return ['like', 'save'].map((action) => state?.[action]?.error ? (
    <div key={action} role="alert" className="flex items-center gap-2 text-xs text-red-600"
      onClick={(event) => event.stopPropagation()}>
      <span>{state[action].error}</span>
      <button type="button" disabled={state[action].pending}
        onClick={action === 'like' ? onLike : onSave} className="underline font-semibold">
        Retry
      </button>
    </div>
  ) : null);
}

// Instagram-style Modal Component for Posts in Grid Layout
export function PostModal({
  post,
  isOpen,
  onClose,
  onLike,
  onSave,
  interactionState,
  isOwner,
  onStartEdit,
  openAtComments = false,
  onReplyAdded,
}) {
  const [expandedBody, setExpandedBody] = useState(false);
  const [loadedImageUrl, setLoadedImageUrl] = useState('');
  const [errorImageUrl, setErrorImageUrl] = useState('');
  const [replies, setReplies] = useState(null);
  const [loadingReplies, setLoadingReplies] = useState(false);
  const commentsContainerRef = useRef(null);

  const likes = post.likeCount || 0;
  const liked = Boolean(post.hasLiked || post.isLiked);
  const saved = Boolean(post.isSaved || post.saved);
  const commentCount = replies?.length ?? post.commentCount ?? post.commentsCount ?? 0;

  useEffect(() => {
    if (!isOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    let active = true;
    setLoadingReplies(true);
    apiGet(`/posts/${post.id}`)
      .then(res => { if (active) setReplies(res?.replies || []); })
      .catch(() => { if (active) setReplies([]); })
      .finally(() => { if (active) setLoadingReplies(false); });
    return () => {
      active = false;
      document.body.style.overflow = previousOverflow;
    };
  }, [isOpen, post.id]);

  const scrollToComments = () => {
    commentsContainerRef.current?.scrollIntoView({ block: 'start', behavior: 'instant' });
  };

  const repliesReady = replies !== null;
  useLayoutEffect(() => {
    if (isOpen && openAtComments) scrollToComments();
  }, [isOpen, openAtComments, repliesReady]);

  const handleLike = () => onLike?.();
  const handleSave = () => onSave?.();

  const handleShareClick = (e) => {
    e.stopPropagation();
    if (navigator.clipboard) {
      const sharePath = `/app?postId=${post.id}`;
      navigator.clipboard.writeText(`${window.location.origin}${sharePath}`).catch(() => {});
    }
  };

  const hasLongBody = typeof post.body === 'string' && post.body.trim().length > 110;
  const profileHref = post.authorUsername ? `/profile/${post.authorUsername}` : null;
  const typeBadge = TYPE_BADGE_STYLES[post.targetType || 'post'] || TYPE_BADGE_STYLES.post;
  const relativeAgo = formatRelativeAgo(post.createdAt);
  const imgLoaded = Boolean(post.imageUrl) && loadedImageUrl === post.imageUrl;
  const imgError = Boolean(post.imageUrl) && errorImageUrl === post.imageUrl;

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label="Post">
      {/* Backdrop */}
      <div
        className="absolute inset-0"
        style={{ backgroundColor: 'rgba(0, 0, 0, 0.8)', backdropFilter: 'blur(4px)' }}
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Modal Content - Instagram Style */}
      <div className="relative flex flex-col md:flex-row h-[min(90vh,760px)] w-full max-w-6xl overflow-hidden rounded-xl" style={{ backgroundColor: 'var(--surface)' }}>
        {/* Left Side - Post Media */}
        {post.imageUrl && !imgError && (
          <div className="relative w-full md:flex-[0_0_58%] h-[38vh] md:h-full shrink-0 overflow-hidden" style={{ backgroundColor: 'var(--surface-2)' }}>
            {!imgLoaded && <div className="absolute inset-0 lantern-skeleton" />}
            <MediaImage
              src={post.imageUrl}
              alt=""
              aria-hidden="true"
              loading="lazy"
              className={`absolute inset-0 w-full h-full object-cover blur-2xl scale-110 transition-opacity duration-300 ${imgLoaded ? 'opacity-70' : 'opacity-0'}`}
            />
            <MediaImage
              src={post.imageUrl}
              alt={post.title || post.authorName}
              loading="lazy"
              onLoad={() => setLoadedImageUrl(post.imageUrl)}
              onError={() => setErrorImageUrl(post.imageUrl)}
              className={`relative z-[1] w-full h-full object-contain transition-opacity duration-300 ${imgLoaded ? 'opacity-100' : 'opacity-0'}`}
            />
            {post.badgeLabel && (
              <span className="absolute right-3 bottom-3 z-10 px-2 py-1 rounded text-[11px] font-semibold" style={{ backgroundColor: 'rgba(0,0,0,0.7)', color: '#fff' }}>
                {post.badgeLabel}
              </span>
            )}
          </div>
        )}

        {/* Right Side - Post Details and Comments */}
        <div className="flex-1 min-w-0 min-h-0 overflow-y-auto overscroll-contain flex flex-col md:flex-[0_0_42%]">
          {/* Header */}
          <div className="flex items-center justify-between p-4 border-b sticky top-0 z-10" style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border)' }}>
            <div className="flex items-center gap-3 min-w-0">
              {profileHref ? (
                <Link to={profileHref} className="shrink-0" onClick={(e) => e.stopPropagation()}>
                  <Avatar
                    src={post.authorAvatar}
                    initials={post.authorInitials}
                    color={post.authorColor}
                    size="w-8 h-8 text-[11px]"
                  />
                </Link>
              ) : (
                <Avatar
                  src={post.authorAvatar}
                  initials={post.authorInitials}
                  color={post.authorColor}
                  size="w-8 h-8 text-[11px]"
                />
              )}
              <div className="min-w-0">
                {profileHref ? (
                  <Link to={profileHref} className="text-[15px] font-bold truncate block hover:underline" style={{ color: 'var(--ink)' }} onClick={(e) => e.stopPropagation()}>
                    {post.authorName || 'Orvexa Member'}
                  </Link>
                ) : (
                  <span className="text-[15px] font-bold truncate block" style={{ color: 'var(--ink)' }}>
                    {post.authorName || 'Orvexa Member'}
                  </span>
                )}
                <span className="text-[12px] truncate block" style={{ color: 'var(--muted)' }}>
                  {relativeAgo}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {typeBadge.label.toLowerCase() !== "post" && <span
                className={`lantern-type-badge lantern-type-badge--${typeBadge.label.toLowerCase()}`}
              >
                {typeBadge.label}
              </span>}
              {isOwner && onStartEdit && (
                <button type="button" onClick={onStartEdit} aria-label="Edit post" className="w-9 h-9 rounded-full flex items-center justify-center">
                  <Edit3 className="w-5 h-5" />
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="w-9 h-9 rounded-full flex items-center justify-center cursor-pointer transition-colors"
                style={{ color: 'var(--ink-2)' }}
                aria-label="Close"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Post Content */}
          <div className="flex-1 p-4 space-y-4 bg-[var(--bg)]">
            <div className="rounded-2xl p-4 space-y-4 bg-[var(--surface)] border border-[var(--border)]">
              {/* Title */}
              {post.title && (
                <h2 className="text-xl font-bold leading-tight" style={{ color: 'var(--ink)' }}>
                  {post.title}
                </h2>
              )}

              {/* Body */}
              {post.body && (
                <p className={`leading-relaxed whitespace-pre-line ${expandedBody ? '' : 'line-clamp-3'}`} style={{ color: 'var(--ink-2)', fontSize: '15px' }}>
                  <MediaBody text={post.body} cover={post.imageUrl} />
                </p>
              )}

              {hasLongBody && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setExpandedBody((prev) => !prev);
                  }}
                  className="flex w-fit text-sm font-semibold cursor-pointer items-center gap-1"
                  style={{ color: 'var(--accent)' }}
                >
                  {expandedBody ? 'Show less' : 'Show more'}
                </button>
              )}

              {/* Circle Badge */}
              {post.circleName && (
                <Link
                  to={`/circles/${encodeURIComponent(post.circleId || post.circleSlug)}`}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-semibold cursor-pointer"
                  style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-ink)' }}
                  onClick={(e) => e.stopPropagation()}
                >
                  <span>{post.circleName}</span>
                </Link>
              )}

              {/* Action Bar */}
              <div className="flex items-center gap-1 pt-2 border-t" style={{ borderColor: 'var(--border)' }}>
                <button
                  type="button"
                  onClick={handleShareClick}
                  className="flex-1 flex items-center justify-center gap-2 py-2.5 rounded-lg cursor-pointer transition-colors"
                  style={{ color: 'var(--ink-2)' }}
                  aria-label="Share"
                >
                  <Send className="w-5.5 h-5.5" strokeWidth={1.7} />
                  <span className="text-sm font-medium">Share</span>
                </button>

                <button
                  type="button"
                  onClick={handleLike}
                  disabled={interactionState?.like?.pending}
                  className={`flex-1 flex items-center justify-center gap-2 py-2.5 rounded-lg cursor-pointer transition-colors ${liked ? 'is-on' : ''}`}
                  style={{ color: liked ? 'var(--accent)' : 'var(--ink-2)' }}
                  aria-label={`${likes} likes`}
                >
                  <Heart
                    className="w-5.5 h-5.5"
                    strokeWidth={1.7}
                    fill={liked ? 'currentColor' : 'none'}
                  />
                  <span className="text-sm font-medium tabular-nums">{formatNumber(likes)}</span>
                </button>

                <button
                  type="button"
                  onClick={scrollToComments}
                  className="flex-1 flex items-center justify-center gap-2 py-2.5 rounded-lg cursor-pointer transition-colors"
                  style={{ color: 'var(--ink-2)' }}
                  aria-label={`${commentCount} comments`}
                >
                  <MessageCircle
                    className="w-5.5 h-5.5"
                    strokeWidth={1.7}
                    fill="none"
                  />
                  <span className="text-sm font-medium tabular-nums">{formatNumber(commentCount)}</span>
                </button>

                <button
                  type="button"
                  onClick={handleSave}
                  disabled={interactionState?.save?.pending}
                  className={`flex-1 flex items-center justify-center gap-2 py-2.5 rounded-lg cursor-pointer transition-colors ${saved ? 'is-on' : ''}`}
                  style={{ color: saved ? 'var(--accent)' : 'var(--ink-2)' }}
                  aria-label={saved ? 'Saved to library' : 'Save to library'}
                >
                  <Bookmark
                    className="w-5.5 h-5.5"
                    strokeWidth={1.7}
                    fill={saved ? 'currentColor' : 'none'}
                  />
                  <span className="text-sm font-medium">{saved ? 'Saved' : 'Save'}</span>
                </button>
              </div>
              <InteractionErrors state={interactionState} onLike={onLike} onSave={onSave} />

            </div>
            {/* Comments Section */}
            <div ref={commentsContainerRef} className="scroll-mt-20">
              <InlinePostComments
                post={post}
                replies={replies || []}
                loading={loadingReplies}
                autoFocusTrigger={openAtComments ? 1 : 0}
                onReplyAdded={(reply, count) => {
                  setReplies(prev => [...(prev || []), reply]);
                  onReplyAdded?.(reply, count ?? commentCount + 1);
                }}
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function LanternFeedItem({
  itemId,
  targetType = 'post',
  circleId = null,
  authorName = 'Orvexa Member',
  authorInitials = 'OP',
  authorColor = 'purple',
  authorAvatar = '',
  authorUsername = '',
  createdAt,
  imageUrl = '',
  badgeLabel = '',
  title = '',
  body = '',
  metaSubtitle = '',
  voteControls,
  likeCount = 0,
  isLiked = false,
  commentCount = 0,
  showComment = true,
  commentsOpen = false,
  isSaved = false,
  isOwner = false,
  circleActions,
  isConverted = false,
  convertedToDiscussionId = null,
  onOpenDetail,
  onLike,
  onComment,
  onSave,
  interactionState,
  onShare,
  onStartEdit,
  onStartDelete,
  onStartConvert,
  inlinePanel = null,
  inlineComments = null,
  onReplyAdded,
  authorId = null,
  cardRef,
  onPostOpen,
  layout,
}) {
  const { feedLayout } = useContext(FeedLayoutContext);
  const navigate = useNavigate();
  const { user } = useAuth();
  const [creatingKnowledge, setCreatingKnowledge] = useState(false);
  const [knowledgeError, setKnowledgeError] = useState('');
  const createKnowledge = async () => {
    if (!user) {
      navigate('/login');
      return;
    }
    const collection = targetType === 'knowledge' ? 'knowledge' : `${targetType}s`;
    setCreatingKnowledge(true);
    setKnowledgeError('');
    try {
      const { draft } = await apiPost(`/${collection}/${itemId}/knowledge-drafts`, {});
      navigate(`/knowledge/studio/${draft.id}`);
    } catch (error) {
      setKnowledgeError(error.message || 'Could not start a Knowledge draft.');
    } finally {
      setCreatingKnowledge(false);
    }
  };

  const [expandedBody, setExpandedBody] = useState(false);
  const [isBodyTruncated, setIsBodyTruncated] = useState(false);
  const [loadedImageUrl, setLoadedImageUrl] = useState('');
  const [errorImageUrl, setErrorImageUrl] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const location = useLocation();
  const overlay = location.state?.postOverlay;
  const modalSection = overlay && overlay.id === itemId ? overlay.section : null;
  function openPost(section) {
    if (targetType === 'post') onPostOpen?.();
    navigate(location.pathname + location.search + location.hash, {
      state: { ...location.state, postOverlay: { id: itemId, section, sourceKey: location.key } },
    });
  }
  const showModal = modalSection !== null;
  const menuRef = useRef(null);
  const bodyRef = useRef(null);

  const imgLoaded = Boolean(imageUrl) && loadedImageUrl === imageUrl;
  const imgError = Boolean(imageUrl) && errorImageUrl === imageUrl;

  useEffect(() => {
    const handleOutside = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) {
        setMenuOpen(false);
      }
    };
    if (menuOpen) {
      document.addEventListener('mousedown', handleOutside);
    }
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [menuOpen]);

  const relativeShort = formatRelativeShort(createdAt);
  const relativeAgo = metaSubtitle || formatRelativeAgo(createdAt);

  const handleShareClick = (e) => {
    e.stopPropagation();
    if (onShare) {
      onShare();
    } else if (navigator.clipboard) {
      const sharePath =
        targetType === 'knowledge'
          ? `/knowledge/${itemId}`
          : targetType === 'discussion'
          ? `/discussions/${itemId}`
          : `/app?postId=${itemId}`;
      navigator.clipboard.writeText(`${window.location.origin}${sharePath}`).catch(() => {});
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    }
  };

  const hasLongBody = typeof body === 'string' && body.trim().length > 110;
  const profileHref = authorUsername ? `/profile/${authorUsername}` : null;
  const typeBadge = TYPE_BADGE_STYLES[targetType] || TYPE_BADGE_STYLES.post;
  const isGridLayout = (layout || feedLayout) === 'grid';
  const isGridCard = isGridLayout;
  const isGridPost = targetType === 'post' && isGridCard;
  const hasCardImage = Boolean(imageUrl) && !imgError;
  const isTextOnlyGridCard = isGridCard && !hasCardImage;
  const isEditorialCentered = isTextOnlyGridCard && (!body || !isBodyTruncated);

  const openDetail = () => {
    if (targetType === 'post') onPostOpen?.();
    onOpenDetail?.();
  };

  useEffect(() => {
    if (!isGridCard || !body || !bodyRef.current) return undefined;
    const element = bodyRef.current;
    const measureOverflow = () => {
      const truncated = element.scrollHeight > element.clientHeight + 1;
      setIsBodyTruncated((current) => (current === truncated ? current : truncated));
    };
    const frame = window.requestAnimationFrame(measureOverflow);
    const observer =
      typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measureOverflow);
    observer?.observe(element);
    window.addEventListener('resize', measureOverflow);
    return () => {
      window.cancelAnimationFrame(frame);
      observer?.disconnect();
      window.removeEventListener('resize', measureOverflow);
    };
  }, [body, hasCardImage, isGridCard]);

  // In grid layout, posts open modal; discussions/knowledge navigate to their pages
  const handleCardClick = (e) => {
    // Don't trigger if clicking interactive elements
    if (
      e.target.closest('button') ||
      e.target.closest('a') ||
      e.target.closest('[role="button"]') ||
      e.target.closest('.lantern-post-kebab') ||
      e.target.closest('.lantern-action') ||
      e.target.closest('.lantern-show-more') ||
      e.target.closest('.lantern-post-title button')
    ) {
      return;
    }

    if (targetType === 'post' && isGridLayout) {
      openPost('post');
    } else {
      openDetail();
    }
  };
  const handleImageClick = (e) => {
    if (targetType === 'post') {
      e.stopPropagation();
      if (isGridLayout) {
        openPost('post');
      } else {
        openDetail();
      }
    }
  };

  const handleShowMoreClick = (e) => {
    e.stopPropagation();
    if (targetType === 'post' && isGridLayout) {
      openPost('post');
    } else if (targetType === 'discussion') {
      navigate(`/discussions/${itemId}`);
    } else if (targetType === 'knowledge') {
      navigate(`/knowledge/${itemId}`);
    } else {
      if (!expandedBody) onPostOpen?.();
      setExpandedBody((prev) => !prev);
    }
  };

  const handleCommentClick = (e) => {
    e.stopPropagation();
    if (targetType === 'post') {
      openPost('comments');
    } else {
      if (targetType === 'post' && !commentsOpen) onPostOpen?.();
      (onComment || onOpenDetail)?.();
    }
  };

  return (
    <>
      <article
        ref={cardRef}
        data-feed-item={itemId}
        className={`lantern-post ${isGridCard ? 'is-grid-card group' : ''} ${
          isTextOnlyGridCard ? 'is-text-only-card' : ''
        } ${isEditorialCentered ? 'is-editorial-centered' : ''}`}
        onClick={handleCardClick}
      >
        {knowledgeError && <p role="alert" className="mb-2 text-sm text-red-600 dark:text-red-400">{knowledgeError}</p>}
        {/* Author Header + Sub-row (Type Tag + Time) + Kebab */}
        <div className="lantern-post-head">
          {profileHref ? (
            <Link to={profileHref} className="shrink-0" onClick={(e) => e.stopPropagation()}>
              <Avatar
                src={authorAvatar}
                initials={authorInitials}
                color={authorColor}
                size="w-9 h-9 text-[12px]"
              />
            </Link>
          ) : (
            <Avatar
              src={authorAvatar}
              initials={authorInitials}
              color={authorColor}
              size="w-9 h-9 text-[12px]"
            />
          )}

          <div className="min-w-0 flex-1 flex flex-col">
            {profileHref ? (
              <Link
                to={profileHref}
                className="lantern-post-author hover:underline"
                onClick={(e) => e.stopPropagation()}
              >
                {authorName}
              </Link>
            ) : (
              <span className="lantern-post-author">{authorName}</span>
            )}

            <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
              <span
                className={`lantern-type-badge lantern-type-badge--${typeBadge.label.toLowerCase()}`}
              >
                {typeBadge.label}
              </span>
              <span className="lantern-post-dot">·</span>
              <span className="lantern-post-time">{relativeShort}</span>
            </div>
          </div>

          {/* Right side: Kebab */}
          <div className="ml-auto flex items-center shrink-0">
            <div className="relative" ref={menuRef}>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setMenuOpen((prev) => !prev);
                }}
                className="lantern-post-kebab cursor-pointer"
                aria-label="More options"
              >
                <MoreVertical className="w-[19px] h-[19px]" />
              </button>

              {menuOpen && (
                <div
                  className="absolute right-0 top-full mt-1 w-52 rounded-xl border p-1.5 z-30"
                  style={{
                    backgroundColor: 'var(--surface)',
                    borderColor: 'var(--border)',
                    boxShadow: 'var(--shadow-md)',
                  }}
                >
                  {onOpenDetail && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setMenuOpen(false);
                        onOpenDetail();
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-[13px] font-medium hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer"
                      style={{ color: 'var(--ink)' }}
                    >
                      <ExternalLink className="w-4 h-4" />
                      <span>{targetType === 'post' ? 'Toggle comments' : 'Open'}</span>
                    </button>
                  )}

                  {isOwner && onStartEdit && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setMenuOpen(false);
                        onStartEdit();
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-[13px] font-medium hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer"
                      style={{ color: 'var(--ink)' }}
                    >
                      <Edit3 className="w-4 h-4" />
                      <span>Edit post</span>
                    </button>
                  )}

                  {isOwner && !isConverted && onStartConvert && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setMenuOpen(false);
                        onStartConvert();
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-[13px] font-medium hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer"
                      style={{ color: 'var(--ink)' }}
                    >
                      <GitBranch className="w-4 h-4" style={{ color: 'var(--accent)' }} />
                      <span>Convert to Discussion</span>
                    </button>
                  )}

                  {['post', 'discussion', 'knowledge'].includes(targetType) && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setMenuOpen(false);
                        createKnowledge();
                      }}
                      disabled={creatingKnowledge}
                      className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-[13px] font-medium hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer"
                      style={{ color: 'var(--ink)' }}
                    >
                      <Sparkles className="w-4 h-4" style={{ color: 'var(--accent)' }} />
                      <span>{creatingKnowledge ? 'Creating draft…' : 'Create Knowledge from this'}</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={(e) => {
                      setMenuOpen(false);
                      handleShareClick(e);
                    }}
                    className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-[13px] font-medium hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer"
                    style={{ color: 'var(--ink)' }}
                  >
                    <Copy className="w-4 h-4" />
                    <span>Copy link</span>
                  </button>

                  {isOwner && onStartDelete && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setMenuOpen(false);
                        onStartDelete();
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-[13px] font-medium text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                      <span>Delete post</span>
                    </button>
                  )}

                  {circleActions?.onFeature && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setMenuOpen(false);
                        circleActions.onFeature();
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-[13px] font-medium hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer"
                    >
                      {circleActions.featured ? <PinOff size={16} /> : <Pin size={16} />}
                      {circleActions.featured ? 'Unfeature in Circle' : 'Feature in Circle'}
                    </button>
                  )}

                  {!circleActions?.ownContent && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setMenuOpen(false);
                        setReportOpen(true);
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-[13px] font-medium text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer"
                    >
                      <Flag className="w-4 h-4" />
                      <span>Report</span>
                    </button>
                  )}

                  {circleActions?.onRemove && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setMenuOpen(false);
                        circleActions.onRemove();
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-[13px] font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer"
                    >
                      <CircleMinus size={16} />
                      Remove from Circle
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* 16:9 Media with Buffering Skeleton */}
        {imageUrl && !imgError && (
          <div className="lantern-media" onClick={handleImageClick}>
            {!imgLoaded && <div className="lantern-media-fill lantern-skeleton" />}
            <MediaImage
              src={imageUrl}
              alt={title || authorName}
              loading="lazy"
              onLoad={() => setLoadedImageUrl(imageUrl)}
              onError={() => setErrorImageUrl(imageUrl)}
              className={`lantern-media-fill transition-opacity duration-300 ${
                imgLoaded ? 'opacity-100' : 'opacity-0'
              }`}
            />
            {badgeLabel && <span className="lantern-duration">{badgeLabel}</span>}
          </div>
        )}

        {/* Inline Edit / Delete / Convert Panel (replaces PostModal) */}
        {inlinePanel}

        <div className={`lantern-post-content ${isEditorialCentered ? 'is-centered' : ''}`}>
          {/* Title */}
          {title && (
            <h2 className="lantern-post-title">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  if (targetType === 'post') {
                    if (isGridLayout) {
                      openPost('post');
                    } else {
                      if (!expandedBody) onPostOpen?.();
                      setExpandedBody(true);
                    }
                  } else {
                    onOpenDetail?.();
                  }
                }}
                className={`cursor-pointer ${
                  isGridCard ? 'transition-colors group-hover:text-blue-600 dark:group-hover:text-blue-400' : ''
                }`}
                aria-expanded={targetType === 'post' ? (isGridPost ? showModal : expandedBody) : undefined}
              >
                {title}
              </button>
            </h2>
          )}

          {/* Meta line */}
          {!isTextOnlyGridCard && <p className="lantern-post-meta">{relativeAgo}</p>}

          {/* Grid posts clamp by media type; single-column cards retain their expandable body. */}
          {body && (
            <p
              ref={isGridCard ? bodyRef : null}
              className={`lantern-post-body ${
                isGridCard
                  ? hasCardImage
                    ? 'is-grid-image-clamped'
                    : 'is-grid-text-clamped'
                  : expandedBody
                    ? ''
                    : 'is-clamped'
              }`}
            >
              <MediaBody text={body} cover={imageUrl} />
            </p>
          )}

          {isGridCard && isBodyTruncated && (
            <button
              type="button"
              onClick={handleShowMoreClick}
              className="mt-1.5 flex w-fit self-start text-sm font-medium text-blue-600 hover:underline dark:text-blue-400 cursor-pointer"
              aria-haspopup={isGridPost ? 'dialog' : undefined}
            >
              Read more →
            </button>
          )}

          {!isGridCard && hasLongBody && (
            <button
              type="button"
              onClick={handleShowMoreClick}
              className="mt-1.5 flex w-fit self-start text-sm font-medium text-blue-600 hover:underline dark:text-blue-400 cursor-pointer"
              aria-expanded={expandedBody}
            >
              {expandedBody ? 'Show less' : 'Read more →'}
            </button>
          )}
        </div>

        {/* Action Row */}
        <div className="lantern-actions">
          <div className="lantern-actions-group">
            {voteControls ?? (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onLike?.();
                }}
                className={`lantern-action cursor-pointer ${isLiked ? 'is-on' : ''}`}
                aria-label={`${likeCount} likes`}
              >
                <Heart
                  className="w-[18px] h-[18px]"
                  strokeWidth={1.7}
                  fill={isLiked ? 'currentColor' : 'none'}
                />
                <span>{formatNumber(likeCount)}</span>
              </button>
            )}

            {showComment && (
              <button
                type="button"
                onClick={handleCommentClick}
                className="lantern-action cursor-pointer"
                aria-expanded={targetType === 'post' ? showModal : commentsOpen}
                aria-label={`${commentCount} comments`}
              >
                <MessageCircle
                  className="w-[18px] h-[18px]"
                  strokeWidth={1.7}
                  fill="none"
                />
                <span>{formatNumber(commentCount)}</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleShareClick}
              className={`lantern-action cursor-pointer ${copied ? 'is-on' : ''}`}
              aria-label="Share"
              title={copied ? 'Link copied!' : 'Share'}
            >
              <Send className="w-[18px] h-[18px]" strokeWidth={1.7} />
              {copied && <span className="text-xs">Copied</span>}
            </button>
          </div>

          <div className="lantern-actions-group">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onSave?.();
              }}
              className={`lantern-action cursor-pointer ${isSaved ? 'is-on' : ''}`}
              aria-label="Save to library"
              title={isSaved ? 'Saved to library' : 'Save to library'}
            >
              <Bookmark
                className="w-[18px] h-[18px]"
                strokeWidth={1.7}
                fill={isSaved ? 'currentColor' : 'none'}
              />
            </button>

            {!circleActions && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setReportOpen(true);
                }}
                className="lantern-action cursor-pointer"
                aria-label="Report"
                title="Report"
              >
                <Flag className="w-[18px] h-[18px]" strokeWidth={1.7} />
              </button>
            )}
          </div>
        </div>
        <InteractionErrors state={interactionState} onLike={onLike} onSave={onSave} />

      </article>
      {!isGridLayout && inlineComments}

      {reportOpen && (
        <ReportModal
          targetType={targetType}
          targetId={itemId}
          circleId={circleId}
          onClose={() => setReportOpen(false)}
        />
      )}

      {targetType === 'post' && showModal && (
        <PostModal
          post={{
            id: itemId,
            targetType,
            authorName,
            authorInitials,
            authorColor,
            authorAvatar,
            authorUsername,
            createdAt,
            imageUrl,
            badgeLabel,
            title,
            body,
            circleId,
            circleName: badgeLabel,
            likeCount,
            isLiked,
            commentCount,
            isSaved,
            isOwner,
            convertedToDiscussionId,
            authorId,
          }}
          isOpen={showModal}
          onClose={() => navigate(-1)}
          onLike={onLike}
          onSave={onSave}
          interactionState={interactionState}
          openAtComments={modalSection === 'comments'}
          onReplyAdded={onReplyAdded}
          onShare={handleShareClick}
          onStartEdit={onStartEdit}
          onStartDelete={onStartDelete}
          onStartConvert={onStartConvert}
          isOwner={isOwner}
        />
      )}
    </>
  );
}
