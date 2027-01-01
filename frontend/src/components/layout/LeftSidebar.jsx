import { useEffect, useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import {
  Compass,
  Users,
  Bookmark,
  MessageSquare,
  LayoutDashboard,
  Plus,
  Layers,
  Pin,
  PinOff,
  X,
  Moon,
  Sun,
} from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { getDashboardLabels } from '../../utils/dashboardLabels';

const LEFT_SIDEBAR_PINNED_KEY = 'orvexa_left_sidebar_pinned';
const noop = () => {};

export default function LeftSidebar({
  onOpenCreate,
  drawerRef,
  darkMode,
  toggleDarkMode,
  onPinnedChange = noop,
  onMouseEnter = () => {},
  onMouseLeave = () => {},
}) {
  const { user } = useAuth();
  const staffLabels = getDashboardLabels(user);
  const location = useLocation();
  const [hovered, setHovered] = useState(false);
  const [pinned, setPinned] = useState(
    () => window.sessionStorage.getItem(LEFT_SIDEBAR_PINNED_KEY) === 'true'
  );

  const onCloseMobile = () => drawerRef.current?.close();

  useEffect(() => {
    const desktop = window.matchMedia('(width > 900px)');
    const drawer = drawerRef.current;
    const close = () => drawer.close();
    desktop.addEventListener('change', close);
    return () => desktop.removeEventListener('change', close);
  }, [drawerRef]);

  const isExpanded = hovered || pinned;
  const isDiscoverActive =
    location.pathname === '/app' || location.pathname === '/discover';

  useEffect(() => {
    window.sessionStorage.setItem(LEFT_SIDEBAR_PINNED_KEY, String(pinned));
    onPinnedChange(pinned);
  }, [pinned, onPinnedChange]);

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
        {/* Keep the pin accessible while collapsed without shifting the navigation on hover. */}
        {!isMobile && (
          <div className="flex h-7 items-center justify-between gap-1 mb-2.5 px-1">
            <span
              className={`min-w-0 flex-none overflow-hidden whitespace-nowrap text-[11px] font-bold uppercase tracking-wider transition-[max-width,opacity] duration-150 ${isExpanded ? 'max-w-40 opacity-100' : 'max-w-0 opacity-0'}`}
              style={{ color: 'var(--muted)' }}
              aria-hidden={!isExpanded}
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
              tabIndex={0}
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
          <NavLink to="/knowledge/studio" className={navLinkClass} onClick={onCloseMobile} title="Studio">
            <span className="lantern-sp-badge" aria-hidden="true">ST</span>
            <span className={isMobile ? 'inline-block whitespace-nowrap' : 'lantern-nav-label'}>
              Studio
            </span>
          </NavLink>

          {user && (
            <NavLink to="/dashboard" className={navLinkClass} onClick={onCloseMobile} title="User Dashboard">
              <LayoutDashboard className="w-5 h-5" strokeWidth={2} />
              <span className={isMobile ? 'inline-block whitespace-nowrap' : 'lantern-nav-label'}>
                User Dashboard
              </span>
            </NavLink>
          )}

          {isStaff && staffLabels && (
            <NavLink to="/admin" className={navLinkClass} onClick={onCloseMobile} title={staffLabels.title}>
              <LayoutDashboard className="w-5 h-5" strokeWidth={2} style={{ color: 'var(--accent-ink)' }} />
              <span className={isMobile ? 'inline-block whitespace-nowrap' : 'lantern-nav-label'}>
                {staffLabels.title}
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
          onMouseLeave();
        }}
      >
        <aside className="lantern-sidebar-panel no-scrollbar" aria-label="Sidebar Navigation">
          {sidebarContent(false)}
        </aside>
      </div>

      <dialog
        ref={drawerRef}
        aria-label="Navigation"
        className="mobile-drawer"
        onClick={(event) => {
          if (event.target === event.currentTarget) onCloseMobile();
        }}
      >
        <div className="min-h-full p-4">
          <div className="flex items-center justify-between pl-3 font-bold">
            Navigation
            <button type="button" aria-label="Close navigation" onClick={onCloseMobile} className="p-3">
              <X size={20} />
            </button>
          </div>
          {sidebarContent(true)}
          <button type="button" className="lantern-nav-item mt-3 w-full" onClick={toggleDarkMode}>
            {darkMode ? <Sun size={20} /> : <Moon size={20} />}
            Switch to {darkMode ? 'light' : 'dark'} mode
          </button>
        </div>
      </dialog>
    </>
  );
}
