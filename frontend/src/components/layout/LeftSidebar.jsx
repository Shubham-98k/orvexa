import { useEffect, useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import {
  Compass,
  BookOpen,
  Users,
  Bookmark,
  MessageSquare,
  LayoutDashboard,
  Plus,
  Layers,
  Pin,
  PinOff,
} from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { getDashboardLabels } from '../../utils/dashboardLabels';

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
  const { user } = useAuth();
  const staffLabels = getDashboardLabels(user);
  const location = useLocation();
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
