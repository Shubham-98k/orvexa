import './Dashboards.css';
import DashboardEmpty from '../components/common/DashboardEmpty';
import DashboardFrame from '../components/dashboard/DashboardFrame';
import { notificationLink } from '../utils/notificationLink';
import { useEffect, useRef, useState } from 'react';
import { useNavigate, useOutletContext } from 'react-router-dom';
import {
  LayoutDashboard,
  FileText,
  DraftingCompass,
  ShieldAlert,
  Layers,
  Plus,
  MessageSquare,
  BookOpen,
  ArrowUpRight,
  Users,
  Trash2,
  ExternalLink,
  Pencil,
  Bell,
  BarChart3,
  Clock3,
  ArrowRight,
  CircleAlert,
  ThumbsUp,
  ChevronRight,
} from 'lucide-react';
import { apiGet, apiPatch, apiPost, apiDelete } from '../api/client';
import Avatar from '../components/common/Avatar';
import CreateModal from '../components/common/CreateModal';
import { PostModal } from '../components/discover/LanternFeedItem';
import { useAuth } from '../hooks/useAuth';

const NAV_GROUPS = [
  {
    title: 'Your work',
    items: [
      { id: 'overview', label: 'Overview', description: 'Track your content, engagement and community activity.', icon: LayoutDashboard },
      { id: 'content', description: 'Browse your work, check engagement and edit published items.', label: 'My Content', icon: FileText },
      { id: 'drafts', description: 'Continue writing or start a new draft.', label: 'Drafts', icon: DraftingCompass },
    ],
  },
  {
    title: 'Community',
    items: [
      { id: 'moderation', description: 'Review decisions about your content and track appeals.', label: 'Moderation & Appeals', icon: ShieldAlert },
      { id: 'circles', description: 'Visit your communities and manage circles you lead.', label: 'My Circles', icon: Layers },
    ],
  },
];

const TABS = NAV_GROUPS.flatMap((group) => group.items);

const formatDate = (value) => {
  if (!value) return '';
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? ''
    : date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
};

export default function DashboardView() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { showToast, onOpenCreate } = useOutletContext?.() || { showToast: () => {} };
  const showToastRef = useRef(showToast);
  useEffect(() => {
    showToastRef.current = showToast;
  }, [showToast]);
  const [activeTab, setActiveTab] = useState('overview');
  const [loading, setLoading] = useState(true);
  const [overview, setOverview] = useState(null);
  const [content, setContent] = useState([]);
  const [contentType, setContentType] = useState('all');
  const [contentPage, setContentPage] = useState(1);
  const [contentHasMore, setContentHasMore] = useState(false);
  const [contentLoading, setContentLoading] = useState(false);
  const [drafts, setDrafts] = useState([]);
  const [genericDrafts, setGenericDrafts] = useState([]);
  const [draftFilter, setDraftFilter] = useState('all');
  const [draftEditor, setDraftEditor] = useState(null);
  const [draftSaving, setDraftSaving] = useState(false);
  const [contentEditor, setContentEditor] = useState(null);
  const [viewingPost, setViewingPost] = useState(null);
  const [moderation, setModeration] = useState({ decisions: [], appeals: [] });
  const [circles, setCircles] = useState([]);
  const [account, setAccount] = useState(null);
  const [appealTarget, setAppealTarget] = useState(null);
  const [appealReason, setAppealReason] = useState('');
  const [submittingAppeal, setSubmittingAppeal] = useState(false);

  useEffect(() => {
    let active = true;
    Promise.all([
      apiGet('/dashboard/overview'),
      apiGet('/dashboard/content?type=all&limit=20'),
      apiGet('/dashboard/drafts?limit=50'),
      apiGet('/knowledge/drafts'),
      apiGet('/dashboard/moderation'),
      apiGet('/circles/joined'),
      apiGet('/users/me'),
    ])
      .then(([overviewRes, contentRes, genericDraftsRes, draftsRes, moderationRes, circlesRes, accountRes]) => {
        if (!active) return;
        setOverview(overviewRes);
        setContent(contentRes?.content || []);
        setContentHasMore(Boolean(contentRes?.hasMore));
        setGenericDrafts(genericDraftsRes?.drafts || []);
        setDrafts(draftsRes?.drafts || []);
        setModeration(moderationRes || { decisions: [], appeals: [] });
        setCircles(circlesRes?.circles || []);
        const accountData = accountRes?.user || accountRes;
        setAccount(accountData);
      })
      .catch((err) => showToastRef.current?.(err.message || 'Unable to load dashboard'))
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const loadContent = async (type = contentType, page = 1) => {
    setContentLoading(true);
    try {
      const res = await apiGet(`/dashboard/content?type=${type}&page=${page}&limit=20`);
      setContent(res?.content || []);
      setContentType(type);
      setContentPage(page);
      setContentHasMore(Boolean(res?.hasMore));
    } catch (err) {
      showToast?.(err.message || 'Unable to load content');
    } finally {
      setContentLoading(false);
    }
  };

  const openContent = async (item) => {
    if (item.type === 'post') {
      setViewingPost({
        id: item.id,
        targetType: 'post',
        title: item.title === 'Untitled post' ? '' : item.title,
        body: item.body || item.preview || '',
        imageUrl: item.imageUrl || '',
        createdAt: item.createdAt,
        likeCount: item.reactions || 0,
        commentCount: item.comments || 0,
        authorName: user?.displayName || user?.username || 'Orvexa Member',
        authorInitials: user?.initials || user?.displayName?.slice(0, 2).toUpperCase() || 'OP',
        authorColor: user?.avatarColor || 'purple',
        authorAvatar: user?.avatar || '',
        authorUsername: user?.username || '',
      });
      try {
        const res = await apiGet(`/posts/${item.id}`);
        const post = res?.post || res;
        if (post?.id) {
          setViewingPost((prev) =>
            prev?.id === post.id
              ? {
                  ...prev,
                  ...post,
                  targetType: 'post',
                  authorName: post.authorName || post.author?.displayName || prev.authorName,
                  authorAvatar: post.authorAvatar || post.author?.avatar || prev.authorAvatar,
                  authorUsername: post.authorUsername || post.author?.username || prev.authorUsername,
                }
              : prev
          );
        }
      } catch {
        // Keep initial item data if fetch fails
      }
      return;
    }
    if (item.type === 'discussion') navigate(`/discussions/${item.id}`);
    if (item.type === 'knowledge') navigate(`/knowledge/${item.id}`);
  };

  const handleViewingPostLike = async () => {
    if (!viewingPost) return;
    try {
      const res = await apiPost(`/posts/${viewingPost.id}/like`, {});
      setViewingPost((prev) =>
        prev
          ? {
              ...prev,
              likeCount: res?.likeCount ?? prev.likeCount,
              hasLiked: res?.liked !== undefined ? Boolean(res.liked) : !prev.hasLiked,
            }
          : prev
      );
    } catch {
      // Ignore error
    }
  };

  const handleViewingPostSave = async () => {
    if (!viewingPost) return;
    try {
      const res = await apiPost(`/posts/${viewingPost.id}/save`, {});
      setViewingPost((prev) =>
        prev ? { ...prev, isSaved: Boolean(res?.saved) } : prev
      );
    } catch {
      // Ignore error
    }
  };

  const editContent = async (item) => {
    if (item.type === 'knowledge') {
      try {
        const response = await apiPost(`/knowledge/${item.id}/edit-draft`, {});
        if (!response?.draft?.id) throw new Error('Unable to open the Knowledge editor');
        navigate(`/knowledge/studio/${response.draft.id}`);
      } catch (err) {
        showToast?.(err.message || 'Unable to edit Knowledge');
      }
      return;
    }
    setContentEditor({
      ...item,
      title: item.title === 'Untitled post' ? '' : item.title,
      body: item.body || '',
    });
  };

  const startDraft = (contentType) => setDraftEditor({
    contentType,
    title: '',
    body: '',
    imageUrl: '',
    tagsText: '',
    category: contentType === 'discussion' ? 'General' : '',
  });

  const editDashboardDraft = (draft) => setDraftEditor({
    ...draft,
    tagsText: (draft.tags || []).join(', '),
  });

  const saveDashboardDraft = async () => {
    if (!draftEditor) return;
    setDraftSaving(true);
    const body = {
      contentType: draftEditor.contentType,
      title: draftEditor.title,
      body: draftEditor.body,
      imageUrl: draftEditor.imageUrl,
      category: draftEditor.category,
      tags: draftEditor.tagsText.split(',').map((tag) => tag.trim()).filter(Boolean),
    };
    try {
      const response = draftEditor.id
        ? await apiPatch(`/dashboard/drafts/${draftEditor.id}`, body)
        : await apiPost('/dashboard/drafts', body);
      const saved = response?.draft;
      if (!saved) throw new Error('The server did not return the saved draft');
      setGenericDrafts((items) => [
        saved,
        ...items.filter((item) => item.id !== saved.id),
      ].sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt)));
      setDraftEditor(null);
      showToast?.('Draft saved');
    } catch (err) {
      showToast?.(err.message || 'Unable to save draft');
    } finally {
      setDraftSaving(false);
    }
  };

  const publishDashboardDraft = async (draft) => {
    if (!window.confirm(`Publish this ${draft.contentType}?`)) return;
    try {
      const response = await apiPost(`/dashboard/drafts/${draft.id}/publish`, {});
      setGenericDrafts((items) => items.filter((item) => item.id !== draft.id));
      await loadContent(contentType, 1);
      showToast?.(`${draft.contentType === 'post' ? 'Post' : 'Discussion'} published`);
      if (response?.published?.type === 'post') {
        openContent({ type: 'post', id: response.published.id });
      } else if (response?.published?.type === 'discussion') {
        navigate(`/discussions/${response.published.id}`);
      }
    } catch (err) {
      showToast?.(err.message || 'Unable to publish draft');
    }
  };

  const deleteContent = async (item) => {
    if (!window.confirm(`Delete this ${item.type}? This cannot be undone.`)) return;
    try {
      if (item.type === 'post') await apiDelete(`/posts/${item.id}`);
      if (item.type === 'discussion') await apiDelete(`/discussions/${item.id}`);
      if (item.type === 'knowledge') await apiDelete(`/knowledge/${item.id}`);
      setContent((items) => items.filter((entry) => entry.id !== item.id));
      showToast?.(`${item.type[0].toUpperCase()}${item.type.slice(1)} deleted`);
    } catch (err) {
      showToast?.(err.message || 'Unable to delete content');
    }
  };

  const submitAppeal = async () => {
    if (!appealTarget) return;
    setSubmittingAppeal(true);
    try {
      await apiPost('/dashboard/appeals', {
        contentType: appealTarget.contentType,
        contentId: appealTarget.contentId,
        reason: appealReason,
      });
      setModeration((current) => ({
        ...current,
        appeals: [
          {
            id: `${Date.now()}`,
            contentType: appealTarget.contentType,
            contentId: appealTarget.contentId,
            status: 'submitted',
            appealReason,
            submittedAt: new Date().toISOString(),
          },
          ...current.appeals,
        ],
      }));
      setAppealTarget(null);
      setAppealReason('');
      showToast?.('Appeal submitted');
    } catch (err) {
      showToast?.(err.message || 'Unable to submit appeal');
    } finally {
      setSubmittingAppeal(false);
    }
  };

  const section = TABS.find((tab) => tab.id === activeTab);
  const stats = overview?.stats;
  const role = account?.platformRole || account?.role || user?.platformRole || user?.role || 'user';
  const isStandardUser = !['admin', 'moderator'].includes(role);
  const engagementByType = (overview?.topContent || []).reduce((totals, item) => {
    const type = item.type || 'other';
    totals[type] = (totals[type] || 0) + (Number(item.engagement) || 0);
    return totals;
  }, {});
  const performanceTotal = Object.values(engagementByType).reduce((total, value) => total + value, 0);
  const allDrafts = [
    ...genericDrafts.map((draft) => ({ ...draft, type: draft.contentType })),
    ...drafts.map((draft) => ({ ...draft, type: 'knowledge' })),
  ].sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));
  const visibleDrafts = allDrafts.filter((draft) => draftFilter === 'all' || draft.type === draftFilter);
  const resumeDraft = (draft) => draft.type === 'knowledge'
    ? navigate(`/knowledge/studio/${draft.id}`)
    : editDashboardDraft(draft);

  return (
    <div className={`user-dashboard dashboard-shell ${isStandardUser ? 'is-standard-user' : 'is-staff-user'} w-full space-y-5 pb-20`}>
      <DashboardFrame
        title={activeTab === 'overview' ? 'User Dashboard' : section.label}
        description={section.description}
        navigationLabel="User dashboard sections"
        groups={NAV_GROUPS}
        activeTab={activeTab}
        onSelect={setActiveTab}
        actions={
          <button type="button" aria-label="Create post" title="Create post" onClick={() => onOpenCreate?.('Post')}>
            <Plus /> <span>Create post</span>
          </button>
        }
      >
      {loading ? (
        <div className="rounded-2xl border p-8 lantern-skeleton h-64" style={{ borderColor: 'var(--border)' }} />
      ) : (
        <>
          {activeTab === 'overview' && (
            <div className="dashboard-overview member-home">
              <div className="dashboard-stats">
                {[
                  ['Posts', stats?.publishedPosts, 'posts', FileText],
                  ['Discussions', stats?.discussionsCreated, 'discussions', MessageSquare],
                  ['Knowledge', stats?.publishedKnowledge, 'knowledge', BookOpen],
                ].map(([label, value, type, Icon]) => (
                  <button key={type} type="button" onClick={() => {
                    setActiveTab('content');
                    loadContent(type, 1);
                  }}>
                    <Icon className={`stat-${type}`} /> {label}
                    <strong>{(value ?? 0).toLocaleString()}</strong>
                    <ArrowUpRight />
                  </button>
                ))}
                <button type="button" onClick={() => navigate('/people')}>
                  <Users className="stat-users" /> Followers
                  <strong>{(stats?.followers ?? 0).toLocaleString()}</strong>
                  <ArrowUpRight />
                </button>
              </div>

              <div className="member-insights">
                <section className="member-performance">
                  <div className="member-title">
                    <div>
                      <span className="dashboard-kicker"><BarChart3 /> Engagement</span>
                      <h2>Top content</h2>
                    </div>
                    <button type="button" onClick={() => setActiveTab('content')}>All content <ArrowRight /></button>
                  </div>
                  {overview?.topContent?.length ? (
                    <>
                      <div className="engagement-summary">
                        <strong>{performanceTotal.toLocaleString()}</strong>
                        <span>Total engagements on top content</span>
                      </div>
                      {Object.entries(engagementByType).map(([type, value]) => {
                        const share = performanceTotal ? value / performanceTotal * 100 : 0;
                        return (
                          <div key={type} className="engagement-bar">
                            <span>{type}</span>
                            <div aria-hidden="true"><i style={{ width: `${share}%` }} /></div>
                            <b>{value.toLocaleString()}</b>
                            <small>{Math.round(share)}%</small>
                          </div>
                        );
                      })}
                    </>
                  ) : (
                    <DashboardEmpty icon={BarChart3} title="No engagement data yet">
                      <p>Publish something to see your top content here.</p>
                    </DashboardEmpty>
                  )}
                </section>
                <section className="draft-pad">
                  <div className="member-title">
                    <h2>Drafts <small>{allDrafts.length}</small></h2>
                    <button type="button" onClick={() => setActiveTab('drafts')}>View all <ArrowRight /></button>
                  </div>
                  {allDrafts.length ? allDrafts.slice(0, 3).map((draft) => (
                    <button type="button" className="resume-draft" key={`${draft.type}-${draft.id}`} onClick={() => resumeDraft(draft)}>
                      <span>
                        <strong>{draft.title || 'Untitled draft'}</strong>
                        <small>{draft.type} · {formatDate(draft.updatedAt)}</small>
                      </span>
                      <Pencil />
                    </button>
                  )) : (
                    <div className="draft-start">
                      <p>Save an idea here and finish it later.</p>
                      <button type="button" onClick={() => startDraft('post')}><Plus /> Start a draft</button>
                    </div>
                  )}
                </section>
              </div>

              <div className="member-insights">
                <section>
                  <div className="member-title">
                    <h2>Content ranking</h2>
                    <span>Engagements</span>
                  </div>
                  {overview?.topContent?.length ? overview.topContent.map((item, index) => (
                    <button key={`${item.type}-${item.id}`} type="button" className="work-row" onClick={() => openContent(item)}>
                      <span>{String(index + 1).padStart(2, '0')}</span>
                      <strong>{item.title || 'Untitled'}</strong>
                      <small>{item.type}</small>
                      <b>{item.engagement}</b>
                      <ArrowUpRight />
                    </button>
                  )) : <p className="dashboard-empty compact">No published content yet.</p>}
                </section>
                <section>
                  <div className="member-title"><h2>Quick actions</h2></div>
                  <div className="dashboard-shortcuts">
                    <button type="button" onClick={() => onOpenCreate?.('Post')}><Pencil /> Create post</button>
                    <button type="button" onClick={() => onOpenCreate?.('Discussion')}><MessageSquare /> Start discussion</button>
                    <button type="button" onClick={() => navigate('/knowledge/studio')}><BookOpen /> Write knowledge</button>
                  </div>
                </section>
              </div>

              <div className="member-updates dashboard-secondary-grid">
                <section>
                  <div className="member-title">
                    <h2>Recent activity</h2>
                    <button type="button" onClick={() => navigate('/notifications')}>View all <ArrowRight /></button>
                  </div>
                  {overview?.recentActivity?.length ? (
                    <div className="dashboard-activity-list">
                      {overview.recentActivity.slice(0, 5).map((activity) => {
                        const title = (activity.title || '').toLowerCase();
                        const Icon = title.includes('removed') || title.includes('violation') ? CircleAlert : title.includes('follower') ? Users : title.includes('knowledge') ? ThumbsUp : Bell;
                        const tone = title.includes('removed') || title.includes('violation') ? 'danger' : title.includes('follower') ? 'blue' : title.includes('knowledge') ? 'amber' : 'purple';
                        return (
                          <button
                            type="button"
                            key={activity.id}
                            onClick={() => navigate(notificationLink(activity) || '/notifications')}
                            className="dashboard-activity-row"
                          >
                            <span className={`dashboard-activity-icon ${tone}`}><Icon /></span>
                            <span className="dashboard-activity-copy">
                              <strong style={{ color: 'var(--ink)' }}>{activity.title}</strong>
                              {activity.message && <small style={{ color: 'var(--muted)' }}>{activity.message}</small>}
                              <time style={{ color: 'var(--muted)' }}>{formatDate(activity.createdAt)}</time>
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="dashboard-empty">
                      <Bell />
                      <p style={{ color: 'var(--muted)' }}>No recent account activity.</p>
                    </div>
                  )}
                </section>
                <section>
                  <div className="member-title">
                    <h2>Your circles</h2>
                    <button type="button" onClick={() => setActiveTab('circles')}>View all <ArrowRight /></button>
                  </div>
                  {circles.length ? (
                    <div className="dashboard-circles-list">
                      {circles.slice(0, 3).map((circle) => (
                        <button type="button" key={circle.id} onClick={() => navigate(`/circles/${circle.id}`)} className="dashboard-circle-row">
                          <Avatar src={circle.avatar} initials={circle.icon || circle.name?.slice(0, 2).toUpperCase()} color="blue" size="w-9 h-9 text-xs shrink-0" />
                          <span className="min-w-0">
                            <strong style={{ color: 'var(--ink)' }}>{circle.name}</strong>
                            <small style={{ color: 'var(--muted)' }}>{circle.membersCount || 0} members</small>
                          </span>
                          <span className="dashboard-role">{circle.role || 'member'}</span>
                          <ChevronRight className="w-4 h-4" style={{ color: 'var(--muted)' }} />
                        </button>
                      ))}
                    </div>
                  ) : (
                    <div className="dashboard-empty compact">
                      <Users />
                      <p style={{ color: 'var(--muted)' }}>You have not joined any Circles.</p>
                    </div>
                  )}
                </section>
              </div>
            </div>
          )}

          {activeTab === 'content' && (
            <section className="dashboard-library">
              <div className="dashboard-tabs">
                {[
                  ['all', 'All'],
                  ['posts', 'Posts'],
                  ['discussions', 'Discussions'],
                  ['knowledge', 'Knowledge'],
                ].map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() => loadContent(value, 1)}
                    className={`dashboard-tab ${contentType === value ? 'is-active' : ''}`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {contentLoading ? (
                <div className="rounded-2xl border p-8 text-center text-xs" style={{ borderColor: 'var(--border)', color: 'var(--muted)' }}>Loading content…</div>
              ) : content.length ? (
                content.map((item) => {
                  const cleanPreview =
                    typeof item.preview === 'string'
                      ? item.preview.replace(/!\[[^\]]*\]\([^)]+\)/g, '').replace(/\s+/g, ' ').trim()
                      : '';
                  return (
                  <article key={`${item.type}-${item.id}`} className={`dashboard-owned-content-card ${item.type}`}>
                    <div className="dashboard-owned-content-layout">
                      <button type="button" onClick={() => openContent(item)} className="dashboard-owned-content-main">
                        <div className="dashboard-owned-content-badges">
                          <span className="dashboard-owned-type">{item.type}</span>
                          <span className="dashboard-owned-status">{item.status}</span>
                        </div>
                        <h2 style={{ color: 'var(--ink)' }}>{item.title}</h2>
                        {cleanPreview && (
                          <p className="dashboard-owned-preview" style={{ color: 'var(--muted)' }}>{cleanPreview}</p>
                        )}
                        <p className="dashboard-owned-meta" style={{ color: 'var(--muted)' }}>
                          Created {formatDate(item.createdAt)}
                          <span className="mx-2">·</span>
                          Updated {formatDate(item.updatedAt)}
                          <span className="mx-2">·</span>
                          {item.reactions || 0} {item.type === 'knowledge' ? 'helpful votes' : item.type === 'discussion' ? 'votes' : 'likes'}
                          <span className="mx-2">·</span>
                          {item.type === 'knowledge'
                            ? `${item.saves || 0} saves`
                            : `${item.comments || 0} ${item.type === 'discussion' ? 'contributions' : 'comments'}`}
                        </p>
                      </button>
                      <div className="dashboard-owned-content-actions">
                        <button type="button" onClick={() => openContent(item)} className="dashboard-owned-action" title="Open" aria-label="Open content"><ExternalLink /></button>
                        {!['hidden', 'removed', 'deleted', 'archived', 'under_review', 'closed'].includes(item.status) && (
                          <button type="button" onClick={() => editContent(item)} className="dashboard-owned-action" title="Edit" aria-label="Edit content"><Pencil /></button>
                        )}
                        <button type="button" onClick={() => deleteContent(item)} className="dashboard-owned-action delete" title="Delete" aria-label="Delete content"><Trash2 /></button>
                      </div>
                    </div>
                  </article>
                  );
                })
              ) : (
                <DashboardEmpty icon={FileText} title="No content in this category" />
              )}
              <div className="dashboard-pagination">
                <button
                  type="button"
                  disabled={contentPage <= 1 || contentLoading}
                  onClick={() => loadContent(contentType, contentPage - 1)}
                  className="px-3 py-1.5 rounded-lg border text-xs font-bold disabled:opacity-40 cursor-pointer"
                  style={{ borderColor: 'var(--border)', color: 'var(--ink)' }}
                >
                  Previous
                </button>
                <span className="text-[11px]" style={{ color: 'var(--muted)' }}>Page {contentPage}</span>
                <button
                  type="button"
                  disabled={!contentHasMore || contentLoading}
                  onClick={() => loadContent(contentType, contentPage + 1)}
                  className="px-3 py-1.5 rounded-lg border text-xs font-bold disabled:opacity-40 cursor-pointer"
                  style={{ borderColor: 'var(--border)', color: 'var(--ink)' }}
                >
                  Next
                </button>
              </div>
            </section>
          )}

          {activeTab === 'drafts' && (
            <section className="dashboard-library">
              <div className="draft-toolbar">
                <div className="dashboard-tabs">
                  {[
                    ['all', 'All'],
                    ['post', 'Posts'],
                    ['discussion', 'Discussions'],
                    ['knowledge', 'Knowledge'],
                  ].map(([value, label]) => (
                    <button
                      key={value}
                      type="button"
                      onClick={() => setDraftFilter(value)}
                      className={`dashboard-tab ${draftFilter === value ? 'is-active' : ''}`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <div className="draft-create">
                  <button type="button" onClick={() => startDraft('post')} className="px-3 py-2 rounded-xl border text-xs font-bold cursor-pointer" style={{ borderColor: 'var(--border)' }}>
                    <FileText /> New Post draft
                  </button>
                  <button type="button" onClick={() => startDraft('discussion')} className="px-3 py-2 rounded-xl border text-xs font-bold cursor-pointer" style={{ borderColor: 'var(--border)' }}>
                    <MessageSquare /> New Discussion draft
                  </button>
                  <button type="button" onClick={() => navigate('/knowledge/studio')} className="px-3 py-2 border text-xs font-bold cursor-pointer" style={{ borderColor: 'var(--border)' }}>
                    <BookOpen /> New Knowledge
                  </button>
                </div>
              </div>
              {visibleDrafts.map((draft) => (
                <article key={`${draft.type}-${draft.id}`} className={`draft-entry ${draft.type}`}>
                  <button type="button" onClick={() => resumeDraft(draft)} className="text-left min-w-0 cursor-pointer">
                    <span className="text-[10px] font-extrabold uppercase" style={{ color: 'var(--accent)' }}>{draft.type}</span>
                    <h2 className="text-sm font-bold truncate" style={{ color: 'var(--ink)' }}>{draft.title || 'Untitled draft'}</h2>
                    <p className="text-[10px] mt-1" style={{ color: 'var(--muted)' }}>Updated {formatDate(draft.updatedAt)}</p>
                  </button>
                  <div className="flex gap-1 shrink-0">
                    <button type="button" onClick={() => resumeDraft(draft)} className="w-8 h-8 rounded-lg border flex items-center justify-center cursor-pointer" style={{ borderColor: 'var(--border)' }} title="Continue"><Pencil className="w-3.5 h-3.5" /></button>
                    {draft.type !== 'knowledge' && (
                      <button type="button" onClick={() => publishDashboardDraft(draft)} className="px-2.5 h-8 rounded-lg border text-[10px] font-bold cursor-pointer" style={{ borderColor: 'var(--border)' }} title="Publish draft">Publish</button>
                    )}
                    <button type="button" onClick={async () => {
                      if (!window.confirm('Delete this draft?')) return;
                      try {
                        if (draft.type === 'knowledge') {
                          await apiDelete(`/knowledge/drafts/${draft.id}`);
                          setDrafts((items) => items.filter((item) => item.id !== draft.id));
                        } else {
                          await apiDelete(`/dashboard/drafts/${draft.id}`);
                          setGenericDrafts((items) => items.filter((item) => item.id !== draft.id));
                        }
                        showToast?.('Draft deleted');
                      } catch (err) {
                        showToast?.(err.message || 'Unable to delete draft');
                      }
                    }} className="w-8 h-8 rounded-lg border border-red-200 text-red-600 flex items-center justify-center cursor-pointer" title="Delete"><Trash2 className="w-3.5 h-3.5" /></button>
                  </div>
                </article>
              ))}
              {draftFilter === 'all' && !allDrafts.length && (
                <DashboardEmpty icon={DraftingCompass} title="No unfinished drafts"><p>Start a draft above to save your work here.</p></DashboardEmpty>
              )}
              {draftFilter !== 'all' && !visibleDrafts.length && (
                <DashboardEmpty icon={DraftingCompass} title="No matching drafts" />
              )}
            </section>
          )}

          {activeTab === 'moderation' && (
            <section className="dashboard-secondary-grid dashboard-decisions">
              <div className="rounded-2xl border bg-white dark:bg-slate-900 p-4" style={{ borderColor: 'var(--border)' }}>
                <h2 className="text-sm font-bold mb-3" style={{ color: 'var(--ink)' }}><ShieldAlert /> Moderation decisions</h2>
                {moderation.decisions.length ? moderation.decisions.map((decision) => {
                  const appeal = moderation.appeals.find((item) => item.contentType === decision.contentType && item.contentId === decision.contentId);
                  return (
                    <div key={`${decision.contentType}-${decision.contentId}`} className="rounded-xl border p-3 mb-2" style={{ borderColor: 'var(--border)' }}>
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <span className="text-[10px] font-extrabold uppercase text-red-600">{decision.contentType} · {decision.status}</span>
                          <p className="text-xs font-bold mt-1" style={{ color: 'var(--ink)' }}>{decision.title}</p>
                          <p className="text-[11px] mt-1" style={{ color: 'var(--muted)' }}>{decision.decisionReason || 'A moderation decision was made on this content.'}</p>
                          <p className="text-[10px] mt-1" style={{ color: 'var(--muted)' }}>
                            {decision.moderatorName ? `From ${decision.moderatorName} · ` : ''}{formatDate(decision.notifiedAt || decision.actionedAt)}
                          </p>
                        </div>
                        <div className="flex flex-col items-end gap-2 shrink-0">
                          <span className="text-[10px] font-bold" style={{ color: 'var(--muted)' }}>
                            {appeal ? `Appeal ${appeal.status.replace('_', ' ')}` : 'Not appealed'}
                          </span>
                          {!appeal && (
                            <button type="button" onClick={() => setAppealTarget({ contentType: decision.contentType, contentId: decision.contentId })} className="px-3 py-1.5 rounded-lg border text-[11px] font-bold cursor-pointer" style={{ borderColor: 'var(--border)' }}>
                              Appeal
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                }) : (
                  <p className="text-xs py-5 text-center" style={{ color: 'var(--muted)' }}>No current moderation decisions affecting your content.</p>
                )}
              </div>

              <div className="rounded-2xl border bg-white dark:bg-slate-900 p-4" style={{ borderColor: 'var(--border)' }}>
                <h2 className="text-sm font-bold mb-3" style={{ color: 'var(--ink)' }}><Clock3 /> Appeal history</h2>
                {moderation.appeals.length ? moderation.appeals.map((appeal) => (
                  <div key={appeal.id} className="rounded-xl border p-3 mb-2" style={{ borderColor: 'var(--border)' }}>
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <p className="text-xs font-bold" style={{ color: 'var(--ink)' }}>{appeal.contentType} appeal</p>
                        <p className="text-[10px]" style={{ color: 'var(--muted)' }}>Submitted {formatDate(appeal.submittedAt)}</p>
                      </div>
                      <span className="text-[10px] font-extrabold uppercase px-2 py-1 rounded-full bg-slate-100 dark:bg-slate-800" style={{ color: 'var(--muted)' }}>{appeal.status.replace('_', ' ')}</span>
                    </div>
                    {appeal.finalReason && <p className="text-[11px] mt-2" style={{ color: 'var(--muted)' }}>{appeal.finalReason}</p>}
                  </div>
                )) : (
                  <p className="text-xs py-5 text-center" style={{ color: 'var(--muted)' }}>No appeals submitted.</p>
                )}
              </div>
            </section>
          )}

          {activeTab === 'circles' && (
            <section className="dashboard-library dashboard-memberships">
              {circles.length ? circles.map((circle) => (
                <article key={circle.id} className="rounded-2xl border bg-white dark:bg-slate-900 p-4" style={{ borderColor: 'var(--border)' }}>
                  <div className="flex items-start gap-3">
                    <Avatar
                      src={circle.avatar}
                      initials={circle.icon || circle.name?.slice(0, 2).toUpperCase()}
                      color="blue"
                      size="w-10 h-10 text-sm shrink-0"
                    />
                    <div className="min-w-0">
                      <h2 className="text-sm font-bold truncate" style={{ color: 'var(--ink)' }}>{circle.name}</h2>
                      <p className="text-[11px] mt-1" style={{ color: 'var(--muted)' }}>
                        {circle.membersCount || 0} members · {circle.role || 'member'}
                      </p>
                    </div>
                    <div className="circle-access">
                      <button type="button" onClick={() => navigate(`/circles/${circle.id}`)} className="px-3 py-1.5 rounded-lg border text-[11px] font-bold shrink-0 cursor-pointer" style={{ borderColor: 'var(--border)' }}>
                        {['owner', 'admin', 'moderator'].includes(circle.role) ? 'Manage Circle' : 'Open Circle'}
                      </button>
                      {['owner', 'admin', 'moderator'].includes(circle.role) && (
                        <span className="text-[9px]" style={{ color: 'var(--muted)' }}>Management stays in the Circle</span>
                      )}
                    </div>
                  </div>
                </article>
              )) : (
                <DashboardEmpty icon={Layers} title="You haven’t joined a circle yet"><button type="button" onClick={() => navigate('/circles')}>Explore circles <ArrowRight /></button></DashboardEmpty>
              )}
            </section>
          )}

        </>
      )}
      </DashboardFrame>

      {viewingPost && (
        <PostModal
          post={viewingPost}
          isOpen={Boolean(viewingPost)}
          onClose={() => setViewingPost(null)}
          onLike={handleViewingPostLike}
          onSave={handleViewingPostSave}
          onComment={() => {}}
        />
      )}

      <CreateModal
        isOpen={Boolean(contentEditor)}
        editItem={contentEditor}
        onClose={() => setContentEditor(null)}
        onItemUpdated={(saved) => {
          setContent((items) =>
            items.map((item) =>
              item.id === contentEditor?.id
                ? {
                    ...item,
                    title: saved?.title || item.title,
                    body: saved?.body || item.body,
                    preview: saved?.body || item.preview,
                    imageUrl: saved?.imageUrl ?? item.imageUrl,
                    tags: saved?.tags ?? item.tags,
                    category: saved?.category ?? item.category,
                    updatedAt: saved?.updatedAt || new Date().toISOString(),
                  }
                : item
            )
          );
          showToast?.('Content updated');
        }}
      />

      {draftEditor && (
        <div className="fixed inset-0 z-[80] bg-black/40 flex items-center justify-center p-4" onMouseDown={(event) => event.target === event.currentTarget && setDraftEditor(null)}>
          <form onSubmit={(event) => { event.preventDefault(); saveDashboardDraft(); }} className="w-full max-w-xl rounded-2xl border bg-white dark:bg-slate-900 p-5 shadow-xl space-y-3 max-h-[90vh] overflow-y-auto" style={{ borderColor: 'var(--border)' }}>
            <div>
              <h2 className="text-sm font-bold" style={{ color: 'var(--ink)' }}>
                {draftEditor.id ? 'Continue' : 'New'} {draftEditor.contentType} draft
              </h2>
              <p className="text-[11px] mt-1" style={{ color: 'var(--muted)' }}>This work stays private until you publish it.</p>
            </div>
            {draftEditor.contentType === 'discussion' && (
              <input
                value={draftEditor.title}
                maxLength={255}
                onChange={(event) => setDraftEditor((current) => ({ ...current, title: event.target.value }))}
                placeholder="Discussion title"
                className="w-full rounded-xl border bg-transparent px-3 py-2 text-xs"
                style={{ borderColor: 'var(--border)', color: 'var(--ink)' }}
              />
            )}
            {draftEditor.contentType === 'post' && (
              <input
                value={draftEditor.title}
                maxLength={255}
                onChange={(event) => setDraftEditor((current) => ({ ...current, title: event.target.value }))}
                placeholder="Post title (optional)"
                className="w-full rounded-xl border bg-transparent px-3 py-2 text-xs"
                style={{ borderColor: 'var(--border)', color: 'var(--ink)' }}
              />
            )}
            <textarea
              value={draftEditor.body}
              onChange={(event) => setDraftEditor((current) => ({ ...current, body: event.target.value }))}
              rows={9}
              maxLength={20000}
              placeholder="Write your draft…"
              className="w-full rounded-xl border bg-transparent px-3 py-2 text-xs"
              style={{ borderColor: 'var(--border)', color: 'var(--ink)' }}
            />
            <input
              type={draftEditor.imageUrl?.startsWith('/media/') ? 'text' : 'url'}
              value={draftEditor.imageUrl}
              onChange={(event) => setDraftEditor((current) => ({ ...current, imageUrl: event.target.value }))}
              placeholder="Optional image URL"
              className="w-full rounded-xl border bg-transparent px-3 py-2 text-xs"
              style={{ borderColor: 'var(--border)', color: 'var(--ink)' }}
            />
            {draftEditor.contentType === 'discussion' && (
              <input
                value={draftEditor.category}
                maxLength={100}
                onChange={(event) => setDraftEditor((current) => ({ ...current, category: event.target.value }))}
                placeholder="Category"
                className="w-full rounded-xl border bg-transparent px-3 py-2 text-xs"
                style={{ borderColor: 'var(--border)', color: 'var(--ink)' }}
              />
            )}
            <input
              value={draftEditor.tagsText}
              onChange={(event) => setDraftEditor((current) => ({ ...current, tagsText: event.target.value }))}
              placeholder="Tags separated by commas"
              className="w-full rounded-xl border bg-transparent px-3 py-2 text-xs"
              style={{ borderColor: 'var(--border)', color: 'var(--ink)' }}
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setDraftEditor(null)} className="px-3.5 py-2 rounded-xl border text-xs font-bold cursor-pointer" style={{ borderColor: 'var(--border)' }}>Cancel</button>
              <button type="submit" disabled={draftSaving} className="px-3.5 py-2 rounded-xl bg-[#3f5ce8] text-white text-xs font-bold cursor-pointer disabled:opacity-50">
                {draftSaving ? 'Saving…' : 'Save draft'}
              </button>
            </div>
          </form>
        </div>
      )}

      {appealTarget && (
        <div className="fixed inset-0 z-[80] bg-black/40 flex items-center justify-center p-4" onMouseDown={(event) => event.target === event.currentTarget && setAppealTarget(null)}>
          <div className="w-full max-w-md rounded-2xl border bg-white dark:bg-slate-900 p-5 shadow-xl" style={{ borderColor: 'var(--border)' }}>
            <h2 className="text-sm font-bold" style={{ color: 'var(--ink)' }}>Submit an appeal</h2>
            <p className="text-xs mt-1" style={{ color: 'var(--muted)' }}>Explain why this moderation decision should be reviewed.</p>
            <textarea
              value={appealReason}
              onChange={(event) => setAppealReason(event.target.value)}
              rows={5}
              minLength={20}
              maxLength={2000}
              className="mt-4 w-full rounded-xl border bg-transparent px-3 py-2 text-xs outline-none"
              style={{ borderColor: 'var(--border)', color: 'var(--ink)' }}
              placeholder="Include relevant context..."
            />
            <div className="flex justify-end gap-2 mt-3">
              <button type="button" onClick={() => setAppealTarget(null)} className="px-3.5 py-2 rounded-xl border text-xs font-bold cursor-pointer" style={{ borderColor: 'var(--border)' }}>Cancel</button>
              <button type="button" disabled={submittingAppeal || appealReason.trim().length < 20} onClick={submitAppeal} className="dashboard-tab is-active disabled:opacity-50">
                {submittingAppeal ? 'Submitting...' : 'Submit appeal'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
