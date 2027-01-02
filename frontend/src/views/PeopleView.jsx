
import { useState, useEffect, useCallback, useRef } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Search, Users, UserPlus, UserCheck, Sparkles } from 'lucide-react';
import Avatar from '../components/common/Avatar';
import { apiGet, apiPost } from '../api/client';
import { useAuth } from '../hooks/useAuth';
import { createLatestRequestRunner, redactProfileOnUnfollow } from '../utils/privacyRefresh';

export default function PeopleView() {
  const { user } = useAuth();
  const navigate = useNavigate();

  const [searchQuery, setSearchQuery] = useState('');
  const [people, setPeople] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [refreshError, setRefreshError] = useState(null);

  // People Suggestions state
  const [suggestions, setSuggestions] = useState([]);
  const [suggestionsLoading, setSuggestionsLoading] = useState(false);
  const [suggestionsError, setSuggestionsError] = useState(null);
  const [followingSuggestionIds, setFollowingSuggestionIds] = useState([]);

  const requestRunnerRef = useRef(createLatestRequestRunner());
  const followRunnersRef = useRef(new Map());
  const activeSearchRef = useRef(searchQuery);

  const fetchPeopleList = useCallback(async (queryText) => {
    const seq = requestRunnerRef.current.nextSeq();
    const res = await apiGet(`/users?q=${encodeURIComponent(queryText)}`);

    if (!requestRunnerRef.current.isLatest(seq) || activeSearchRef.current !== queryText) {
      return null;
    }

    const raw = res?.users || [];
    const filtered = user
      ? raw.filter((p) => p.id !== user.id && p.username !== user.username)
      : raw;

    setPeople(filtered);
    setRefreshError(null);
    return filtered;
  }, [user]);

  // Load People Suggestions
  const fetchSuggestions = useCallback(async () => {
    if (!user) {
      setSuggestions([]);
      setSuggestionsError(null);
      setSuggestionsLoading(false);
      return;
    }

    setSuggestionsLoading(true);
    setSuggestionsError(null);

    try {
      const res = await apiGet('/users/suggestions?limit=10');
      const raw = res?.users || [];

      setSuggestions(
        raw.filter((person) => person.id !== user.id)
      );
    } catch (err) {
      setSuggestionsError(
        err.message || 'Unable to load people suggestions.'
      );
    } finally {
      setSuggestionsLoading(false);
    }
  }, [user]);

  useEffect(() => {
    fetchSuggestions();
  }, [fetchSuggestions]);

  useEffect(() => {
    let active = true;
    const seq = requestRunnerRef.current.nextSeq();

    setLoading(true);
    setError(null);
    setRefreshError(null);

    const timer = setTimeout(() => {
      apiGet(`/users?q=${encodeURIComponent(searchQuery)}`)
        .then((res) => {
          if (!active || !requestRunnerRef.current.isLatest(seq)) return;

          const raw = res?.users || [];
          const filtered = user
            ? raw.filter((p) => p.id !== user.id && p.username !== user.username)
            : raw;

          setPeople(filtered);
        })
        .catch((err) => {
          if (active && requestRunnerRef.current.isLatest(seq)) {
            setError(err.message || 'Failed to load people');
          }
        })
        .finally(() => {
          if (active && requestRunnerRef.current.isLatest(seq)) {
            setLoading(false);
          }
        });
    }, 200);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [searchQuery, user]);

  const handleRetryRefresh = async () => {
    const capturedQuery = searchQuery;
    setRefreshError(null);

    try {
      await fetchPeopleList(capturedQuery);
    } catch {
      if (activeSearchRef.current === capturedQuery) {
        setRefreshError('Unable to refresh updated profile details.');
      }
    }
  };

  // Follow a suggested person
  const handleFollowSuggestion = async (targetUserId) => {
    if (!user) {
      navigate('/login');
      return;
    }

    if (followingSuggestionIds.includes(targetUserId)) return;

    setFollowingSuggestionIds((prev) => [...prev, targetUserId]);

    try {
      const res = await apiPost(`/users/${targetUserId}/follow`, {});

      if (!res?.isFollowing) {
        throw new Error('Unable to complete follow request. Please try again.');
      }

      // Remove the suggestion only after successful follow.
      setSuggestions((prev) =>
        prev.filter((person) => person.id !== targetUserId)
      );

      // Refresh the search list so its follow state stays accurate.
      try {
        await fetchPeopleList(searchQuery);
      } catch {
        setRefreshError('Unable to refresh updated profile details.');
      }
    } catch (err) {
      alert(err.message || 'Unable to follow this person. Please try again.');
    } finally {
      setFollowingSuggestionIds((prev) =>
        prev.filter((id) => id !== targetUserId)
      );
    }
  };

  const handleToggleFollowUser = async (targetUserId) => {
    if (!user) {
      navigate('/login');
      return;
    }

    const capturedQuery = searchQuery;
    let userRunner = followRunnersRef.current.get(targetUserId);

    if (!userRunner) {
      userRunner = createLatestRequestRunner();
      followRunnersRef.current.set(targetUserId, userRunner);
    }

    const followSeq = userRunner.nextSeq();

    const isCurrentFollowOp = () =>
      activeSearchRef.current === capturedQuery &&
      userRunner.isLatest(followSeq);

    try {
      const res = await apiPost(`/users/${targetUserId}/follow`, {});

      if (!isCurrentFollowOp()) return;

      setPeople((prev) =>
        prev.map((p) =>
          p.id === targetUserId
            ? {
                ...(res.isFollowing ? p : redactProfileOnUnfollow(p)),
                isFollowing: res.isFollowing,
                followersCount: res.followersCount,
              }
            : p
        )
      );

      setRefreshError(null);

      try {
        await fetchPeopleList(capturedQuery);
      } catch {
        if (isCurrentFollowOp()) {
          setRefreshError('Unable to refresh updated profile details.');
        }
      }
    } catch (err) {
      if (isCurrentFollowOp()) {
        alert(err.message || 'Action failed');
      }
    }
  };

  return (
    <div className="@container space-y-5 text-(--ink)">
      <header className="relative isolate overflow-hidden rounded-3xl bg-[#12244c] p-6 @2xl:px-9 @2xl:py-8 text-white">
        <svg
          aria-hidden="true"
          viewBox="0 0 360 190"
          className="absolute -z-10 inset-y-0 right-0 hidden @2xl:block w-[44%] h-full overflow-visible bg-[radial-gradient(ellipse_at_center,#3059ac,transparent_70%)]"
        >
          {[80, 124, 168, 212].map(r => (
            <circle key={r} cx="180" cy="95" r={r} fill="none" stroke="#bfdbfe" strokeOpacity=".25" />
          ))}
          <path d="M85 117 180 83 273 61" stroke="white" strokeDasharray="4 5" opacity=".65" />
          {[
            [85, 117, 31, '#ff845f'],
            [273, 61, 34, '#a78bfa'],
            [180, 89, 49, '#38bdf8'],
          ].map(([x, y, radius, color]) => (
            <g key={x} transform={`translate(${x} ${y}) scale(${radius / 50})`}>
              <circle r="50" fill={color} stroke="#12244c" strokeWidth="5" />
              <circle cy="-12" r="15" fill="white" />
              <path d="M-28 26C-27-3 27-3 28 26Q0 51-28 26" fill="white" />
            </g>
          ))}
          <path fill="#fde68a" d="M95 28q1 17 16 17-15 1-16 17-1-16-16-17 15 0 16-17M254 122q1 13 13 13-12 1-13 13-1-12-13-13 12 0 13-13" />
        </svg>

        <div className="@2xl:w-[58%]">
          <h1 className="text-3xl @2xl:text-4xl font-extrabold tracking-tight">
            Discover people<span className="text-sky-400">.</span>
          </h1>
          <p className="mt-2 text-sm text-blue-100">
            Meet the people behind the ideas on Orvexa.
          </p>

          <label className="relative block mt-5 max-w-md">
            <Search className="size-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-blue-100" />
            <input
              type="search"
              aria-label="Search people by name or username"
              placeholder="Search by name or @username"
              value={searchQuery}
              onChange={(e) => {
                activeSearchRef.current = e.target.value;
                setSearchQuery(e.target.value);
              }}
              className="w-full bg-white/10 border border-white/25 rounded-xl pl-10 pr-3 h-11 text-[13px] text-white placeholder:text-blue-100 focus:outline-2 focus:outline-sky-300"
            />
          </label>
        </div>
      </header>

      {/* People Suggestions */}
      {user && (
        <section className="space-y-4" aria-labelledby="people-suggestions-heading">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2
                id="people-suggestions-heading"
                className="flex items-center gap-2 text-lg font-bold"
              >
                <Sparkles size={19} className="text-indigo-500" />
                People you may know
              </h2>
              <p className="text-xs text-(--muted) mt-1">
                Discover people through shared connections and interests.
              </p>
            </div>
            {!suggestionsLoading && suggestions.length > 0 && (
              <span className="text-xs text-(--muted)">
                {suggestions.length} suggestions
              </span>
            )}
          </div>

          {suggestionsLoading ? (
            <div
              className="grid grid-cols-1 @xl:grid-cols-2 @4xl:grid-cols-3 gap-4"
              aria-busy="true"
              aria-label="Loading suggestions"
            >
              {[1, 2, 3].map((idx) => (
                <div
                  key={idx}
                  className="rounded-2xl border border-(--border) bg-(--surface) p-5 space-y-3"
                >
                  <div className="lantern-skeleton size-14 rounded-full" />
                  <div className="lantern-skeleton h-4 w-32 rounded-full" />
                  <div className="lantern-skeleton h-3 w-full rounded-full" />
                  <div className="lantern-skeleton h-9 w-full rounded-xl" />
                </div>
              ))}
            </div>
          ) : suggestionsError ? (
            <div className="rounded-2xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/30 p-5 text-sm">
              <p className="text-red-700 dark:text-red-300">
                {suggestionsError}
              </p>
              <button
                type="button"
                onClick={fetchSuggestions}
                className="mt-3 font-bold underline text-red-700 dark:text-red-300 cursor-pointer"
              >
                Retry loading suggestions
              </button>
            </div>
          ) : suggestions.length === 0 ? (
            <div className="rounded-2xl border border-(--border) bg-(--surface) p-5 text-sm text-(--muted)">
              No new suggestions right now. Check back later!
            </div>
          ) : (
            <div className="grid grid-cols-1 @xl:grid-cols-2 @4xl:grid-cols-3 gap-4">
              {suggestions.map((person) => {
                const profile = `/profile/${person.username}`;
                const isFollowing = followingSuggestionIds.includes(person.id);

                return (
                  <article
                    key={person.id}
                    className="min-w-0 rounded-2xl border border-(--border) bg-(--surface) p-4 flex flex-col"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <Link to={profile} className="shrink-0">
                        <Avatar
                          initials={person.initials || person.displayName?.slice(0, 2).toUpperCase()}
                          color={person.avatarColor || 'purple'}
                          src={person.avatar}
                          size="size-14"
                        />
                      </Link>

                      <div className="min-w-0">
                        <Link
                          to={profile}
                          className="font-bold text-sm hover:text-(--accent-ink) wrap-anywhere"
                        >
                          {person.displayName}
                        </Link>
                        <p className="text-xs text-(--muted) wrap-anywhere">
                          @{person.username}
                        </p>
                      </div>
                    </div>

                    <p className="mt-3 text-xs leading-5 text-(--ink-2) min-h-10">
                      {person.reason || 'Someone you may know on Orvexa.'}
                    </p>

                    <button
                      type="button"
                      disabled={isFollowing}
                      onClick={() => handleFollowSuggestion(person.id)}
                      className="mt-3 flex w-full items-center justify-center gap-2 h-9 rounded-xl bg-[#3f5ce8] hover:bg-[#324ecc] disabled:opacity-60 text-white text-xs font-bold cursor-pointer disabled:cursor-wait"
                    >
                      {isFollowing ? (
                        <>Following...</>
                      ) : (
                        <>
                          <UserPlus size={15} />
                          Follow
                        </>
                      )}
                    </button>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Existing people search */}
      {loading ? (
        <div
          className="grid grid-cols-1 @xl:grid-cols-2 @4xl:grid-cols-3 gap-5"
          aria-busy="true"
          aria-label="Loading people"
        >
          {[1, 2, 3, 4, 5, 6].map(idx => (
            <div
              key={idx}
              className="flex flex-col items-center gap-3 rounded-2xl bg-(--surface) border border-(--border) p-5"
            >
              <div className="lantern-skeleton size-20 rounded-full" />
              <div className="lantern-skeleton h-4 w-32 rounded-full" />
              <div className="lantern-skeleton h-3 w-20 rounded-full" />
              <div className="lantern-skeleton h-10 w-3/4 rounded-xl" />
              <div className="lantern-skeleton h-9 w-full rounded-xl mt-5" />
            </div>
          ))}
        </div>
      ) : error ? (
        <div className="bg-white dark:bg-slate-900 border border-[#e9e9ed] dark:border-slate-800 rounded-3xl p-8 text-center text-xs text-red-500">
          {error}
        </div>
      ) : people.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-[#e9e9ed] dark:border-slate-800 rounded-3xl p-10 text-center space-y-2">
          <span className="text-3xl">👥</span>
          <p className="text-sm font-bold text-[#17213f] dark:text-white">
            No people found
          </p>
          <p className="text-xs text-[#737b8d] dark:text-slate-400">
            Try searching with a different name or keyword.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {refreshError && (
            <div className="flex items-center justify-between gap-3 text-xs text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded-2xl px-4 py-2.5">
              <span>{refreshError}</span>
              <button
                type="button"
                onClick={handleRetryRefresh}
                className="font-bold underline shrink-0 cursor-pointer"
              >
                Retry
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 @xl:grid-cols-2 @4xl:grid-cols-3 gap-5">
            {people.map(person => {
              const profile = `/profile/${person.username}`;
              const followers = Number(person.followersCount || 0);

              return (
                <article
                  key={person.id}
                  className="flex flex-col items-center min-w-0 p-5 rounded-2xl border border-(--border) bg-(--surface) text-center transition-shadow hover:shadow-lg"
                >
                  <Link to={profile} className="group flex flex-col items-center max-w-full">
                    <Avatar
                      initials={person.initials || person.displayName?.slice(0, 2).toUpperCase()}
                      color={person.avatarColor || 'purple'}
                      src={person.avatar}
                      size="size-20 text-xl"
                      className="ring-4 ring-(--accent-soft) motion-safe:transition-transform group-hover:scale-105"
                    />
                    <h2 className="mt-4 text-lg leading-tight font-bold tracking-tight wrap-anywhere group-hover:text-(--accent-ink)">
                      {person.displayName}
                    </h2>
                    <span className="mt-1 text-xs text-(--muted) wrap-anywhere">
                      @{person.username}
                    </span>
                  </Link>

                  <p className="my-3 text-[13px] text-(--ink-2) line-clamp-2 leading-5 wrap-anywhere">
                    {person.headline || person.bio || 'Curious mind · Building in public'}
                  </p>

                  <span className="mt-auto flex items-center gap-1.5 text-xs text-(--ink-2)">
                    <Users size={14} />
                    {followers.toLocaleString()} {followers === 1 ? 'follower' : 'followers'}
                  </span>

                  <div className="flex flex-wrap w-full gap-2 mt-4 pt-4 border-t border-(--border) text-xs font-bold">
                    {user?.id !== person.id && (
                      <button
                        type="button"
                        onClick={() => handleToggleFollowUser(person.id)}
                        aria-label={`${person.isFollowing ? 'Unfollow' : 'Follow'} @${person.username}`}
                        className={`flex flex-1 items-center justify-center gap-1.5 px-3 h-9 rounded-full! transition-colors cursor-pointer ${
                          person.isFollowing
                            ? 'bg-(--surface-2) text-(--ink) hover:text-red-600 dark:hover:text-red-400'
                            : 'bg-[#3f5ce8] hover:bg-[#324ecc] text-white'
                        }`}
                      >
                        {person.isFollowing ? (
                          <><UserCheck size={15} /> Following</>
                        ) : (
                          <><UserPlus size={15} /> Follow</>
                        )}
                      </button>
                    )}

                    <Link
                      to={profile}
                      className="flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap px-3 h-9 rounded-full bg-(--accent-soft) text-(--accent-ink) hover:underline"
                    >
                      View Profile <ArrowRight size={14} />
                    </Link>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
