import { usePageState } from '../hooks/usePageHistory';
import MediaImage from '../components/common/MediaImage';
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useOutletContext, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, ChevronDown, Ellipsis, Pin, Copy, Link2, MessageCircle, Plus, Users } from 'lucide-react';
import { io } from 'socket.io-client';
import { apiDelete, apiGet, apiPatch, apiPost, getSocketUrl } from '../api/client';
import ReportModerationCard from '../components/common/ReportModerationCard';
import PostCard from '../components/discover/PostCard';
import DiscussionCard from '../components/discover/DiscussionCard';
import KnowledgeCard from '../components/discover/KnowledgeCard';
import FeedControls from '../components/discover/FeedControls';
import { ResponsiveFeedSkeleton } from '../components/discover/FeedSkeleton';
import { useAuth } from '../hooks/useAuth';
import { prepareImageFile } from '../utils/imageUpload';

const isManager = (role) => ['owner', 'admin'].includes(role);
const isModerator = (role) => ['owner', 'admin', 'moderator'].includes(role);
const inviteLinkModeFor = (circle) => {
  if (circle.joinPolicy === 'approval_required') return 'request';
  if (circle.joinPolicy === 'invite_only' || circle.visibility !== 'public') return 'invitation';
  return 'join';
};

export default function CircleDetailView() {
  const { circleId } = useParams();
  const { onOpenCreate, showToast, feedLayout } = useOutletContext();
  const grid = feedLayout === 'grid';
  const [panel, setPanel] = useState(null);
  const [filter, setFilter] = usePageState('filter', 'all');
  const [feedRevision, setFeedRevision] = useState(0);
  const [loadingMore, setLoadingMore] = useState(false);
  const { user } = useAuth();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const inviteToken = searchParams.get('invite');
  const [circleState, setCircleState] = useState({ circleId: null, circle: null, error: '' });
  const [tab, setTab] = usePageState('tab', 'Home');
  const [reportedPost, setReportedPost] = useState(null);
  const [tabState, setTabState] = useState({ circleId: null, tab: null, data: null, error: '' });
  const [announcementTitle, setAnnouncementTitle] = useState('');
  const [announcementBody, setAnnouncementBody] = useState('');
  const [requests, setRequests] = useState([]);
  const [bannedMembers, setBannedMembers] = useState([]);
  const [invitations, setInvitations] = useState([]);
  const [categories, setCategories] = useState([]);
  const [inviteSearch, setInviteSearch] = useState('');
  const [memberSearch, setMemberSearch] = useState('');
  const [inviteSearchState, setInviteSearchState] = useState({ query: '', users: [] });
  const [inviteLink, setInviteLink] = useState(null);
  const [inviteNotice, setInviteNotice] = useState('');
  const [circleImageUploads, setCircleImageUploads] = useState({});
  const handledInviteTokens = useRef(new Set());
  const currentImageUploads = circleImageUploads[circleId] || {};

  const loadCircle = async () => {
    const response = await apiGet(`/circles/${circleId}`);
    setCircleState({ circleId, circle: response.circle, error: '' });
  };

  useEffect(() => {
    if (inviteToken && user) return undefined;
    let active = true;
    apiGet(`/circles/${circleId}`)
      .then((response) => {
        if (active) setCircleState({ circleId, circle: response.circle, error: '' });
      })
      .catch((requestError) => {
        if (active) setCircleState({ circleId, circle: null, error: requestError.message || 'Unable to load this Circle.' });
      });
    return () => { active = false; };
  }, [circleId, inviteToken, user]);

  const circle = circleState.circleId === circleId ? circleState.circle : null;
  const circleLoading = circleState.circleId !== circleId;

  useEffect(() => {
    if (!user || !inviteToken || handledInviteTokens.current.has(inviteToken)) return undefined;
    handledInviteTokens.current.add(inviteToken);
    let active = true;
    const redeem = async () => {
      try {
        const result = await apiPost(`/circles/invite-links/${encodeURIComponent(inviteToken)}/redeem`, {});
        if (active) {
          if (result.status === 'pending') {
            setInviteNotice('Your request to join this Circle is awaiting approval.');
            showToast('Circle join request sent.');
          } else {
            showToast(
              result.mode === 'invitation'
                ? 'Circle invitation accepted.'
                : result.alreadyMember
                  ? 'You are already a member of this Circle.'
                  : 'You joined the Circle.'
            );
            const response = await apiGet(`/circles/${circleId}`);
            if (active) setCircleState({ circleId, circle: response.circle, error: '' });
          }
        }
      } catch (requestError) {
        if (active) showToast(requestError.message || 'Unable to use this Circle link.');
      } finally {
        if (active) {
          setSearchParams((previous) => {
            const next = new URLSearchParams(previous);
            next.delete('invite');
            return next;
          }, { replace: true });
        }
      }
    };
    redeem();
    return () => { active = false; };
  }, [circleId, inviteToken, setSearchParams, showToast, user]);

  useEffect(() => {
    if (!circle) return undefined;
    let active = true;
    const endpointByTab = {
      Home: `/circles/${circle.id}/home?limit=12`,
      Members: `/circles/${circle.id}/members`,
      Activity: `/circles/${circle.id}/activity`,
      Moderation: `/circles/${circle.id}/reports`,
      Analytics: `/circles/${circle.id}/analytics`,
      Invitations: `/circles/${circle.id}/invitations`,
    };
    const endpoint = endpointByTab[tab];
    if (!endpoint) return undefined;
    apiGet(endpoint)
      .then((response) => {
        if (active) {
          setTabState({ circleId: circle.id, tab, data: response, error: '' });
          if (tab === 'Invitations') setInvitations(response.invitations || []);
        }
      })
      .catch((requestError) => {
        if (active) {
          setTabState({
            circleId: circle.id,
            tab,
            data: null,
            error: requestError.message || `Unable to load Circle ${tab.toLowerCase()}.`,
          });
        }
      });
    return () => { active = false; };
  }, [circle, tab, feedRevision]);

  useEffect(() => {
    if (!circle || !user) return undefined;
    const socket = io(getSocketUrl(), { withCredentials: true });
    const onRemoved = (event) => {
      if (event.circleId !== circle.id) return;
      setCircleState({ circleId, circle: null, error: 'Your Circle membership has ended.' });
      setTabState({ circleId: circle.id, tab: null, data: null, error: '' });
      showToast('Your Circle membership has ended.');
      navigate('/circles');
    };
    socket.on('circle_membership_removed', onRemoved);
    return () => socket.disconnect();
  }, [circle, circleId, navigate, showToast, user]);

  useEffect(() => {
    if (!circle || !isManager(circle.role)) return;
    apiGet(`/circles/${circle.id}/membership-requests`)
      .then((response) => setRequests(response.requests || []))
      .catch((requestError) => showToast(requestError.message || 'Unable to load membership requests.'));
  }, [circle, showToast]);

  useEffect(() => {
    apiGet('/circles/categories')
      .then((response) => setCategories(response.categories || []))
      .catch((requestError) => showToast(requestError.message || 'Unable to load Circle categories.'));
  }, [showToast]);

  useEffect(() => {
    if (!circle || !isManager(circle.role) || tab !== 'Members') return undefined;
    let active = true;
    apiGet(`/circles/${circle.id}/members?status=banned`)
      .then((response) => {
        if (active) setBannedMembers(response.members || []);
      })
      .catch((requestError) => showToast(requestError.message || 'Unable to load banned members.'));
    return () => { active = false; };
  }, [circle, showToast, tab]);

  useEffect(() => {
    if (!circle || tab !== 'Members' || !inviteSearch.trim()) return undefined;
    let active = true;
    const timer = setTimeout(() => {
      apiGet(`/users?limit=6&q=${encodeURIComponent(inviteSearch.trim())}`)
        .then((response) => {
          if (active) setInviteSearchState({
            query: inviteSearch,
            users: response.users || [],
          });
        })
        .catch((requestError) => showToast(requestError.message || 'Unable to search for members.'));
    }, 180);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [circle, inviteSearch, showToast, tab]);

  const handleJoin = async () => {
    try {
      const response = await apiPost(`/circles/${circle.id}/join`, {});
      setCircleState((previous) => ({
        ...previous,
        circle: {
          ...previous.circle,
        joined: response.joined,
        membershipStatus: response.status,
          membersCount: response.membersCount ?? previous.circle.membersCount,
        },
      }));
      showToast(response.status === 'pending' ? 'Join request sent.' : 'You joined the Circle.');
      if (response.joined) await loadCircle();
    } catch (requestError) {
      showToast(requestError.message || 'Unable to join this Circle.');
    }
  };

  const handleLeave = async () => {
    try {
      await apiPost(`/circles/${circle.id}/leave`, {});
      navigate('/circles');
      showToast('You left the Circle.');
    } catch (requestError) {
      showToast(requestError.message || 'Unable to leave this Circle.');
    }
  };

  const handleRequest = async (requestId, decision) => {
    try {
      await apiPost(`/circles/${circle.id}/membership-requests/${requestId}/${decision}`, {});
      setRequests((previous) => previous.filter((request) => request.id !== requestId));
      showToast(decision === 'approve' ? 'Membership approved.' : 'Request declined.');
    } catch (requestError) {
      showToast(requestError.message || 'Unable to update the request.');
    }
  };

  const handleInvite = async (inviteeId) => {
    try {
      await apiPost(`/circles/${circle.id}/invitations`, { inviteeId });
      setInviteSearch('');
      setInviteSearchState({ query: '', users: [] });
      showToast('Invitation sent.');
    } catch (requestError) {
      showToast(requestError.message || 'Unable to invite this member.');
    }
  };

  const handleGenerateInviteLink = async () => {
    try {
      const result = await apiPost(`/circles/${circle.id}/invite-link`, {});
      const url = new URL(`/circles/${encodeURIComponent(circle.id)}`, window.location.origin);
      url.searchParams.set('invite', result.token);
      setInviteLink({ url: url.toString(), mode: result.mode, expiresAt: result.expiresAt });
      showToast('Circle link generated. It expires in 30 days.');
    } catch (requestError) {
      showToast(requestError.message || 'Unable to generate a Circle link.');
    }
  };

  const handleCopyInviteLink = async () => {
    try {
      if (!navigator.clipboard?.writeText) throw new Error('Clipboard access is unavailable. Select the link to copy it manually.');
      await navigator.clipboard.writeText(inviteLink.url);
      showToast('Circle link copied.');
    } catch (requestError) {
      showToast(requestError.message || 'Unable to copy the Circle link.');
    }
  };

  const handleRevokeInviteLink = async () => {
    try {
      await apiDelete(`/circles/${circle.id}/invite-link`);
      setInviteLink(null);
      showToast('Circle link revoked.');
    } catch (requestError) {
      showToast(requestError.message || 'Unable to revoke the Circle link.');
    }
  };

  const handleChangeRole = async (userId, role) => {
    try {
      await apiPatch(`/circles/${circle.id}/members/${userId}/role`, { role });
      await loadCircle();
      showToast('Circle role updated.');
    } catch (requestError) {
      showToast(requestError.message || 'Unable to update this role.');
    }
  };

  const handleTransferOwnership = async (member) => {
    const memberName = member.userId?.displayName || member.userId?.username || 'this member';
    if (!window.confirm(`Transfer Circle ownership to ${memberName}? You will become an admin.`)) return;
    try {
      await apiPost(`/circles/${circle.id}/ownership-transfer`, {
        newOwnerId: member.userId?.id,
      });
      await loadCircle();
      const response = await apiGet(`/circles/${circle.id}/members`);
      setTabState({ circleId: circle.id, tab: 'Members', data: response, error: '' });
      showToast('Circle ownership transferred.');
    } catch (requestError) {
      showToast(requestError.message || 'Unable to transfer Circle ownership.');
    }
  };

  const handleRemoveMember = async (userId, ban = false) => {
    const reason = window.prompt(ban ? 'Reason for banning this member?' : 'Reason for removing this member?');
    if (reason === null || (ban && !reason.trim())) return;
    try {
      const path = `/circles/${circle.id}/members/${userId}${ban ? '/ban' : ''}`;
      if (ban) await apiPost(path, { reason });
      else await apiDelete(path, { reason });
      await loadCircle();
      showToast(ban ? 'Member banned.' : 'Member removed.');
    } catch (requestError) {
      showToast(requestError.message || `Unable to ${ban ? 'ban' : 'remove'} this member.`);
    }
  };

  const handleAnnouncement = async (event) => {
    event.preventDefault();
    try {
      await apiPost(`/circles/${circle.id}/announcements`, {
        title: announcementTitle,
        body: announcementBody,
      });
      setAnnouncementTitle('');
      setAnnouncementBody('');
      setPanel(null);
      const response = await apiGet(`/circles/${circle.id}/home?limit=12`);
      setTabState({ circleId: circle.id, tab: 'Home', data: response, error: '' });
      showToast('Announcement published.');
    } catch (requestError) {
      showToast(requestError.message || 'Unable to publish announcement.');
    }
  };

  const handleAnnouncementAction = async (announcement, action) => {
    try {
      if (action === 'delete') {
        if (!window.confirm('Delete this announcement?')) return;
        await apiDelete(`/circles/${circle.id}/announcements/${announcement.id}`);
      } else if (action === 'pin') {
        await apiPatch(`/circles/${circle.id}/announcements/${announcement.id}`, { pinned: !announcement.pinned });
      } else {
        const title = window.prompt('Edit announcement title', announcement.title);
        if (title === null) return;
        const body = window.prompt('Edit announcement', announcement.body);
        if (body === null) return;
        await apiPatch(`/circles/${circle.id}/announcements/${announcement.id}`, { title, body });
      }
      const response = await apiGet(`/circles/${circle.id}/home?limit=12`);
      setTabState({ circleId: circle.id, tab: 'Home', data: response, error: '' });
      showToast(`Announcement ${action === 'delete' ? 'deleted' : action === 'pin' ? 'updated' : 'edited'}.`);
    } catch (requestError) {
      showToast(requestError.message || 'Unable to update announcement.');
    }
  };

  const handleFeature = async (contentType, contentId) => {
    try {
      await apiPost(`/circles/${circle.id}/featured`, { contentType, contentId });
      const response = await apiGet(`/circles/${circle.id}/home?limit=12`);
      setTab('Home');
      setTabState({ circleId: circle.id, tab: 'Home', data: response, error: '' });
      showToast('Content featured in the Circle.');
    } catch (requestError) {
      showToast(requestError.message || 'Unable to feature this content.');
    }
  };

  const handleModerateDelete = async (contentType, contentId) => {
    const reason = window.prompt(`This hides the ${contentType} everywhere it appears. Enter a moderation reason to continue.`);
    if (!reason?.trim()) return;
    try {
      await apiPost(`/circles/${circle.id}/moderation/content/${contentType}/${contentId}/delete`, { reason: reason.trim() });
      setFeedRevision(value => value + 1);
      showToast(`${contentType} removed from the Circle.`);
    } catch (requestError) {
      showToast(requestError.message || `Unable to remove this ${contentType}.`);
    }
  };

  const handlePostUpdated = (updatedPost) => {
    if (updatedPost.status === 'deleted') {
      setFeedRevision(value => value + 1);
      return;
    }
    setTabState((previous) => ({
      ...previous,
      data: previous.data ? {
        ...previous.data,
        posts: previous.data.posts?.map(item => item.id === updatedPost.id ? { ...item, ...updatedPost } : item),
        featured: previous.data.featured?.map(entry => entry.contentType === 'post' && entry.content.id === updatedPost.id
          ? { ...entry, content: { ...entry.content, ...updatedPost } }
          : entry),
      } : previous.data,
    }));
  };

  const handleUnfeature = async (featuredId) => {
    try {
      await apiDelete(`/circles/${circle.id}/featured/${featuredId}`);
      const response = await apiGet(`/circles/${circle.id}/home?limit=12`);
      setTabState({ circleId: circle.id, tab: 'Home', data: response, error: '' });
      showToast('Featured content removed.');
    } catch (requestError) {
      showToast(requestError.message || 'Unable to remove featured content.');
    }
  };

  const handleFeaturedOrder = async (items, index, offset) => {
    const reordered = [...items];
    const nextIndex = index + offset;
    if (nextIndex < 0 || nextIndex >= reordered.length) return;
    [reordered[index], reordered[nextIndex]] = [reordered[nextIndex], reordered[index]];
    try {
      await apiPatch(`/circles/${circle.id}/featured/order`, {
        orderedIds: reordered.map((item) => item.id),
      });
      const response = await apiGet(`/circles/${circle.id}/home?limit=12`);
      setTabState({ circleId: circle.id, tab: 'Home', data: response, error: '' });
    } catch (requestError) {
      showToast(requestError.message || 'Unable to reorder featured content.');
    }
  };

  const handleUnbanMember = async (userId) => {
    try {
      await apiPost(`/circles/${circle.id}/members/${userId}/unban`, {});
      setBannedMembers((previous) => previous.filter((member) => member.userId?.id !== userId));
      showToast('Member unbanned.');
    } catch (requestError) {
      showToast(requestError.message || 'Unable to unban this member.');
    }
  };

  const handleMuteMember = async (userId, muted) => {
    const reason = muted ? '' : window.prompt('Reason for muting this member?');
    if (!muted && !reason?.trim()) return;
    try {
      if (muted) {
        await apiPost(`/circles/${circle.id}/members/${userId}/unmute`, {});
      } else {
        const durationHours = Number(window.prompt('Mute duration in hours (1–720)', '24'));
        if (!Number.isFinite(durationHours) || durationHours < 1 || durationHours > 720) return;
        await apiPost(`/circles/${circle.id}/members/${userId}/mute`, {
          reason: reason.trim(),
          durationMs: durationHours * 60 * 60 * 1000,
        });
      }
      const response = await apiGet(`/circles/${circle.id}/members`);
      setTabState({ circleId: circle.id, tab: 'Members', data: response, error: '' });
      showToast(muted ? 'Member unmuted.' : 'Member muted.');
    } catch (requestError) {
      showToast(requestError.message || 'Unable to update member mute.');
    }
  };

  const handleCancelInvitation = async (invitationId) => {
    try {
      await apiDelete(`/circles/${circle.id}/invitations/${invitationId}`);
      setInvitations((previous) => previous.filter((item) => item.id !== invitationId));
      showToast('Invitation cancelled.');
    } catch (requestError) {
      showToast(requestError.message || 'Unable to cancel this invitation.');
    }
  };

  const handleSaveSettings = async (event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const tags = String(form.get('tags') || '').split(',').map((item) => item.trim()).filter(Boolean).slice(0, 10);
    const rules = String(form.get('rules') || '').split('\n').map((item) => item.trim()).filter(Boolean).slice(0, 10);
    const settings = {
      allowVisitorPosts: form.get('allowVisitorPosts') === 'on',
      allowVisitorDiscussions: form.get('allowVisitorDiscussions') === 'on',
      allowMemberInvites: form.get('allowMemberInvites') === 'on',
      allowModeratorRemoval: form.get('allowModeratorRemoval') === 'on',
      allowModeratorAnnouncements: form.get('allowModeratorAnnouncements') === 'on',
      maxFeaturedContent: Number(form.get('maxFeaturedContent')),
    };
    const updates = {
        name: form.get('name'),
        description: form.get('description'),
        category: form.get('category'),
        tags,
        rules,
        avatar: currentImageUploads.avatar ?? circle.avatar ?? '',
        coverImage: currentImageUploads.coverImage ?? circle.coverImage ?? '',
        welcomeMessage: form.get('welcomeMessage'),
        communityGuidelines: form.get('communityGuidelines'),
    };
    if (circle.role === 'owner') {
      updates.visibility = form.get('visibility');
      updates.joinPolicy = form.get('joinPolicy');
      updates.settings = settings;
    }
    try {
      const response = await apiPatch(`/circles/${circle.id}`, updates);
      setCircleState((previous) => ({ ...previous, circle: { ...previous.circle, ...response.circle } }));
      setCircleImageUploads((previous) => ({
        ...previous,
        [circle.id]: { avatar: null, coverImage: null },
      }));
      showToast('Circle settings saved.');
    } catch (requestError) {
      showToast(requestError.message || 'Unable to save Circle settings.');
    }
  };

  const setCircleImageUpload = (field, image) => {
    setCircleImageUploads((previous) => ({
      ...previous,
      [circle.id]: { ...previous[circle.id], [field]: image },
    }));
  };

  const handleCircleImageUpload = async (event, field, maxDimension) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try {
      setCircleImageUpload(field, await prepareImageFile(file, { maxDimension, kind: 'circle', circleId: circle.id }));
    } catch (uploadError) {
      showToast(uploadError.message || 'Unable to process this image.');
    }
  };

  const handleArchiveCircle = async () => {
    if (!window.confirm('Archive this Circle? Members will no longer be able to access it.')) return;
    try {
      await apiDelete(`/circles/${circle.id}`);
      showToast('Circle archived.');
      navigate('/circles');
    } catch (requestError) {
      showToast(requestError.message || 'Unable to archive this Circle.');
    }
  };

  const handleReportAction = async (report, { action, reason }) => {
    try {
      const body = action === 'remove_content'
        ? { action, actionTaken: reason }
        : { status: 'dismissed', actionTaken: reason };
      const response = await apiPatch(`/circles/${circle.id}/reports/${report.id}`, body);
      setTabState((previous) => ({
        ...previous,
        data: {
          ...previous.data,
          reports: previous.data.reports.filter((item) => item.id !== report.id),
          actions: [response.moderationAction, ...(previous.data.actions || [])].filter(Boolean).slice(0, 100),
        },
      }));
      showToast(action === 'remove_content'
        ? 'Content taken down and the writer was notified.'
        : 'Report dismissed.');
      return true;
    } catch (requestError) {
      showToast(requestError.message || 'Unable to update the report.');
      return false;
    }
  };

  const handleOpenReportedPost = async (report) => {
    try {
      const response = await apiGet(`/posts/${report.targetId}`);
      if (!response?.post) throw new Error('The original post is no longer available.');
      setReportedPost(response.post);
    } catch (requestError) {
      showToast(requestError.message || 'Unable to open the reported post.');
    }
  };

  if (circleLoading) {
    return (
      <div className="space-y-5" aria-busy="true" aria-label="Loading Circle">
        <div className="lantern-skeleton h-4 w-24 rounded-full" />
        <div className={`lantern-skeleton h-40 rounded-2xl ${grid ? '' : 'max-w-[596px] mx-auto'}`} />
        <ResponsiveFeedSkeleton grid={grid} />
      </div>
    );
  }
  if (!circle) {
    return (
      <div className="py-16 text-center space-y-3">
        {inviteNotice && <p role="status" className="text-sm text-emerald-700 dark:text-emerald-300">{inviteNotice}</p>}
        {!inviteNotice && inviteToken && !user && <p className="text-sm text-slate-600 dark:text-slate-300">Sign in to use this Circle link.</p>}
        {!inviteNotice && <p role="alert" className="text-sm text-red-600 dark:text-red-300">{circleState.error || 'Circle not found.'}</p>}
        {!inviteNotice && inviteToken && !user && <Link to="/login" state={{ from: { pathname: `/circles/${circleId}`, search: `?invite=${encodeURIComponent(inviteToken)}` } }} className="block text-sm font-bold text-indigo-600 dark:text-indigo-400">Sign in</Link>}
        <Link to="/circles" className="text-sm font-bold text-indigo-600 dark:text-indigo-400">Back to Circles</Link>
      </div>
    );
  }
  const tabs = ['Home', 'Members', 'About', 'Activity'];
  if (isModerator(circle.role)) tabs.push('Moderation');
  if (isManager(circle.role)) tabs.push('Invitations', 'Analytics');
  if (isManager(circle.role)) tabs.push('Settings');
  const isStaticTab = ['About', 'Settings'].includes(tab);
  const tabLoading = !isStaticTab && (tabState.circleId !== circle.id || tabState.tab !== tab);
  const data = tabLoading ? null : tabState.data;
  const error = tabLoading || isStaticTab ? '' : tabState.error;
  const counts = data?.totals && {
    ...data.totals,
    all: data.totals.posts + data.totals.discussions + data.totals.knowledge,
  };
  const keys = filter === 'all' ? ['posts', 'discussions', 'knowledge'] : [filter];
  const featured = new Map((data?.featured || []).map(entry => [`${entry.contentType}-${entry.contentId}`, entry]));
  const pinned = [...featured.values()].filter(entry =>
    filter === 'all' || filter === (entry.contentType === 'knowledge' ? 'knowledge' : entry.contentType + 's')
  );
  const recent = keys.flatMap(key => tab === 'Home' ? data?.[key] || [] : [])
    .sort((a, b) => Date.parse(b.publishedAt || b.createdAt) - Date.parse(a.publishedAt || a.createdAt))
    .slice(0, (data?.page ?? 1) * (data?.limit ?? 12));

  const items = [
    ...pinned.map(entry => entry.content),
    ...recent.filter(item => !featured.has(`${item.type}-${item.id}`)),
  ];
  const hasMore = counts?.[filter] > items.length;

  const loadMore = async () => {
    setLoadingMore(true);
    try {
      const next = await apiGet(`/circles/${circle.id}/home?limit=12&page=${data.page + 1}`);
      setTabState(previous => {
        if (previous.circleId !== circle.id || previous.tab !== 'Home' || previous.data?.page !== data.page) return previous;
        const merged = { ...next };
        for (const key of ['posts', 'discussions', 'knowledge']) {
          const existing = previous.data[key];
          const ids = new Set(existing.map(item => item.id));
          merged[key] = [...existing, ...next[key].filter(item => !ids.has(item.id))];
        }
        return { ...previous, data: merged };
      });
    } catch (error) {
      showToast(error.message || 'Unable to load more Circle content.');
    } finally {
      setLoadingMore(false);
    }
  };
  const inviteLinkMode = inviteLinkModeFor(circle);
  const canGenerateInviteLink = circle.joined && (
    (inviteLinkMode === 'join' && ['owner', 'admin', 'moderator', 'member'].includes(circle.role)) ||
    (inviteLinkMode === 'request' && isModerator(circle.role)) ||
    (inviteLinkMode === 'invitation' && isManager(circle.role))
  );

  const announcements = data?.announcements || [];
  const renderAnnouncement = (announcement) => (
    <details key={announcement.id} className="rounded-xl border border-(--border) bg-(--surface) px-4 py-3">
      <summary className="cursor-pointer text-xs font-semibold text-(--ink)">
        {announcement.pinned && <Pin size={14} className="mr-2 inline text-(--accent-ink)" aria-label="Pinned" />}
        {announcement.title}
      </summary>
      <p className="mt-1 whitespace-pre-wrap text-xs leading-relaxed text-slate-600 dark:text-slate-300">{announcement.body}</p>
      {(isManager(circle.role) || announcement.authorId?.toString() === user?.id?.toString()) && <div className="mt-3 flex gap-3 text-[10px] font-bold">
        <button onClick={() => handleAnnouncementAction(announcement, 'edit')} className="text-indigo-600 dark:text-indigo-300">Edit</button>
        {isManager(circle.role) && <button onClick={() => handleAnnouncementAction(announcement, 'pin')} className="text-indigo-600 dark:text-indigo-300">{announcement.pinned ? 'Unpin' : 'Pin'}</button>}
        <button onClick={() => handleAnnouncementAction(announcement, 'delete')} className="text-red-600 dark:text-red-400">Delete</button>
      </div>}
    </details>
  );

  return (
    <div className={`space-y-3 ${!grid && tab === 'Home' ? 'max-w-[596px] mx-auto' : ''}`}>
      <Link to="/circles" className="inline-flex items-center gap-1.5 text-xs font-bold text-[#737b8d] hover:text-[#3f5ce8] dark:text-slate-400 dark:hover:text-blue-400">
        <ArrowLeft className="w-3.5 h-3.5" /> All Circles
      </Link>
      {inviteToken && !user && (
        <p role="status" className="rounded-xl bg-indigo-50 px-4 py-3 text-xs text-indigo-700 dark:bg-indigo-950/30 dark:text-indigo-300">
          <Link to="/login" state={{ from: { pathname: `/circles/${circleId}`, search: `?invite=${encodeURIComponent(inviteToken)}` } }} className="font-bold underline">Sign in</Link> to use this Circle link.
        </p>
      )}
      {inviteNotice && <p role="status" className="rounded-xl bg-emerald-50 px-4 py-3 text-xs text-emerald-700 dark:bg-emerald-950/30 dark:text-emerald-300">{inviteNotice}</p>}

      <section className="rounded-2xl border border-(--border) bg-(--surface)">
        <div className="relative isolate flex min-h-28 items-end gap-3 overflow-hidden rounded-t-2xl bg-slate-800 p-4 sm:px-5">
          {circle.coverImage && <MediaImage src={circle.coverImage} alt="" className="absolute inset-0 -z-20 h-full w-full object-cover" />}
          <div className="absolute inset-0 -z-10 bg-gradient-to-r from-black/85 via-black/60 to-black/20" />
          <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-white/40 bg-slate-800 text-xl text-white">
            {circle.avatar ? <MediaImage src={circle.avatar} alt="" className="h-full w-full object-cover" /> : circle.icon || '✧'}
          </div>
          <div className="min-w-0 text-white drop-shadow-md">
            <h1 className="break-words text-xl font-extrabold leading-tight sm:text-2xl">{circle.name}</h1>
            <p className="mt-1 text-xs">{circle.category} · {circle.visibility} · {circle.membersCount || 0} {circle.membersCount === 1 ? 'member' : 'members'}</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-4 sm:px-5">
          <nav className="flex flex-wrap gap-x-4" aria-label="Circle sections">
            {tabs.slice(0, 4).map(item => (
              <button key={item} type="button" aria-current={tab === item ? 'page' : undefined}
                onClick={() => { setPanel(null); setTab(item); }}
                className={`cursor-pointer border-b-2 py-4 text-xs font-bold hover:text-(--accent-ink) ${tab === item ? 'border-(--accent) text-(--accent-ink)' : 'border-transparent text-(--ink-2)'}`}>
                {item === 'Home' ? 'Feed' : item}
              </button>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-2 py-1.5">
            {circle.joined && circle.groupConversationId && (
              <button type="button" className="lantern-icon-btn cursor-pointer" title="Group chat" aria-label="Group chat"
                onClick={() => navigate(`/messages?conversation=${circle.groupConversationId}`, { state: { conversationId: circle.groupConversationId } })}>
                <MessageCircle size={18} />
              </button>
            )}
            {circle.joined ? (
              <CircleMenu label="Create" trigger={<><Plus size={15} /> Create <ChevronDown size={13} /></>}>
                {['Post', 'Discussion'].map(type => (
                  <button key={type} onClick={() => onOpenCreate(type, circle.id)}>{type}</button>
                ))}
                <button onClick={() => navigate(`/knowledge/studio?circleId=${encodeURIComponent(circle.id)}`)}>Knowledge article</button>
                {isModerator(circle.role) && <button onClick={() => { setTab('Home'); setPanel('announcement'); }}>Announcement</button>}
              </CircleMenu>
            ) : circle.membershipStatus === 'pending' ? (
              <span className="text-xs font-semibold text-(--muted)">Request pending</span>
            ) : circle.joinPolicy !== 'invite_only' ? (
              <button type="button" onClick={handleJoin} className="dashboard-tab is-active">
                {circle.joinPolicy === 'approval_required' ? 'Request to join' : 'Join Circle'}
              </button>
            ) : <span className="text-xs text-(--muted)">Invite only</span>}
            {(canGenerateInviteLink || tabs.length > 4 || (circle.joined && circle.role !== 'owner')) && (
              <CircleMenu label="Circle options" trigger={<Ellipsis size={19} />} compact>
                {canGenerateInviteLink && <button onClick={() => setPanel(panel === 'link' ? null : 'link')}>Circle link</button>}
                {tabs.slice(4).map(item => (
                  <button key={item} onClick={() => { setPanel(null); setTab(item); }}>{item}</button>
                ))}
                {circle.joined && circle.role !== 'owner' && (
                  <button className="text-red-500" onClick={() => { if (window.confirm('Leave this Circle?')) handleLeave(); }}>Leave Circle</button>
                )}
              </CircleMenu>
            )}
          </div>
        </div>
      </section>

      {canGenerateInviteLink && panel === 'link' && (
        <section className="max-w-[596px] mx-auto rounded-2xl border border-[#e9e9ed] dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <h2 className="inline-flex items-center gap-2 text-sm font-bold text-[#17213f] dark:text-white"><Link2 className="h-4 w-4" /> Circle link</h2>
              <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                {inviteLinkMode === 'join' ? 'Anyone with the link can join.' : inviteLinkMode === 'request' ? 'Anyone with the link can request to join.' : 'Anyone with the link can accept an invitation and join.'}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={handleGenerateInviteLink} className="dashboard-tab is-active">
                {inviteLink ? 'Regenerate link' : 'Generate link'}
              </button>
              {inviteLink && <button type="button" onClick={handleCopyInviteLink} className="inline-flex items-center gap-1.5 rounded-lg bg-slate-100 px-3 py-2 text-xs font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-200"><Copy className="h-3.5 w-3.5" /> Copy</button>}
              {inviteLink && <button type="button" onClick={handleRevokeInviteLink} className="rounded-lg bg-red-50 px-3 py-2 text-xs font-bold text-red-600 dark:bg-red-950/30 dark:text-red-300">Revoke</button>}
            </div>
          </div>
          {inviteLink && (
            <input
              aria-label="Generated Circle link"
              readOnly
              value={inviteLink.url}
              onFocus={(event) => event.target.select()}
              className="mt-3 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
            />
          )}
        </section>
      )}

      {tabs.slice(4).includes(tab) && <h2 className="text-lg font-bold">{tab}</h2>}
      {tab === 'Home' && announcements.filter(item => item.pinned).map(renderAnnouncement)}
      {tab === 'Home' && (
        <div className={grid ? '' : 'lantern-feed mx-auto'}>
          <FeedControls centerInGrid={false} activeTab={filter} setActiveTab={setFilter} counts={counts} />
        </div>
      )}
      {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">{error}</p>}
      {tabLoading ? <div className="py-4"><ResponsiveFeedSkeleton grid={grid} /></div> : (
        <section className={`space-y-4 ${tab === 'Home' && !grid ? 'max-w-[596px] mx-auto' : ''}`}>
          {tab === 'Home' && (
            <>
              {isManager(circle.role) && featured.size > 1 && (
                <details className="text-xs text-[var(--ink-2)]">
                  <summary className="cursor-pointer font-semibold">Manage featured items ({data.featured.length})</summary>
                  <div className="mt-2 space-y-2">
                    {data.featured.map((item, index) => (
                      <div key={item.id} className="flex items-start gap-2">
                        <div className="min-w-0 flex-1">
                          <p className="truncate">{item.content.title || item.content.summary || item.content.authorName || item.contentType}</p>
                        </div>
                        <div className="flex shrink-0 gap-1">
                          <button disabled={index === 0} onClick={() => handleFeaturedOrder(data.featured, index, -1)} className="rounded bg-white dark:bg-slate-800 px-2 py-1 text-[10px] disabled:opacity-40">↑</button>
                          <button disabled={index === data.featured.length - 1} onClick={() => handleFeaturedOrder(data.featured, index, 1)} className="rounded bg-white dark:bg-slate-800 px-2 py-1 text-[10px] disabled:opacity-40">↓</button>
                          <button onClick={() => handleUnfeature(item.id)} className="rounded bg-white dark:bg-slate-800 px-2 py-1 text-[10px] text-red-600">Unfeature</button>
                        </div>
                      </div>
                    ))}
                  </div>
                </details>
              )}
              {panel === 'announcement' && circle.joined && isModerator(circle.role) && (
                <form onSubmit={handleAnnouncement} className="rounded-2xl border border-[#e9e9ed] dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2">
                  <h2 className="text-sm font-bold text-[#17213f] dark:text-white">Post an announcement</h2>
                  <input value={announcementTitle} onChange={(event) => setAnnouncementTitle(event.target.value)} required maxLength={160} placeholder="Announcement title" className="w-full rounded-xl border border-[#e9e9ed] dark:border-slate-700 bg-transparent px-3 py-2 text-xs text-[#17213f] dark:text-white" />
                  <textarea value={announcementBody} onChange={(event) => setAnnouncementBody(event.target.value)} required maxLength={5000} rows={3} placeholder={`Share an update with ${circle.name}…`} className="w-full rounded-xl border border-[#e9e9ed] dark:border-slate-700 bg-transparent px-3 py-2 text-xs text-[#17213f] dark:text-white" />
                  <div className="flex items-center gap-3">
                    <button className="dashboard-tab is-active">Publish announcement</button>
                    <button type="button" className="text-xs font-semibold" onClick={() => setPanel(null)}>Cancel</button>
                  </div>
                </form>
              )}
              {announcements.filter(item => !item.pinned).map(renderAnnouncement)}
              {!error && (
                <div className={grid ? 'lantern-grid' : 'lantern-feed space-y-6'}>
                  {items.map(item => {
                    const key = `${item.type}-${item.id}`;
                    const entry = featured.get(key);
                    const circleActions = {
                      ownContent: user?.id === item.authorId,
                      featured: Boolean(entry),
                      onFeature: circle.joined && isManager(circle.role)
                        ? () => entry ? handleUnfeature(entry.id) : handleFeature(item.type, item.id)
                        : null,
                      onRemove: circle.joined && isModerator(circle.role)
                        ? () => handleModerateDelete(item.type, item.id)
                        : null,
                    };
                    return (
                      <div key={key} className="relative min-w-0 focus-within:z-10 [&>.lantern-post]:h-full">
                        <CircleCard item={item} onPostUpdated={handlePostUpdated} circleActions={circleActions} />
                        {entry && (
                          <span className="absolute -top-2.5 right-5 flex items-center gap-1 rounded-full bg-sky-600 text-white px-2 py-1 text-[10px] font-bold">
                            <Pin size={12} />Featured
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
              {!error && !items.length && <EmptyState text={`No ${filter === 'all' ? 'contributions' : filter} yet.`} />}
              {hasMore && <div className="flex justify-center">
                <button className="dashboard-tab" disabled={loadingMore} onClick={loadMore}>
                  {loadingMore ? 'Loading…' : 'Load more'}
                </button>
              </div>}
            </>
          )}
          {tab === 'Members' && (
            <div className="space-y-2">
              <input value={memberSearch} onChange={(event) => setMemberSearch(event.target.value)} placeholder="Filter Circle members" className="w-full rounded-xl border border-[#e9e9ed] dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-[#17213f] dark:text-white" />
              {(isManager(circle.role) || circle.settings?.allowMemberInvites) && circle.joined && (
                <div className="rounded-2xl border border-[#e9e9ed] dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                  <label className="block text-xs font-bold text-[#17213f] dark:text-white">Invite a member
                    <input value={inviteSearch} onChange={(event) => setInviteSearch(event.target.value)} placeholder="Search by name or username" className="mt-2 w-full rounded-xl border border-[#e9e9ed] dark:border-slate-700 bg-transparent px-3 py-2 text-xs font-normal text-[#17213f] dark:text-white" />
                  </label>
                  {inviteSearch.trim() && inviteSearchState.query !== inviteSearch && <p className="mt-2 text-[10px] text-slate-500">Searching…</p>}
                  {inviteSearchState.query === inviteSearch && inviteSearchState.users.length > 0 && <div className="mt-2 divide-y divide-slate-100 dark:divide-slate-800">{inviteSearchState.users.map((candidate) => <div key={candidate.id} className="flex items-center justify-between gap-2 py-2"><span className="text-xs text-slate-700 dark:text-slate-300">{candidate.displayName} · @{candidate.username}</span><button onClick={() => handleInvite(candidate.id)} className="text-[10px] font-bold text-indigo-600 dark:text-indigo-400">Invite</button></div>)}</div>}
                </div>
              )}
              {(data?.members || []).filter((member) => {
                const query = memberSearch.trim().toLowerCase();
                return !query || `${member.userId?.displayName || ''} ${member.userId?.username || ''}`.toLowerCase().includes(query);
              }).map((member) => (
                <div key={member.id} className="flex items-center justify-between rounded-xl border border-[#e9e9ed] dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3">
                  <div><p className="text-xs font-bold text-[#17213f] dark:text-white">{member.userId?.displayName || 'Member'}</p><p className="text-[10px] text-slate-500 dark:text-slate-400">@{member.userId?.username || 'member'}</p></div>
                  <div className="flex items-center gap-2">
                    {isManager(circle.role) && member.role !== 'owner' && (circle.role === 'owner' || member.role !== 'admin') ? (
                      <select value={member.role} onChange={(event) => handleChangeRole(member.userId?.id, event.target.value)} className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1 text-[10px] capitalize text-slate-600 dark:text-slate-300">
                        {['member', 'moderator', ...(circle.role === 'owner' ? ['admin'] : [])].map((role) => <option key={role} value={role}>{role}</option>)}
                      </select>
                    ) : <span className="text-[10px] font-semibold capitalize text-slate-500 dark:text-slate-400">{member.role}</span>}
                    {(circle.role === 'owner' || circle.role === 'admin' || (circle.role === 'moderator' && circle.settings?.allowModeratorRemoval)) && member.role === 'member' && <button onClick={() => handleRemoveMember(member.userId?.id)} className="text-[10px] font-bold text-red-500">Remove</button>}
                    {isManager(circle.role) && member.role === 'member' && <button onClick={() => handleRemoveMember(member.userId?.id, true)} className="text-[10px] font-bold text-red-500">Ban</button>}
                    {isModerator(circle.role) && member.role === 'member' && <button onClick={() => handleMuteMember(member.userId?.id, Boolean(member.mutedUntil && new Date(member.mutedUntil) > new Date()))} className="text-[10px] font-bold text-amber-600 dark:text-amber-400">{member.mutedUntil && new Date(member.mutedUntil) > new Date() ? 'Unmute' : 'Mute'}</button>}
                    {circle.role === 'owner' && member.role !== 'owner' && (
                      <button
                        onClick={() => handleTransferOwnership(member)}
                        className="text-[10px] font-bold text-indigo-600 dark:text-indigo-400"
                      >
                        Transfer ownership
                      </button>
                    )}
                  </div>
                </div>
              ))}
              {(data?.members || []).length === 0 && <EmptyState text="No Circle members to display." />}
              {isManager(circle.role) && requests.length > 0 && (
                <div className="rounded-2xl border border-[#e9e9ed] dark:border-slate-800 p-4 space-y-2">
                  <h2 className="text-sm font-bold text-[#17213f] dark:text-white">Membership requests</h2>
                  {requests.map((request) => <div key={request.id} className="flex items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-300"><span>{request.userId?.displayName || 'Member'}</span><div className="flex gap-2"><button onClick={() => handleRequest(request.id, 'approve')} className="font-bold text-emerald-600">Approve</button><button onClick={() => handleRequest(request.id, 'reject')} className="font-bold text-red-600">Decline</button></div></div>)}
                </div>
              )}
              {isManager(circle.role) && bannedMembers.length > 0 && (
                <div className="rounded-2xl border border-red-100 dark:border-red-900/40 p-4 space-y-2">
                  <h2 className="text-sm font-bold text-[#17213f] dark:text-white">Banned members</h2>
                  {bannedMembers.map((member) => <div key={member.id} className="flex items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-300"><span>{member.userId?.displayName || member.userId?.username || 'Member'}</span><button onClick={() => handleUnbanMember(member.userId?.id)} className="font-bold text-indigo-600 dark:text-indigo-400">Unban</button></div>)}
                </div>
              )}
            </div>
          )}
          {tab === 'About' && <div className="space-y-3">
            <section className="rounded-2xl border border-[#e9e9ed] dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-sm font-bold text-[#17213f] dark:text-white">About this Circle</h2>
                {isManager(circle.role) && <button type="button" onClick={() => setTab('Settings')} className="rounded-lg bg-[#f0f4ff] px-3 py-1.5 text-[10px] font-bold text-[#3f5ce8] dark:bg-slate-800 dark:text-indigo-300">Edit About</button>}
              </div>
              <p className="mt-2 whitespace-pre-wrap text-xs leading-relaxed text-slate-600 dark:text-slate-300">{circle.description}</p>
              {circle.tags?.length > 0 && <div className="mt-3 flex flex-wrap gap-1.5">{circle.tags.map((tag) => <span key={tag} className="rounded-full bg-slate-100 dark:bg-slate-800 px-2.5 py-1 text-[10px] text-slate-600 dark:text-slate-300">{tag}</span>)}</div>}
              <p className="mt-3 text-[10px] text-slate-500 dark:text-slate-400">Visibility: {circle.visibility} · Joining: {circle.joinPolicy.replaceAll('_', ' ')}</p>
              {circle.welcomeMessage && <p className="mt-3 rounded-xl bg-slate-50 dark:bg-slate-800 p-3 text-xs text-slate-600 dark:text-slate-300">{circle.welcomeMessage}</p>}
              {circle.communityGuidelines && <><h3 className="mt-4 text-xs font-bold text-[#17213f] dark:text-white">Community guidelines</h3><p className="mt-1 whitespace-pre-wrap text-xs text-slate-600 dark:text-slate-300">{circle.communityGuidelines}</p></>}
              {circle.rules?.length > 0 && <><h3 className="mt-4 text-xs font-bold text-[#17213f] dark:text-white">Rules</h3><ol className="mt-1 list-decimal pl-5 text-xs text-slate-600 dark:text-slate-300">{circle.rules.map((rule) => <li key={rule}>{rule}</li>)}</ol></>}
            </section>
          </div>}
          {tab === 'Invitations' && isManager(circle.role) && <div className="space-y-2">
            {invitations.map((invitation) => <article key={invitation.id} className="flex items-center justify-between rounded-xl border border-[#e9e9ed] dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3"><div><p className="text-xs font-bold text-[#17213f] dark:text-white">{invitation.inviteeId?.displayName || 'Invited member'}</p><p className="text-[10px] text-slate-500 dark:text-slate-400">@{invitation.inviteeId?.username || 'member'} · expires {new Date(invitation.expiresAt).toLocaleDateString()}</p></div><button onClick={() => handleCancelInvitation(invitation.id)} className="text-[10px] font-bold text-red-600">Cancel</button></article>)}
            {invitations.length === 0 && <EmptyState text="No pending invitations." />}
          </div>}
          {tab === 'Settings' && isManager(circle.role) && <form onSubmit={handleSaveSettings} className="rounded-2xl border border-[#e9e9ed] dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
            <h2 className="text-sm font-bold text-[#17213f] dark:text-white">Circle settings</h2>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">Name<input name="name" required minLength={3} maxLength={60} defaultValue={circle.name} className="mt-1 w-full rounded-xl border border-[#e9e9ed] dark:border-slate-700 bg-transparent px-3 py-2 text-xs text-[#17213f] dark:text-white" /></label>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">Description<textarea name="description" required maxLength={1000} defaultValue={circle.description} rows={3} className="mt-1 w-full rounded-xl border border-[#e9e9ed] dark:border-slate-700 bg-transparent px-3 py-2 text-xs text-[#17213f] dark:text-white" /></label>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">Category<select name="category" defaultValue={circle.category} className="mt-1 w-full rounded-xl border border-[#e9e9ed] dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs text-[#17213f] dark:text-white">{categories.map((category) => <option key={category} value={category}>{category}</option>)}</select></label>
            {circle.role === 'owner' && <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">Visibility<select name="visibility" defaultValue={circle.visibility} className="mt-1 w-full rounded-xl border border-[#e9e9ed] dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs text-[#17213f] dark:text-white"><option value="public">Public</option><option value="private">Private</option><option value="hidden">Hidden / invite-only</option></select></label>
              <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">Joining policy<select name="joinPolicy" defaultValue={circle.joinPolicy} className="mt-1 w-full rounded-xl border border-[#e9e9ed] dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs text-[#17213f] dark:text-white"><option value="open">Open</option><option value="approval_required">Approval required</option><option value="invite_only">Invite only</option></select></label>
            </div>}
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">Tags (comma separated)<input name="tags" defaultValue={(circle.tags || []).join(', ')} className="mt-1 w-full rounded-xl border border-[#e9e9ed] dark:border-slate-700 bg-transparent px-3 py-2 text-xs text-[#17213f] dark:text-white" /></label>
            <div className="grid gap-3 sm:grid-cols-2">
              <CircleImageUpload
                label="Circle avatar"
                image={currentImageUploads.avatar ?? circle.avatar ?? ''}
                onChange={(event) => handleCircleImageUpload(event, 'avatar', 512)}
                onRemove={() => setCircleImageUpload('avatar', '')}
                shape="avatar"
              />
              <CircleImageUpload
                label="Cover image"
                image={currentImageUploads.coverImage ?? circle.coverImage ?? ''}
                onChange={(event) => handleCircleImageUpload(event, 'coverImage', 1600)}
                onRemove={() => setCircleImageUpload('coverImage', '')}
                shape="cover"
              />
            </div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">Welcome message<textarea name="welcomeMessage" maxLength={1000} defaultValue={circle.welcomeMessage || ''} rows={2} className="mt-1 w-full rounded-xl border border-[#e9e9ed] dark:border-slate-700 bg-transparent px-3 py-2 text-xs text-[#17213f] dark:text-white" /></label>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">Community guidelines<textarea name="communityGuidelines" maxLength={3000} defaultValue={circle.communityGuidelines || ''} rows={3} className="mt-1 w-full rounded-xl border border-[#e9e9ed] dark:border-slate-700 bg-transparent px-3 py-2 text-xs text-[#17213f] dark:text-white" /></label>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">Rules (one per line)<textarea name="rules" defaultValue={(circle.rules || []).join('\n')} rows={3} className="mt-1 w-full rounded-xl border border-[#e9e9ed] dark:border-slate-700 bg-transparent px-3 py-2 text-xs text-[#17213f] dark:text-white" /></label>
            {circle.role === 'owner' && <div className="grid gap-2 sm:grid-cols-2 text-xs text-slate-600 dark:text-slate-300">
              <CheckSetting name="allowVisitorPosts" checked={circle.settings?.allowVisitorPosts} label="Allow visitors to post" />
              <CheckSetting name="allowVisitorDiscussions" checked={circle.settings?.allowVisitorDiscussions} label="Allow visitors to start discussions" />
              <CheckSetting name="allowMemberInvites" checked={circle.settings?.allowMemberInvites} label="Allow members to invite" />
              <CheckSetting name="allowModeratorRemoval" checked={circle.settings?.allowModeratorRemoval} label="Allow moderators to mute/remove members" />
              <CheckSetting name="allowModeratorAnnouncements" checked={circle.settings?.allowModeratorAnnouncements} label="Allow moderators to post announcements" />
              <label>Maximum featured content<input name="maxFeaturedContent" type="number" min="1" max="20" defaultValue={circle.settings?.maxFeaturedContent || 5} className="ml-2 w-16 rounded border border-slate-300 dark:border-slate-700 bg-transparent px-2 py-1" /></label>
            </div>}
            <button className="rounded-lg bg-[#3f5ce8] px-4 py-2 text-xs font-bold text-white">Save settings</button>
            {circle.role === 'owner' && <button type="button" onClick={handleArchiveCircle} className="ml-2 rounded-lg bg-red-600 px-4 py-2 text-xs font-bold text-white">Archive Circle</button>}
          </form>}
          {tab === 'Activity' && <div className="space-y-2">{(data?.activity || []).map((item) => <div key={`${item.type}-${item.id}`} className="rounded-xl border border-[#e9e9ed] dark:border-slate-800 bg-white dark:bg-slate-900 p-3"><p className="text-xs font-bold text-[#17213f] dark:text-white">{item.title || item.authorName || item.username || 'Circle activity'}</p><p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400">{item.type.replace('_', ' ')} · {new Date(item.createdAt).toLocaleString()}</p></div>)}</div>}
          {tab === 'Moderation' && <div className="space-y-3">
            {reportedPost && (
              <div className="rounded-2xl border border-[#e9e9ed] dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-[#e66c68]">Reported post preview</span>
                  <button
                    type="button"
                    onClick={() => setReportedPost(null)}
                    className="text-xs font-semibold text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white"
                  >
                    Close
                  </button>
                </div>
                <div className="max-w-[596px]">
                  <PostCard
                    post={reportedPost}
                    initialCommentsOpen={true}
                    onPostUpdated={(updated) => {
                      setReportedPost((prev) =>
                        prev?.id === updated.id ? { ...prev, ...updated } : prev
                      );
                      handlePostUpdated(updated);
                    }}
                    onPostDeleted={(id) => {
                      setReportedPost(null);
                      handlePostUpdated({ id: id, status: 'deleted' });
                    }}
                  />
                </div>
              </div>
            )}
            {(data?.reports || []).map((report) => (
              <ReportModerationCard
                key={report.id}
                report={report}
                onOpenPost={handleOpenReportedPost}
                onAction={handleReportAction}
              />
            ))}
            {(data?.reports || []).length === 0 && <EmptyState text="No pending Circle reports." />}
            {(data?.actions || []).length > 0 && <section className="mt-6 space-y-2"><h2 className="text-sm font-bold text-[#17213f] dark:text-white">Moderation history</h2>{data.actions.map((action) => <article key={action.id} className="rounded-xl border border-[#e9e9ed] dark:border-slate-800 bg-white dark:bg-slate-900 p-3"><p className="text-xs font-bold text-[#17213f] dark:text-white">{action.action.replaceAll('_', ' ')}</p><p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400">{action.reason || 'No reason recorded'} · {new Date(action.createdAt).toLocaleString()}</p></article>)}</section>}
          </div>}
          {tab === 'Analytics' && <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">{Object.entries(data?.analytics || {}).map(([key, value]) => <div key={key} className="rounded-2xl border border-[#e9e9ed] dark:border-slate-800 bg-white dark:bg-slate-900 p-4"><p className="text-2xl font-extrabold text-[#17213f] dark:text-white">{value}</p><p className="text-[10px] capitalize text-slate-500 dark:text-slate-400">{key.replace(/([A-Z])/g, ' $1')}</p></div>)}</div>}
        </section>
      )}
    </div>
  );
}

function CircleMenu({ label, trigger, compact, children }) {
  const ref = useRef(null);
  useEffect(() => {
    const dismiss = event => {
      if (!ref.current?.contains(event.target)) ref.current.open = false;
    };
    document.addEventListener('pointerdown', dismiss);
    return () => document.removeEventListener('pointerdown', dismiss);
  }, []);

  return (
    <details ref={ref} className="relative" onKeyDown={event => {
      if (event.key === 'Escape') {
        ref.current.open = false;
        ref.current.querySelector('summary').focus();
      }
    }}>
      <summary aria-label={label} title={label}
        className={`cursor-pointer list-none [&::-webkit-details-marker]:hidden ${compact ? 'lantern-icon-btn' : 'flex items-center gap-1 rounded-lg bg-(--accent-soft) px-3 py-2 text-xs font-bold text-(--accent-ink)'}`}>
        {trigger}
      </summary>
      <div className="absolute right-0 top-full z-30 mt-1 grid w-44 rounded-xl border border-(--border) bg-(--surface) p-1 text-xs font-semibold text-(--ink) shadow-lg [&>button]:cursor-pointer [&>button]:rounded-lg [&>button]:p-2.5 [&>button]:text-left [&>button:hover]:bg-(--surface-2)"
        onClick={() => { ref.current.open = false; }}>
        {children}
      </div>
    </details>
  );
}

function CircleCard({ item, onPostUpdated, circleActions }) {
  const navigate = useNavigate();
  if (item.type === 'discussion') {
    return <DiscussionCard circleActions={circleActions} discussion={item} onOpenDetail={() => navigate(`/discussions/${item.id}`)} />;
  }
  if (item.type === 'knowledge') {
    return <KnowledgeCard circleActions={circleActions} article={item} onOpenReader={() => navigate(`/knowledge/${item.id}`)} />;
  }
  return (
    <PostCard
      circleActions={circleActions}
      post={item}
      onPostUpdated={onPostUpdated}
      onPostDeleted={id => onPostUpdated({ id, status: 'deleted' })}
    />
  );
}

function EmptyState({ text }) {
  return <div className="rounded-2xl border border-dashed border-[#e9e9ed] dark:border-slate-700 bg-white/50 dark:bg-slate-900/40 p-8 text-center text-xs text-slate-500 dark:text-slate-400"><Users className="mx-auto mb-2 h-5 w-5 opacity-50" />{text}</div>;
}

function CheckSetting({ name, checked, label }) {
  return <label className="flex items-center gap-2"><input type="checkbox" name={name} defaultChecked={checked} className="accent-indigo-600" />{label}</label>;
}

function CircleImageUpload({ label, image, onChange, onRemove, shape }) {
  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-700 p-3">
      <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
        {label}
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp"
          onChange={onChange}
          className="mt-2 block w-full text-xs text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-slate-100 file:px-3 file:py-2 file:text-xs file:font-semibold dark:text-slate-300 dark:file:bg-slate-800"
        />
      </label>
      {image ? (
        <div className="mt-3 flex items-center gap-3">
          <MediaImage
            src={image}
            alt={`${label} preview`}
            className={shape === 'avatar' ? 'h-14 w-14 rounded-xl object-cover' : 'h-14 w-full max-w-48 rounded-xl object-cover'}
          />
          <button type="button" onClick={onRemove} className="text-xs font-bold text-red-600 dark:text-red-400">Remove</button>
        </div>
      ) : (
        <p className="mt-2 text-[10px] text-slate-500 dark:text-slate-400">Optional · JPG, PNG, or WebP</p>
      )}
    </div>
  );
}
