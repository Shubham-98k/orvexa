import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { getDashboardLabels } from '../utils/dashboardLabels';
import { apiGet, apiPatch, apiDelete } from '../api/client';
import PostCard from '../components/discover/PostCard';
import { FeedSkeleton } from '../components/discover/FeedSkeleton';
import ReportModerationCard from '../components/common/ReportModerationCard';
import {
  LayoutDashboard,
  BarChart3,
  Flag,
  Users,
  ShieldAlert,
  History,
  CheckCircle,
  XCircle,
  Search,
  ShieldCheck,
  RefreshCw,
  Eye,
  Trash2,
  X,
  ExternalLink,
  Home,
  ArrowLeft,
  Menu,
  Sun,
  Moon,
  Bell,
  PanelLeftClose,
  PanelLeftOpen,
  TrendingUp,
  MessageSquare,
  Activity,
  ArrowRight,
  Scale,
} from 'lucide-react';

const ROLE_DISPLAY_NAMES = {
  admin: 'Platform Admin',
  moderator: 'Platform Moderator',
  user: 'Member',
};

const ROLE_SHORT_NAMES = {
  admin: 'Admin',
  moderator: 'Moderator',
  user: 'Member',
};

const formatAuditDescription = (log) => {
  const prevRole = log?.metadata?.previousRole;
  const nextRole = log?.metadata?.newRole;
  if (prevRole && nextRole && (log.metadata?.username || log.reason)) {
    const handle = log.metadata?.username ? `@${log.metadata.username}` : 'user';
    return `Changed ${handle}'s role from ${ROLE_SHORT_NAMES[prevRole] || prevRole} to ${ROLE_SHORT_NAMES[nextRole] || nextRole}.`;
  }
  return log?.reason || log?.action || '';
};

const TAB_TITLES = {
  overview: 'Overview',
  analytics: 'Analytics',
  reports: 'Moderation Queue',
  appeals: 'Content Appeals',
  users: 'User Management',
  roles: 'Roles & Permissions',
  audit: 'Audit Logs',
};

export default function AdminView() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin' || user?.platformRole === 'admin';
  const isModerator = user?.role === 'moderator' || user?.platformRole === 'moderator';
  const isStaff = isAdmin || isModerator;
  const labels = getDashboardLabels(user) || {
    title: 'Admin Dashboard',
    overview: 'Admin Overview',
    badge: 'Platform Admin',
  };

  const [activeTab, setActiveTab] = useState('overview');
  const [overview, setOverview] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Shell & Theme state
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [cmdOpen, setCmdOpen] = useState(false);
  const [cmdQuery, setCmdQuery] = useState('');
  const [isDark, setIsDark] = useState(() => document.documentElement.classList.contains('dark'));

  // User management state (server-side pagination, debounced search & filtering)
  const [adminUsers, setAdminUsers] = useState([]);
  const [userSearch, setUserSearch] = useState('');
  const [debouncedUserSearch, setDebouncedUserSearch] = useState('');
  const [userFilter, setUserFilter] = useState('all');
  const [userPage, setUserPage] = useState(1);
  const [usersTotal, setUsersTotal] = useState(0);
  const [usersTotalPages, setUsersTotalPages] = useState(1);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [usersError, setUsersError] = useState('');
  const [confirmUserAction, setConfirmUserAction] = useState(null);
  const [processingUserAction, setProcessingUserAction] = useState(false);
  const usersReqIdRef = useRef(0);

  // User Inspection Modal state
  const [inspectingUser, setInspectingUser] = useState(null);
  const [inspectingData, setInspectingData] = useState(null);
  const [loadingInspect, setLoadingInspect] = useState(false);
  const [inspectActiveTab, setInspectActiveTab] = useState('posts');

  // Delete Prompt Modal
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleteReason, setDeleteReason] = useState('Content violates community guidelines.');
  const [deleting, setDeleting] = useState(false);
  const [activeInspectedPost, setActiveInspectedPost] = useState(null);

  // Moderation queue state (kept separate from overview.recentReports)
  const [reports, setReports] = useState([]);
  const [reportsTotal, setReportsTotal] = useState(0);
  const [reportPage, setReportPage] = useState(1);
  const [reportsTotalPages, setReportsTotalPages] = useState(1);
  const [loadingReports, setLoadingReports] = useState(false);
  const [reportsError, setReportsError] = useState('');
  const [reportActionError, setReportActionError] = useState('');
  const [reportFilter, setReportFilter] = useState('all');
  const [actioningReportId, setActioningReportId] = useState(null);
  const reportsReqIdRef = useRef(0);

  // Content Appeals state
  const [appeals, setAppeals] = useState([]);
  const [loadingAppeals, setLoadingAppeals] = useState(false);
  const [appealsError, setAppealsError] = useState('');
  const [appealActionId, setAppealActionId] = useState(null);
  const [activeAppealDecision, setActiveAppealDecision] = useState(null); // { appealId, status, reason, error }

  const toggleTheme = () => {
    const root = document.documentElement;
    const nextDark = !root.classList.contains('dark');
    root.classList.toggle('dark', nextDark);
    try {
      localStorage.setItem('theme', nextDark ? 'dark' : 'light');
    } catch {
      // ignore storage errors
    }
    setIsDark(nextDark);
  };

  useEffect(() => {
    const onKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCmdOpen((o) => !o);
      } else if (e.key === 'Escape') {
        setCmdOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    if (!isStaff) return;
    document.title = `${labels.title} | Orvexa`;
    return () => {
      document.title = 'Orvexa';
    };
  }, [isStaff, labels.title]);

  // Debounce user search input by 300ms and reset to page 1 when search changes
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedUserSearch(userSearch.trim());
    }, 300);
    return () => clearTimeout(timer);
  }, [userSearch]);

  const loadOverview = useCallback(() => {
    setLoading(true);
    setError('');
    apiGet('/admin/overview')
      .then((data) => {
        setOverview(data);
      })
      .catch((err) => setError(err.message || 'Failed to load dashboard data'))
      .finally(() => setLoading(false));
  }, []);

  const loadReports = useCallback(() => {
    const reqId = ++reportsReqIdRef.current;
    setLoadingReports(true);
    setReportsError('');
    const params = new URLSearchParams({
      page: String(reportPage),
      limit: '10',
    });
    if (reportFilter && reportFilter !== 'all') {
      params.set('status', reportFilter);
    }
    apiGet(`/admin/reports?${params.toString()}`)
      .then((data) => {
        if (reqId !== reportsReqIdRef.current) return;
        const rows = data?.reports || [];
        const total = data?.total ?? 0;
        const totalPages = data?.totalPages ?? Math.max(1, Math.ceil(total / 10));
        if (rows.length === 0 && reportPage > 1 && total > 0) {
          setReportPage(Math.max(1, totalPages));
          return;
        }
        setReports(rows);
        setReportsTotal(total);
        setReportsTotalPages(totalPages);
      })
      .catch((err) => {
        if (reqId !== reportsReqIdRef.current) return;
        setReportsError(err.message || 'Failed to load moderation reports');
      })
      .finally(() => {
        if (reqId === reportsReqIdRef.current) {
          setLoadingReports(false);
        }
      });
  }, [reportFilter, reportPage]);

  const loadUsers = useCallback(() => {
    const reqId = ++usersReqIdRef.current;
    setLoadingUsers(true);
    setUsersError('');
    const params = new URLSearchParams({
      page: String(userPage),
      limit: '20',
    });
    if (debouncedUserSearch) {
      params.set('q', debouncedUserSearch);
    }
    if (['admin', 'moderator', 'user'].includes(userFilter)) {
      params.set('role', userFilter);
    } else if (userFilter === 'suspended') {
      params.set('status', 'suspended');
    }
    apiGet(`/admin/users?${params.toString()}`)
      .then((data) => {
        if (reqId !== usersReqIdRef.current) return;
        const rows = data?.users || [];
        const total = data?.total ?? 0;
        const totalPages = data?.totalPages ?? Math.max(1, Math.ceil(total / 20));
        if ((rows.length === 0 && userPage > 1 && total > 0) || userPage > totalPages) {
          setUserPage(Math.max(1, totalPages));
          return;
        }
        setAdminUsers(rows);
        setUsersTotal(total);
        setUsersTotalPages(totalPages);
      })
      .catch((err) => {
        if (reqId !== usersReqIdRef.current) return;
        setUsersError(err.message || 'Failed to load users');
      })
      .finally(() => {
        if (reqId === usersReqIdRef.current) {
          setLoadingUsers(false);
        }
      });
  }, [debouncedUserSearch, userFilter, userPage]);

  const loadAppeals = useCallback(() => {
    setLoadingAppeals(true);
    setAppealsError('');
    apiGet('/admin/appeals')
      .then((res) => setAppeals(res?.appeals || []))
      .catch((err) => setAppealsError(err.message || 'Failed to load appeals'))
      .finally(() => setLoadingAppeals(false));
  }, []);

  const handleRefresh = useCallback(() => {
    if (activeTab === 'users') {
      loadUsers();
    } else if (activeTab === 'reports') {
      loadReports();
    } else if (activeTab === 'appeals') {
      loadAppeals();
    } else {
      loadOverview();
    }
  }, [activeTab, loadOverview, loadUsers, loadReports, loadAppeals]);

  useEffect(() => {
    if (!isStaff) return;
    const t = setTimeout(() => {
      loadOverview();
    }, 0);
    return () => clearTimeout(t);
  }, [isStaff, loadOverview]);

  useEffect(() => {
    if (!isStaff || activeTab !== 'reports') return;
    const t = setTimeout(() => {
      loadReports();
    }, 0);
    return () => clearTimeout(t);
  }, [isStaff, activeTab, loadReports]);

  useEffect(() => {
    if (!isStaff || activeTab !== 'users') return;
    const t = setTimeout(() => {
      loadUsers();
    }, 0);
    return () => clearTimeout(t);
  }, [isStaff, activeTab, loadUsers]);

  useEffect(() => {
    if (!isStaff || activeTab !== 'appeals') return;
    const t = setTimeout(() => {
      loadAppeals();
    }, 0);
    return () => clearTimeout(t);
  }, [isStaff, activeTab, loadAppeals]);

  const handleInspectUser = async (targetUser) => {
    setInspectingUser(targetUser);
    setLoadingInspect(true);
    try {
      const res = await apiGet(`/admin/users/${targetUser.id}/content`);
      setInspectingData(res);
    } catch (err) {
      alert(err.message || 'Failed to load user content');
      setInspectingUser(null);
    } finally {
      setLoadingInspect(false);
    }
  };

  const executeDeleteContent = async () => {
    if (!deleteTarget) return;
    try {
      setDeleting(true);
      const endpoint =
        deleteTarget.type === 'post'
          ? `/admin/posts/${deleteTarget.id}`
          : deleteTarget.type === 'discussion'
            ? `/admin/discussions/${deleteTarget.id}`
            : `/admin/knowledge/${deleteTarget.id}`;

      await apiDelete(endpoint, { reason: deleteReason });

      if (inspectingData) {
        if (deleteTarget.type === 'post') {
          setInspectingData((prev) => ({
            ...prev,
            posts: prev.posts.filter((p) => p.id !== deleteTarget.id),
          }));
        } else if (deleteTarget.type === 'discussion') {
          setInspectingData((prev) => ({
            ...prev,
            discussions: prev.discussions.filter((d) => d.id !== deleteTarget.id),
          }));
        } else if (deleteTarget.type === 'knowledge') {
          setInspectingData((prev) => ({
            ...prev,
            knowledge: prev.knowledge.filter((k) => k.id !== deleteTarget.id),
          }));
        }
      }

      setDeleteTarget(null);
      loadOverview();
      alert('Content removed through moderation.');
    } catch (err) {
      alert(err.message || 'Failed to remove content');
    } finally {
      setDeleting(false);
    }
  };

  const handleReportAction = async (report, { action, reason }) => {
    setActioningReportId(report.id);
    setReportActionError('');
    try {
      const body =
        action === 'remove_content'
          ? { action, actionTaken: reason }
          : { status: 'dismissed', actionTaken: reason };
      await apiPatch(`/admin/reports/${report.id}`, body);
      setReports((prev) =>
        prev.map((r) =>
          r.id === report.id
            ? {
                ...r,
                status: action === 'remove_content' ? 'actioned' : 'dismissed',
                actionTaken: reason,
              }
            : r
        )
      );
      loadOverview();
      if (activeTab === 'reports') {
        if (reports.length <= 1 && reportPage > 1 && reportFilter !== 'all') {
          setReportPage((p) => Math.max(1, p - 1));
        } else {
          loadReports();
        }
      }
      return true;
    } catch (err) {
      if (err?.code === 'REPORT_ALREADY_DECIDED') {
        setReportActionError(
          'This report has already been reviewed by another moderator. The queue has been refreshed.'
        );
        loadReports();
        loadOverview();
      } else {
        setReportActionError(err.message || 'Failed to update report');
      }
      return false;
    } finally {
      setActioningReportId(null);
    }
  };

  const submitAppealDecision = async (appeal, status, rawReason = '') => {
    const trimmedReason = rawReason.trim();
    if (status !== 'under_review' && trimmedReason.length < 5) {
      setActiveAppealDecision({
        appealId: appeal.id,
        status,
        reason: rawReason,
        error: 'Please enter a reason of at least 5 characters.',
      });
      return;
    }
    setAppealActionId(appeal.id);
    setAppealsError('');
    try {
      await apiPatch(`/admin/appeals/${appeal.id}`, { status, reason: trimmedReason });
      if (status === 'under_review') {
        setAppeals((items) =>
          items.map((item) => (item.id === appeal.id ? { ...item, status } : item))
        );
      } else {
        setAppeals((items) => items.filter((item) => item.id !== appeal.id));
        setActiveAppealDecision(null);
      }
      loadOverview();
    } catch (err) {
      if (status !== 'under_review') {
        setActiveAppealDecision((prev) => ({
          ...(prev || { appealId: appeal.id, status, reason: rawReason }),
          error: err.message || 'Failed to review appeal',
        }));
      } else {
        setAppealsError(err.message || 'Failed to review appeal');
      }
    } finally {
      setAppealActionId(null);
    }
  };

  const handleOpenReportedPost = async (report) => {
    try {
      const response = await apiGet(`/posts/${report.targetId}`);
      if (!response?.post) throw new Error('The original post is no longer available.');
      setActiveInspectedPost(response.post);
    } catch (err) {
      alert(err.message || 'Unable to open the reported post.');
    }
  };

  const handleToggleUserStatus = (targetUser) => {
    const nextStatus = targetUser.accountStatus === 'suspended' ? 'active' : 'suspended';
    setConfirmUserAction({ type: 'status', user: targetUser, nextValue: nextStatus });
  };

  const handleRoleChange = (targetUser, nextRole) => {
    if (!isAdmin) {
      alert('Only administrators can promote or change user roles.');
      return;
    }
    if (!nextRole || nextRole === targetUser.platformRole) return;
    setConfirmUserAction({ type: 'role', user: targetUser, nextValue: nextRole });
  };

  const executeConfirmUserAction = async () => {
    if (!confirmUserAction || processingUserAction) return;
    const { type, user: targetUser, nextValue } = confirmUserAction;
    setProcessingUserAction(true);
    try {
      if (type === 'status') {
        await apiPatch(`/admin/users/${targetUser.id}/status`, { status: nextValue });
      } else if (type === 'role') {
        await apiPatch(`/admin/users/${targetUser.id}/role`, { role: nextValue });
      }
      setConfirmUserAction(null);
      loadUsers();
      loadOverview();
    } catch (err) {
      alert(err.message || `Failed to update user ${type}`);
    } finally {
      setProcessingUserAction(false);
    }
  };

  if (!isStaff) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-slate-50 font-sans dark:bg-[#0b0f13]">
        <span className="text-4xl">🔒</span>
        <h2 className="text-lg font-bold text-[#17213f] dark:text-white">Access Denied</h2>
        <p className="text-sm text-[#737b8d] dark:text-slate-400">
          You need administrator or moderator privileges to view this page.
        </p>
        <Link
          to="/app"
          className="mt-2 rounded-xl bg-teal-600 px-4 py-2 text-xs font-bold text-white hover:bg-teal-700"
        >
          Back to Orvexa
        </Link>
      </div>
    );
  }

  const pendingCount =
    overview?.stats?.pendingReports ??
    reports.filter((r) => r.status === 'pending').length;

  const navGroups = [
    {
      title: 'Overview & Insights',
      items: [
        { id: 'overview', label: 'Overview', icon: LayoutDashboard },
        { id: 'analytics', label: 'Analytics', icon: BarChart3 },
      ],
    },
    {
      title: 'Community',
      items: [
        { id: 'reports', label: 'Moderation Queue', icon: Flag, badge: pendingCount },
        { id: 'appeals', label: 'Content Appeals', icon: Scale, badge: appeals.length },
      ],
    },
    {
      title: 'Members & System',
      items: [
        { id: 'users', label: 'User Management', icon: Users },
        { id: 'roles', label: 'Roles & Permissions', icon: ShieldAlert },
        { id: 'audit', label: 'Audit Logs', icon: History },
      ],
    },
  ];

  const initials = (user?.displayName || user?.username || 'AD')
    .split(' ')
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const totalContentCount =
    (overview?.stats?.posts ?? 0) +
    (overview?.stats?.discussions ?? 0) +
    (overview?.stats?.knowledge ?? 0);

  const dailyAnalytics = overview?.analytics?.daily || [];
  const last7Days = dailyAnalytics.slice(-7);
  const max7DayTotal = Math.max(...last7Days.map((d) => d.total || 0), 1);
  const max30DayUsers = Math.max(...dailyAnalytics.map((d) => d.users || 0), 1);
  const totals30d = dailyAnalytics.reduce(
    (acc, d) => ({
      users: acc.users + (d.users || 0),
      posts: acc.posts + (d.posts || 0),
      discussions: acc.discussions + (d.discussions || 0),
      knowledge: acc.knowledge + (d.knowledge || 0),
      total: acc.total + (d.total || 0),
    }),
    { users: 0, posts: 0, discussions: 0, knowledge: 0, total: 0 }
  );
  const overviewRecentReports = overview?.recentReports || [];

  const renderSidebarBody = (isCompact = false) => (
    <div className="flex h-full flex-col justify-between border-r border-slate-200 bg-white text-slate-700 dark:border-slate-800 dark:bg-[#0d1117] dark:text-slate-300">
      <div className="overflow-y-auto">
        <div className="flex h-14 items-center justify-between border-b border-slate-200 px-4 dark:border-slate-800">
          <button
            type="button"
            onClick={() => setActiveTab('overview')}
            className="flex items-center gap-2.5 overflow-hidden text-left cursor-pointer"
          >
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-teal-600 text-white shadow-xs">
              <ShieldCheck className="h-4 w-4" />
            </span>
            {!isCompact && (
              <div className="leading-tight">
                <span className="block text-sm font-extrabold tracking-tight text-slate-900 dark:text-white">
                  ORVE<span className="text-teal-600 dark:text-teal-400">XA</span>
                </span>
                <span className="block text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  {labels.title}
                </span>
              </div>
            )}
          </button>
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 lg:hidden dark:hover:bg-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-5 px-3 py-4">
          {navGroups.map((group) => (
            <div key={group.title}>
              {!isCompact && (
                <p className="mb-1.5 px-3 text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                  {group.title}
                </p>
              )}
              <nav className="space-y-1">
                {group.items.map(({ id, label, icon: Icon, badge }) => {
                  const isActive = activeTab === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      title={isCompact ? label : undefined}
                      onClick={() => {
                        setActiveTab(id);
                        setMobileOpen(false);
                      }}
                      className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-sm font-medium transition cursor-pointer ${
                        isActive
                          ? 'border-l-2 border-teal-600 bg-teal-50 text-teal-700 dark:border-teal-400 dark:bg-teal-500/15 dark:text-teal-300'
                          : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/70 dark:hover:text-slate-100'
                      }`}
                    >
                      <span className="flex items-center gap-3 truncate">
                        <Icon className="h-4 w-4 shrink-0" />
                        {!isCompact && <span className="truncate">{label}</span>}
                      </span>
                      {!isCompact && typeof badge === 'number' && badge > 0 && (
                        <span className="rounded-full bg-rose-500 px-2 py-0.5 text-[11px] font-semibold text-white">
                          {badge}
                        </span>
                      )}
                    </button>
                  );
                })}
              </nav>
            </div>
          ))}
        </div>
      </div>

      {/* Bottom User Card */}
      <div className="border-t border-slate-200 p-3 dark:border-slate-800">
        <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 p-2.5 dark:border-slate-800 dark:bg-[#11161c]">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-200 text-xs font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-200">
              {initials}
            </span>
            {!isCompact && (
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                  {user?.displayName || user?.username || 'Staff'}
                </p>
                <p className="truncate text-[11px] capitalize text-slate-500 dark:text-slate-400">
                  {labels.badge}
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-slate-50 font-sans text-slate-900 dark:bg-[#0b0f13] dark:text-slate-100">
      {/* Desktop Sidebar */}
      <aside className={`hidden shrink-0 transition-all duration-200 lg:block ${collapsed ? 'w-18' : 'w-64'}`}>
        <div className="sticky top-0 h-screen">
          {renderSidebarBody(collapsed)}
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div className="fixed inset-0 bg-slate-950/60" onClick={() => setMobileOpen(false)} />
          <div className="relative z-50 w-64 max-w-[82vw]">
            {renderSidebarBody(false)}
          </div>
        </div>
      )}

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Bar */}
        <header className="sticky top-0 z-20 flex h-14 items-center justify-between border-b border-slate-200 bg-white/95 px-4 backdrop-blur sm:px-6 dark:border-slate-800 dark:bg-[#0d1117]/95">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 lg:hidden dark:text-slate-400 dark:hover:bg-slate-800"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>

            <button
              type="button"
              onClick={() => setCollapsed((c) => !c)}
              className="hidden rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 lg:inline-flex dark:text-slate-400 dark:hover:bg-slate-800 cursor-pointer"
              title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            >
              {collapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
            </button>

            <button
              type="button"
              onClick={() => navigate(-1)}
              className="hidden rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 sm:inline-flex dark:text-slate-400 dark:hover:bg-slate-800 cursor-pointer"
              title="Go back"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>

            <Link
              to="/app"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-[#161b22] dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <Home className="h-3.5 w-3.5 text-teal-600 dark:text-teal-400" />
              <span>Homepage</span>
            </Link>

            <div className="hidden items-center gap-1.5 pl-1 text-xs text-slate-400 sm:flex">
              <span>{labels.title}</span>
              <span>/</span>
              <span className="font-semibold text-slate-800 dark:text-slate-100">
                {TAB_TITLES[activeTab] || 'Overview'}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setCmdOpen(true)}
              className="hidden items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-500 transition hover:bg-slate-100 md:inline-flex dark:border-slate-800 dark:bg-[#161b22] dark:text-slate-400 dark:hover:bg-slate-800 cursor-pointer"
            >
              <Search className="h-3.5 w-3.5" />
              <span>Search...</span>
              <kbd className="rounded border border-slate-300 px-1 text-[10px] font-semibold dark:border-slate-700">
                Ctrl K
              </kbd>
            </button>

            <button
              type="button"
              onClick={handleRefresh}
              title={`Refresh ${TAB_TITLES[activeTab] || 'dashboard'}`}
              aria-label={`Refresh ${TAB_TITLES[activeTab] || 'dashboard'}`}
              className="rounded-lg border border-slate-200 bg-white p-2 text-slate-600 transition hover:bg-slate-50 dark:border-slate-800 dark:bg-[#161b22] dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
            >
              <RefreshCw className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('reports')}
              title="Pending reports"
              className="relative rounded-lg border border-slate-200 bg-white p-2 text-slate-600 transition hover:bg-slate-50 dark:border-slate-800 dark:bg-[#161b22] dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
            >
              <Bell className="h-4 w-4" />
              {pendingCount > 0 && (
                <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-bold text-white">
                  {pendingCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
              className="rounded-lg border border-slate-200 bg-white p-2 text-amber-500 transition hover:bg-slate-50 dark:border-slate-800 dark:bg-[#161b22] dark:text-amber-400 dark:hover:bg-slate-800 cursor-pointer"
            >
              {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4 text-slate-700" />}
            </button>

            <div className="hidden items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 sm:flex dark:border-slate-800 dark:bg-[#161b22] dark:text-slate-200">
              <span>{initials}</span>
            </div>
          </div>
        </header>

        {/* Main Content Area */}
        <main className="flex-1 p-4 sm:p-6">
          <div className="mx-auto max-w-6xl space-y-6">
            {error && (
              <div className="flex items-center justify-between gap-3 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-xs font-semibold text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
                <span>{error}</span>
                <button
                  type="button"
                  onClick={loadOverview}
                  className="shrink-0 rounded-lg bg-rose-600 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-rose-700 cursor-pointer"
                >
                  Retry
                </button>
              </div>
            )}

            {/* OVERVIEW TAB */}
            {activeTab === 'overview' && (
              <div className="space-y-6">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <span className="flex h-11 w-11 items-center justify-center rounded-xl border border-teal-200 bg-teal-50 text-teal-600 dark:border-teal-500/30 dark:bg-teal-500/15 dark:text-teal-400">
                      <LayoutDashboard className="h-5 w-5" />
                    </span>
                    <div>
                      <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
                        {labels.overview}
                      </h1>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        A clear view of community activity, moderation queue, and platform health.
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => setActiveTab('analytics')}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-3.5 py-2 text-xs font-bold text-slate-950 transition hover:bg-amber-300 cursor-pointer"
                  >
                    <TrendingUp className="h-4 w-4" />
                    Full Analytics
                  </button>
                </div>

                {loading ? (
                  <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                    {[1, 2, 3, 4].map((n) => (
                      <div
                        key={n}
                        className="h-28 animate-pulse rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#11161c]"
                      />
                    ))}
                  </div>
                ) : (
                  <>
                    {/* 4 KPI StatCards */}
                    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                      {[
                        {
                          title: 'Total Users',
                          value: overview?.stats?.users ?? 0,
                          sub: 'Registered community members',
                          icon: Users,
                        },
                        {
                          title: 'Published Content',
                          value: totalContentCount,
                          sub: `${overview?.stats?.posts ?? 0} posts • ${overview?.stats?.discussions ?? 0} discussions`,
                          icon: MessageSquare,
                        },
                        {
                          title: 'Pending Reports',
                          value: pendingCount,
                          sub: pendingCount > 0 ? 'Requires moderation review' : 'Queue is clear',
                          icon: Flag,
                          highlight: pendingCount > 0,
                        },
                        {
                          title: 'Active Circles',
                          value: overview?.stats?.circles ?? 0,
                          sub: `${overview?.stats?.knowledge ?? 0} knowledge guides`,
                          icon: Activity,
                        },
                      ].map((card) => {
                        const Icon = card.icon;
                        return (
                          <div
                            key={card.title}
                            className={`rounded-2xl border p-5 transition ${
                              card.highlight
                                ? 'border-rose-300 bg-rose-50/70 dark:border-rose-500/40 dark:bg-rose-500/10'
                                : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-[#11161c]'
                            }`}
                          >
                            <div className="flex items-center justify-between">
                              <p
                                className={`text-xs font-medium uppercase tracking-wider ${
                                  card.highlight
                                    ? 'text-rose-700 dark:text-rose-300'
                                    : 'text-slate-500 dark:text-slate-400'
                                }`}
                              >
                                {card.title}
                              </p>
                              <span
                                className={`flex h-9 w-9 items-center justify-center rounded-xl ${
                                  card.highlight
                                    ? 'bg-rose-100 text-rose-600 dark:bg-rose-500/20 dark:text-rose-400'
                                    : 'bg-teal-50 text-teal-600 dark:bg-teal-500/15 dark:text-teal-400'
                                }`}
                              >
                                <Icon className="h-4.5 w-4.5" />
                              </span>
                            </div>
                            <p
                              className={`mt-3 text-3xl font-bold ${
                                card.highlight
                                  ? 'text-rose-900 dark:text-rose-200'
                                  : 'text-slate-900 dark:text-white'
                              }`}
                            >
                              {card.value}
                            </p>
                            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                              {card.sub}
                            </p>
                          </div>
                        );
                      })}
                    </div>

                    {/* Weekly Engagement Chart + Needs Attention */}
                    <div className="grid gap-6 lg:grid-cols-3">
                      <section className="rounded-2xl border border-slate-200 bg-white p-5 lg:col-span-2 dark:border-slate-800 dark:bg-[#11161c]">
                        <div className="flex items-center justify-between">
                          <div>
                            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                              Weekly Community Engagement
                            </h2>
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                              Posts, discussions & knowledge contributions over the last 7 days
                            </p>
                          </div>
                          <span className="rounded-lg bg-teal-50 px-2.5 py-1 text-xs font-semibold text-teal-700 dark:bg-teal-500/15 dark:text-teal-300">
                            Last 7 Days
                          </span>
                        </div>

                        {last7Days.length === 0 || last7Days.every((d) => (d.total || 0) === 0) ? (
                          <div className="mt-6 flex h-48 items-center justify-center rounded-xl border border-dashed border-slate-200 text-xs text-slate-400 dark:border-slate-800">
                            No platform content activity recorded in the last 7 days.
                          </div>
                        ) : (
                          <div className="mt-6 flex h-48 items-end gap-3 px-2">
                            {last7Days.map((day) => {
                              const count = day.total || 0;
                              const heightPct = count > 0 ? Math.max(8, Math.round((count / max7DayTotal) * 100)) : 0;
                              const dayLabel = new Date(`${day.date}T00:00:00`).toLocaleDateString(undefined, {
                                weekday: 'short',
                              });
                              return (
                                <div key={day.date} className="flex flex-1 flex-col items-center gap-2">
                                  <div className="flex h-36 w-full flex-col items-center justify-end">
                                    <span className="mb-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                                      {count}
                                    </span>
                                    <div
                                      style={{ height: `${heightPct}%` }}
                                      title={`${day.date}: ${count} items`}
                                      className="w-full max-w-10 rounded-t-lg bg-gradient-to-t from-teal-600 to-emerald-400 transition-all"
                                    />
                                  </div>
                                  <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                                    {dayLabel}
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </section>

                      <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#11161c]">
                        <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                          Needs Your Attention
                        </h2>
                        <div className="mt-4 space-y-3">
                          <button
                            type="button"
                            onClick={() => setActiveTab('reports')}
                            className="block w-full rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-left transition hover:border-teal-400 dark:border-slate-800 dark:bg-[#161b22] dark:hover:border-teal-500/50 cursor-pointer"
                          >
                            <p className="text-sm font-semibold text-slate-900 dark:text-white">
                              {pendingCount} Pending Reports
                            </p>
                            <p className="mt-0.5 text-xs text-teal-600 dark:text-teal-400">
                              Review flagged content →
                            </p>
                          </button>
                          <button
                            type="button"
                            onClick={() => setActiveTab('users')}
                            className="block w-full rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-left transition hover:border-teal-400 dark:border-slate-800 dark:bg-[#161b22] dark:hover:border-teal-500/50 cursor-pointer"
                          >
                            <p className="text-sm font-semibold text-slate-900 dark:text-white">
                              {overview?.stats?.users ?? 0} Registered Members
                            </p>
                            <p className="mt-0.5 text-xs text-teal-600 dark:text-teal-400">
                              Inspect user content & roles →
                            </p>
                          </button>
                          <button
                            type="button"
                            onClick={() => setActiveTab('audit')}
                            className="block w-full rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-left transition hover:border-teal-400 dark:border-slate-800 dark:bg-[#161b22] dark:hover:border-teal-500/50 cursor-pointer"
                          >
                            <p className="text-sm font-semibold text-slate-900 dark:text-white">
                              Audit Trail
                            </p>
                            <p className="mt-0.5 text-xs text-teal-600 dark:text-teal-400">
                              View recent staff activity →
                            </p>
                          </button>
                        </div>
                      </section>
                    </div>

                    {/* 2-Column Bottom Preview: Recent Flagged & Recent Audit Trail */}
                    <div className="grid gap-6 lg:grid-cols-2">
                      <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#11161c]">
                        <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
                          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                            Recent Flagged Content
                          </h2>
                          <button
                            type="button"
                            onClick={() => setActiveTab('reports')}
                            className="inline-flex items-center gap-1 text-xs font-medium text-teal-600 hover:text-teal-700 dark:text-teal-400 cursor-pointer"
                          >
                            View queue <ArrowRight className="h-3.5 w-3.5" />
                          </button>
                        </div>
                        {overviewRecentReports.length > 0 ? (
                          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                            {overviewRecentReports.slice(0, 4).map((r) => (
                              <li key={r.id} className="py-3 flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <p className="truncate text-sm font-medium text-slate-800 dark:text-slate-100">
                                    {r.reason}
                                  </p>
                                  <p className="text-xs text-slate-500 dark:text-slate-400">
                                    {r.targetType} • Reported by {r.reporterName || 'Member'}
                                  </p>
                                </div>
                                <span className="shrink-0 rounded-full bg-rose-100 px-2 py-0.5 text-xs font-semibold capitalize text-rose-700 dark:bg-rose-500/20 dark:text-rose-300">
                                  {r.status}
                                </span>
                              </li>
                            ))}
                          </ul>
                        ) : (
                          <p className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">
                            No flagged content in queue.
                          </p>
                        )}
                      </section>

                      <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#11161c]">
                        <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
                          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                            Recent Audit Trail
                          </h2>
                          <button
                            type="button"
                            onClick={() => setActiveTab('audit')}
                            className="inline-flex items-center gap-1 text-xs font-medium text-teal-600 hover:text-teal-700 dark:text-teal-400 cursor-pointer"
                          >
                            View logs <ArrowRight className="h-3.5 w-3.5" />
                          </button>
                        </div>
                        {overview?.recentAudit?.length > 0 ? (
                          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                            {overview.recentAudit.slice(0, 4).map((log) => (
                              <li key={log.id} className="flex items-start justify-between gap-2 py-3 text-xs">
                                <div className="min-w-0">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <span className="font-semibold text-slate-900 dark:text-white">
                                      {log.actorName || 'Staff'}
                                    </span>
                                    {log.actorRole && (
                                      <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                                        — {ROLE_DISPLAY_NAMES[log.actorRole] || log.actorRole}
                                      </span>
                                    )}
                                  </div>
                                  <p className="truncate text-[11px] text-slate-600 dark:text-slate-300 mt-0.5">
                                    {formatAuditDescription(log)}
                                  </p>
                                </div>
                                <span className="shrink-0 text-[11px] text-slate-400">
                                  {new Date(log.createdAt).toLocaleString()}
                                </span>
                              </li>
                            ))}
                          </ul>
                        ) : (
                          <p className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">
                            No recent audit entries.
                          </p>
                        )}
                      </section>
                    </div>
                  </>
                )}
              </div>
            )}

            {/* ANALYTICS TAB */}
            {activeTab === 'analytics' && (
              <div className="space-y-6">
                <div className="flex items-center gap-3">
                  <span className="flex h-11 w-11 items-center justify-center rounded-xl border border-teal-200 bg-teal-50 text-teal-600 dark:border-teal-500/30 dark:bg-teal-500/15 dark:text-teal-400">
                    <BarChart3 className="h-5 w-5" />
                  </span>
                  <div>
                    <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
                      Platform Analytics
                    </h1>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Actual 30-day activity, new member growth, and daily breakdown from PostgreSQL.
                    </p>
                  </div>
                </div>

                {/* Last 30 days summary */}
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
                  {[
                    { label: 'New Members (30d)', val: totals30d.users },
                    { label: 'Posts (30d)', val: totals30d.posts },
                    { label: 'Discussions (30d)', val: totals30d.discussions },
                    { label: 'Knowledge (30d)', val: totals30d.knowledge },
                    { label: 'Total Activity (30d)', val: totals30d.total },
                  ].map((m) => (
                    <div
                      key={m.label}
                      className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#11161c]"
                    >
                      <p className="text-[11px] font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        {m.label}
                      </p>
                      <p className="mt-2 text-2xl font-bold text-slate-900 dark:text-white">
                        {m.val}
                      </p>
                    </div>
                  ))}
                </div>

                <div className="grid gap-6 lg:grid-cols-2">
                  {/* New Member Growth (30d) */}
                  <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#11161c]">
                    <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                      New Member Growth (Last 30 Days)
                    </h2>
                    {dailyAnalytics.length === 0 || totals30d.users === 0 ? (
                      <div className="mt-4 flex h-40 items-center justify-center rounded-xl border border-dashed border-slate-200 text-xs text-slate-400 dark:border-slate-800">
                        No new member signups in the last 30 days.
                      </div>
                    ) : (
                      <div className="mt-4 flex h-40 items-end gap-1">
                        {dailyAnalytics.map((day) => {
                          const h = day.users > 0 ? Math.max(8, Math.round((day.users / max30DayUsers) * 100)) : 0;
                          return (
                            <div
                              key={day.date}
                              style={{ height: `${h}%` }}
                              title={`${day.date}: ${day.users} new members`}
                              className="flex-1 rounded-t bg-indigo-500/85 hover:bg-indigo-400 transition-all"
                            />
                          );
                        })}
                      </div>
                    )}
                  </section>

                  {/* Last 7 Days Content Activity */}
                  <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#11161c]">
                    <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                      Last 7 Days of Content Activity
                    </h2>
                    {last7Days.length === 0 || last7Days.every((d) => (d.total || 0) === 0) ? (
                      <div className="mt-4 flex h-40 items-center justify-center rounded-xl border border-dashed border-slate-200 text-xs text-slate-400 dark:border-slate-800">
                        No content published in the last 7 days.
                      </div>
                    ) : (
                      <div className="mt-4 flex h-40 items-end gap-3">
                        {last7Days.map((day) => {
                          const count = day.total || 0;
                          const h = count > 0 ? Math.max(8, Math.round((count / max7DayTotal) * 100)) : 0;
                          return (
                            <div key={day.date} className="flex flex-1 flex-col items-center gap-1.5">
                              <div className="flex h-32 w-full flex-col items-center justify-end">
                                <span className="mb-1 text-[10px] text-slate-500">{count}</span>
                                <div
                                  style={{ height: `${h}%` }}
                                  className="w-full max-w-8 rounded-t bg-teal-500"
                                />
                              </div>
                              <span className="text-[11px] text-slate-500">{day.date.slice(5)}</span>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </section>
                </div>

                {/* Daily Activity Breakdown */}
                <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#11161c]">
                  <div className="border-b border-slate-100 px-5 py-3.5 dark:border-slate-800">
                    <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                      Daily Activity Breakdown
                    </h2>
                  </div>
                  {dailyAnalytics.length === 0 ? (
                    <div className="p-8 text-center text-xs text-slate-400">
                      No daily activity data available.
                    </div>
                  ) : (
                    <div className="max-h-72 overflow-y-auto">
                      <table className="min-w-full divide-y divide-slate-100 text-left text-xs dark:divide-slate-800">
                        <thead className="sticky top-0 bg-slate-50 text-[11px] font-bold uppercase text-slate-500 dark:bg-[#0d1117] dark:text-slate-400">
                          <tr>
                            <th className="px-4 py-2.5">Date</th>
                            <th className="px-4 py-2.5 text-right">New Users</th>
                            <th className="px-4 py-2.5 text-right">Posts</th>
                            <th className="px-4 py-2.5 text-right">Discussions</th>
                            <th className="px-4 py-2.5 text-right">Knowledge</th>
                            <th className="px-4 py-2.5 text-right">Total Content</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                          {[...dailyAnalytics].reverse().map((row) => (
                            <tr key={row.date}>
                              <td className="px-4 py-2 font-medium text-slate-800 dark:text-slate-200">
                                {row.date}
                              </td>
                              <td className="px-4 py-2 text-right">{row.users || 0}</td>
                              <td className="px-4 py-2 text-right">{row.posts || 0}</td>
                              <td className="px-4 py-2 text-right">{row.discussions || 0}</td>
                              <td className="px-4 py-2 text-right">{row.knowledge || 0}</td>
                              <td className="px-4 py-2 text-right font-bold text-teal-600 dark:text-teal-400">
                                {row.total || 0}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </section>
              </div>
            )}

            {/* USERS & CONTENT INSPECTION TAB (Server-side Search, Role/Status Filtering & Pagination) */}
            {activeTab === 'users' && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <span className="flex h-11 w-11 items-center justify-center rounded-xl border border-teal-200 bg-teal-50 text-teal-600 dark:border-teal-500/30 dark:bg-teal-500/15 dark:text-teal-400">
                      <Users className="h-5 w-5" />
                    </span>
                    <div>
                      <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
                        User Management & Content Inspection
                      </h1>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Search members, inspect authored content, and manage roles or suspensions. Total: {usersTotal}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                  <div className="relative flex-1">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={userSearch}
                      onChange={(e) => {
                        setUserSearch(e.target.value);
                        setUserPage(1);
                      }}
                      placeholder="Search users by name, username, or email..."
                      className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11161c] text-xs text-slate-900 dark:text-white focus:outline-none focus:border-teal-500"
                    />
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {[
                      { key: 'all', label: 'All' },
                      { key: 'admin', label: 'Admins' },
                      { key: 'moderator', label: 'Moderators' },
                      { key: 'user', label: 'Members' },
                      { key: 'suspended', label: 'Suspended' },
                    ].map((f) => (
                      <button
                        key={f.key}
                        type="button"
                        onClick={() => {
                          setUserFilter(f.key);
                          setUserPage(1);
                        }}
                        className={`px-3 py-1.5 rounded-xl text-[11px] font-bold transition-colors cursor-pointer ${
                          userFilter === f.key
                            ? 'bg-teal-600 text-white'
                            : 'bg-white dark:bg-[#11161c] border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                  {activeInspectedPost && !inspectingUser && (
                    <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11161c] p-4 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-rose-500">Reported post preview</span>
                        <button
                          type="button"
                          onClick={() => setActiveInspectedPost(null)}
                          className="text-xs font-semibold text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white cursor-pointer"
                        >
                          Close
                        </button>
                      </div>
                      <div className="max-w-[596px]">
                        <PostCard
                          post={activeInspectedPost}
                          initialCommentsOpen={true}
                          onPostUpdated={(updated) =>
                            setActiveInspectedPost((prev) =>
                              prev?.id === updated.id ? { ...prev, ...updated } : prev
                            )
                          }
                          onPostDeleted={() => setActiveInspectedPost(null)}
                        />
                      </div>
                    </div>
                  )}

                  {filteredReports.length === 0 ? (
                    <div className="py-16 text-center text-xs text-slate-400 bg-white dark:bg-[#11161c] border border-dashed border-slate-200 dark:border-slate-800 rounded-2xl">
                      ✓ All clear! No moderation reports in this view.
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {filteredReports.map((report) => (
                        <ReportModerationCard
                          key={report.id}
                          report={report}
                          busy={actioningReportId === report.id}
                          onOpenPost={handleOpenReportedPost}
                          onAction={handleReportAction}
                        />
                      ))}
                    </div>
                  )}
                </div>

                {usersError && (
                  <div className="flex items-center justify-between gap-3 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-xs font-semibold text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
                    <span>{usersError}</span>
                    <button
                      type="button"
                      onClick={loadUsers}
                      className="shrink-0 rounded-lg bg-rose-600 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-rose-700 cursor-pointer"
                    >
                      Retry
                    </button>
                  </div>
                )}

                {loadingUsers ? (
                  <div className="bg-white dark:bg-[#11161c] border border-slate-200 dark:border-slate-800 rounded-2xl divide-y divide-slate-100 dark:divide-slate-800">
                    {[1, 2, 3, 4].map((idx) => (
                      <div key={idx} className="p-4 flex items-center justify-between gap-3">
                        <div className="space-y-2 flex-1">
                          <div className="lantern-skeleton h-3.5 w-44 rounded-full" />
                          <div className="lantern-skeleton h-3 w-32 rounded-full" />
                        </div>
                        <div className="lantern-skeleton h-7 w-20 rounded-xl" />
                      </div>
                    ))}
                  </div>
                ) : adminUsers.length === 0 ? (
                  <div className="py-12 text-center text-xs text-slate-400 bg-white dark:bg-[#11161c] border border-dashed border-slate-200 dark:border-slate-800 rounded-2xl">
                    No users found matching your search or filter.
                  </div>
                ) : (
                  <div className="bg-white dark:bg-[#11161c] border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden divide-y divide-slate-100 dark:divide-slate-800">
                    {adminUsers.map((u) => (
                      <div
                        key={u.id}
                        className="p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3"
                      >
                        <div className="space-y-0.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-xs font-bold text-slate-900 dark:text-white">
                              {u.displayName}
                            </span>
                            <span className="text-[11px] text-slate-500 dark:text-slate-400">
                              @{u.username}
                            </span>
                            <span
                              className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded ${
                                u.platformRole === 'admin'
                                  ? 'bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-300'
                                  : u.platformRole === 'moderator'
                                    ? 'bg-amber-100 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300'
                                    : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                              }`}
                            >
                              {u.platformRole}
                            </span>
                            <span
                              className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded ${
                                u.accountStatus === 'suspended'
                                  ? 'bg-red-100 text-red-700 dark:bg-red-500/20 dark:text-red-300'
                                  : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300'
                              }`}
                            >
                              {u.accountStatus || 'active'}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-400">{u.email}</div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 self-end sm:self-auto">
                          <button
                            type="button"
                            onClick={() => handleInspectUser(u)}
                            className="text-[11px] font-bold px-3 py-1.5 rounded-xl bg-teal-50 dark:bg-teal-500/15 text-teal-700 dark:text-teal-300 hover:bg-teal-100 transition-colors cursor-pointer flex items-center gap-1"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>Inspect Content</span>
                          </button>

                          {isAdmin && u.id !== user.id && (
                            <select
                              aria-label={`Change role for ${u.displayName || u.username}`}
                              value={u.platformRole}
                              onChange={(e) => handleRoleChange(u, e.target.value)}
                              className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-bold text-slate-700 focus:border-teal-500 focus:outline-none dark:border-slate-700 dark:bg-[#0d1117] dark:text-slate-200 cursor-pointer"
                            >
                              <option value="user">
                                {u.platformRole === 'user'
                                  ? 'Member'
                                  : u.platformRole === 'moderator'
                                    ? 'Remove Moderator'
                                    : 'Remove Admin'}
                              </option>
                              <option value="moderator">
                                {u.platformRole === 'moderator'
                                  ? 'Moderator'
                                  : u.platformRole === 'admin'
                                    ? 'Change to Moderator'
                                    : 'Make Moderator'}
                              </option>
                              <option value="admin">
                                {u.platformRole === 'admin' ? 'Admin' : 'Make Admin'}
                              </option>
                            </select>
                          )}

                          {isAdmin && u.id !== user.id && (
                            <button
                              type="button"
                              onClick={() => handleToggleUserStatus(u)}
                              className={`text-[11px] font-bold px-3 py-1.5 rounded-xl transition-colors cursor-pointer ${
                                u.accountStatus === 'suspended'
                                  ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                                  : 'bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300'
                              }`}
                            >
                              {u.accountStatus === 'suspended' ? 'Activate' : 'Suspend'}
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {/* User Pagination Bar */}
                <div className="flex items-center justify-between rounded-2xl border border-slate-200 bg-white px-4 py-3 text-xs dark:border-slate-800 dark:bg-[#11161c]">
                  <span className="font-medium text-slate-500 dark:text-slate-400">
                    Page {userPage} of {usersTotalPages} • Total {usersTotal}
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={userPage <= 1 || loadingUsers}
                      onClick={() => setUserPage((p) => Math.max(1, p - 1))}
                      className="rounded-lg border border-slate-200 px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      Previous
                    </button>
                    <button
                      type="button"
                      disabled={userPage >= usersTotalPages || loadingUsers}
                      onClick={() => setUserPage((p) => Math.min(usersTotalPages, p + 1))}
                      className="rounded-lg border border-slate-200 px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      Next
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* MODERATION REPORTS TAB */}
            {activeTab === 'reports' && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <span className="flex h-11 w-11 items-center justify-center rounded-xl border border-teal-200 bg-teal-50 text-teal-600 dark:border-teal-500/30 dark:bg-teal-500/15 dark:text-teal-400">
                      <Flag className="h-5 w-5" />
                    </span>
                    <div>
                      <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
                        Moderation Queue
                      </h1>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Review reported content, dismiss false flags, or remove violating items. Total: {reportsTotal}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {[
                      { key: 'all', label: 'All Reports' },
                      { key: 'pending', label: 'Pending' },
                      { key: 'in_review', label: 'In Review' },
                      { key: 'actioned', label: 'Actioned' },
                      { key: 'dismissed', label: 'Dismissed' },
                    ].map((f) => (
                      <button
                        key={f.key}
                        type="button"
                        onClick={() => {
                          setReportFilter(f.key);
                          setReportPage(1);
                        }}
                        className={`px-3 py-1.5 rounded-xl text-[11px] font-bold transition-colors cursor-pointer ${
                          reportFilter === f.key
                            ? 'bg-teal-600 text-white'
                            : 'bg-white dark:bg-[#11161c] border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                  <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                    Total: {reportsTotal}
                  </span>
                </div>

                {reportActionError && (
                  <div className="flex items-center justify-between gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-xs font-semibold text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300">
                    <span>{reportActionError}</span>
                    <button
                      type="button"
                      onClick={() => setReportActionError('')}
                      className="text-xs underline cursor-pointer"
                    >
                      Dismiss
                    </button>
                  </div>
                )}

                {reportsError && (
                  <div className="flex items-center justify-between gap-3 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-xs font-semibold text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
                    <span>{reportsError}</span>
                    <button
                      type="button"
                      onClick={loadReports}
                      className="shrink-0 rounded-lg bg-rose-600 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-rose-700 cursor-pointer"
                    >
                      Retry
                    </button>
                  </div>
                )}

                {activeInspectedPost && !inspectingUser && (
                  <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11161c] p-4 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-rose-500">Reported post preview</span>
                      <button
                        type="button"
                        onClick={() => setActiveInspectedPost(null)}
                        className="text-xs font-semibold text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white cursor-pointer"
                      >
                        Close
                      </button>
                    </div>
                    <div className="max-w-[596px]">
                      <PostCard
                        post={activeInspectedPost}
                        initialCommentsOpen={true}
                        onPostUpdated={setActiveInspectedPost}
                        onPostDeleted={() => setActiveInspectedPost(null)}
                      />
                    </div>
                  </div>
                )}

                {loadingReports ? (
                  <div className="space-y-3">
                    {[1, 2, 3].map((n) => (
                      <div
                        key={n}
                        className="h-24 animate-pulse rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#11161c]"
                      />
                    ))}
                  </div>
                ) : reports.length === 0 ? (
                  <div className="py-16 text-center text-xs text-slate-400 bg-white dark:bg-[#11161c] border border-dashed border-slate-200 dark:border-slate-800 rounded-2xl">
                    ✓ All clear! No moderation reports in this view.
                  </div>
                ) : (
                  <div className="space-y-3">
                    {reports.map((report) => (
                      <ReportModerationCard
                        key={report.id}
                        report={report}
                        busy={actioningReportId === report.id}
                        onOpenPost={handleOpenReportedPost}
                        onAction={handleReportAction}
                      />
                    ))}
                  </div>
                )}

                {/* Pagination Bar */}
                <div className="flex items-center justify-between rounded-2xl border border-slate-200 bg-white px-4 py-3 text-xs dark:border-slate-800 dark:bg-[#11161c]">
                  <span className="font-medium text-slate-500 dark:text-slate-400">
                    Page {reportPage} of {reportsTotalPages} • Total {reportsTotal}
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={reportPage <= 1 || loadingReports}
                      onClick={() => setReportPage((p) => Math.max(1, p - 1))}
                      className="rounded-lg border border-slate-200 px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      Previous
                    </button>
                    <button
                      type="button"
                      disabled={reportPage >= reportsTotalPages || loadingReports}
                      onClick={() => setReportPage((p) => Math.min(reportsTotalPages, p + 1))}
                      className="rounded-lg border border-slate-200 px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      Next
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* CONTENT APPEALS TAB */}
            {activeTab === 'appeals' && (
              <div className="space-y-4">
                <div className="flex items-center gap-3">
                  <span className="flex h-11 w-11 items-center justify-center rounded-xl border border-teal-200 bg-teal-50 text-teal-600 dark:border-teal-500/30 dark:bg-teal-500/15 dark:text-teal-400">
                    <Scale className="h-5 w-5" />
                  </span>
                  <div>
                    <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
                      Content Appeals
                    </h1>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Review member appeals for moderated or hidden content.
                    </p>
                  </div>
                </div>

                {appealsError && (
                  <div className="flex items-center justify-between gap-3 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-xs font-semibold text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
                    <span>{appealsError}</span>
                    <button
                      type="button"
                      onClick={loadAppeals}
                      className="shrink-0 rounded-lg bg-rose-600 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-rose-700 cursor-pointer"
                    >
                      Retry
                    </button>
                  </div>
                )}

                {loadingAppeals ? (
                  <div className="space-y-3">
                    {[1, 2, 3].map((n) => (
                      <div
                        key={n}
                        className="h-24 animate-pulse rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#11161c]"
                      />
                    ))}
                  </div>
                ) : appeals.length === 0 ? (
                  <div className="py-16 text-center text-xs text-slate-400 bg-white dark:bg-[#11161c] border border-dashed border-slate-200 dark:border-slate-800 rounded-2xl">
                    ✓ No pending content appeals.
                  </div>
                ) : (
                  <div className="space-y-3">
                    {appeals.map((appeal) => {
                      const isDeciding = activeAppealDecision?.appealId === appeal.id;
                      const formattedType = appeal.contentType
                        ? `${appeal.contentType.charAt(0).toUpperCase()}${appeal.contentType.slice(1)}`
                        : 'Content';
                      const submittedLabel = appeal.submittedAt
                        ? new Date(appeal.submittedAt).toLocaleString()
                        : 'Unknown date';
                      return (
                        <div
                          key={appeal.id}
                          className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#11161c]"
                        >
                          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                            <div className="min-w-0 space-y-1.5">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-xs font-bold text-slate-900 dark:text-white">
                                  {formattedType} appeal
                                </span>
                                <span className="rounded bg-amber-100 px-2 py-0.5 text-[10px] font-bold uppercase text-amber-800 dark:bg-amber-500/20 dark:text-amber-300">
                                  {appeal.status?.replaceAll('_', ' ') || 'submitted'}
                                </span>
                              </div>
                              {appeal.contentTitle && (
                                <p className="text-xs font-bold text-slate-900 dark:text-white">
                                  {appeal.contentTitle}
                                </p>
                              )}
                              {appeal.decisionReason && (
                                <p className="text-[11px] text-rose-600 dark:text-rose-400">
                                  Original decision: {appeal.decisionReason}
                                </p>
                              )}
                              <p className="text-xs text-slate-700 dark:text-slate-200">
                                <span className="font-semibold">Appeal reason:</span>{' '}
                                {appeal.appealReason || 'No appeal reason provided.'}
                              </p>
                              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                By <span className="font-semibold text-slate-700 dark:text-slate-200">{appeal.displayName || appeal.username || 'Member'}</span>
                                {appeal.username ? ` (@${appeal.username})` : ''} • {submittedLabel}
                              </p>
                            </div>

                            <div className="flex flex-wrap items-center gap-2 shrink-0">
                              {appeal.status !== 'under_review' && (
                                <button
                                  type="button"
                                  disabled={appealActionId === appeal.id}
                                  onClick={() => submitAppealDecision(appeal, 'under_review')}
                                  className="rounded-xl border border-slate-200 px-3 py-1.5 text-[11px] font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
                                >
                                  Mark Under Review
                                </button>
                              )}
                              <button
                                type="button"
                                disabled={appealActionId === appeal.id}
                                onClick={() =>
                                  setActiveAppealDecision({
                                    appealId: appeal.id,
                                    status: 'accepted',
                                    reason: '',
                                    error: '',
                                  })
                                }
                                className="rounded-xl bg-emerald-600 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
                              >
                                Accept
                              </button>
                              <button
                                type="button"
                                disabled={appealActionId === appeal.id}
                                onClick={() =>
                                  setActiveAppealDecision({
                                    appealId: appeal.id,
                                    status: 'rejected',
                                    reason: '',
                                    error: '',
                                  })
                                }
                                className="rounded-xl bg-rose-600 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-rose-700 disabled:opacity-50 cursor-pointer"
                              >
                                Reject
                              </button>
                            </div>
                          </div>

                          {isDeciding && (
                            <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-700 dark:bg-[#0d1117]">
                              <p className="text-xs font-bold text-slate-900 dark:text-white">
                                {activeAppealDecision.status === 'accepted'
                                  ? 'Accept Appeal'
                                  : 'Reject Appeal'}
                              </p>
                              <label className="mt-2 block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                                Decision reason (minimum 5 characters)
                                <textarea
                                  rows={2}
                                  autoFocus
                                  value={activeAppealDecision.reason}
                                  onChange={(e) =>
                                    setActiveAppealDecision((prev) => ({
                                      ...prev,
                                      reason: e.target.value,
                                      error: '',
                                    }))
                                  }
                                  placeholder={
                                    activeAppealDecision.status === 'accepted'
                                      ? 'Explain why this appeal is accepted...'
                                      : 'Explain why this appeal is rejected...'
                                  }
                                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-teal-500 focus:outline-none dark:border-slate-700 dark:bg-[#11161c] dark:text-white"
                                />
                              </label>
                              {activeAppealDecision.error && (
                                <p className="mt-1.5 text-[11px] font-semibold text-rose-600 dark:text-rose-400">
                                  {activeAppealDecision.error}
                                </p>
                              )}
                              <div className="mt-3 flex justify-end gap-2">
                                <button
                                  type="button"
                                  disabled={appealActionId === appeal.id}
                                  onClick={() => setActiveAppealDecision(null)}
                                  className="rounded-lg px-3 py-1.5 text-[11px] font-bold text-slate-600 hover:bg-slate-200 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
                                >
                                  Cancel
                                </button>
                                <button
                                  type="button"
                                  disabled={appealActionId === appeal.id}
                                  onClick={() =>
                                    submitAppealDecision(
                                      appeal,
                                      activeAppealDecision.status,
                                      activeAppealDecision.reason
                                    )
                                  }
                                  className={`rounded-lg px-3 py-1.5 text-[11px] font-bold text-white disabled:opacity-50 cursor-pointer ${
                                    activeAppealDecision.status === 'accepted'
                                      ? 'bg-emerald-600 hover:bg-emerald-700'
                                      : 'bg-rose-600 hover:bg-rose-700'
                                  }`}
                                >
                                  {appealActionId === appeal.id
                                    ? 'Saving...'
                                    : activeAppealDecision.status === 'accepted'
                                      ? 'Confirm Accept'
                                      : 'Confirm Reject'}
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* ROLES & PERMISSIONS TAB */}
            {activeTab === 'roles' && (
              <div className="space-y-4">
                <div className="flex items-center gap-3">
                  <span className="flex h-11 w-11 items-center justify-center rounded-xl border border-teal-200 bg-teal-50 text-teal-600 dark:border-teal-500/30 dark:bg-teal-500/15 dark:text-teal-400">
                    <ShieldAlert className="h-5 w-5" />
                  </span>
                  <div>
                    <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
                      Roles & Permissions Hierarchy
                    </h1>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Platform Administrators hold platform-wide authority; Moderators & Circle staff receive scoped permissions enforced by the backend.
                    </p>
                  </div>
                </div>

                <div className="bg-white dark:bg-[#11161c] border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="min-w-full divide-y divide-slate-200 dark:divide-slate-800 text-xs text-left">
                      <thead className="bg-slate-50 dark:bg-[#0d1117] text-slate-500 dark:text-slate-400 uppercase font-bold">
                        <tr>
                          <th className="px-4 py-3">Capability</th>
                          <th className="px-4 py-3 text-center">Platform Admin</th>
                          <th className="px-4 py-3 text-center">Platform Moderator</th>
                          <th className="px-4 py-3 text-center">Circle Admin</th>
                          <th className="px-4 py-3 text-center">Circle Moderator</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-slate-800 dark:text-slate-200">
                        {[
                          ['Review Global Moderation Queue', true, true, false, false],
                          ['Review Content Appeals', true, true, false, false],
                          ['Review Circle-Level Reports (Circle Staff Only)', false, false, true, true],
                          ['Remove / Hide Violating Global Content', true, true, false, false],
                          ['Suspend & Reactivate User Accounts', true, false, false, false],
                          ['Appoint or Remove Moderators & Admins', true, false, false, false],
                          ['View Platform Audit Trail', true, true, false, false],
                        ].map(([label, pAdmin, pMod, cAdmin, cMod]) => (
                          <tr key={label}>
                            <td className="px-4 py-3 font-semibold">{label}</td>
                            {[pAdmin, pMod, cAdmin, cMod].map((allowed, idx) => (
                              <td key={idx} className="px-4 py-3 text-center">
                                {allowed ? (
                                  <CheckCircle className="w-4 h-4 text-emerald-500 inline-block" />
                                ) : (
                                  <XCircle className="w-4 h-4 text-slate-300 dark:text-slate-600 inline-block" />
                                )}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}

            {/* AUDIT LOGS TAB */}
            {activeTab === 'audit' && (
              <div className="space-y-4">
                <div className="flex items-center gap-3">
                  <span className="flex h-11 w-11 items-center justify-center rounded-xl border border-teal-200 bg-teal-50 text-teal-600 dark:border-teal-500/30 dark:bg-teal-500/15 dark:text-teal-400">
                    <History className="h-5 w-5" />
                  </span>
                  <div>
                    <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
                      Audit Logs
                    </h1>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Traceable record of administrative and moderation actions.
                    </p>
                  </div>
                </div>

                <div className="bg-white dark:bg-[#11161c] border border-slate-200 dark:border-slate-800 rounded-2xl divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden">
                  {overview?.recentAudit?.length > 0 ? (
                    overview.recentAudit.map((log) => (
                      <div key={log.id} className="p-4 flex flex-col sm:flex-row sm:items-start justify-between gap-2 text-xs">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-bold text-slate-900 dark:text-white">
                              {log.actorName || 'Staff'}
                              {log.actorRole ? ` — ${ROLE_DISPLAY_NAMES[log.actorRole] || log.actorRole}` : ''}
                            </span>
                            <span className="rounded-full bg-teal-50 px-2 py-0.5 text-[11px] font-semibold text-teal-700 dark:bg-teal-500/15 dark:text-teal-300">
                              {log.action}
                            </span>
                            {log.targetType && (
                              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                                ({log.targetType}
                                {log.metadata?.username ? `: @${log.metadata.username}` : log.targetId ? `: ${log.targetId.slice(0, 8)}…` : ''})
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-slate-600 dark:text-slate-300">
                            {formatAuditDescription(log)}
                          </p>
                        </div>
                        <span className="shrink-0 text-[11px] text-slate-400">
                          {new Date(log.createdAt).toLocaleString()}
                        </span>
                      </div>
                    ))
                  ) : (
                    <div className="p-12 text-center text-xs text-slate-400">
                      No audit logs recorded yet.
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </main>
      </div>

      {/* Quick Command Palette (Ctrl+K) */}
      {cmdOpen && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center bg-slate-950/60 p-4 pt-20 backdrop-blur-xs"
          onClick={() => setCmdOpen(false)}
        >
          <div
            className="w-full max-w-lg overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-[#11161c]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-2.5 border-b border-slate-200 px-4 py-3 dark:border-slate-800">
              <Search className="h-4 w-4 text-slate-400" />
              <input
                type="text"
                autoFocus
                value={cmdQuery}
                onChange={(e) => setCmdQuery(e.target.value)}
                placeholder="Jump to dashboard section..."
                className="w-full bg-transparent text-sm text-slate-900 focus:outline-none dark:text-slate-100"
              />
              <button
                type="button"
                onClick={() => setCmdOpen(false)}
                className="text-xs text-slate-400 hover:text-slate-600"
              >
                ESC
              </button>
            </div>
            <div className="max-h-72 overflow-y-auto p-2">
              {navGroups
                .flatMap((g) => g.items)
                .filter((item) =>
                  item.label.toLowerCase().includes(cmdQuery.trim().toLowerCase())
                )
                .map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setActiveTab(item.id);
                        setCmdOpen(false);
                        setCmdQuery('');
                      }}
                      className="flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-left text-sm text-slate-700 transition hover:bg-teal-50 hover:text-teal-700 dark:text-slate-200 dark:hover:bg-teal-500/15 dark:hover:text-teal-300 cursor-pointer"
                    >
                      <span className="flex items-center gap-2.5">
                        <Icon className="h-4 w-4" />
                        {item.label}
                      </span>
                    </button>
                  );
                })}
            </div>
          </div>
        </div>
      )}

      {/* User Content Inspector Modal */}
      {inspectingUser && (
        <div
          onClick={(e) => e.target === e.currentTarget && setInspectingUser(null)}
          className="fixed inset-0 bg-[#17213f]/50 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 z-50 font-sans"
        >
          <div className="bg-white dark:bg-[#11161c] text-slate-900 dark:text-white rounded-3xl p-6 w-full max-w-3xl max-h-[90vh] overflow-y-auto shadow-2xl border border-slate-200 dark:border-slate-800 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  Inspect User Content: {inspectingUser.displayName} (@{inspectingUser.username})
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Role: <b className="uppercase">{inspectingUser.platformRole}</b> · Email: {inspectingUser.email}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInspectingUser(null)}
                className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {loadingInspect ? (
              <div className="py-4">
                <FeedSkeleton count={2} />
              </div>
            ) : !inspectingData ? (
              <div className="py-12 text-center text-xs text-slate-400">Unable to load content</div>
            ) : (
              <div className="space-y-4">
                <div className="flex items-center gap-2 border-b border-slate-100 dark:border-slate-800 pb-2">
                  {[
                    { id: 'posts', label: `Posts (${inspectingData.posts?.length || 0})` },
                    { id: 'discussions', label: `Discussions (${inspectingData.discussions?.length || 0})` },
                    { id: 'knowledge', label: `Knowledge (${inspectingData.knowledge?.length || 0})` },
                  ].map((subTab) => (
                    <button
                      key={subTab.id}
                      type="button"
                      onClick={() => setInspectActiveTab(subTab.id)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                        inspectActiveTab === subTab.id
                          ? 'bg-teal-600 text-white shadow-xs'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {subTab.label}
                    </button>
                  ))}
                </div>

                <div className="space-y-2.5 max-h-[50vh] overflow-y-auto pr-1">
                  {inspectActiveTab === 'posts' && activeInspectedPost && (
                    <div className="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0d1117] space-y-2 mb-3">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-rose-500">Post details</span>
                        <button
                          type="button"
                          onClick={() => setActiveInspectedPost(null)}
                          className="text-xs font-semibold text-slate-500 hover:text-slate-800 dark:text-slate-400 cursor-pointer"
                        >
                          Back to list
                        </button>
                      </div>
                      <PostCard
                        post={activeInspectedPost}
                        initialCommentsOpen={true}
                        onPostUpdated={(updated) =>
                          setActiveInspectedPost((prev) =>
                            prev?.id === updated.id ? { ...prev, ...updated } : prev
                          )
                        }
                        onPostDeleted={(id) => {
                          setActiveInspectedPost(null);
                          setInspectingData((prev) =>
                            prev ? { ...prev, posts: (prev.posts || []).filter((p) => p.id !== id) } : prev
                          );
                        }}
                      />
                    </div>
                  )}

                  {inspectActiveTab === 'posts' &&
                    (inspectingData.posts?.length === 0 ? (
                      <p className="text-xs text-slate-400 py-8 text-center">No posts found for this user.</p>
                    ) : (
                      inspectingData.posts.map((post) => (
                        <div
                          key={post.id}
                          className="p-3.5 rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-800/40 flex items-start justify-between gap-3"
                        >
                          <div
                            onClick={() => setActiveInspectedPost(post)}
                            className="space-y-1 min-w-0 cursor-pointer flex-1 group"
                          >
                            {post.title && (
                              <h4 className="text-xs font-bold text-slate-900 dark:text-white truncate group-hover:text-teal-500">
                                {post.title}
                              </h4>
                            )}
                            <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2">{post.body}</p>
                            <span className="text-[10px] text-slate-400">
                              {new Date(post.createdAt).toLocaleString()}
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => setActiveInspectedPost(post)}
                              className="px-2 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-200 text-xs font-semibold rounded-xl cursor-pointer flex items-center gap-1"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              <span>View</span>
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setDeleteTarget({
                                  type: 'post',
                                  id: post.id,
                                  title: post.title || post.body.slice(0, 40),
                                })
                              }
                              className="px-2.5 py-1.5 bg-red-50 hover:bg-red-100 text-red-600 dark:bg-red-950/40 dark:text-red-300 text-xs font-bold rounded-xl cursor-pointer flex items-center gap-1 shrink-0"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>Delete</span>
                            </button>
                          </div>
                        </div>
                      ))
                    ))}

                  {inspectActiveTab === 'discussions' &&
                    (inspectingData.discussions?.length === 0 ? (
                      <p className="text-xs text-slate-400 py-8 text-center">No discussions found for this user.</p>
                    ) : (
                      inspectingData.discussions.map((disc) => (
                        <div
                          key={disc.id}
                          className="p-3.5 rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-800/40 flex items-start justify-between gap-3"
                        >
                          <div
                            onClick={() => navigate(`/discussions/${disc.id}`)}
                            className="space-y-1 min-w-0 cursor-pointer flex-1 group"
                          >
                            <h4 className="text-xs font-bold text-slate-900 dark:text-white truncate group-hover:text-teal-500">
                              {disc.title}
                            </h4>
                            <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2">{disc.body}</p>
                            <span className="text-[10px] text-slate-400">
                              {new Date(disc.createdAt).toLocaleString()}
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => navigate(`/discussions/${disc.id}`)}
                              className="px-2 py-1.5 bg-teal-50 hover:bg-teal-100 text-teal-700 dark:bg-teal-950/40 dark:text-teal-300 text-xs font-semibold rounded-xl cursor-pointer flex items-center gap-1"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                              <span>Open</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget({ type: 'discussion', id: disc.id, title: disc.title })}
                              className="px-2.5 py-1.5 bg-red-50 hover:bg-red-100 text-red-600 dark:bg-red-950/40 dark:text-red-300 text-xs font-bold rounded-xl cursor-pointer flex items-center gap-1 shrink-0"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>Delete</span>
                            </button>
                          </div>
                        </div>
                      ))
                    ))}

                  {inspectActiveTab === 'knowledge' &&
                    (inspectingData.knowledge?.length === 0 ? (
                      <p className="text-xs text-slate-400 py-8 text-center">
                        No knowledge articles found for this user.
                      </p>
                    ) : (
                      inspectingData.knowledge.map((art) => (
                        <div
                          key={art.id}
                          className="p-3.5 rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-800/40 flex items-start justify-between gap-3"
                        >
                          <div
                            onClick={() => navigate(`/knowledge/${art.id}`)}
                            className="space-y-1 min-w-0 cursor-pointer flex-1 group"
                          >
                            <h4 className="text-xs font-bold text-slate-900 dark:text-white truncate group-hover:text-teal-500">
                              {art.title}
                            </h4>
                            <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2">{art.summary}</p>
                            <span className="text-[10px] text-slate-400">
                              {new Date(art.createdAt).toLocaleString()}
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => navigate(`/knowledge/${art.id}`)}
                              className="px-2 py-1.5 bg-amber-50 hover:bg-amber-100 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300 text-xs font-semibold rounded-xl cursor-pointer flex items-center gap-1"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                              <span>Open</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget({ type: 'knowledge', id: art.id, title: art.title })}
                              className="px-2.5 py-1.5 bg-red-50 hover:bg-red-100 text-red-600 dark:bg-red-950/40 dark:text-red-300 text-xs font-bold rounded-xl cursor-pointer flex items-center gap-1 shrink-0"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>Delete</span>
                            </button>
                          </div>
                        </div>
                      ))
                    ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* User Role / Status Confirmation Modal */}
      {confirmUserAction && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <div className="bg-white dark:bg-[#11161c] w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl p-5 space-y-4">
            <h3 className="text-sm font-black text-slate-900 dark:text-white">
              {confirmUserAction.type === 'role'
                ? 'Confirm Role Change'
                : confirmUserAction.nextValue === 'suspended'
                  ? 'Confirm Account Suspension'
                  : 'Confirm Account Reactivation'}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-300 leading-relaxed">
              {confirmUserAction.type === 'role'
                ? `Change ${confirmUserAction.user.displayName}'s platform role to "${confirmUserAction.nextValue}"?`
                : confirmUserAction.nextValue === 'suspended'
                  ? `Suspend ${confirmUserAction.user.displayName}'s account? They will be prevented from posting or participating until reactivated.`
                  : `Restore account access for ${confirmUserAction.user.displayName}?`}
            </p>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={processingUserAction}
                onClick={() => setConfirmUserAction(null)}
                className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={processingUserAction}
                onClick={executeConfirmUserAction}
                className={`px-4 py-2 rounded-xl text-xs font-bold text-white cursor-pointer disabled:opacity-50 ${
                  confirmUserAction.type === 'status' && confirmUserAction.nextValue === 'suspended'
                    ? 'bg-red-600 hover:bg-red-700'
                    : 'bg-teal-600 hover:bg-teal-700'
                }`}
              >
                {processingUserAction ? 'Updating...' : 'Confirm'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Reason Prompt Modal */}
      {deleteTarget && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4 z-60 font-sans"
        >
          <div className="bg-white dark:bg-[#11161c] text-slate-900 dark:text-white rounded-3xl p-6 w-full max-w-md shadow-2xl border border-slate-200 dark:border-slate-800 space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-base font-bold text-red-600 flex items-center gap-2">
                <Trash2 className="w-4 h-4" />
                <span>Remove Content with Reason</span>
              </h3>
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="text-slate-400 hover:text-slate-600 p-1"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-slate-600 dark:text-slate-300">
              Removing: <b className="text-slate-900 dark:text-white">"{deleteTarget.title}"</b>
            </p>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                Reason for Removal (will be sent as a notification to the user)
              </label>
              <textarea
                rows={3}
                value={deleteReason}
                onChange={(e) => setDeleteReason(e.target.value)}
                placeholder="Explain why this content was removed..."
                className="w-full p-3 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0d1117] text-slate-900 dark:text-white focus:outline-none focus:border-red-500"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting || !deleteReason.trim()}
                onClick={executeDeleteContent}
                className="px-4 py-2 rounded-xl text-xs font-bold bg-red-600 hover:bg-red-700 text-white cursor-pointer disabled:opacity-50"
              >
                {deleting ? 'Removing...' : 'Delete & Notify'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
