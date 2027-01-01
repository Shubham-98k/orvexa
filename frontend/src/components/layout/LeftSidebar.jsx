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
} from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { getDashboardLabels } from '../../utils/dashboardLabels';

const LEFT_SIDEBAR_PINNED_KEY = 'orvexa_left_sidebar_pinned';
const noop = () => {};

export default function LeftSidebar({
  onOpenCreate,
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

  const togglePinned = () => {
    setPinned((prev) => !prev);
  };

  const sidebarContent = (
    <div>
      {/* Keep the pin accessible while collapsed without shifting the navigation on hover. */}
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

      {/* Group 1: Primary */}
      <nav className="lantern-nav-group" aria-label="Primary">
        <NavLink
          to="/app"
          end
          className={`lantern-nav-item ${isDiscoverActive ? 'is-active' : ''}`}
          title="Discover"
        >
          <Compass className="w-5 h-5" strokeWidth={2} />
          <span className="lantern-nav-label">
            Discover
          </span>
        </NavLink>

        <NavLink to="/people" className={navLinkClass} title="People">
          <Users className="w-5 h-5" strokeWidth={2} />
          <span className="lantern-nav-label">
            People
          </span>
        </NavLink>
      </nav>

      {/* Group 2: Library, Circles & Messages */}
      <nav className="lantern-nav-group" aria-label="Library">
        <NavLink to="/circles" className={navLinkClass} title="Circles">
          <Layers className="w-5 h-5" strokeWidth={2} />
          <span className="lantern-nav-label">
            Circles
          </span>
        </NavLink>

        <NavLink to="/library" className={navLinkClass} title="My Library">
          <Bookmark className="w-5 h-5" strokeWidth={2} />
          <span className="lantern-nav-label">
            My Library
          </span>
        </NavLink>

        <NavLink to="/messages" className={navLinkClass} title="Messages">
          <MessageSquare className="w-5 h-5" strokeWidth={2} />
          <span className="lantern-nav-label">
            Messages
          </span>
        </NavLink>
      </nav>

      {/* Group 3: Connect */}
      <nav className="lantern-nav-group" aria-label="Connect">
        <NavLink to="/knowledge/studio" className={navLinkClass} title="Studio">
          <span className="lantern-sp-badge" aria-hidden="true">ST</span>
          <span className="lantern-nav-label">
            Studio
          </span>
        </NavLink>

        {user && (
          <NavLink to="/dashboard" className={navLinkClass} title="User Dashboard">
            <LayoutDashboard className="w-5 h-5" strokeWidth={2} />
            <span className="lantern-nav-label">
              User Dashboard
            </span>
          </NavLink>
        )}

        {staffLabels && (
          <NavLink to="/admin" className={navLinkClass} title={staffLabels.title}>
            <LayoutDashboard className="w-5 h-5" strokeWidth={2} style={{ color: 'var(--accent-ink)' }} />
            <span className="lantern-nav-label">
              {staffLabels.title}
            </span>
          </NavLink>
        )}
      </nav>

      {/* Create button */}
      <div className="pt-2">
        <button
          type="button"
          onClick={() => onOpenCreate()}
          title="New"
          className="lantern-btn-new lantern-sidebar-create w-full cursor-pointer font-bold"
        >
          <Plus className="w-5 h-5 stroke-[2.5]" />
          <span className="lantern-nav-label">
            New
          </span>
        </button>
      </div>
    </div>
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
          {sidebarContent}
        </aside>
      </div>
    </>
  );
}
