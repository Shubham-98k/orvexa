import { useEffect, useState } from 'react';
import { NavLink, Link, useNavigate, useLocation } from 'react-router-dom';
import {
  Compass,
  BookOpen,
  Users,
  Bookmark,
  User,
  MessageSquare,
  ShieldAlert,
  Plus,
  LogOut,
  ChevronDown,
  Layers,
  Pin,
  PinOff,
  LogIn,
  LayoutDashboard,
} from 'lucide-react';
import Avatar from '../common/Avatar';
import { useAuth } from '../../hooks/useAuth';

const LEFT_SIDEBAR_PINNED_KEY = 'orvexa_left_sidebar_pinned';
const noop = () => {};

export default function LeftSidebar({
  onOpenCreate,
  mobileOpen = false,
  onCloseMobile = () => {},
  onPinnedChange = noop,
  onMouseEnter = () => {},
  onMouseLeave = () => {},
}) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [pinned, setPinned] = useState(
    () => window.sessionStorage.getItem(LEFT_SIDEBAR_PINNED_KEY) === 'true'
  );

  const isExpanded = hovered || pinned;
  const isDiscoverActive =
    location.pathname === '/app' || location.pathname === '/discover';

  useEffect(() => {
    window.sessionStorage.setItem(LEFT_SIDEBAR_PINNED_KEY, String(pinned));
    onPinnedChange(pinned);
  }, [pinned, onPinnedChange]);

  const handleLogout = async () => {
    await logout();
    navigate('/');
  };

  const navLinkClass = ({ isActive }) =>
    `lantern-nav-item ${isActive ? 'is-active' : ''}`;

  const isStaff =
    user?.role === 'admin' ||
    user?.platformRole === 'admin' ||
    user?.role === 'moderator' ||
    user?.platformRole === 'moderator';

  const togglePinned = () => {
    setPinned((prev) => !prev);
  };

  const sidebarContent = (isMobile = false) => (
    <>
      <div>
        {/* Pin button when expanded */}
        {!isMobile && isExpanded && (
          <div className="flex items-center justify-between gap-1 mb-2.5 px-1">
            <span
              className="text-[11px] font-bold uppercase tracking-wider"
              style={{ color: 'var(--muted)' }}
            >
              Navigation
            </span>
            <button
              type="button"
              onClick={togglePinned}
              className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0 transition-colors cursor-pointer"
              style={{ color: pinned ? 'var(--accent)' : 'var(--muted)' }}
              title={pinned ? 'Unpin sidebar (auto-collapse)' : 'Pin sidebar open'}
              aria-label={pinned ? 'Unpin sidebar' : 'Pin sidebar'}
            >
              {pinned ? <PinOff className="w-4 h-4" /> : <Pin className="w-4 h-4" />}
            </button>
          </div>
        )}

        {/* Group 1: Primary */}
        <nav className="lantern-nav-group" aria-label="Primary">
          <NavLink
            to="/app"
            end
            className={`lantern-nav-item ${isDiscoverActive ? 'is-active' : ''}`}
            onClick={onCloseMobile}
            title="Discover"
          >
            <Compass className="w-5 h-5" strokeWidth={2} />
            <span className={isMobile ? 'inline-block whitespace-nowrap' : 'lantern-nav-label'}>
              Discover
            </span>
          </NavLink>

          <NavLink to="/people" className={navLinkClass} onClick={onCloseMobile} title="People">
            <Users className="w-5 h-5" strokeWidth={2} />
            <span className={isMobile ? 'inline-block whitespace-nowrap' : 'lantern-nav-label'}>
              People
            </span>
          </NavLink>

          <NavLink to="/knowledge" className={navLinkClass} onClick={onCloseMobile} title="Knowledge">
            <BookOpen className="w-5 h-5" strokeWidth={2} />
            <span className={isMobile ? 'inline-block whitespace-nowrap' : 'lantern-nav-label'}>
              Knowledge
            </span>
          </NavLink>
        </nav>

        {/* Group 2: Library, Circles & Messages */}
        <nav className="lantern-nav-group" aria-label="Library">
          <NavLink to="/circles" className={navLinkClass} onClick={onCloseMobile} title="Circles">
            <Layers className="w-5 h-5" strokeWidth={2} />
            <span className={isMobile ? 'inline-block whitespace-nowrap' : 'lantern-nav-label'}>
              Circles
            </span>
          </NavLink>

          <NavLink to="/library" className={navLinkClass} onClick={onCloseMobile} title="My Library">
            <Bookmark className="w-5 h-5" strokeWidth={2} />
            <span className={isMobile ? 'inline-block whitespace-nowrap' : 'lantern-nav-label'}>
              My Library
            </span>
          </NavLink>

          <NavLink to="/messages" className={navLinkClass} onClick={onCloseMobile} title="Messages">
            <MessageSquare className="w-5 h-5" strokeWidth={2} />
            <span className={isMobile ? 'inline-block whitespace-nowrap' : 'lantern-nav-label'}>
              Messages
            </span>
          </NavLink>
        </nav>

        {/* Group 3: Connect */}
        <nav className="lantern-nav-group" aria-label="Connect">
          {user && (
            <NavLink to="/dashboard" className={navLinkClass} onClick={onCloseMobile} title="Dashboard">
              <LayoutDashboard className="w-5 h-5" strokeWidth={2} />
              <span className={isMobile ? 'inline-block whitespace-nowrap' : 'lantern-nav-label'}>
                Dashboard
              </span>
            </NavLink>
          )}

          <NavLink to="/profile" className={navLinkClass} onClick={onCloseMobile} title="My Profile">
            <User className="w-5 h-5" strokeWidth={2} />
            <span className={isMobile ? 'inline-block whitespace-nowrap' : 'lantern-nav-label'}>
              My Profile
            </span>
          </NavLink>

          <NavLink to="/knowledge/studio" className={navLinkClass} onClick={onCloseMobile} title="Studio">
            <span className="lantern-sp-badge" aria-hidden="true">ST</span>
            <span className={isMobile ? 'inline-block whitespace-nowrap' : 'lantern-nav-label'}>
              Studio
            </span>
          </NavLink>

          {isStaff && (
            <NavLink to="/admin" className={navLinkClass} onClick={onCloseMobile} title="Admin Panel">
              <ShieldAlert className="w-5 h-5" strokeWidth={2} style={{ color: 'var(--accent-ink)' }} />
              <span className={isMobile ? 'inline-block whitespace-nowrap' : 'lantern-nav-label'}>
                {user?.platformRole === 'moderator' || user?.role === 'moderator'
                  ? 'Moderation'
                  : 'Admin Panel'}
              </span>
            </NavLink>
          )}
        </nav>

        {/* Create button */}
        <div className="pt-2">
          <button
            type="button"
            onClick={() => {
              onCloseMobile();
              onOpenCreate();
            }}
            title="New"
            className="lantern-btn-new lantern-sidebar-create w-full cursor-pointer font-bold"
          >
            <Plus className="w-5 h-5 stroke-[2.5]" />
            <span className={isMobile ? 'inline-block whitespace-nowrap' : 'lantern-nav-label'}>
              New
            </span>
          </button>
        </div>
      </div>

      {/* Bottom User Identity / Guest */}
      <div className="pt-3 mt-4 border-t" style={{ borderColor: 'var(--border)' }}>
        {user ? (
          <div className="relative">
            <button
              type="button"
              onClick={() => setMenuOpen((prev) => !prev)}
              className="lantern-nav-item w-full cursor-pointer text-left"
              title={user.displayName || 'Orvexa User'}
            >
              <Avatar
                initials={user.initials || 'OP'}
                color={user.avatarColor || 'purple'}
                src={user.avatar}
                size="w-6 h-6 text-[10px] shrink-0"
              />
              <span className={`${isMobile ? 'flex-1 min-w-0' : 'lantern-nav-label flex-1 min-w-0'}`}>
                <span className="block text-[13.5px] font-semibold truncate" style={{ color: 'var(--ink)' }}>
                  {user.displayName || 'Orvexa User'}
                </span>
              </span>
              {(isMobile || isExpanded) && (
                <ChevronDown className="w-4 h-4 shrink-0" style={{ color: 'var(--muted)' }} />
              )}
            </button>

            {menuOpen && (isMobile || isExpanded) && (
              <div
                className="absolute bottom-full left-0 right-0 mb-2 rounded-xl border p-1.5 space-y-1 z-50"
                style={{
                  backgroundColor: 'var(--surface)',
                  borderColor: 'var(--border)',
                  boxShadow: 'var(--shadow-md)',
                }}
              >
                <Link
                  to="/profile"
                  onClick={() => {
                    setMenuOpen(false);
                    onCloseMobile();
                  }}
                  className="flex items-center gap-2.5 px-3 py-2 rounded-lg text-[13px] font-semibold hover:bg-black/5 dark:hover:bg-white/5"
                  style={{ color: 'var(--ink)' }}
                >
                  <User className="w-4 h-4" />
                  <span>View Profile</span>
                </Link>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-[13px] font-semibold text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer"
                >
                  <LogOut className="w-4 h-4" />
                  <span>Sign Out</span>
                </button>
              </div>
            )}
          </div>
        ) : (
          <Link
            to="/login"
            onClick={onCloseMobile}
            className="lantern-nav-item"
            title="Sign in"
          >
            <LogIn className="w-5 h-5" strokeWidth={2} />
            <span className={isMobile ? 'inline-block whitespace-nowrap' : 'lantern-nav-label'}>
              Sign In
            </span>
          </Link>
        )}
      </div>
    </>
  );

  return (
    <>
      {/* Desktop Hover-Collapsible Left Sidebar */}
      <div
        className={`lantern-sidebar-slot hidden md:block ${isExpanded ? 'is-expanded' : ''} ${pinned ? 'is-pinned' : ''}`}
        onMouseEnter={() => {
          setHovered(true);
          onMouseEnter();
        }}
        onMouseLeave={() => {
          setHovered(false);
          setMenuOpen(false);
          onMouseLeave();
        }}
      >
        <aside className="lantern-sidebar-panel no-scrollbar" aria-label="Sidebar Navigation">
          {sidebarContent(false)}
        </aside>
      </div>

      {/* Mobile Drawer Overlay */}
      {mobileOpen && (
        <div
          onClick={onCloseMobile}
          className="fixed inset-0 bg-black/45 backdrop-blur-xs z-50 md:hidden transition-opacity"
        />
      )}
      <aside
        className={`fixed top-0 left-0 bottom-0 z-50 w-[264px] p-5 flex flex-col justify-between overflow-y-auto md:hidden transition-transform duration-300 ${
          mobileOpen ? 'translate-x-0 shadow-2xl' : '-translate-x-full'
        }`}
        style={{ backgroundColor: 'var(--bg)', borderRight: '1px solid var(--border)' }}
      >
        {sidebarContent(true)}
      </aside>
    </>
  );
}
