import { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Sparkles,
  MessageSquare,
  BookOpen,
  CheckCircle2,
  Plus,
  Users,
  Layers,
  Pin,
  PinOff,
} from 'lucide-react';
import { apiGet, apiPost } from '../../api/client';
import { useAuth } from '../../hooks/useAuth';

const RIGHT_SIDEBAR_PINNED_KEY = 'orvexa_right_sidebar_pinned';
const noop = () => {};

const DEFAULT_PEOPLE = [
  {
    id: 'u-jamie',
    username: 'jamie',
    displayName: 'Jamie Scott',
    avatar: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=200&q=80',
  },
  {
    id: 'u-alicia',
    username: 'alicia',
    displayName: 'Alicia Lee',
    avatar: 'https://images.unsplash.com/photo-1494790108377-be9c29b29330?auto=format&fit=crop&w=200&q=80',
  },
  {
    id: 'u-devon',
    username: 'devon',
    displayName: 'Devon Martinez',
    avatar: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=200&q=80',
  },
  {
    id: 'u-sarah',
    username: 'sarah',
    displayName: 'Sarah Rodriguez',
    avatar: 'https://images.unsplash.com/photo-1517841905240-472988babdf9?auto=format&fit=crop&w=200&q=80',
  },
  {
    id: 'u-chloe',
    username: 'chloe',
    displayName: 'Chloe Patel',
    avatar: 'https://images.unsplash.com/photo-1544005313-94ddf0286df2?auto=format&fit=crop&w=200&q=80',
  },
];

const FALLBACK_CIRCLES = [
  {
    name: 'Tech Enthusiasts',
    avatar: 'https://images.unsplash.com/photo-1526374965328-7f61d4dc18c5?auto=format&fit=crop&w=200&q=80',
    slug: 'tech-enthusiasts',
  },
  {
    name: 'Design Lovers',
    avatar: 'https://images.unsplash.com/photo-1513542789411-b6a5d4f31634?auto=format&fit=crop&w=200&q=80',
    slug: 'design-lovers',
  },
  {
    name: 'AI & Future',
    avatar: 'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?auto=format&fit=crop&w=200&q=80',
    slug: 'ai-and-future',
  },
];

export default function RightSidebar({
  onOpenCreateIdea,
  onOpenCreateCircle,
  onPinnedChange = noop,
  onMouseEnter = () => {},
  onMouseLeave = () => {},
}) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const userKey = user?.id || 'guest';
  const [people, setPeople] = useState(DEFAULT_PEOPLE);
  const [circles, setCircles] = useState(FALLBACK_CIRCLES);
  const [loadedUserKey, setLoadedUserKey] = useState(null);
  const [followingMap, setFollowingMap] = useState({});
  const [hovered, setHovered] = useState(false);
  const [pinned, setPinned] = useState(
    () => window.sessionStorage.getItem(RIGHT_SIDEBAR_PINNED_KEY) === 'true'
  );

  const isExpanded = hovered || pinned;
  const loadingPeople = loadedUserKey !== userKey;

  useEffect(() => {
    window.sessionStorage.setItem(RIGHT_SIDEBAR_PINNED_KEY, String(pinned));
    onPinnedChange(pinned);
  }, [pinned, onPinnedChange]);

  const togglePinned = () => {
    setPinned((prev) => !prev);
  };

  useEffect(() => {
    let active = true;
    Promise.all([
      apiGet('/users?limit=6').catch(() => null),
      apiGet('/circles').catch(() => null),
    ])
      .then(([usersRes, circlesRes]) => {
        if (!active) return;
        if (usersRes?.users && usersRes.users.length > 0) {
          const eligible = usersRes.users
            .filter((u) => u.id !== user?.id && u.username !== user?.username)
            .slice(0, 5);
          if (eligible.length > 0) {
            setPeople(eligible);
          }
        }
        const rawCircles = circlesRes?.circles || circlesRes?.discoverCircles || [];
        if (rawCircles.length > 0) {
          setCircles(rawCircles.slice(0, 3));
        }
      })
      .finally(() => {
        if (active) setLoadedUserKey(userKey);
      });
    return () => {
      active = false;
    };
  }, [user, userKey]);

  const handleToggleFollow = async (person) => {
    if (!user) {
      navigate('/login');
      return;
    }
    const isCurrentlyFollowing = Boolean(followingMap[person.id]);
    setFollowingMap((prev) => ({
      ...prev,
      [person.id]: !isCurrentlyFollowing,
    }));
    try {
      await apiPost(`/users/${person.id}/follow`, {});
    } catch {
      setFollowingMap((prev) => ({
        ...prev,
        [person.id]: isCurrentlyFollowing,
      }));
    }
  };

  return (
    <div
      className={`lantern-right-slot hidden lg:block ${isExpanded ? 'is-expanded' : ''} ${pinned ? 'is-pinned' : ''}`}
      onMouseEnter={() => {
        setHovered(true);
        onMouseEnter();
      }}
      onMouseLeave={() => {
        setHovered(false);
        onMouseLeave();
      }}
    >
      <aside className="lantern-right-panel no-scrollbar" aria-label="Community Highlights">
        <div className="flex items-center justify-start gap-2.5 px-2.5 py-1">
          <button
            type="button"
            onClick={togglePinned}
            className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0 transition-colors cursor-pointer"
            style={{ color: pinned ? 'var(--accent)' : 'var(--muted)' }}
            title={pinned ? 'Unpin sidebar' : 'Pin sidebar open'}
            aria-label={pinned ? 'Unpin right sidebar' : 'Pin right sidebar'}
          >
            {pinned ? <PinOff className="w-4 h-4" /> : <Pin className="w-4 h-4" />}
          </button>
          <span
            className="lantern-nav-label text-[11px] font-semibold uppercase tracking-wider"
            style={{ color: 'var(--muted)' }}
          >
            SUGGESTIONS
          </span>
        </div>

        {/* 1. People to follow */}
        <section
          className="rounded-2xl transition-all duration-300"
          style={{
            backgroundColor: isExpanded ? 'var(--surface)' : 'transparent',
            border: isExpanded ? '1px solid var(--border)' : '1px solid transparent',
            padding: isExpanded ? '14px' : '4px 0',
            boxShadow: isExpanded ? 'var(--shadow-sm)' : 'none',
          }}
        >
          <div className="flex items-center justify-between gap-2 px-2.5 py-1.5">
            <div className="flex items-center gap-3 min-w-0">
              <Users className="w-5 h-5 shrink-0" style={{ color: 'var(--accent)' }} strokeWidth={1.9} />
              <h3
                className="lantern-nav-label text-[13.5px] font-bold m-0"
                style={{ color: 'var(--ink)' }}
              >
                People to follow
              </h3>
            </div>
            <Link
              to="/people"
              className="lantern-nav-label text-[12px] font-semibold hover:underline shrink-0"
              style={{ color: 'var(--accent-ink)' }}
            >
              See all →
            </Link>
          </div>

          <div className="space-y-2.5 mt-2">
            {loadingPeople ? (
              [0, 1, 2, 3].map((idx) => (
                <div key={idx} className="flex items-center gap-2.5 px-1.5 py-0.5">
                  <div className="w-8 h-8 rounded-full lantern-skeleton shrink-0" />
                  <div className="lantern-nav-label flex-1 min-w-0">
                    <div className="h-3 w-24 rounded lantern-skeleton mb-1.5" />
                    <div className="h-2.5 w-16 rounded lantern-skeleton" />
                  </div>
                </div>
              ))
            ) : (
              people.map((person) => {
                const isFollowing = Boolean(followingMap[person.id]);
                return (
                  <div
                    key={person.id || person.username}
                    className="flex items-center justify-between gap-2 px-1.5"
                  >
                    <Link
                      to={`/profile/${person.username}`}
                      className="flex items-center gap-2.5 min-w-0 flex-1 group"
                      title={person.displayName}
                    >
                      <img
                        src={
                          person.avatar ||
                          'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=200&q=80'
                        }
                        alt={person.displayName}
                        className="w-8 h-8 rounded-full object-cover shrink-0 border transition-transform group-hover:scale-105"
                        style={{ borderColor: 'var(--border)' }}
                        onError={(e) => {
                          e.target.src =
                            'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=200&q=80';
                        }}
                      />
                      <div className="lantern-nav-label min-w-0">
                        <div
                          className="text-[13px] font-semibold truncate leading-tight group-hover:underline"
                          style={{ color: 'var(--ink)' }}
                        >
                          {person.displayName}
                        </div>
                        <div className="text-[11px] truncate" style={{ color: 'var(--muted)' }}>
                          @{person.username}
                        </div>
                      </div>
                    </Link>

                    <button
                      type="button"
                      onClick={() => handleToggleFollow(person)}
                      className="lantern-nav-label px-3 py-1 rounded-lg text-[11.5px] font-semibold transition-all cursor-pointer shrink-0"
                      style={{
                        backgroundColor: isFollowing ? 'var(--surface-2)' : 'var(--accent-soft)',
                        color: isFollowing ? 'var(--ink-2)' : 'var(--accent-ink)',
                      }}
                    >
                      {isFollowing ? 'Following' : 'Follow'}
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </section>

        <div className="h-px mx-2" style={{ backgroundColor: 'var(--border)' }} />

        {/* 2. Idea Trail */}
        <section
          className="rounded-2xl transition-all duration-300"
          style={{
            backgroundColor: isExpanded ? 'var(--surface)' : 'transparent',
            border: isExpanded ? '1px solid var(--border)' : '1px solid transparent',
            padding: isExpanded ? '14px' : '4px 0',
            boxShadow: isExpanded ? 'var(--shadow-sm)' : 'none',
          }}
        >
          <button
            type="button"
            onClick={onOpenCreateIdea}
            className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 cursor-pointer text-left"
            title="Idea trail — Start a discussion"
          >
            <div className="flex items-center gap-3 min-w-0">
              <Sparkles className="w-5 h-5 shrink-0" style={{ color: 'var(--accent)' }} strokeWidth={1.9} />
              <h3
                className="lantern-nav-label text-[13.5px] font-bold m-0"
                style={{ color: 'var(--ink)' }}
              >
                Idea trail
              </h3>
            </div>
            <span
              className="lantern-nav-label text-[12px] font-semibold shrink-0"
              style={{ color: 'var(--accent-ink)' }}
            >
              Start →
            </span>
          </button>

          <div
            className="overflow-hidden transition-all duration-300"
            style={{
              maxHeight: isExpanded ? '380px' : '0px',
              opacity: isExpanded ? 1 : 0,
              transform: isExpanded ? 'translateX(0)' : 'translateX(10px)',
              marginTop: isExpanded ? '10px' : '0px',
            }}
          >
            <div className="space-y-1.5 text-left">
              <div
                onClick={onOpenCreateIdea}
                className="p-2.5 rounded-xl border border-purple-200/80 dark:border-purple-900/40 bg-[#f5f3ff] dark:bg-purple-950/30 cursor-pointer transition-opacity hover:opacity-90"
              >
                <div className="flex items-start gap-2">
                  <div className="p-1 rounded-lg bg-purple-100 dark:bg-purple-900/50 text-[#7c3aed] dark:text-purple-300 shrink-0 mt-0.5">
                    <MessageSquare className="w-3.5 h-3.5" />
                  </div>
                  <div>
                    <div className="text-[12px] font-bold text-[#581c87] dark:text-purple-200">
                      Starting discussion
                    </div>
                    <div className="text-[11px] leading-snug mt-0.5 text-slate-600 dark:text-slate-300">
                      How can we make remote work feel less isolating?
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex justify-center py-0.5">
                <span className="text-xs font-bold" style={{ color: 'var(--muted)' }}>↓</span>
              </div>

              <div className="p-2.5 rounded-xl border border-amber-200/80 dark:border-amber-900/40 bg-[#fffbeb] dark:bg-amber-950/30">
                <div className="flex items-start gap-2">
                  <div className="p-1 rounded-lg bg-amber-100 dark:bg-amber-900/50 text-[#d97706] dark:text-amber-300 shrink-0 mt-0.5">
                    <BookOpen className="w-3.5 h-3.5" />
                  </div>
                  <div>
                    <div className="text-[12px] font-bold text-[#78350f] dark:text-amber-200">
                      Community insights
                    </div>
                    <div className="text-[11px] leading-snug mt-0.5 text-slate-600 dark:text-slate-300">
                      Sharing tips, experiences and solutions.
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex justify-center py-0.5">
                <span className="text-xs font-bold" style={{ color: 'var(--muted)' }}>↓</span>
              </div>

              <Link
                to="/knowledge"
                className="p-2.5 rounded-xl border border-emerald-200/80 dark:border-emerald-900/40 bg-[#ecfdf5] dark:bg-emerald-950/30 block transition-opacity hover:opacity-90"
              >
                <div className="flex items-start gap-2">
                  <div className="p-1 rounded-lg bg-emerald-100 dark:bg-emerald-900/50 text-[#059669] dark:text-emerald-300 shrink-0 mt-0.5">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                  </div>
                  <div>
                    <div className="text-[12px] font-bold text-[#064e3b] dark:text-emerald-200">
                      Published Knowledge
                    </div>
                    <div className="text-[11px] leading-snug mt-0.5 text-slate-600 dark:text-slate-300">
                      A complete guide for remote teams.
                    </div>
                  </div>
                </div>
              </Link>
            </div>
          </div>
        </section>

        <div className="h-px mx-2" style={{ backgroundColor: 'var(--border)' }} />

        {/* 3. Your Circles (Fixed text overlap + direct circle navigation) */}
        <section
          className="rounded-2xl transition-all duration-300"
          style={{
            backgroundColor: isExpanded ? 'var(--surface)' : 'transparent',
            border: isExpanded ? '1px solid var(--border)' : '1px solid transparent',
            padding: isExpanded ? '14px' : '4px 0',
            boxShadow: isExpanded ? 'var(--shadow-sm)' : 'none',
          }}
        >
          <div className="flex items-center justify-between gap-2 px-2.5 py-1.5">
            <Link to="/circles" className="flex items-center gap-3 min-w-0" title="Your Circles">
              <Layers className="w-5 h-5 shrink-0" style={{ color: 'var(--accent)' }} strokeWidth={1.9} />
              <h3
                className="lantern-nav-label text-[13.5px] font-bold m-0"
                style={{ color: 'var(--ink)' }}
              >
                Your Circles
              </h3>
            </Link>
            <Link
              to="/circles"
              className="lantern-nav-label text-[12px] font-semibold hover:underline shrink-0"
              style={{ color: 'var(--accent-ink)' }}
            >
              See all →
            </Link>
          </div>

          <div
            className={`mt-2.5 transition-all duration-300 ${
              isExpanded ? 'grid grid-cols-2 gap-2.5 pt-1' : 'flex flex-col items-center gap-2.5'
            }`}
          >
            {circles.map((circle) => {
              const target = circle.slug || circle.id;
              const circleImg =
                circle.avatar ||
                circle.coverImage ||
                circle.image ||
                'https://images.unsplash.com/photo-1526374965328-7f61d4dc18c5?auto=format&fit=crop&w=200&q=80';
              return (
                <Link
                  key={target || circle.name}
                  to={target ? `/circles/${encodeURIComponent(target)}` : '/circles'}
                  title={circle.name}
                  className={`group cursor-pointer min-w-0 ${
                    isExpanded
                      ? 'flex items-center gap-2 p-1.5 rounded-xl hover:bg-black/5 dark:hover:bg-white/5'
                      : 'flex flex-col items-center'
                  }`}
                >
                  <div
                    className="w-8 h-8 rounded-full overflow-hidden border group-hover:scale-105 transition-transform shrink-0"
                    style={{ borderColor: 'var(--border)' }}
                  >
                    <img src={circleImg} alt={circle.name} className="w-full h-full object-cover" />
                  </div>
                  <span
                    className="lantern-nav-label is-wrap text-[11.5px] font-semibold leading-tight line-clamp-2 min-w-0"
                    style={{ color: 'var(--ink-2)' }}
                  >
                    {circle.name}
                  </span>
                </Link>
              );
            })}

            <button
              type="button"
              onClick={onOpenCreateCircle || onOpenCreateIdea}
              title="Create Circle"
              className={`group cursor-pointer min-w-0 ${
                isExpanded
                  ? 'flex items-center gap-2 p-1.5 rounded-xl hover:bg-black/5 dark:hover:bg-white/5 text-left'
                  : 'flex flex-col items-center'
              }`}
            >
              <div
                className="w-8 h-8 rounded-none border flex items-center justify-center group-hover:scale-105 transition-transform shrink-0"
                style={{
                  backgroundColor: 'var(--accent-soft)',
                  borderColor: 'var(--border)',
                  color: 'var(--accent-ink)',
                }}
              >
                <Plus className="w-4 h-4 stroke-[2.2]" />
              </div>
              <span
                className="lantern-nav-label is-wrap text-[11.5px] font-semibold leading-tight"
                style={{ color: 'var(--accent-ink)' }}
              >
                Create Circle
              </span>
            </button>
          </div>
        </section>
      </aside>
    </div>
  );
}
