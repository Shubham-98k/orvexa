import { useState, useEffect, useLayoutEffect, useCallback, useRef } from 'react';
import { useParams, useNavigate, useOutletContext } from 'react-router-dom';
import Avatar from '../components/common/Avatar';
import PostCard from '../components/discover/PostCard';
import DiscussionCard from '../components/discover/DiscussionCard';
import KnowledgeCard from '../components/discover/KnowledgeCard';
import FeedControls from '../components/discover/FeedControls';
import { ResponsiveFeedSkeleton } from '../components/discover/FeedSkeleton';
import ProfileInterestsEditor from '../components/profile/ProfileInterestsEditor';
import { apiGet, apiPatch, apiPost } from '../api/client';
import { useAuth } from '../hooks/useAuth';
import { createLatestRequestRunner, redactProfileOnUnfollow } from '../utils/privacyRefresh';
import { Edit3, Check, UserPlus, UserCheck, Shield, MessagesSquare } from 'lucide-react';

export default function ProfileView() {
  const { username: routeUsername } = useParams();
  const { user: currentUser } = useAuth();
  const navigate = useNavigate();

  const isViewingSelf = !routeUsername || (currentUser && routeUsername.toLowerCase() === currentUser.username.toLowerCase());
  const effectiveUsername = routeUsername || currentUser?.username;

  const [profileData, setProfileData] = useState(null);
  const [posts, setPosts] = useState([]);
  const [discussions, setDiscussions] = useState([]);
  const [knowledge, setKnowledge] = useState([]);
  const [activeTab, setActiveTab] = useState('all');
  const { feedLayout } = useOutletContext() || {};
  const grid = feedLayout === 'grid';
  const [loadedUsername, setLoadedUsername] = useState(null);
  const [error, setError] = useState(null);

  const [editing, setEditing] = useState(false);
  const [headline, setHeadline] = useState('');
  const [bio, setBio] = useState('');
  const [savedInterests, setSavedInterests] = useState([]);
  const [interests, setInterests] = useState([]);
  const [interestsLoaded, setInterestsLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [startingChat, setStartingChat] = useState(false);

  const [isFollowing, setIsFollowing] = useState(false);
  const [followersCount, setFollowersCount] = useState(0);
  const [refreshError, setRefreshError] = useState(null);
  const requestRunnerRef = useRef(createLatestRequestRunner());
  const followRunnerRef = useRef(createLatestRequestRunner());
  const activeUsernameRef = useRef(effectiveUsername);
  useLayoutEffect(() => {
    activeUsernameRef.current = effectiveUsername;
  }, [effectiveUsername]);

  const loading = Boolean(effectiveUsername) && loadedUsername !== effectiveUsername;

  // Fetch the authenticated user's saved interests separately so /users/:username cannot overwrite them.
  useEffect(() => {
    if (!isViewingSelf || !currentUser?.id) return undefined;
    let active = true;

    const loadInterests = async () => {
      try {
        const user = await apiGet('/users/me');
        if (!active) return;
        const loaded = Array.isArray(user?.interests) ? user.interests : [];
        setSavedInterests(loaded);
        setInterests(loaded);
        setInterestsLoaded(true);
      } catch {
        if (!active) return;
        setInterestsLoaded(false);
      }
    };

    loadInterests();
    return () => {
      active = false;
    };
  }, [isViewingSelf, currentUser?.id]);

  const handleDirectMessage = async () => {
    if (!currentUser) {
      navigate('/login');
      return;
    }
    const targetId = profileData?.id || effectiveUsername;
    setStartingChat(true);
    try {
      const res = await apiPost('/conversations', { recipientId: targetId });
      if (res?.conversation?.id) {
        navigate('/messages', {
          state: {
            conversationId: res.conversation.id,
            recipient: profileData,
          },
        });
      } else {
        navigate(`/messages?user=${profileData?.username || targetId}`);
      }
    } catch (err) {
      alert(err.message || 'Unable to open message thread.');
    } finally {
      setStartingChat(false);
    }
  };

  const applyProfileResponse = useCallback((res) => {
    const u = res?.user || res;
    setProfileData(u);
    setPosts(res?.posts || []);
    setDiscussions(res?.discussions || []);
    setKnowledge(res?.knowledge || []);
    setHeadline(u.headline || '');
    setBio(u.bio || '');
    setIsFollowing(Boolean(u.isFollowing));
    setFollowersCount(u.followersCount || 0);
    setError(null);
  }, []);

  const fetchLatestProfile = useCallback(async (targetUsername) => {
    const seq = requestRunnerRef.current.nextSeq();
    const res = await apiGet(`/users/${targetUsername}`);
    if (!requestRunnerRef.current.isLatest(seq) || activeUsernameRef.current !== targetUsername) {
      return null;
    }
    applyProfileResponse(res);
    setRefreshError(null);
    return res;
  }, [applyProfileResponse]);

  useEffect(() => {
    if (!effectiveUsername) return undefined;
    let active = true;
    const seq = requestRunnerRef.current.nextSeq();
    setRefreshError(null);

    apiGet(`/users/${effectiveUsername}`)
      .then((res) => {
        if (!active || !requestRunnerRef.current.isLatest(seq)) return;
        applyProfileResponse(res);
      })
      .catch((err) => {
        if (active && requestRunnerRef.current.isLatest(seq)) {
          setError(err.message || 'User not found');
        }
      })
      .finally(() => {
        if (active && requestRunnerRef.current.isLatest(seq)) {
          setLoadedUsername(effectiveUsername);
        }
      });

    return () => {
      active = false;
    };
  }, [effectiveUsername, applyProfileResponse]);

  const handleSaveProfile = async () => {
    setSaving(true);
    try {
      const payload = { headline, bio };
      if (interestsLoaded) payload.interests = interests;
      const updated = await apiPatch('/users/me', payload);
      setProfileData((prev) => ({
        ...prev,
        headline: updated.headline,
        bio: updated.bio,
        ...(Array.isArray(updated.interests) ? { interests: updated.interests } : {}),
      }));
      if (Array.isArray(updated.interests)) {
        setSavedInterests(updated.interests);
        setInterests(updated.interests);
      }
      setEditing(false);
    } catch (err) {
      alert(err.message || 'Failed to update profile');
    } finally {
      setSaving(false);
    }
  };

  const handleRetryRefresh = async () => {
    const targetUsername = effectiveUsername;
    if (!targetUsername) return;
    setRefreshError(null);
    try {
      await fetchLatestProfile(targetUsername);
    } catch {
      if (activeUsernameRef.current === targetUsername) {
        setRefreshError('Unable to refresh profile privacy details.');
      }
    }
  };

  const handleToggleFollow = async () => {
    if (!currentUser) {
      navigate('/login');
      return;
    }
    const targetUsername = effectiveUsername;
    const targetUserId = profileData.id;
    const followSeq = followRunnerRef.current.nextSeq();
    const isCurrentFollowOp = () =>
      activeUsernameRef.current === targetUsername && followRunnerRef.current.isLatest(followSeq);

    try {
      const res = await apiPost(`/users/${targetUserId}/follow`, {});
      if (!isCurrentFollowOp()) return;

      setIsFollowing(res.isFollowing);
      setFollowersCount(res.followersCount);
      setRefreshError(null);
      if (!res.isFollowing) {
        setProfileData((prev) => redactProfileOnUnfollow(prev));
        setHeadline('');
        setBio('');
      }
      try {
        await fetchLatestProfile(targetUsername);
      } catch {
        if (isCurrentFollowOp()) {
          setRefreshError('Unable to refresh profile privacy details.');
        }
      }
    } catch (err) {
      if (isCurrentFollowOp()) {
        alert(err.message || 'Follow action failed');
      }
    }
  };

  if (loading) {
    return (
      <div className="space-y-8 pb-20 w-full">
        <div className="max-w-[596px] mx-auto rounded-3xl border p-6 sm:p-8 space-y-4" style={{ borderColor: 'var(--border)' }}>
          <div className="flex items-start gap-5">
            <div className="w-20 h-20 rounded-full lantern-skeleton shrink-0" />
            <div className="flex-1 space-y-2.5 pt-1">
              <div className="h-6 w-44 rounded-lg lantern-skeleton" />
              <div className="h-3.5 w-28 rounded lantern-skeleton" />
              <div className="h-4 w-full rounded lantern-skeleton" />
            </div>
          </div>
        </div>
        <ResponsiveFeedSkeleton grid={grid} />
      </div>
    );
  }

  if (error || !profileData) {
    return (
      <div className="max-w-[596px] mx-auto bg-white dark:bg-slate-900 border border-[#e9e9ed] dark:border-slate-800 rounded-3xl p-10 text-center space-y-3">
        <span className="text-4xl">🔍</span>
        <h2 className="text-lg font-bold text-[#17213f] dark:text-white">{error || 'User not found'}</h2>
        <p className="text-xs text-[#737b8d] dark:text-slate-400">The profile you are looking for does not exist or is private.</p>
      </div>
    );
  }

  const displayedInterests = isViewingSelf && interestsLoaded
    ? savedInterests
    : (Array.isArray(profileData.interests) ? profileData.interests : []);

  const groups = [
    { id: 'posts', label: 'Posts', items: posts },
    { id: 'discussions', label: 'Discussions', items: discussions },
    { id: 'knowledge', label: 'Knowledge', items: knowledge },
  ];
  const total = posts.length + discussions.length + knowledge.length;
  const visible = groups
    .filter(group => activeTab === 'all' || activeTab === group.id)
    .flatMap(group => group.items.map(item => ({ type: group.id, item })));
  if (activeTab === 'all') {
    visible.sort((a, b) => Date.parse(b.item.createdAt) - Date.parse(a.item.createdAt));
  }

  return (
    <div className={`space-y-8 pb-20 mx-auto w-full ${grid ? '' : 'max-w-[596px]'}`}>
      {/* Header Profile Card */}
      <div className="max-w-[596px] mx-auto bg-white dark:bg-slate-900 border border-[#e9e9ed] dark:border-slate-800 rounded-3xl p-6 sm:p-8 shadow-2xs space-y-6">
        <div className="flex items-start gap-5">
          <Avatar
            initials={profileData.initials || profileData.displayName?.slice(0, 2).toUpperCase()}
            color={profileData.avatarColor || 'purple'}
            src={profileData.avatar}
            size="w-20 h-20 text-2xl"
          />
          <div className="flex-1 min-w-0 space-y-1.5 [overflow-wrap:anywhere]">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 flex-1 basis-40 space-y-1.5">
                <div className="flex items-center gap-2 flex-wrap">
                  <h1 className="text-xl sm:text-2xl font-black text-[#17213f] dark:text-white leading-tight">
                    {profileData.displayName}
                  </h1>
                  {(profileData.role === 'admin' || profileData.platformRole === 'admin') && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-[#fff0ee] text-[#e66c68] border border-red-200 dark:bg-red-950/40 dark:border-red-900">
                      <Shield className="w-3 h-3" /> ADMIN
                    </span>
                  )}
                </div>
                <p className="text-xs font-semibold text-[#737b8d] dark:text-slate-400">
                  @{profileData.username}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 empty:hidden">
                {isViewingSelf ? (
                  !editing && (
                    <button
                      type="button"
                      onClick={() => setEditing(true)}
                      className="px-4 py-2 rounded-xl border border-[#e9e9ed] dark:border-slate-700 text-xs font-bold text-[#17213f] dark:text-white hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-1.5 cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>Edit Profile</span>
                    </button>
                  )
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={handleToggleFollow}
                      className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
                        isFollowing
                          ? 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                          : 'dashboard-tab is-active'
                      }`}
                    >
                      {isFollowing ? <UserCheck className="w-3.5 h-3.5" /> : <UserPlus className="w-3.5 h-3.5" />}
                      <span>{isFollowing ? 'Following' : 'Follow'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleDirectMessage}
                      disabled={startingChat}
                      className="px-3.5 py-2 rounded-xl border border-[#e9e9ed] dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-xs font-bold text-[#17213f] dark:text-white flex items-center gap-1.5 cursor-pointer disabled:opacity-50 transition-colors"
                    >
                      <MessagesSquare className="w-3.5 h-3.5 text-[var(--accent-ink)]" />
                      <span>{startingChat ? 'Opening...' : 'Message'}</span>
                    </button>
                  </>
                )}
              </div>
            </div>

            {!editing ? (
              <>
                <p className="text-xs sm:text-sm font-semibold text-[#38425b] dark:text-slate-200 pt-1">
                  {profileData.headline || 'Curious thinker on Orvexa'}
                </p>
                <p className="text-xs text-[#737b8d] dark:text-slate-400 leading-relaxed max-w-xl">
                  {profileData.bio || 'Exploring ideas, connecting perspectives and learning from the community.'}
                </p>
                {displayedInterests.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-2">
                    {displayedInterests.map((interest) => (
                      <span
                        key={interest.toLowerCase()}
                        className="px-2.5 py-1 rounded-full bg-slate-100 dark:bg-slate-800 text-[11px] font-semibold text-slate-700 dark:text-slate-200"
                      >
                        {interest}
                      </span>
                    ))}
                  </div>
                )}
                {refreshError && (
                  <div className="mt-2 flex items-center gap-2 text-[11px] text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded-xl px-3 py-1.5">
                    <span>{refreshError}</span>
                    <button
                      type="button"
                      onClick={handleRetryRefresh}
                      className="font-bold underline cursor-pointer"
                    >
                      Retry
                    </button>
                  </div>
                )}
              </>
            ) : (
              <div className="space-y-2.5 pt-2 w-full max-w-lg">
                <input
                  type="text"
                  value={headline}
                  onChange={(e) => setHeadline(e.target.value)}
                  placeholder="Short headline..."
                  className="w-full px-3 py-2 text-xs rounded-xl border border-[#e9e9ed] dark:border-slate-700 bg-[#f7f7f8] dark:bg-slate-800 text-[#17213f] dark:text-white"
                />
                <textarea
                  rows={3}
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  placeholder="Tell people what you explore..."
                  className="w-full px-3 py-2 text-xs rounded-xl border border-[#e9e9ed] dark:border-slate-700 bg-[#f7f7f8] dark:bg-slate-800 text-[#17213f] dark:text-white"
                />
                <ProfileInterestsEditor
                  interests={interests}
                  onChange={setInterests}
                  disabled={saving || !interestsLoaded}
                />
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={handleSaveProfile}
                    disabled={saving}
                    className="dashboard-tab is-active disabled:opacity-50"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>{saving ? 'Saving...' : 'Save Changes'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setHeadline(profileData?.headline || '');
                      setBio(profileData?.bio || '');
                      setInterests(savedInterests);
                      setEditing(false);
                    }}
                    className="px-3.5 py-1.5 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 rounded-xl text-xs font-semibold cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Follower & Activity Stats */}
        <div className="grid grid-cols-3 gap-4 pt-4 border-t border-[#f0f0f2] dark:border-slate-800 text-center">
          <div>
            <div className="text-lg font-black text-[#17213f] dark:text-white">{followersCount}</div>
            <div className="text-[11px] font-semibold text-[#737b8d] dark:text-slate-400">Followers</div>
          </div>
          <div>
            <div className="text-lg font-black text-[#17213f] dark:text-white">{profileData.followingCount || 0}</div>
            <div className="text-[11px] font-semibold text-[#737b8d] dark:text-slate-400">Following</div>
          </div>
          <div>
            <div className="text-lg font-black text-[#17213f] dark:text-white">
              {total}
            </div>
            <div className="text-[11px] font-semibold text-[#737b8d] dark:text-slate-400">Contributions</div>
          </div>
        </div>
      </div>

      <FeedControls
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        counts={{ all: total, posts: posts.length, discussions: discussions.length, knowledge: knowledge.length }}
      />

      {visible.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-[#e9e9ed] dark:border-slate-800 rounded-3xl p-8 text-center text-xs text-[#737b8d] dark:text-slate-400">
          No {activeTab === 'all' ? 'contributions' : activeTab === 'knowledge' ? 'knowledge guides' : activeTab} published yet.
        </div>
      ) : (
        <div className={grid ? 'lantern-grid' : 'lantern-feed'}>
          {visible.map(({ type, item }) => {
            const key = `${type}-${item.id}`;
            if (type === 'knowledge') {
              return <KnowledgeCard key={key} article={item} onOpenReader={(art) => navigate(`/knowledge/${art.id}`)} />;
            }
            if (type === 'discussions') {
              return <DiscussionCard key={key} discussion={item} onOpenDetail={(disc) => navigate(`/discussions/${disc.id}`)} />;
            }
            return (
              <PostCard
                key={key}
                post={item}
                onPostDeleted={(postId) => {
                  setPosts((prev) => prev.filter((p) => p.id !== postId));
                }}
                onPostUpdated={(updated) => {
                  if (updated?.status === 'deleted') {
                    setPosts((prev) => prev.filter((p) => p.id !== updated.id));
                  } else {
                    setPosts((prev) =>
                      prev.map((p) => (p.id === updated.id ? { ...p, ...updated } : p))
                    );
                  }
                }}
              />
            );
          })}
        </div>
      )}
    </div>
  );
}
