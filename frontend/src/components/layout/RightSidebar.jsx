import { useState, useEffect, useRef, useMemo } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  MessageSquare,
  Search,
  Send,
  ArrowLeft,
  SquarePen,
  MoreHorizontal,
  SlidersHorizontal,
  Pin,
  PinOff,
  X,
  ImagePlus,
  ExternalLink,
} from 'lucide-react';
import { io } from 'socket.io-client';
import Avatar from '../common/Avatar';
import MediaImage from '../common/MediaImage';
import { uploadOriginal, objectMediaEnabled } from '../../utils/imageUpload';
import { apiGet, apiPost, getAuthToken, getSocketUrl } from '../../api/client';
import { useAuth } from '../../hooks/useAuth';

const RIGHT_SIDEBAR_PINNED_KEY = 'orvexa_right_sidebar_pinned';
const noop = () => {};

function formatShortTime(dateInput) {
  if (!dateInput) return '';
  const date = new Date(dateInput);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function getConversationMeta(conv, currentUserId) {
  const isGroup = conv?.type === 'circle_group';
  const other = conv?.participants?.find((p) => p.id?.toString() !== currentUserId) || {};
  const title = isGroup
    ? conv?.circleId?.name || 'Circle chat'
    : other.displayName || other.username || 'Orvexa Member';
  const avatar = isGroup ? conv?.circleId?.avatar : other.avatar;
  const initials = isGroup ? 'C' : other.initials || title.slice(0, 2).toUpperCase() || 'OM';
  const color = isGroup ? 'violet' : other.avatarColor || 'blue';
  return { isGroup, other, title, avatar, initials, color };
}

export default function RightSidebar({
  onPinnedChange = noop,
  onMouseEnter = () => {},
  onMouseLeave = () => {},
}) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const currentUserId = user?.id?.toString();

  const [hovered, setHovered] = useState(false);
  const [pinned, setPinned] = useState(
    () => window.sessionStorage.getItem(RIGHT_SIDEBAR_PINNED_KEY) === 'true'
  );
  const [filePickerOpen, setFilePickerOpen] = useState(false);

  const [activeTab, setActiveTab] = useState('focused'); // 'focused' (DMs) | 'other' (Circles)
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [conversations, setConversations] = useState([]);
  const [loadingConvs, setLoadingConvs] = useState(false);
  const [activeConv, setActiveConv] = useState(null);
  const [messages, setMessages] = useState([]);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [chatInput, setChatInput] = useState('');
  const [sending, setSending] = useState(false);
  const [sendingPhoto, setSendingPhoto] = useState(false);

  const [composeOpen, setComposeOpen] = useState(false);
  const [userQuery, setUserQuery] = useState('');
  const [userResults, setUserResults] = useState([]);
  const [previewImage, setPreviewImage] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);

  const isExpanded = hovered || pinned || filePickerOpen || sendingPhoto || Boolean(previewImage) || menuOpen;

  const messagesListRef = useRef(null);
  const menuRef = useRef(null);
  const activeConvId = activeConv?.id;

  useEffect(() => {
    if (!menuOpen) return undefined;
    const handleOutside = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [menuOpen]);

  useEffect(() => {
    window.sessionStorage.setItem(RIGHT_SIDEBAR_PINNED_KEY, String(pinned));
    onPinnedChange(pinned);
  }, [pinned, onPinnedChange]);

  const togglePinned = () => setPinned((prev) => !prev);

  // Load conversations for signed-in users
  useEffect(() => {
    if (!user) {
      setConversations([]);
      setActiveConv(null);
      return undefined;
    }
    let active = true;
    setLoadingConvs(true);
    apiGet('/conversations')
      .then((res) => {
        if (active) setConversations(res?.conversations || []);
      })
      .catch(() => {
        if (active) setConversations([]);
      })
      .finally(() => {
        if (active) setLoadingConvs(false);
      });
    return () => {
      active = false;
    };
  }, [user]);

  // Load messages when a conversation is opened
  useEffect(() => {
    if (!activeConvId) {
      setMessages([]);
      return undefined;
    }
    let active = true;
    setLoadingMessages(true);
    apiGet(`/conversations/${activeConvId}/messages`)
      .then((res) => {
        if (active) setMessages(res?.messages || []);
      })
      .catch(() => {
        if (active) setMessages([]);
      })
      .finally(() => {
        if (active) setLoadingMessages(false);
      });

    apiPost(`/conversations/${activeConvId}/read`, {})
      .then(() => {
        if (active) {
          setConversations((prev) =>
            prev.map((c) => (c.id === activeConvId ? { ...c, unreadCount: 0 } : c))
          );
        }
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [activeConvId]);

  // Scroll to bottom on new messages without scrolling the outer page
  useEffect(() => {
    const list = messagesListRef.current;
    if (list) {
      list.scrollTop = list.scrollHeight;
    }
  }, [messages]);

  // Real-time Socket.IO subscription for active conversation
  useEffect(() => {
    if (!activeConvId) return undefined;
    const token = getAuthToken();
    if (!token) return undefined;
    const socket = io(getSocketUrl(), { auth: { token } });
    const joinRoom = () => socket.emit('join_conversation', activeConvId);

    socket.on('connect', joinRoom);
    socket.on('new_message', (message) => {
      if (message.conversationId?.toString() !== activeConvId) return;
      setMessages((prev) => (prev.some((m) => m.id === message.id) ? prev : [...prev, message]));
      setConversations((prev) =>
        prev.map((c) =>
          c.id === activeConvId
            ? { ...c, lastMessage: message.body, lastMessageAt: message.createdAt }
            : c
        )
      );
    });
    socket.on('message_updated', (message) => {
      if (message.conversationId?.toString() !== activeConvId) return;
      setMessages((prev) => prev.map((m) => (m.id === message.id ? message : m)));
    });
    socket.on('message_removed', (message) => {
      if (message.conversationId?.toString() !== activeConvId) return;
      setMessages((prev) => prev.filter((m) => m.id !== message.id));
    });

    if (socket.connected) joinRoom();
    return () => {
      socket.emit('leave_conversation', activeConvId);
      socket.disconnect();
    };
  }, [activeConvId]);

  // Search users for new DM picker
  useEffect(() => {
    if (!composeOpen || !user) return undefined;
    let active = true;
    apiGet(`/users?limit=8${userQuery ? `&q=${encodeURIComponent(userQuery)}` : ''}`)
      .then((res) => {
        if (!active) return;
        setUserResults((res?.users || []).filter((u) => u.id?.toString() !== currentUserId));
      })
      .catch(() => {
        if (active) setUserResults([]);
      });
    return () => {
      active = false;
    };
  }, [composeOpen, userQuery, user, currentUserId]);

  const handleStartChat = async (targetUser) => {
    try {
      const res = await apiPost('/conversations', { recipientId: targetUser.id });
      if (res?.conversation) {
        setConversations((prev) =>
          prev.some((c) => c.id === res.conversation.id) ? prev : [res.conversation, ...prev]
        );
        setActiveTab(res.conversation.type === 'circle_group' ? 'other' : 'focused');
        setActiveConv(res.conversation);
        setComposeOpen(false);
        setUserQuery('');
      }
    } catch {
      // Ignore start-chat error in sidebar quick picker
    }
  };

  const handleSendMessage = async (e) => {
    e.preventDefault();
    const trimmed = chatInput.trim();
    if (!trimmed || !activeConvId || sending) return;
    setSending(true);
    try {
      const res = await apiPost(`/conversations/${activeConvId}/messages`, { body: trimmed });
      if (res?.message) {
        setMessages((prev) =>
          prev.some((m) => m.id === res.message.id) ? prev : [...prev, res.message]
        );
        setConversations((prev) =>
          prev.map((c) =>
            c.id === activeConvId
              ? { ...c, lastMessage: res.message.body, lastMessageAt: res.message.createdAt }
              : c
          )
        );
        setChatInput('');
      }
    } catch {
      // Keep input on failure
    } finally {
      setSending(false);
    }
  };

  const handleOpenFilePicker = () => {
    setFilePickerOpen(true);
    const handleWindowFocus = () => {
      setTimeout(() => setFilePickerOpen(false), 300);
      window.removeEventListener('focus', handleWindowFocus);
    };
    window.addEventListener('focus', handleWindowFocus);
  };

  const handlePhoto = async (event) => {
    setFilePickerOpen(false);
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || !activeConvId || sendingPhoto || !window.confirm('Send this photo to this conversation?')) return;
    setSendingPhoto(true);
    try {
      const { message } = await uploadOriginal(file, `/conversations/${activeConvId}/messages`);
      if (message) {
        setMessages((prev) =>
          prev.some((m) => m.id === message.id) ? prev : [...prev, message]
        );
        setConversations((prev) =>
          prev.map((c) =>
            c.id === activeConvId
              ? { ...c, lastMessage: message.body, lastMessageAt: message.createdAt }
              : c
          )
        );
      }
    } catch {
      // Ignore photo upload error in sidebar quick chat
    } finally {
      setSendingPhoto(false);
    }
  };

  const filteredConversations = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return conversations.filter((conv) => {
      const isGroup = conv.type === 'circle_group';
      if (activeTab === 'focused' && isGroup) return false;
      if (activeTab === 'other' && !isGroup) return false;
      if (unreadOnly && !(conv.unreadCount > 0)) return false;
      if (!q) return true;
      const meta = getConversationMeta(conv, currentUserId);
      return (
        meta.title.toLowerCase().includes(q) ||
        String(conv.lastMessage || '').toLowerCase().includes(q)
      );
    });
  }, [conversations, activeTab, unreadOnly, searchQuery, currentUserId]);

  const totalUnread = conversations.reduce((sum, c) => sum + (c.unreadCount || 0), 0);

  const pinButton = (
    <button
      type="button"
      onClick={togglePinned}
      className="w-7 h-7 rounded-full flex items-center justify-center transition-colors hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer"
      style={{ color: pinned ? 'var(--accent)' : 'var(--ink-2)' }}
      aria-pressed={pinned}
      title={pinned ? 'Unpin Messaging' : 'Pin Messaging'}
      aria-label={pinned ? 'Unpin Messaging' : 'Pin Messaging'}
    >
      {pinned ? <PinOff className="w-3.5 h-3.5" /> : <Pin className="w-3.5 h-3.5" />}
    </button>
  );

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
      <aside className="lantern-right-panel no-scrollbar" aria-label="Messaging">
        {/* Collapsed Strip View */}
        {!isExpanded ? (
          <div className="flex flex-col items-center gap-3 pt-1">
            <button
              type="button"
              onClick={togglePinned}
              className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0 transition-colors cursor-pointer"
              style={{ color: pinned ? 'var(--accent)' : 'var(--muted)' }}
              title="Pin sidebar open"
              aria-label="Pin right sidebar"
            >
              <Pin className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => setPinned(true)}
              className="relative w-9 h-9 rounded-xl flex items-center justify-center cursor-pointer transition-colors"
              style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-ink)' }}
              title="Open Messaging"
              aria-label="Open Messaging"
            >
              <MessageSquare className="w-4 h-4" />
              {totalUnread > 0 && (
                <span className="absolute -top-1 -right-1 min-w-4 h-4 px-1 rounded-full bg-rose-500 text-white text-[9px] font-bold flex items-center justify-center">
                  {totalUnread}
                </span>
              )}
            </button>

            {conversations.slice(0, 6).map((conv) => {
              const meta = getConversationMeta(conv, currentUserId);
              return (
                <button
                  key={conv.id}
                  type="button"
                  onClick={() => {
                    setPinned(true);
                    setActiveConv(conv);
                  }}
                  title={meta.title}
                  className="relative cursor-pointer transition-transform hover:scale-105"
                >
                  <Avatar
                    src={meta.avatar}
                    initials={meta.initials}
                    color={meta.color}
                    size="w-8 h-8 text-[11px]"
                  />
                  {conv.unreadCount > 0 && (
                    <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-500 ring-2 ring-[var(--surface)]" />
                  )}
                </button>
              );
            })}
          </div>
        ) : !user ? (
          <div
            className="lantern-right-card rounded-2xl overflow-hidden"
            style={{ backgroundColor: 'var(--surface)', border: '1px solid var(--border)' }}
          >
            <div className="flex items-center gap-2 px-3 py-2.5 border-b" style={{ borderColor: 'var(--border)' }}>
              <MessageSquare className="w-4 h-4" style={{ color: 'var(--accent-ink)' }} />
              <h2 className="flex-1 text-sm font-bold" style={{ color: 'var(--ink)' }}>Messaging</h2>
              {pinButton}
            </div>
            <div className="p-4 text-center space-y-3">
              <p className="text-xs font-semibold" style={{ color: 'var(--ink)' }}>
                Sign in to message members and in circles
              </p>
              <button
                type="button"
                onClick={() => navigate('/login')}
                className="w-full py-2 rounded-lg text-xs font-bold text-white cursor-pointer"
                style={{ backgroundColor: 'var(--accent)' }}
              >
                Sign In
              </button>
            </div>
          </div>
        ) : (
          <div
            className="lantern-right-card flex-1 min-h-0 flex flex-col rounded-2xl overflow-hidden"
            style={{ backgroundColor: 'var(--surface)', border: '1px solid var(--border)' }}
          >
            {/* LinkedIn-style Card Header */}
            <div
              className="flex items-center justify-between gap-2 px-3 py-2.5 border-b shrink-0"
              style={{ borderColor: 'var(--border)' }}
            >
              <div className="flex items-center gap-2 min-w-0">
                <Avatar
                  src={user.avatar}
                  initials={user.initials || user.displayName?.slice(0, 2).toUpperCase() || 'OM'}
                  color={user.avatarColor || 'purple'}
                  size="w-7 h-7 text-[10px]"
                />
                <span
                  className="text-[14px] font-bold truncate"
                  style={{ color: 'var(--ink)' }}
                >
                  Messaging
                </span>
              </div>

              <div className="flex items-center gap-0.5 shrink-0">
                <div className="relative" ref={menuRef}>
                  <button
                    type="button"
                    onClick={() => setMenuOpen((prev) => !prev)}
                    className="w-7 h-7 rounded-full flex items-center justify-center transition-colors hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer"
                    style={{ color: 'var(--ink-2)' }}
                    title="Messaging options"
                    aria-label="Messaging options"
                    aria-expanded={menuOpen}
                  >
                    <MoreHorizontal className="w-4 h-4" />
                  </button>

                  {menuOpen && (
                    <div
                      className="absolute right-0 top-full mt-1.5 w-44 rounded-xl border p-1.5 z-40"
                      style={{
                        backgroundColor: 'var(--surface)',
                        borderColor: 'var(--border)',
                        boxShadow: 'var(--shadow-md)',
                      }}
                    >
                      <Link
                        to={activeConvId ? `/messages?conversation=${encodeURIComponent(activeConvId)}` : '/messages'}
                        onClick={() => setMenuOpen(false)}
                        className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-semibold hover:bg-black/5 dark:hover:bg-white/5"
                        style={{ color: 'var(--ink)' }}
                      >
                        <ExternalLink className="w-3.5 h-3.5" style={{ color: 'var(--accent-ink)' }} />
                        <span>Open full Messages</span>
                      </Link>
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setComposeOpen((prev) => !prev);
                    setActiveConv(null);
                  }}
                  className="w-7 h-7 rounded-full flex items-center justify-center transition-colors hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer"
                  style={{ color: composeOpen ? 'var(--accent)' : 'var(--ink-2)' }}
                  title="New message"
                  aria-label="New message"
                >
                  {composeOpen ? <X className="w-4 h-4" /> : <SquarePen className="w-4 h-4" />}
                </button>
                {pinButton}
              </div>
            </div>

            {/* Search bar */}
            {!activeConv && !composeOpen && (
              <div className="px-3 pt-2.5 pb-1.5 shrink-0">
                <div
                  className="flex items-center gap-2 px-2.5 py-1.5 rounded-md border"
                  style={{ backgroundColor: 'var(--surface-2)', borderColor: 'transparent' }}
                >
                  <Search className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--muted)' }} />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search messages"
                    className="w-full bg-transparent text-[12.5px] outline-none"
                    style={{ color: 'var(--ink)' }}
                  />
                  <button
                    type="button"
                    onClick={() => setUnreadOnly((prev) => !prev)}
                    title={unreadOnly ? 'Show all messages' : 'Filter unread'}
                    aria-label="Filter unread messages"
                    className="shrink-0 cursor-pointer"
                    style={{ color: unreadOnly ? '#057642' : 'var(--muted)' }}
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}

            {/* DMs / Circles Tabs */}
            <div className="grid grid-cols-2 border-b shrink-0" style={{ borderColor: 'var(--border)' }}>
              {[
                { id: 'focused', label: 'DMs' },
                { id: 'other', label: 'Circles' },
              ].map((tab) => {
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(tab.id);
                      setActiveConv(null);
                      setComposeOpen(false);
                    }}
                    className="py-2 text-[12.5px] font-bold border-b-2 transition-colors cursor-pointer"
                    style={{
                      borderColor: isActive ? '#057642' : 'transparent',
                      color: isActive ? '#057642' : 'var(--muted)',
                    }}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            {/* New Chat User Picker */}
            {composeOpen ? (
              <div className="flex-1 min-h-0 flex flex-col p-2.5 gap-2">
                <div
                  className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg border"
                  style={{ backgroundColor: 'var(--bg)', borderColor: 'var(--border)' }}
                >
                  <Search className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--muted)' }} />
                  <input
                    type="text"
                    value={userQuery}
                    onChange={(e) => setUserQuery(e.target.value)}
                    placeholder="Search people..."
                    className="w-full bg-transparent text-xs outline-none"
                    style={{ color: 'var(--ink)' }}
                    autoFocus
                  />
                </div>
                <div className="flex-1 overflow-y-auto space-y-1">
                  {userResults.map((person) => (
                    <button
                      key={person.id}
                      type="button"
                      onClick={() => handleStartChat(person)}
                      className="w-full flex items-center gap-2.5 p-2 rounded-xl text-left hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer"
                    >
                      <Avatar
                        src={person.avatar}
                        initials={person.initials || person.displayName?.slice(0, 2).toUpperCase() || 'OM'}
                        color={person.avatarColor || 'blue'}
                        size="w-8 h-8 text-[11px]"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-semibold truncate" style={{ color: 'var(--ink)' }}>
                          {person.displayName || person.username}
                        </div>
                        <div className="text-[11px] truncate" style={{ color: 'var(--muted)' }}>
                          @{person.username}
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            ) : activeConv ? (
              /* Inline Chat View */
              (() => {
                const meta = getConversationMeta(activeConv, currentUserId);
                return (
                  <div className="flex-1 min-h-0 flex flex-col">
                    <div
                      className="flex items-center gap-2 px-2.5 py-2 border-b shrink-0"
                      style={{ borderColor: 'var(--border)' }}
                    >
                      <button
                        type="button"
                        onClick={() => setActiveConv(null)}
                        className="w-7 h-7 rounded-lg flex items-center justify-center hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer shrink-0"
                        style={{ color: 'var(--ink-2)' }}
                        aria-label="Back to conversations"
                      >
                        <ArrowLeft className="w-4 h-4" />
                      </button>
                      <Avatar
                        src={meta.avatar}
                        initials={meta.initials}
                        color={meta.color}
                        size="w-7 h-7 text-[10px]"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-bold truncate" style={{ color: 'var(--ink)' }}>
                          {!meta.isGroup && meta.other.username ? (
                            <Link
                              to={`/profile/${encodeURIComponent(meta.other.username)}`}
                              className="hover:underline focus-visible:underline"
                              aria-label={`View ${meta.title}'s profile`}
                            >
                              {meta.title}
                            </Link>
                          ) : meta.title}
                        </div>
                        <div className="text-[10px] truncate" style={{ color: 'var(--muted)' }}>
                          {meta.isGroup ? 'Circle chat' : 'Direct message'}
                        </div>
                      </div>
                    </div>

                    <div ref={messagesListRef} className="flex-1 overflow-y-auto p-2.5 space-y-2">
                      {loadingMessages ? (
                        <div className="space-y-2 py-4">
                          <div className="h-8 w-3/4 rounded-xl lantern-skeleton" />
                          <div className="h-8 w-2/3 rounded-xl lantern-skeleton ml-auto" />
                          <div className="h-8 w-3/4 rounded-xl lantern-skeleton" />
                        </div>
                      ) : messages.length === 0 ? (
                        <p className="text-[11px] text-center py-8" style={{ color: 'var(--muted)' }}>
                          No messages yet. Say hello!
                        </p>
                      ) : (
                        messages.map((msg) => {
                          const senderId = (msg.senderId?.id || msg.senderId)?.toString();
                          const isMine = senderId === currentUserId;
                          const senderName = msg.senderId?.displayName || msg.senderName;
                          const hasImages =
                            !msg.deletedAt &&
                            (!msg.moderationStatus || msg.moderationStatus === 'active') &&
                            ((Array.isArray(msg.attachments) && msg.attachments.length > 0) || Boolean(msg.imageUrl));
                          const visibleBody =
                            msg.moderationStatus === 'removed'
                              ? 'Message removed'
                              : msg.body && !(hasImages && msg.body === 'Photo')
                              ? msg.body
                              : '';
                          const imageOnly = hasImages && !visibleBody;
                          return (
                            <div
                              key={msg.id}
                              className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
                            >
                              {!isMine && meta.isGroup && senderName && (
                                <span
                                  className="text-[10px] font-semibold mb-0.5 px-1"
                                  style={{ color: 'var(--muted)' }}
                                >
                                  {senderName}
                                </span>
                              )}
                              <div
                                className={`max-w-[85%] rounded-2xl text-xs leading-relaxed break-words space-y-1.5 ${
                                  imageOnly ? 'p-0 bg-transparent' : 'px-3 py-1.5'
                                }`}
                                style={
                                  imageOnly
                                    ? undefined
                                    : isMine
                                    ? { backgroundColor: 'var(--accent)', color: '#ffffff' }
                                    : { backgroundColor: 'var(--surface-2)', color: 'var(--ink)' }
                                }
                              >
                                {!msg.deletedAt && (!msg.moderationStatus || msg.moderationStatus === 'active') && Array.isArray(msg.attachments) &&
                                  msg.attachments.map((attachment, idx) => {
                                    const src = typeof attachment === 'string' ? attachment : attachment?.url;
                                    return src ? (
                                      <button
                                        key={idx}
                                        type="button"
                                        onClick={() => setPreviewImage(src)}
                                        className="block cursor-pointer"
                                        aria-label="View image"
                                      >
                                        <MediaImage
                                          src={src}
                                          alt="Attached photo"
                                          className="max-w-full max-h-48 rounded-xl object-contain"
                                        />
                                      </button>
                                    ) : null;
                                  })}
                                {!msg.deletedAt && msg.imageUrl && (!Array.isArray(msg.attachments) || msg.attachments.length === 0) && (
                                  <button
                                    type="button"
                                    onClick={() => setPreviewImage(msg.imageUrl)}
                                    className="block cursor-pointer"
                                    aria-label="View image"
                                  >
                                    <MediaImage
                                      src={msg.imageUrl}
                                      alt="Attached photo"
                                      className="max-w-full max-h-48 rounded-xl object-contain"
                                    />
                                  </button>
                                )}
                                {visibleBody ? <span>{visibleBody}</span> : null}
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>

                    <form
                      onSubmit={handleSendMessage}
                      className="p-2 border-t flex items-center gap-1.5 shrink-0"
                      style={{ borderColor: 'var(--border)' }}
                    >
                      {objectMediaEnabled && (
                        <label
                          className="w-7 h-7 rounded-lg flex items-center justify-center cursor-pointer shrink-0 hover:bg-black/5 dark:hover:bg-white/5"
                          style={{ color: 'var(--accent-ink)' }}
                          title="Send a photo"
                        >
                          <ImagePlus className="w-4 h-4" />
                          <input
                            type="file"
                            className="sr-only"
                            aria-label="Send a photo"
                            disabled={sendingPhoto}
                            accept="image/jpeg,image/png,image/webp"
                            onClick={handleOpenFilePicker}
                            onChange={handlePhoto}
                          />
                        </label>
                      )}
                      <input
                        type="text"
                        value={chatInput}
                        onChange={(e) => setChatInput(e.target.value)}
                        placeholder={`Message ${meta.title}...`}
                        className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg border bg-transparent text-xs outline-none"
                        style={{ borderColor: 'var(--border)', color: 'var(--ink)' }}
                      />
                      <button
                        type="submit"
                        disabled={!chatInput.trim() || sending}
                        className="w-8 h-8 rounded-lg flex items-center justify-center text-white shrink-0 disabled:opacity-40 cursor-pointer"
                        style={{ backgroundColor: 'var(--accent)' }}
                        aria-label="Send message"
                      >
                        <Send className="w-3.5 h-3.5" />
                      </button>
                    </form>
                  </div>
                );
              })()
            ) : (
              /* LinkedIn-style Conversation List View */
              <div className="flex-1 min-h-0 overflow-y-auto divide-y" style={{ borderColor: 'var(--border)' }}>
                {loadingConvs ? (
                  <div className="space-y-2 p-3">
                    {[0, 1, 2, 3].map((i) => (
                      <div key={i} className="flex items-center gap-2.5 py-1.5">
                        <div className="w-10 h-10 rounded-full lantern-skeleton shrink-0" />
                        <div className="flex-1 space-y-1.5">
                          <div className="h-3 w-24 rounded lantern-skeleton" />
                          <div className="h-2.5 w-32 rounded lantern-skeleton" />
                        </div>
                      </div>
                    ))}
                  </div>
                ) : filteredConversations.length === 0 ? (
                  <div className="py-10 px-3 text-center space-y-2">
                    <MessageSquare className="w-6 h-6 mx-auto opacity-40" style={{ color: 'var(--muted)' }} />
                    <p className="text-xs font-medium" style={{ color: 'var(--muted)' }}>
                      {unreadOnly
                        ? 'No unread messages.'
                        : activeTab === 'other'
                        ? 'No Circle chats yet.'
                        : 'No messages yet.'}
                    </p>
                    {activeTab === 'focused' && !unreadOnly && (
                      <button
                        type="button"
                        onClick={() => setComposeOpen(true)}
                        className="text-xs font-semibold hover:underline cursor-pointer"
                        style={{ color: 'var(--accent-ink)' }}
                      >
                        Start a conversation →
                      </button>
                    )}
                  </div>
                ) : (
                  filteredConversations.map((conv) => {
                    const meta = getConversationMeta(conv, currentUserId);
                    const timeLabel = formatShortTime(conv.lastMessageAt);
                    const hasUnread = (conv.unreadCount || 0) > 0;
                    return (
                      <button
                        key={conv.id}
                        type="button"
                        onClick={() => setActiveConv(conv)}
                        className="w-full flex items-start gap-2.5 px-3 py-2.5 text-left transition-colors hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer"
                        style={{ borderColor: 'var(--border)' }}
                      >
                        <Avatar
                          src={meta.avatar}
                          initials={meta.initials}
                          color={meta.color}
                          size="w-10 h-10 text-xs"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-baseline justify-between gap-2">
                            <span
                              className={`text-[13px] truncate ${hasUnread ? 'font-bold' : 'font-semibold'}`}
                              style={{ color: 'var(--ink)' }}
                            >
                              {meta.title}
                            </span>
                            {timeLabel && (
                              <span
                                className={`text-[11px] shrink-0 ${hasUnread ? 'font-bold' : ''}`}
                                style={{ color: hasUnread ? 'var(--ink)' : 'var(--muted)' }}
                              >
                                {timeLabel}
                              </span>
                            )}
                          </div>
                          <div className="flex items-start justify-between gap-2 mt-0.5">
                            <span
                              className={`text-[11.5px] leading-snug line-clamp-2 ${hasUnread ? 'font-medium' : ''}`}
                              style={{ color: hasUnread ? 'var(--ink)' : 'var(--muted)' }}
                            >
                              {conv.lastMessage || 'Started chat'}
                            </span>
                            {hasUnread && (
                              <span
                                className="min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-bold text-white flex items-center justify-center shrink-0 mt-0.5"
                                style={{ backgroundColor: 'var(--accent)' }}
                              >
                                {conv.unreadCount}
                              </span>
                            )}
                          </div>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            )}
          </div>
        )}
      </aside>

      {previewImage && (
        <div
          className="fixed inset-0 z-[90] bg-black/80 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setPreviewImage('')}
          role="dialog"
          aria-modal="true"
          aria-label="Image preview"
        >
          <button
            type="button"
            onClick={() => setPreviewImage('')}
            className="absolute top-4 right-4 w-10 h-10 rounded-full bg-black/60 text-white flex items-center justify-center hover:bg-black/80 cursor-pointer"
            aria-label="Close image preview"
          >
            <X className="w-5 h-5" />
          </button>
          <div onClick={(e) => e.stopPropagation()} className="max-w-5xl max-h-[90vh] flex items-center justify-center">
            <MediaImage
              src={previewImage}
              alt="Full size preview"
              className="max-w-full max-h-[88vh] rounded-xl object-contain"
            />
          </div>
        </div>
      )}
    </div>
  );
}
