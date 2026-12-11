import { useEffect, useRef, useState } from 'react';
import { useNavigate, useOutletContext } from 'react-router-dom';
import {
  LayoutDashboard,
  FileText,
  DraftingCompass,
  ShieldAlert,
  Layers,
  Settings,
  Plus,
  MessageSquare,
  BookOpen,
  Heart,
  Users,
  Trash2,
  ExternalLink,
  Pencil,
  Bell,
  TrendingUp,
  ArrowUpRight,
  Clock3,
  ArrowRight,
  CircleAlert,
  ThumbsUp,
  ChevronRight,
} from 'lucide-react';
import { apiGet, apiPatch, apiPost, apiDelete } from '../api/client';
import Avatar from '../components/common/Avatar';
import { useAuth } from '../hooks/useAuth';

const TABS = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'content', label: 'My Content', icon: FileText },
  { id: 'drafts', label: 'Drafts', icon: DraftingCompass },
  { id: 'moderation', label: 'Moderation & Appeals', icon: ShieldAlert },
  { id: 'circles', label: 'My Circles', icon: Layers },
  { id: 'settings', label: 'Account Settings', icon: Settings },
];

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
  const [contentSaving, setContentSaving] = useState(false);
  const [moderation, setModeration] = useState({ decisions: [], appeals: [] });
  const [circles, setCircles] = useState([]);
  const [account, setAccount] = useState(null);
  const [privacy, setPrivacy] = useState({
    profileVisibility: 'public',
    whoCanMessageMe: 'everyone',
    readReceipts: true,
  });
  const [privacySaving, setPrivacySaving] = useState(false);
  const [passwordFields, setPasswordFields] = useState({
    currentPassword: '',
    newPassword: '',
    confirmPassword: '',
  });
  const [passwordSaving, setPasswordSaving] = useState(false);
  const [preferences, setPreferences] = useState({
    replies: true,
    likes: true,
    follows: true,
    mentions: true,
  });
  const [appealTarget, setAppealTarget] = useState(null);
  const [appealReason, setAppealReason] = useState('');
  const [submittingAppeal, setSubmittingAppeal] = useState(false);
  const [savingPreferences, setSavingPreferences] = useState(false);

  useEffect(() => {
    let active = true;
    Promise.all([
      apiGet('/dashboard/overview'),
      apiGet('/dashboard/content?type=all&limit=20'),
      apiGet('/dashboard/drafts?limit=50'),
      apiGet('/knowledge/drafts'),
      apiGet('/dashboard/moderation'),
      apiGet('/circles/joined'),
      apiGet('/notifications/preferences'),
      apiGet('/users/me'),
    ])
      .then(([overviewRes, contentRes, genericDraftsRes, draftsRes, moderationRes, circlesRes, preferencesRes, accountRes]) => {
        if (!active) return;
        setOverview(overviewRes);
        setContent(contentRes?.content || []);
        setContentHasMore(Boolean(contentRes?.hasMore));
        setGenericDrafts(genericDraftsRes?.drafts || []);
        setDrafts(draftsRes?.drafts || []);
        setModeration(moderationRes || { decisions: [], appeals: [] });
        setCircles(circlesRes?.circles || []);
        setPreferences(preferencesRes?.preferences || {
          replies: true,
          likes: true,
          follows: true,
          mentions: true,
        });
        const accountData = accountRes?.user || accountRes;
        setAccount(accountData);
        setPrivacy(accountData?.privacy || {
          profileVisibility: 'public',
          whoCanMessageMe: 'everyone',
          readReceipts: true,
        });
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

  const openContent = (item) => {
    if (item.type === 'post') navigate(`/discover?postId=${encodeURIComponent(item.id)}`);
    if (item.type === 'discussion') navigate(`/discussions/${item.id}`);
    if (item.type === 'knowledge') navigate(`/knowledge/${item.id}`);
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

  const saveContentEdit = async () => {
    if (!contentEditor) return;
    if (!contentEditor.body.trim()) {
      showToast?.('Content cannot be empty');
      return;
    }
    if (contentEditor.type === 'discussion' && !contentEditor.title.trim()) {
      showToast?.('Discussions require a title');
      return;
    }
    setContentSaving(true);
    try {
      const endpoint = contentEditor.type === 'post'
        ? `/posts/${contentEditor.id}`
        : `/discussions/${contentEditor.id}`;
      const response = await apiPatch(endpoint, {
        title: contentEditor.title.trim(),
        body: contentEditor.body.trim(),
      });
      const saved = response?.post || response?.discussion;
      setContent((items) => items.map((item) => (
        item.id === contentEditor.id
          ? {
            ...item,
            title: saved?.title || item.title,
            body: saved?.body || contentEditor.body,
            preview: saved?.body || contentEditor.body,
            updatedAt: saved?.updatedAt || new Date().toISOString(),
          }
          : item
      )));
      setContentEditor(null);
      showToast?.('Content updated');
    } catch (err) {
      showToast?.(err.message || 'Unable to update content');
    } finally {
      setContentSaving(false);
    }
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

  const updatePrivacySetting = async (key, value) => {
    const previous = privacy;
    const next = { ...privacy, [key]: value };
    setPrivacy(next);
    setPrivacySaving(true);
    try {
      const response = await apiPatch('/users/me/privacy', { [key]: value });
      setPrivacy((current) => ({ ...current, ...response.privacy }));
      showToast?.('Privacy settings saved');
    } catch (err) {
      setPrivacy(previous);
      showToast?.(err.message || 'Unable to save privacy settings');
    } finally {
      setPrivacySaving(false);
    }
  };

  const submitPasswordChange = async (event) => {
    event.preventDefault();
    if (passwordFields.newPassword !== passwordFields.confirmPassword) {
      showToast?.('New passwords do not match');
      return;
    }
    setPasswordSaving(true);
    try {
      await apiPatch('/auth/password', {
        currentPassword: passwordFields.currentPassword,
        newPassword: passwordFields.newPassword,
      });
      setPasswordFields({ currentPassword: '', newPassword: '', confirmPassword: '' });
      showToast?.('Password updated');
    } catch (err) {
      showToast?.(err.message || 'Unable to update password');
    } finally {
      setPasswordSaving(false);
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

  const updatePreference = async (key) => {
    const next = { ...preferences, [key]: !preferences[key] };
    setPreferences(next);
    setSavingPreferences(true);
    try {
      const res = await apiPatch('/notifications/preferences', next);
      setPreferences(res.preferences);
    } catch (err) {
      setPreferences(preferences);
      showToast?.(err.message || 'Unable to update preferences');
    } finally {
      setSavingPreferences(false);
    }
  };

  const stats = overview?.stats;
  const role = account?.platformRole || account?.role || user?.platformRole || user?.role || 'user';
  const isStandardUser = !['admin', 'moderator'].includes(role);
  const performanceColors = {
    post: '#625bd4',
    discussion: '#ed8377',
    knowledge: '#46a58c',
  };
  const engagementByType = (overview?.topContent || []).reduce((totals, item) => {
    const type = item.type || 'other';
    totals[type] = (totals[type] || 0) + (Number(item.engagement) || 0);
    return totals;
  }, {});
  const performanceTotal = Object.values(engagementByType).reduce((total, value) => total + value, 0);
  let chartOffset = 0;
  const donutStops = Object.entries(engagementByType)
    .filter(([, value]) => value > 0)
    .map(([type, value]) => {
      const start = (chartOffset / performanceTotal) * 100;
      chartOffset += value;
      const end = (chartOffset / performanceTotal) * 100;
      return `${performanceColors[type] || '#9b8aca'} ${start}% ${end}%`;
    });
  const donutBackground = performanceTotal
    ? `conic-gradient(${donutStops.join(', ')})`
    : 'conic-gradient(var(--border) 0deg 360deg)';

  return (
    <div className={`dashboard-shell ${isStandardUser ? 'is-standard-user' : 'is-staff-user'} pb-20 w-full max-w-[1180px] mx-auto space-y-5`}>
      <div className="dashboard-heading">
        <div>
          <div className="dashboard-eyebrow">
            PRIVATE WORKSPACE
          </div>
          <h1 style={{ color: 'var(--ink)' }}>
            User Dashboard
          </h1>
          <p style={{ color: 'var(--muted)' }}>
            Your activity and content performance at a glance.
          </p>
        </div>
      </div>

      <div className="dashboard-tabs" role="tablist">
        {TABS.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={activeTab === id}
            onClick={() => setActiveTab(id)}
            className={`dashboard-tab ${activeTab === id ? 'is-active' : ''}`}
          >
            <Icon className="w-3.5 h-3.5" />
            {label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="rounded-2xl border p-8 lantern-skeleton h-64" style={{ borderColor: 'var(--border)' }} />
      ) : (
        <>
          {activeTab === 'overview' && (
            <div className="dashboard-overview">
              <div className="dashboard-stat-grid">
                {[
                  ['Posts', stats?.publishedPosts || 0, FileText, 'Published', 'content'],
                  ['Discussions', stats?.discussionsCreated || 0, MessageSquare, 'Started', 'content'],
                  ['Knowledge', stats?.publishedKnowledge || 0, BookOpen, 'Resources', 'knowledge'],
                  ['Followers', stats?.followers || 0, Users, 'Community', 'followers'],
                ].map(([label, value, Icon, caption, tone]) => (
                  <button
                    key={label}
                    type="button"
                    className="dashboard-stat-card"
                    onClick={() => {
                      if (tone === 'knowledge') setActiveTab('content');
                      if (tone === 'followers') navigate('/people');
                      if (tone === 'content') setActiveTab('content');
                    }}
                  >
                    <div className={`dashboard-stat-icon ${tone}`}>
                      <Icon />
                    </div>
                    <div>
                      <span className="dashboard-stat-label">{label}</span>
                      <strong>{value}</strong>
                      <span className="dashboard-stat-caption">{caption}</span>
                    </div>
                    <ArrowUpRight className="dashboard-stat-arrow" />
                  </button>
                ))}
              </div>

              <div className="dashboard-primary-grid">
                <section className="dashboard-panel performance-panel">
                  <div className="dashboard-panel-heading">
                    <div>
                      <span className="dashboard-panel-kicker"><TrendingUp /> Content performance</span>
                      <h2 style={{ color: 'var(--ink)' }}>Content Performance</h2>
                    </div>
                    <button type="button" onClick={() => setActiveTab('content')} className="dashboard-text-action">
                      View all <ArrowRight />
                    </button>
                  </div>
                  {overview?.topContent?.length ? (
                    <>
                      <div className="dashboard-donut-panel">
                        <div
                          className="dashboard-donut"
                          role="img"
                          aria-label={`Top content engagement: ${performanceTotal.toLocaleString()} total`}
                          style={{ background: donutBackground }}
                          title="Engagement split by content type"
                        >
                          <div className="dashboard-donut-center">
                            <strong>{performanceTotal.toLocaleString()}</strong>
                            <span>Total engagement</span>
                          </div>
                        </div>
                        <div className="dashboard-donut-legend">
                          {Object.entries(engagementByType).map(([type, value]) => (
                            <div className="dashboard-donut-legend-row" key={type}>
                              <span className="dashboard-donut-legend-label">
                                <span className="dashboard-donut-swatch" style={{ backgroundColor: performanceColors[type] || '#9b8aca' }} />
                                <span>{type}</span>
                              </span>
                              <strong>{value.toLocaleString()}</strong>
                              <small>{performanceTotal ? `${Math.round((value / performanceTotal) * 100)}%` : '0%'}</small>
                            </div>
                          ))}
                          <p>Engagement across your top content</p>
                        </div>
                      </div>
                      <div className="dashboard-performance-list">
                        {overview.topContent.slice(0, 4).map((item) => {
                          const ContentIcon = item.type === 'knowledge'
                            ? BookOpen
                            : item.type === 'discussion'
                              ? MessageSquare
                              : FileText;
                          return (
                            <button
                              key={`${item.type}-${item.id}`}
                              type="button"
                              onClick={() => openContent(item)}
                              className="dashboard-content-row"
                            >
                              <span className={`dashboard-content-icon ${item.type}`}><ContentIcon /></span>
                              <span className="dashboard-content-row-copy">
                                <span className="dashboard-performance-type">{item.type}</span>
                                <strong style={{ color: 'var(--ink)' }}>{item.title}</strong>
                              </span>
                              <span className="dashboard-content-row-count">
                                <Heart />
                                {item.engagement}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </>
                  ) : (
                    <div className="dashboard-empty">
                      <TrendingUp />
                      <p style={{ color: 'var(--muted)' }}>Publish content to see performance here.</p>
                    </div>
                  )}
                </section>

                <section className="dashboard-panel activity-panel">
                  <div className="dashboard-panel-heading">
                    <div>
                      <span className="dashboard-panel-kicker"><Clock3 /> Live updates</span>
                      <h2 style={{ color: 'var(--ink)' }}>Recent activity</h2>
                    </div>
                    <button type="button" onClick={() => navigate('/notifications')} className="dashboard-text-action">
                      View all <ArrowRight />
                    </button>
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
                            onClick={() => navigate('/notifications')}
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
              </div>

              <div className="dashboard-secondary-grid">
                <section className="dashboard-panel circles-panel">
                  <div className="dashboard-panel-heading">
                    <div>
                      <span className="dashboard-panel-kicker"><Users /> Community</span>
                      <h2 style={{ color: 'var(--ink)' }}>Your Circles</h2>
                    </div>
                    <button type="button" onClick={() => setActiveTab('circles')} className="dashboard-text-action">
                      View all <ArrowRight />
                    </button>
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

                <section className="dashboard-panel quick-actions-panel">
                  <div className="dashboard-panel-heading">
                    <div>
                      <span className="dashboard-panel-kicker"><Plus /> Shortcuts</span>
                      <h2 style={{ color: 'var(--ink)' }}>Quick actions</h2>
                    </div>
                  </div>
                  <div className="dashboard-quick-grid">
                    <button type="button" onClick={() => onOpenCreate?.('Post')} className="dashboard-action"><Pencil /> <span>Create Post</span></button>
                    <button type="button" onClick={() => onOpenCreate?.('Discussion')} className="dashboard-action"><MessageSquare /> <span>Start Discussion</span></button>
                    <button type="button" onClick={() => navigate('/knowledge/studio')} className="dashboard-action"><BookOpen /> <span>Write Knowledge</span></button>
                  </div>
                </section>
              </div>
            </div>
          )}

          {activeTab === 'content' && (
            <section className="space-y-3">
              <div className="flex gap-2 overflow-x-auto no-scrollbar">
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
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                      contentType === value
                        ? 'bg-[#3f5ce8] text-white'
                        : 'border'
                    }`}
                    style={contentType !== value ? { borderColor: 'var(--border)', color: 'var(--muted)' } : undefined}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {contentLoading ? (
                <div className="rounded-2xl border p-8 text-center text-xs" style={{ borderColor: 'var(--border)', color: 'var(--muted)' }}>Loading content…</div>
              ) : content.length ? (
                content.map((item) => (
                  <article key={`${item.type}-${item.id}`} className={`dashboard-owned-content-card ${item.type}`}>
                    <div className="dashboard-owned-content-layout">
                      <button type="button" onClick={() => openContent(item)} className="dashboard-owned-content-main">
                        <div className="dashboard-owned-content-badges">
                          <span className="dashboard-owned-type">{item.type}</span>
                          <span className="dashboard-owned-status">{item.status}</span>
                        </div>
                        <h2 style={{ color: 'var(--ink)' }}>{item.title}</h2>
                        <p className="dashboard-owned-preview" style={{ color: 'var(--muted)' }}>{item.preview}</p>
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
                ))
              ) : (
                <div className="rounded-2xl border p-10 text-center text-xs" style={{ borderColor: 'var(--border)', color: 'var(--muted)' }}>
                  No content in this category.
                </div>
              )}
              <div className="flex items-center justify-between pt-2">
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
            <section className="space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex gap-2 overflow-x-auto no-scrollbar">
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
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                        draftFilter === value ? 'bg-[#3f5ce8] text-white' : 'border'
                      }`}
                      style={draftFilter !== value ? { borderColor: 'var(--border)', color: 'var(--muted)' } : undefined}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <div className="flex gap-2 shrink-0">
                  <button type="button" onClick={() => startDraft('post')} className="px-3 py-2 rounded-xl border text-xs font-bold cursor-pointer" style={{ borderColor: 'var(--border)' }}>
                    New Post draft
                  </button>
                  <button type="button" onClick={() => startDraft('discussion')} className="px-3 py-2 rounded-xl border text-xs font-bold cursor-pointer" style={{ borderColor: 'var(--border)' }}>
                    New Discussion draft
                  </button>
                  <button type="button" onClick={() => navigate('/knowledge/studio')} className="px-3 py-2 rounded-xl bg-[#e66c68] text-white text-xs font-bold cursor-pointer">
                    New Knowledge
                  </button>
                </div>
              </div>
              {[
                ...genericDrafts.map((draft) => ({ ...draft, type: draft.contentType })),
                ...drafts.map((draft) => ({ ...draft, type: 'knowledge' })),
              ]
                .filter((draft) => draftFilter === 'all' || draft.type === draftFilter)
                .sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt))
                .map((draft) => (
                <article key={draft.id} className="rounded-2xl border bg-white dark:bg-slate-900 p-4 flex items-center justify-between gap-3" style={{ borderColor: 'var(--border)' }}>
                  <button type="button" onClick={() => draft.type === 'knowledge' ? navigate(`/knowledge/studio/${draft.id}`) : editDashboardDraft(draft)} className="text-left min-w-0 cursor-pointer">
                    <span className="text-[10px] font-extrabold uppercase" style={{ color: 'var(--accent)' }}>{draft.type}</span>
                    <h2 className="text-sm font-bold truncate" style={{ color: 'var(--ink)' }}>{draft.title || 'Untitled draft'}</h2>
                    <p className="text-[10px] mt-1" style={{ color: 'var(--muted)' }}>Updated {formatDate(draft.updatedAt)}</p>
                  </button>
                  <div className="flex gap-1 shrink-0">
                    <button type="button" onClick={() => draft.type === 'knowledge' ? navigate(`/knowledge/studio/${draft.id}`) : editDashboardDraft(draft)} className="w-8 h-8 rounded-lg border flex items-center justify-center cursor-pointer" style={{ borderColor: 'var(--border)' }} title="Continue"><Pencil className="w-3.5 h-3.5" /></button>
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
              {draftFilter === 'all' && drafts.length + genericDrafts.length === 0 && (
                <div className="rounded-2xl border p-10 text-center text-xs" style={{ borderColor: 'var(--border)', color: 'var(--muted)' }}>
                  You have no unfinished drafts.
                </div>
              )}
              {draftFilter !== 'all' && ![
                ...genericDrafts.map((draft) => draft.contentType),
                ...drafts.map(() => 'knowledge'),
              ].includes(draftFilter) && (
                <div className="rounded-2xl border p-8 text-center text-xs" style={{ borderColor: 'var(--border)', color: 'var(--muted)' }}>
                  No {draftFilter} drafts.
                </div>
              )}
            </section>
          )}

          {activeTab === 'moderation' && (
            <section className="space-y-4">
              <div className="rounded-2xl border bg-white dark:bg-slate-900 p-4" style={{ borderColor: 'var(--border)' }}>
                <h2 className="text-sm font-bold mb-3" style={{ color: 'var(--ink)' }}>Moderation decisions</h2>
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
                <h2 className="text-sm font-bold mb-3" style={{ color: 'var(--ink)' }}>Appeal history</h2>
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
            <section className="grid grid-cols-1 sm:grid-cols-2 gap-3">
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
                    <div className="ml-auto flex flex-col items-end gap-1">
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
                <div className="sm:col-span-2 rounded-2xl border p-10 text-center text-xs" style={{ borderColor: 'var(--border)', color: 'var(--muted)' }}>
                  You have not joined any Circles.
                </div>
              )}
            </section>
          )}

          {activeTab === 'settings' && (
            <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="rounded-2xl border bg-white dark:bg-slate-900 p-4" style={{ borderColor: 'var(--border)' }}>
                <h2 className="text-sm font-bold" style={{ color: 'var(--ink)' }}>Account information</h2>
                <div className="mt-3 space-y-2 text-xs">
                  <p><span className="font-bold" style={{ color: 'var(--muted)' }}>Username: </span><span style={{ color: 'var(--ink)' }}>@{account?.username || '—'}</span></p>
                  <p><span className="font-bold" style={{ color: 'var(--muted)' }}>Email: </span><span style={{ color: 'var(--ink)' }}>{account?.email || '—'}</span></p>
                  <p className="text-[11px]" style={{ color: 'var(--muted)' }}>
                    Email {account?.emailVerifiedAt ? 'verified' : 'not verified'}
                  </p>
                </div>
                <button type="button" onClick={() => navigate('/profile')} className="px-3.5 py-2 rounded-xl border text-xs font-bold flex items-center gap-1.5 cursor-pointer" style={{ borderColor: 'var(--border)' }}>
                  <Pencil className="w-3.5 h-3.5" /> Edit Profile
                </button>
              </div>

              <div className="rounded-2xl border bg-white dark:bg-slate-900 p-4" style={{ borderColor: 'var(--border)' }}>
                <h2 className="text-sm font-bold" style={{ color: 'var(--ink)' }}>Privacy</h2>
                <div className="mt-3 space-y-3">
                  <label className="block text-xs font-semibold" style={{ color: 'var(--ink)' }}>
                    Profile visibility
                    <select
                      value={privacy.profileVisibility}
                      disabled={privacySaving}
                      onChange={(event) => updatePrivacySetting('profileVisibility', event.target.value)}
                      className="mt-1 w-full rounded-lg border bg-transparent px-3 py-2"
                      style={{ borderColor: 'var(--border)' }}
                    >
                      <option value="public">Public</option>
                      <option value="followers">Followers only</option>
                      <option value="private">Private</option>
                    </select>
                  </label>
                  <label className="block text-xs font-semibold" style={{ color: 'var(--ink)' }}>
                    Who can message me
                    <select
                      value={privacy.whoCanMessageMe}
                      disabled={privacySaving}
                      onChange={(event) => updatePrivacySetting('whoCanMessageMe', event.target.value)}
                      className="mt-1 w-full rounded-lg border bg-transparent px-3 py-2"
                      style={{ borderColor: 'var(--border)' }}
                    >
                      <option value="everyone">Everyone</option>
                      <option value="peopleIFollow">People I follow</option>
                      <option value="nobody">Nobody</option>
                    </select>
                  </label>
                  <button
                    type="button"
                    disabled={privacySaving}
                    onClick={() => updatePrivacySetting('readReceipts', !privacy.readReceipts)}
                    className="w-full flex items-center justify-between rounded-lg border px-3 py-2 text-xs font-semibold cursor-pointer"
                    style={{ borderColor: 'var(--border)', color: 'var(--ink)' }}
                  >
                    <span>Read receipts</span>
                    <span className={`w-8 h-4 rounded-full p-0.5 ${privacy.readReceipts ? 'bg-[#3f5ce8]' : 'bg-slate-300'}`}>
                      <span className={`block w-3 h-3 rounded-full bg-white transition-transform ${privacy.readReceipts ? 'translate-x-4' : ''}`} />
                    </span>
                  </button>
                </div>
              </div>

              <div className="rounded-2xl border bg-white dark:bg-slate-900 p-4" style={{ borderColor: 'var(--border)' }}>
                <h2 className="text-sm font-bold" style={{ color: 'var(--ink)' }}>Password and security</h2>
                <p className="text-xs mt-1 mb-3" style={{ color: 'var(--muted)' }}>Change your password using your current password.</p>
                <form onSubmit={submitPasswordChange} className="space-y-2">
                  <input
                    type="password"
                    autoComplete="current-password"
                    value={passwordFields.currentPassword}
                    onChange={(event) => setPasswordFields((current) => ({ ...current, currentPassword: event.target.value }))}
                    placeholder="Current password"
                    required
                    className="w-full rounded-lg border bg-transparent px-3 py-2 text-xs"
                    style={{ borderColor: 'var(--border)' }}
                  />
                  <input
                    type="password"
                    autoComplete="new-password"
                    minLength={8}
                    maxLength={128}
                    value={passwordFields.newPassword}
                    onChange={(event) => setPasswordFields((current) => ({ ...current, newPassword: event.target.value }))}
                    placeholder="New password (at least 8 characters)"
                    required
                    className="w-full rounded-lg border bg-transparent px-3 py-2 text-xs"
                    style={{ borderColor: 'var(--border)' }}
                  />
                  <input
                    type="password"
                    autoComplete="new-password"
                    minLength={8}
                    maxLength={128}
                    value={passwordFields.confirmPassword}
                    onChange={(event) => setPasswordFields((current) => ({ ...current, confirmPassword: event.target.value }))}
                    placeholder="Confirm new password"
                    required
                    className="w-full rounded-lg border bg-transparent px-3 py-2 text-xs"
                    style={{ borderColor: 'var(--border)' }}
                  />
                  <button type="submit" disabled={passwordSaving} className="px-3.5 py-2 rounded-xl bg-[#3f5ce8] text-white text-xs font-bold cursor-pointer disabled:opacity-50">
                    {passwordSaving ? 'Updating…' : 'Update password'}
                  </button>
                </form>
              </div>

              <div className="rounded-2xl border bg-white dark:bg-slate-900 p-4" style={{ borderColor: 'var(--border)' }}>
                <h2 className="text-sm font-bold" style={{ color: 'var(--ink)' }}>Notification preferences</h2>
                <p className="text-xs mt-1" style={{ color: 'var(--muted)' }}>These preferences are saved to your account.</p>
                <div className="mt-3 space-y-2">
                  {[
                    ['replies', 'Replies and contributions'],
                    ['likes', 'Likes and upvotes'],
                    ['follows', 'New followers'],
                    ['mentions', 'Mentions'],
                  ].map(([key, label]) => (
                    <button key={key} type="button" disabled={savingPreferences} onClick={() => updatePreference(key)} className="w-full flex items-center justify-between rounded-xl border px-3 py-2.5 text-xs font-semibold cursor-pointer" style={{ borderColor: 'var(--border)', color: 'var(--ink)' }}>
                      <span>{label}</span>
                      <span className={`w-8 h-4 rounded-full p-0.5 ${preferences[key] ? 'bg-[#3f5ce8]' : 'bg-slate-300'}`}>
                        <span className={`block w-3 h-3 rounded-full bg-white transition-transform ${preferences[key] ? 'translate-x-4' : ''}`} />
                      </span>
                    </button>
                  ))}
                </div>
                <button type="button" onClick={() => navigate('/notifications')} className="mt-3 text-xs font-bold text-[#3f5ce8] cursor-pointer hover:underline">
                  Open Notifications
                </button>
              </div>
            </section>
          )}
        </>
      )}

      {contentEditor && (
        <div className="fixed inset-0 z-[80] bg-black/40 flex items-center justify-center p-4" onMouseDown={(event) => event.target === event.currentTarget && setContentEditor(null)}>
          <form onSubmit={(event) => { event.preventDefault(); saveContentEdit(); }} className="w-full max-w-xl rounded-2xl border bg-white dark:bg-slate-900 p-5 shadow-xl space-y-3" style={{ borderColor: 'var(--border)' }}>
            <h2 className="text-sm font-bold" style={{ color: 'var(--ink)' }}>Edit {contentEditor.type}</h2>
            {contentEditor.type === 'discussion' && (
              <input
                value={contentEditor.title}
                maxLength={255}
                onChange={(event) => setContentEditor((current) => ({ ...current, title: event.target.value }))}
                placeholder="Discussion title"
                required
                className="w-full rounded-xl border bg-transparent px-3 py-2 text-xs"
                style={{ borderColor: 'var(--border)', color: 'var(--ink)' }}
              />
            )}
            {contentEditor.type === 'post' && (
              <input
                value={contentEditor.title}
                maxLength={255}
                onChange={(event) => setContentEditor((current) => ({ ...current, title: event.target.value }))}
                placeholder="Post title (optional)"
                className="w-full rounded-xl border bg-transparent px-3 py-2 text-xs"
                style={{ borderColor: 'var(--border)', color: 'var(--ink)' }}
              />
            )}
            <textarea
              value={contentEditor.body}
              onChange={(event) => setContentEditor((current) => ({ ...current, body: event.target.value }))}
              rows={9}
              required
              className="w-full rounded-xl border bg-transparent px-3 py-2 text-xs"
              style={{ borderColor: 'var(--border)', color: 'var(--ink)' }}
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setContentEditor(null)} className="px-3.5 py-2 rounded-xl border text-xs font-bold cursor-pointer" style={{ borderColor: 'var(--border)' }}>Cancel</button>
              <button type="submit" disabled={contentSaving} className="px-3.5 py-2 rounded-xl bg-[#3f5ce8] text-white text-xs font-bold cursor-pointer disabled:opacity-50">
                {contentSaving ? 'Saving…' : 'Save changes'}
              </button>
            </div>
          </form>
        </div>
      )}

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
              type="url"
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
              <button type="button" disabled={submittingAppeal || appealReason.trim().length < 20} onClick={submitAppeal} className="px-3.5 py-2 rounded-xl bg-[#e66c68] text-white text-xs font-bold cursor-pointer disabled:opacity-50">
                {submittingAppeal ? 'Submitting...' : 'Submit appeal'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
