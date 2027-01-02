import { useReaderBack } from '../hooks/usePageHistory';
import InlinePostComments from '../components/discover/InlinePostComments';
import MediaImage from '../components/common/MediaImage';
import { useState, useEffect } from 'react';
import { useLocation, useParams, useNavigate, Link, useOutletContext } from 'react-router-dom';
import { ArrowLeft, Bookmark, Link2, ThumbsUp, Database, ExternalLink, Clock, MessageSquare, Check, Trash2, Edit3, Flag } from 'lucide-react';
import Avatar from '../components/common/Avatar';
import PostCard from '../components/discover/PostCard';
import ReportModal from '../components/common/ReportModal';
import { apiGet, apiPost, apiDelete } from '../api/client';
import { useAuth } from '../hooks/useAuth';

const splitHeadingBlock = (content) => {
  const [title = '', ...followingLines] = String(content || '').split(/\r?\n/);
  return { title: title.trim(), followingText: followingLines.join('\n').trim() };
};

export default function KnowledgeReaderView() {
  const { articleId } = useParams();
  return <KnowledgeArticle key={articleId} articleId={articleId} />;
}

function KnowledgeArticle({ articleId }) {
  const goBack = useReaderBack();
  const { hash } = useLocation();
  const [comments, setComments] = useState([]);
  const navigate = useNavigate();
  const { user } = useAuth();
  const { showToast } = useOutletContext?.() || { showToast: () => {} };

  const [article, setArticle] = useState(null);
  const [relatedArticles, setRelatedArticles] = useState([]);
  const [sources, setSources] = useState([]);
  const [loading, setLoading] = useState(true);

  // Interaction states
  const [isSaved, setIsSaved] = useState(false);
  const [helpfulCount, setHelpfulCount] = useState(0);
  const [hasVotedHelpful, setHasVotedHelpful] = useState(false);
  const [isFollowing, setIsFollowing] = useState(false);
  const [provenanceOpen, setProvenanceOpen] = useState(false);

  // Edit & Source Post modal state
  const [savingEdit, setSavingEdit] = useState(false);
  const [activePost, setActivePost] = useState(null);
  const [reportingArticle, setReportingArticle] = useState(false);

  useEffect(() => {
    if (!articleId) return;
    let active = true;

    Promise.all([
      apiGet(`/knowledge/${articleId}`),
      apiGet(`/knowledge/${articleId}/sources`).catch(() => ({ sources: [] })),
    ])
      .then(([res, srcRes]) => {
        if (!active) return;
        if (res?.article) {
          setArticle(res.article);
          setComments(res.comments || []);
          setIsSaved(res.article.isSaved);
          setHelpfulCount(res.article.helpfulCount || 0);
          setHasVotedHelpful(res.article.hasVotedHelpful);
          setIsFollowing(res.article.isFollowingAuthor);
          setRelatedArticles(res.relatedArticles || []);
        }
        if (srcRes?.sources) {
          setSources(srcRes.sources);
        }
      })
      .catch((err) => {
        if (!active) return;
        alert(err.message || 'Article not found');
        navigate('/app');
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [articleId, navigate]);

  useEffect(() => {
    if (!loading && (hash === '#comments' || /^#section-\d+$/.test(hash)) && article?.id === articleId) {
      document.getElementById(hash.slice(1))?.scrollIntoView({ block: 'start' });
    }
  }, [hash, loading, article?.id, articleId]);

  const handleToggleHelpful = async () => {
    if (!user) {
      navigate('/login');
      return;
    }
    try {
      const res = await apiPost(`/knowledge/${articleId}/helpful`, {});
      setHasVotedHelpful(res.helpful);
      setHelpfulCount(res.helpfulCount);
      showToast?.(res.helpful ? 'Marked as helpful' : 'Helpful feedback removed');
    } catch {
      showToast?.('Could not save your change. Please try again.');
    }
  };

  const handleToggleSave = async () => {
    if (!user) {
      navigate('/login');
      return;
    }
    try {
      const res = await apiPost(`/knowledge/${articleId}/save`, {});
      setIsSaved(res.saved);
      showToast?.(res.message || (res.saved ? 'Saved to library' : 'Removed from library'));
    } catch {
      showToast?.('Could not save your change. Please try again.');
    }
  };

  const handleToggleFollow = async () => {
    if (!user) {
      navigate('/login');
      return;
    }
    if (!article?.authorId) return;
    try {
      const res = await apiPost(`/users/${article.authorId}/follow`, {});
      setIsFollowing(res.isFollowing);
      showToast?.(res.isFollowing ? `Now following ${article.authorName}` : `Unfollowed ${article.authorName}`);
    } catch {
      showToast?.('Could not save your change. Please try again.');
    }
  };

  const isArticleOwner = Boolean(
    user &&
    article?.authorId &&
    String(user.id) === String(article.authorId?.id || article.authorId)
  );

  const handleDeleteArticle = async () => {
    if (!window.confirm('Are you sure you want to delete this knowledge article?')) return;
    try {
      await apiDelete(`/knowledge/${articleId}`);
      showToast?.('Knowledge article deleted.');
      navigate('/app');
    } catch (err) {
      alert(err.message || 'Failed to delete article');
    }
  };

  const handleEditArticle = async () => {
    try {
      setSavingEdit(true);
      const response = await apiPost(`/knowledge/${articleId}/edit-draft`, {});
      if (response?.draft?.id) {
        navigate(`/knowledge/studio/${response.draft.id}`);
      } else {
        throw new Error('Unable to open the article in Knowledge Studio.');
      }
    } catch (error) {
      alert(error.message || 'Unable to open Knowledge Studio');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleShare = async () => {
    const url = window.location.href.split('#')[0];
    try {
      await navigator.clipboard.writeText(url);
      showToast?.('Article link copied');
    } catch {
      window.prompt('Copy article link', url);
    }
  };

  const handleRemoveOriginLink = async () => {
    if (!window.confirm('Remove the link to your original content from this article? Your author credit will remain.')) return;
    try {
      await apiDelete(`/knowledge/${articleId}/origin-link`);
      setArticle((current) => ({
        ...current,
        originDetails: { type: current.originDetails.type, authorName: current.originDetails.authorName },
      }));
      setActivePost(null);
      setSources([]);
      showToast?.('Original source link removed.');
    } catch (error) {
      showToast?.(error.message || 'Could not remove the original source link.');
    }
  };

  const handleOpenOriginPost = async () => {
    if (!article?.originDetails?.id) return;
    if (activePost && activePost.id === article.originDetails.id) {
      setActivePost(null);
      return;
    }
    try {
      const res = await apiGet(`/posts/${article.originDetails.id}`);
      if (res?.post) {
        setActivePost(res.post);
        return;
      }
    } catch {
      // fallback to public post lookup
    }
    try {
      const pub = await apiGet(`/public/posts/${article.originDetails.id}`);
      if (pub?.post) {
        setActivePost(pub.post);
      }
    } catch (err) {
      alert(err.message || 'Unable to open original post');
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-5xl space-y-6 py-4" aria-busy="true" aria-label="Loading article">
        <div className="flex items-center justify-between">
          <div className="lantern-skeleton h-4 w-28 rounded-full" />
          <div className="flex gap-2">
            <div className="lantern-skeleton h-8 w-20 rounded-xl" />
            <div className="lantern-skeleton h-8 w-8 rounded-xl" />
          </div>
        </div>
        <div className="space-y-3">
          <div className="flex gap-2">
            <div className="lantern-skeleton h-5 w-16 rounded" />
            <div className="lantern-skeleton h-5 w-20 rounded" />
            <div className="lantern-skeleton h-5 w-20 rounded" />
          </div>
          <div className="lantern-skeleton h-9 w-3/4 rounded-xl" />
          <div className="lantern-skeleton h-5 w-1/2 rounded-lg" />
          <div className="flex items-center gap-3 pt-3">
            <div className="lantern-skeleton h-9 w-9 rounded-full" />
            <div className="space-y-1.5">
              <div className="lantern-skeleton h-3.5 w-28 rounded-full" />
              <div className="lantern-skeleton h-3 w-36 rounded-full" />
            </div>
          </div>
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 pt-2">
          <div className="lg:col-span-8 bg-white dark:bg-slate-900 border border-[#e9e9ed] dark:border-slate-800 rounded-3xl p-6 sm:p-9 space-y-4">
            <div className="lantern-skeleton h-4 w-full rounded-full" />
            <div className="lantern-skeleton h-4 w-11/12 rounded-full" />
            <div className="lantern-skeleton h-4 w-5/6 rounded-full" />
            <div className="lantern-skeleton h-40 w-full rounded-2xl my-4" />
            <div className="lantern-skeleton h-4 w-full rounded-full" />
            <div className="lantern-skeleton h-4 w-3/4 rounded-full" />
          </div>
          <div className="lg:col-span-4 space-y-4">
            <div className="bg-white dark:bg-slate-900 border border-[#e9e9ed] dark:border-slate-800 rounded-3xl p-5 space-y-2.5">
              <div className="lantern-skeleton h-3.5 w-32 rounded-full" />
              <div className="lantern-skeleton h-3 w-full rounded-full" />
              <div className="lantern-skeleton h-3 w-4/5 rounded-full" />
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (!article) return null;

  const headings = (article.body || [])
    .map((block, index) => ({ block, index }))
    .filter(({ block }) => ['heading1', 'heading2', 'heading3'].includes(block.type));
  const authorProfilePath = article.authorUsername
    ? `/profile/${encodeURIComponent(article.authorUsername)}`
    : null;
  const reportCircleId = article.circleId?.id
    || article.circleId
    || article.origin?.circleId?.id
    || article.origin?.circleId
    || article.originDetails?.circleId?.id
    || article.originDetails?.circleId
    || article.circleDetails?.id;

  const hasSidebar = headings.length > 0 || relatedArticles.length > 0;
  const contents = (
    <ol className="space-y-2 text-sm text-[var(--ink-2)]">
      {headings.map(({ block, index }) => (
        <li key={index} className={block.type === 'heading3' ? 'pl-6' : block.type === 'heading2' ? 'pl-3' : 'font-semibold'}>
          <Link replace to={'#section-' + index} className="hover:text-[var(--accent-ink)] hover:underline">
            {splitHeadingBlock(block.content).title}
          </Link>
        </li>
      ))}
    </ol>
  );
  const action = 'inline-flex items-center gap-1.5 p-2 text-xs font-semibold hover:bg-[var(--surface-2)] hover:text-[var(--accent-ink)] rounded-lg cursor-pointer';
  const date = article.publishedAt || article.createdAt;

  return (
    <div className="mx-auto max-w-5xl pb-16 text-[var(--ink)] [overflow-wrap:anywhere]">
      <div className="reader-page @container pt-4">
        <nav aria-label="Article actions" className="flex flex-wrap items-center justify-between gap-1 border-b border-[var(--border-strong)] pb-3 mb-6 text-[var(--ink-2)]">
          <button type="button" onClick={goBack} className={action} aria-label="Back">
            <ArrowLeft size={17} /><span className="hidden sm:inline">Back</span>
          </button>
          <div className="flex items-center gap-1">
            {article.status === 'published' && (
              <Link replace to="#comments" className={action} aria-label={`Jump to comments (${comments.length})`}>
                <MessageSquare size={16} />{comments.length}
              </Link>
            )}
            <button onClick={handleShare} className={action} title="Copy link" aria-label="Copy link">
              <Link2 size={17} /><span className="hidden sm:inline">Copy link</span>
            </button>
            <button onClick={handleToggleSave} aria-pressed={isSaved} className={action + ' aria-pressed:text-[var(--accent-ink)]'}>
              <Bookmark size={16} fill={isSaved ? 'currentColor' : 'none'} />{isSaved ? 'Saved' : 'Save'}
            </button>
            {isArticleOwner ? (
              <>
                <button onClick={handleEditArticle} className={action} disabled={savingEdit} title="Edit in Studio" aria-label="Edit in Studio"><Edit3 size={16} /></button>
                <button onClick={handleDeleteArticle} className={action} title="Delete article" aria-label="Delete article"><Trash2 size={16} /></button>
              </>
            ) : user && article.authorId && (
              <button onClick={() => setReportingArticle(true)} className={action} title="Report article" aria-label="Report article"><Flag size={15} /></button>
            )}
          </div>
        </nav>
        <div className={hasSidebar ? 'grid grid-cols-1 @[880px]:grid-cols-[minmax(0,1fr)_17rem] gap-10 items-start' : ''}>
          <article className="w-full max-w-[704px] min-w-0 mx-auto space-y-5">
            <header className="space-y-3">
              <div className="flex items-center flex-wrap gap-2 text-xs text-[var(--muted)]">
                <span className="font-bold uppercase tracking-widest text-[11px] text-[var(--accent-ink)]">{article.format || 'Guide'}</span>
                {article.category && <span>· &nbsp;{article.category}</span>}
                {(article.readTime || article.readingTimeMinutes > 0) && (
                  <span className="inline-flex items-center gap-1.5"><Clock size={13} />{article.readTime || `${article.readingTimeMinutes} min read`}</span>
                )}
              </div>
              <h1 className="text-[28px] sm:text-[36px] leading-[1.14] font-extrabold tracking-tight text-balance">{article.title}</h1>
              {article.subtitle && <p className="text-lg leading-relaxed text-[var(--ink-2)]">{article.subtitle}</p>}
              <div className="flex items-center gap-3 pt-1">
                <Avatar src={article.authorAvatar} initials={article.authorInitials || article.authorName?.slice(0, 2).toUpperCase() || 'OP'}
                  color={article.authorColor} size="w-9 h-9 text-xs" />
                <div className="min-w-0 text-[13px]">
                  <div className="flex items-baseline flex-wrap gap-x-1 font-bold">
                    {authorProfilePath ? <Link to={authorProfilePath} className="hover:underline">{article.authorName}</Link> : article.authorName}
                    {article.circleDetails && (
                      <>
                        <span className="font-normal text-[var(--muted)]">in</span>
                        <Link to={`/circles/${encodeURIComponent(article.circleDetails.slug || article.circleDetails.id)}`}
                          className="text-[var(--accent-ink)] hover:underline">{article.circleDetails.name}</Link>
                      </>
                    )}
                  </div>
                  {date && <time className="text-xs text-[var(--muted)]" dateTime={date}>
                    {new Date(date).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}
                  </time>}
                </div>
                {user && !isArticleOwner && article.authorId && (
                  <button onClick={handleToggleFollow} aria-pressed={isFollowing}
                    className={action + ' ml-auto max-sm:shrink-0 max-sm:whitespace-nowrap bg-[var(--accent-soft)] text-[var(--accent-ink)] aria-pressed:bg-[var(--surface-2)] aria-pressed:text-[var(--ink-2)]'}>
                    {isFollowing && <Check size={14} />}{isFollowing ? 'Following' : 'Follow'}
                  </button>
                )}
              </div>
            </header>
            {article.coverImage && (
              <MediaImage src={article.coverImage} alt={article.title}
                className="w-full aspect-[5/2] max-h-64 rounded-2xl object-cover"
                onError={event => { event.currentTarget.hidden = true; }} />
            )}
            {headings.length > 0 && (
              <details className="@[880px]:hidden border-y border-[var(--border)] py-3">
                <summary className="text-sm font-semibold cursor-pointer">On this page</summary>
                <div className="pt-3">{contents}</div>
              </details>
            )}
            {/* Render Blocks */}
            {(article.body || []).length > 0 ? (
              article.body.map((b, index) => {
                const { title, followingText } = splitHeadingBlock(b.content);
                return (
                  <div key={b.id || index} id={`section-${index}`} className="space-y-2 scroll-mt-24">
                    {b.type === 'heading1' && (
                      <>
                        <h2 className="text-xl sm:text-2xl font-black text-[#17213f] dark:text-white pt-3 pb-1 border-b border-[#f0f0f2] dark:border-slate-700">
                          {title}
                        </h2>
                        {followingText && (
                          <p className="text-base sm:text-[17px] text-[var(--ink-2)] leading-[1.8] whitespace-pre-line">
                            {followingText}
                          </p>
                        )}
                      </>
                    )}
                    {b.type === 'heading2' && (
                      <>
                        <h3 className="text-lg sm:text-xl font-bold text-[#17213f] dark:text-white pt-2">
                          {title}
                        </h3>
                        {followingText && (
                          <p className="text-base sm:text-[17px] text-[var(--ink-2)] leading-[1.8] whitespace-pre-line">
                            {followingText}
                          </p>
                        )}
                      </>
                    )}
                    {b.type === 'heading3' && (
                      <>
                        <h4 className="text-base font-bold text-[#17213f] dark:text-white pt-1">
                          {title}
                        </h4>
                        {followingText && (
                          <p className="text-base sm:text-[17px] text-[var(--ink-2)] leading-[1.8] whitespace-pre-line">
                            {followingText}
                          </p>
                        )}
                      </>
                    )}
                    {b.type === 'paragraph' && (
                      <p className="text-base sm:text-[17px] text-[var(--ink-2)] leading-[1.8] whitespace-pre-line">
                        {b.content}
                      </p>
                    )}
                    {b.type === 'quote' && (
                      <blockquote className="border-l-3 border-[#c65d59] pl-3.5 py-1.5 italic bg-[#fffaf9] dark:bg-rose-950/20 rounded-r-xl text-base text-[#553c39] dark:text-slate-300">
                        "{b.content}"
                        {b.data?.authorName && (
                          <span className="block text-[10.5px] font-bold not-italic text-[#c65d59] dark:text-rose-300 mt-1">
                            — {b.data.authorName}
                          </span>
                        )}
                      </blockquote>
                    )}
                    {b.type === 'callout' && (
                      <div className="p-3.5 rounded-xl bg-[#f0f4ff] dark:bg-indigo-950/30 border border-[#d6e2ff] dark:border-indigo-900 text-base text-[#2a3f9d] dark:text-indigo-200 font-medium leading-relaxed">
                        {b.content}
                      </div>
                    )}
                    {b.type === 'sourceCitation' && (
                      <div className="p-3 rounded-xl bg-[#fbfbfd] dark:bg-slate-800 border border-[#e8eaef] dark:border-slate-700 text-xs text-[#38425b] dark:text-slate-300">
                        <span className="text-[10px] font-bold uppercase text-[#737b8d] dark:text-slate-400 block mb-0.5">
                          Citation
                        </span>
                        {b.content}
                      </div>
                    )}
                    {b.type === 'code' && (
                      <pre className="p-3.5 rounded-xl bg-[#1c2333] text-[#eef2f9] font-mono text-xs overflow-x-auto">
                        {b.content}
                      </pre>
                    )}
                    {b.type === 'image' && b.content && (
                      <figure className="space-y-2 py-2">
                        <MediaImage src={b.content} alt={b.data?.caption || ''} className="max-h-[36rem] w-full rounded-2xl object-contain" />
                        {b.data?.caption && (
                          <figcaption className="text-center text-xs text-[#737b8d] dark:text-slate-400">
                            {b.data.caption}
                          </figcaption>
                        )}
                      </figure>
                    )}
                  </div>
                );
              })
            ) : (
              <div className="prose prose-sm max-w-none text-base sm:text-[17px] leading-[1.8] whitespace-pre-line text-[var(--ink-2)]">
                {article.content || article.summary}
              </div>
            )}

            {/* Provenance Card if derived from a Discussion or Post */}
            {(article.originDetails || sources.length > 0) && (
              <section className="bg-[#fff9f4] dark:bg-amber-950/30 border border-[#fde5ce] dark:border-amber-900/60 p-4 rounded-2xl space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-[#a0521e] dark:text-amber-300 flex items-center gap-1.5">
                    <Database className="w-4 h-4 text-[#d97736]" />
                    <span>
                      {article.originDetails
                        ? 'Original source'
                        : 'Referenced community sources'}
                    </span>
                  </span>
                  {sources.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setProvenanceOpen((prev) => !prev)}
                      className="text-[11px] font-bold text-[#a0521e] dark:text-amber-300 underline cursor-pointer"
                    >
                      {provenanceOpen ? 'Hide source details' : 'View provenance details'}
                    </button>
                  )}
                </div>

                {article.originDetails && (
                  <p className="text-xs text-[#7c390e] dark:text-amber-200 flex items-center gap-1.5 flex-wrap">
                    <span>Based on work by <b>{article.originDetails.authorName}</b></span>
                    {article.originDetails.id && (article.originDetails.type !== 'post' ? (
                      <Link
                        to={`/${article.originDetails.type === 'knowledge' ? 'knowledge' : 'discussions'}/${article.originDetails.id}`}
                        className="font-bold underline hover:text-[#3f5ce8] inline-flex items-center gap-1"
                        title="Open original source"
                      >
                        <span>"{article.originDetails.title}"</span>
                        <ExternalLink className="w-3 h-3" />
                      </Link>
                    ) : (
                      <button
                        type="button"
                        onClick={handleOpenOriginPost}
                        className="font-bold underline hover:text-[#3f5ce8] inline-flex items-center gap-1 cursor-pointer"
                        title="View original post"
                      >
                        <span>"{article.originDetails.title}"</span>
                        <ExternalLink className="w-3 h-3" />
                      </button>
                    ))}
                    {article.originDetails.canRemoveLink && (
                      <button type="button" onClick={handleRemoveOriginLink} className="ml-2 font-semibold underline">
                        Remove source link
                      </button>
                    )}
                  </p>
                )}

                {provenanceOpen && sources.length > 0 && (
                  <div className="pt-2 border-t border-[#fde5ce] dark:border-amber-900/60 space-y-2 text-xs text-[#553c39] dark:text-amber-100 animate-in fade-in duration-150">
                    <div className="flex items-center justify-between">
                      <span>Referenced Community Sources:</span>
                      <span className="font-bold">
                        {sources.length} {sources.length === 1 ? 'citation' : 'citations'}
                      </span>
                    </div>
                    <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                      {sources.map((src, idx) => (
                        <div key={idx} className="p-2 bg-white dark:bg-slate-900 rounded-lg border border-[#f5d9c2] dark:border-amber-900/60 text-[11px]">
                          <div className="font-bold text-[#17213f] dark:text-slate-100">{src.authorName || 'Contributor'}</div>
                          <div className="text-[#737b8d] dark:text-slate-400 italic line-clamp-2">"{src.quoteText || src.previewText}"</div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
                {activePost && (
                  <div className="pt-3 border-t border-[#fde5ce] dark:border-amber-900/60 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-bold text-[#7c390e] dark:text-amber-200">
                        Original post
                      </span>
                      <button
                        type="button"
                        onClick={() => setActivePost(null)}
                        className="text-[11px] font-semibold text-[#7c390e] hover:underline dark:text-amber-200 cursor-pointer"
                      >
                        Hide post
                      </button>
                    </div>
                    <div className="max-w-[596px] rounded-2xl bg-white dark:bg-slate-900 p-3 border border-[#f5d9c2] dark:border-amber-900/60">
                      <PostCard
                        post={activePost}
                        initialCommentsOpen={true}
                        onPostUpdated={(updated) =>
                          setActivePost((prev) =>
                            prev?.id === updated.id ? { ...prev, ...updated } : prev
                          )
                        }
                        onPostDeleted={() => setActivePost(null)}
                      />
                    </div>
                  </div>
                )}
              </section>
            )}


            <footer className="border-y border-[var(--border-strong)] py-4 flex flex-wrap items-center gap-3">
              <button onClick={handleToggleHelpful} aria-pressed={hasVotedHelpful}
                className={action + ' bg-[var(--surface-2)] aria-pressed:text-[var(--accent-ink)] aria-pressed:bg-[var(--accent-soft)]'}>
                <ThumbsUp size={16} fill={hasVotedHelpful ? 'currentColor' : 'none'} />Helpful
              </button>
              <span className="text-xs text-[var(--muted)]">
                {helpfulCount ? `${helpfulCount} ${helpfulCount === 1 ? 'reader' : 'readers'} found this helpful` : 'Was this article helpful?'}
              </span>
            </footer>
          </article>

          {hasSidebar && (
            <aside className="min-w-0 mx-auto w-full max-w-[704px] space-y-7 @[880px]:sticky @[880px]:top-24 @[880px]:border-l @[880px]:border-[var(--border-strong)] @[880px]:pl-6 @[880px]:max-h-[calc(100dvh-7rem)] @[880px]:overflow-y-auto">
              {headings.length > 0 && (
                <nav aria-label="Table of contents" className="hidden @[880px]:block space-y-3">
                  <h2 className="text-sm font-bold">On this page</h2>
                  {contents}
                </nav>
              )}
              {relatedArticles.length > 0 && (
                <section>
                  <h2 className="text-sm font-bold">Related reading</h2>
                  <div className="divide-y divide-[var(--border)]">
                    {relatedArticles.map(rel => (
                      <Link key={rel.id} to={`/knowledge/${rel.id}`} className="group block py-4 space-y-1">
                        <div className="text-[11px] font-semibold text-[var(--accent-ink)] capitalize">
                          {rel.format || 'Guide'}{rel.readTime && <span className="text-[var(--muted)] normal-case"> · {rel.readTime}</span>}
                        </div>
                        <h3 className="text-sm font-bold leading-snug group-hover:underline">{rel.title}</h3>
                        <p className="text-xs leading-relaxed text-[var(--muted)] line-clamp-2">{rel.summary}</p>
                      </Link>
                    ))}
                  </div>
                </section>
              )}
            </aside>
          )}
        </div>

      </div>
      {article.status === 'published' && (
        <section id="comments" className="scroll-mt-24 mt-6">
          <InlinePostComments circleId={reportCircleId} key={article.id} post={article} replies={comments}
            endpoint={`/knowledge/${article.id}/comments`}
            onReplyAdded={reply => setComments(current => [...current, reply])} />
        </section>
      )}
      {reportingArticle && (
        <ReportModal
          targetType="knowledge"
          targetId={article.id}
          circleId={reportCircleId}
          onClose={() => setReportingArticle(false)}
        />
      )}
    </div>
  );
}
