import { uploadOriginal, objectMediaEnabled } from '../utils/imageUpload';
import MediaImage from '../components/common/MediaImage';
import { useState, useEffect, useRef } from 'react';
import { Link, useLocation, useNavigate, useOutletContext, useSearchParams } from 'react-router-dom';
import { ArrowLeft, ImagePlus, Send, MessageSquare, Search, X } from 'lucide-react';
import { io } from 'socket.io-client';
import Avatar from '../components/common/Avatar';
import { apiDelete, apiGet, apiPatch, apiPost, getSocketUrl } from '../api/client';
import { useAuth } from '../hooks/useAuth';

export default function MessagesView() {
  const { user } = useAuth();
  const { showToast } = useOutletContext();
  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const [conversations, setConversations] = useState([]);
  const [activeConv, setActiveConv] = useState(null);
  const [activeCircleInfoState, setActiveCircleInfoState] = useState({ circleId: null, circle: null });
  const [messages, setMessages] = useState([]);
  const [hasMoreMessages, setHasMoreMessages] = useState(false);
  const [loadingOlderMessages, setLoadingOlderMessages] = useState(false);
  const [sendingPhoto, setSendingPhoto] = useState(false);
  const [drafts, setDrafts] = useState({});
  const chatInput = drafts[activeConv?.id] || '';
  const [loading, setLoading] = useState(true);
  const [editWindowTime, setEditWindowTime] = useState(() => Date.now());
  const [previewImage, setPreviewImage] = useState('');

  // New message modal
  const [newChatModalOpen, setNewChatModalOpen] = useState(false);
  const [userSearchQuery, setUserSearchQuery] = useState('');
  const [userSearchState, setUserSearchState] = useState({ query: null, results: [] });
  const activeConversationId = activeConv?.id;
  const activeConversationIdRef = useRef(activeConversationId);
  const activeCircleId = (activeConv?.circleId?.id || activeConv?.circleId)?.toString();
  const activeCircleInfo = activeCircleInfoState.circleId === activeCircleId ? activeCircleInfoState.circle : null;

  const messagesListRef = useRef(null);
  const preserveScrollRef = useRef(null);
  const socketErrorNotifiedRef = useRef(false);

  useEffect(() => {
    activeConversationIdRef.current = activeConversationId;
  }, [activeConversationId]);
  const currentUserId = user?.id?.toString();
  const userSearchResults = userSearchState.query === userSearchQuery ? userSearchState.results : [];
  const searchingUsers = newChatModalOpen && userSearchState.query !== userSearchQuery;

  const scrollToBottom = () => {
    const scrollPosition = preserveScrollRef.current;
    if (scrollPosition && messagesListRef.current) {
      const list = messagesListRef.current;
      list.scrollTop = scrollPosition.top + list.scrollHeight - scrollPosition.height;
      preserveScrollRef.current = null;
      return;
    }
    if (messagesListRef.current) {
      const list = messagesListRef.current;
      list.scrollTop = list.scrollHeight;
    }
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  // Initial load of conversations
  useEffect(() => {
    let isMounted = true;
    apiGet('/conversations')
      .then(async (res) => {
        if (!isMounted) return;
        let convs = res?.conversations || [];
        setConversations(convs);

        // Check if navigated with state or URL params
        const stateConvId = location.state?.conversationId;
        const userParam = searchParams.get('user');
        const conversationParam = searchParams.get('conversation');

        if (stateConvId || conversationParam) {
          const targetId = stateConvId || conversationParam;
          let target = convs.find((c) => c.id === targetId);
          if (!target) {
            try {
              const response = await apiGet(`/conversations/${targetId}`);
              target = response.conversation;
              if (target) {
                convs = [target, ...convs];
                setConversations(convs);
              }
            } catch (error) {
              showToast(error.message || 'Unable to open this conversation.');
            }
          }
          if (target) {
            setActiveConv(target);
            return;
          }
        }

        if (userParam) {
          try {
            const startRes = await apiPost('/conversations', { recipientId: userParam });
            if (startRes?.conversation) {
              const existingIdx = convs.findIndex((c) => c.id === startRes.conversation.id);
              if (existingIdx === -1) {
                convs = [startRes.conversation, ...convs];
                setConversations(convs);
              }
              setActiveConv(startRes.conversation);
              return;
            }
          } catch (err) {
            console.warn('Failed to start conversation from query param:', err.message);
          }
        }

        if (convs.length > 0 && window.matchMedia('(min-width: 48rem)').matches) {
          setActiveConv(convs[0]);
        }
      })
      .catch((error) => showToast(error.message || 'Unable to load conversations.'))
      .finally(() => {
        if (isMounted) setLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, [location.state, searchParams, showToast]);

  // Load messages for selected conversation
  useEffect(() => {
    if (activeConversationId) {
      let active = true;
      apiGet(`/conversations/${activeConversationId}/messages`)
        .then((res) => {
          if (!active) return;
          setMessages(res?.messages || []);
          setHasMoreMessages(Boolean(res?.hasMore));
        })
        .catch((error) => {
          if (active) showToast(error.message || 'Unable to load messages.');
        });
      apiPost(`/conversations/${activeConversationId}/read`, {})
        .then(() => {
          if (active) setConversations((previous) => previous.map((conversation) =>
            conversation.id === activeConversationId ? { ...conversation, unreadCount: 0 } : conversation
          ));
        })
        .catch((error) => {
          if (active) showToast(error.message || 'Unable to mark messages as read.');
        });
      return () => { active = false; };
    }
    return undefined;
  }, [activeConversationId, showToast]);

  useEffect(() => {
    if (activeConv?.type !== 'direct') return undefined;
    const expirations = messages
      .filter((message) => (message.senderId?.id || message.senderId)?.toString() === currentUserId)
      .map((message) => new Date(message.createdAt).getTime() + 60_001)
      .filter((expiry) => expiry > Date.now());
    if (expirations.length === 0) return undefined;
    const timeout = setTimeout(
      () => setEditWindowTime(Date.now()),
      Math.min(...expirations) - Date.now()
    );
    return () => clearTimeout(timeout);
  }, [activeConv?.type, currentUserId, editWindowTime, messages]);

  const handleLoadOlderMessages = async () => {
    const cursor = messages[0]?.id;
    if (!activeConversationId || !cursor || loadingOlderMessages) return;
    const conversationId = activeConversationId;
    const list = messagesListRef.current;
    preserveScrollRef.current = list ? { height: list.scrollHeight, top: list.scrollTop } : null;
    setLoadingOlderMessages(true);
    try {
      const response = await apiGet(`/conversations/${conversationId}/messages?before=${encodeURIComponent(cursor)}`);
      if (activeConversationIdRef.current !== conversationId) return;
      setMessages((previous) => [...(response.messages || []), ...previous]);
      setHasMoreMessages(Boolean(response.hasMore));
    } catch (error) {
      preserveScrollRef.current = null;
      showToast(error.message || 'Unable to load older messages.');
    } finally {
      setLoadingOlderMessages(false);
    }
  };

  useEffect(() => {
    if (activeConv?.type !== 'circle_group' || !activeCircleId) {
      return undefined;
    }
    let active = true;
    apiGet(`/circles/${activeCircleId}`)
      .then((response) => {
        if (active) setActiveCircleInfoState({ circleId: activeCircleId, circle: response.circle });
      })
      .catch((error) => {
        if (active) showToast(error.message || 'Unable to load Circle chat information.');
      });
    return () => { active = false; };
  }, [activeCircleId, activeConv?.type, showToast]);

  useEffect(() => {
    if (!activeConversationId) return undefined;
    const socket = io(getSocketUrl(), { withCredentials: true });
    const conversationId = activeConversationId;
    const joinRoom = () => socket.emit('join_conversation', conversationId);
    const appendMessage = (message) => {
      if (message.conversationId?.toString() !== conversationId) return;
      setMessages((previous) => previous.some((item) => item.id === message.id) ? previous : [...previous, message]);
      setConversations((previous) => previous.map((conversation) =>
        conversation.id === conversationId
          ? { ...conversation, lastMessage: message.body, lastMessageAt: message.createdAt }
          : conversation
      ));
    };
    socket.on('connect', () => {
      socketErrorNotifiedRef.current = false;
      joinRoom();
    });
    socket.on('new_message', appendMessage);
    socket.on('message_updated', (message) => {
      if (message.conversationId?.toString() !== conversationId) return;
      setMessages((previous) => previous.map((item) => item.id === message.id ? message : item));
    });
    socket.on('message_removed', (message) => {
      if (message.conversationId?.toString() !== conversationId) return;
      setMessages((previous) => previous.filter((item) => item.id !== message.id));
    });
    socket.on('conversation_updated', (update) => {
      if (update.conversationId?.toString() !== conversationId) return;
      setConversations((previous) => previous.map((conversation) =>
        conversation.id === conversationId
          ? { ...conversation, lastMessage: update.lastMessage, lastMessageAt: update.lastMessageAt }
          : conversation
      ));
    });
    socket.on('circle_membership_removed', (event) => {
      if (activeConv?.type !== 'circle_group' || event.circleId !== activeCircleId) return;
      setMessages([]);
      setActiveConv(null);
      setConversations((previous) => previous.filter((conversation) => conversation.id !== conversationId));
      showToast('You no longer have access to that Circle chat.');
    });
    socket.on('operation_error', (payload) => showToast(payload?.error || 'Conversation action failed.'));
    socket.on('connect_error', (error) => {
      console.warn('Real-time messaging connection failed:', error.message);
      if (socketErrorNotifiedRef.current) return;
      socketErrorNotifiedRef.current = true;
      showToast('Live updates are unavailable. Messages can still be sent; reconnecting automatically.');
    });
    if (socket.connected) joinRoom();
    return () => {
      socket.emit('leave_conversation', conversationId);
      socket.disconnect();
    };
  }, [activeCircleId, activeConversationId, activeConv?.type, showToast]);

  // Search users for new chat modal
  useEffect(() => {
    if (newChatModalOpen) {
      apiGet(`/users?limit=10${userSearchQuery ? `&q=${encodeURIComponent(userSearchQuery)}` : ''}`)
        .then((res) => {
          const eligible = (res?.users || []).filter(
            (u) => u.id?.toString() !== currentUserId
          );
          setUserSearchState({ query: userSearchQuery, results: eligible });
        })
        .catch((error) => {
          setUserSearchState({ query: userSearchQuery, results: [] });
          showToast(error.message || 'Unable to search for members.');
        });
    }
  }, [newChatModalOpen, userSearchQuery, currentUserId, showToast]);

  const handleStartChatWithUser = async (targetUser) => {
    try {
      const res = await apiPost('/conversations', { recipientId: targetUser.id });
      if (res?.conversation) {
        const existingIdx = conversations.findIndex((c) => c.id === res.conversation.id);
        if (existingIdx === -1) {
          setConversations([res.conversation, ...conversations]);
        }
        setActiveConv(res.conversation);
        setNewChatModalOpen(false);
      }
    } catch (err) {
      alert(err.message || 'Unable to start chat');
    }
  };

  const handlePhoto = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || !activeConv || sendingPhoto || !window.confirm('Send this photo to this conversation?')) return;
    setSendingPhoto(true);
    try {
      const { message } = await uploadOriginal(file, '/conversations/' + activeConv.id + '/messages');
      if (activeConversationIdRef.current === activeConv.id) {
        setMessages(prev => prev.some(item => item.id === message.id) ? prev : [...prev, message]);
      }
      setConversations(prev => prev.map(c => c.id === activeConv.id
        ? { ...c, lastMessage: message.body, lastMessageAt: message.createdAt } : c));
    } catch (error) {
      showToast(error.message || 'Unable to send photo.');
    } finally {
      setSendingPhoto(false);
    }
  };

  const handleSendMessage = async (e) => {
    e.preventDefault();
    if (!chatInput.trim() || !activeConv) return;

    try {
      const res = await apiPost(`/conversations/${activeConv.id}/messages`, {
        body: chatInput.trim(),
      });
      if (res?.message) {
        if (activeConversationIdRef.current === activeConv.id) {
          setMessages((prev) => prev.some((item) => item.id === res.message.id) ? prev : [...prev, res.message]);
        }
        setDrafts((previous) => previous[activeConv.id] === chatInput
          ? { ...previous, [activeConv.id]: '' }
          : previous);
        setConversations((prev) =>
          prev.map((c) =>
            c.id === activeConv.id
              ? { ...c, lastMessage: res.message.body, lastMessageAt: new Date() }
              : c
          )
        );
      }
    } catch (err) {
      alert(err.message || 'Unable to send message.');
    }
  };

  const handleEditMessage = async (message) => {
    const body = window.prompt('Edit message', message.body);
    if (body === null || !body.trim()) return;
    try {
      const response = await apiPatch(`/conversations/${activeConv.id}/messages/${message.id}`, { body });
      setMessages((previous) => previous.map((item) => item.id === message.id ? response.message : item));
    } catch (error) {
      showToast(error.message || 'Unable to edit message.');
    }
  };

  const handleDeleteMessage = async (message, moderate = false) => {
    const reason = moderate ? window.prompt('Reason for removing this message?') : '';
    if (moderate && !reason?.trim()) return;
    if (!moderate && !window.confirm('Delete this message for everyone in the conversation?')) return;
    try {
      await apiDelete(`/conversations/${activeConv.id}/messages/${message.id}`, moderate ? { reason } : undefined);
      setMessages((previous) => previous.filter((item) => item.id !== message.id));
    } catch (error) {
      showToast(error.message || 'Unable to delete message.');
    }
  };

  const handleLeaveGroup = async () => {
    if (!activeCircleId || !window.confirm('Leave this Circle and lose access to its group chat?')) return;
    try {
      await apiPost(`/circles/${activeCircleId}/leave`, {});
      setConversations((previous) => previous.filter((item) => item.id !== activeConversationId));
      setMessages([]);
      setActiveConv(null);
      navigate('/circles');
      showToast('You left the Circle.');
    } catch (error) {
      showToast(error.message || 'Unable to leave this Circle.');
    }
  };

  const handleReportMessage = async (message) => {
    const reason = window.prompt('Why are you reporting this message?');
    if (!reason?.trim() || activeConv.type !== 'circle_group') return;
    try {
      await apiPost(`/circles/${activeConv.circleId.id}/reports`, {
        targetType: 'message',
        targetId: message.id,
        reason: reason.trim(),
      });
      showToast('Message reported to Circle moderators.');
    } catch (error) {
      showToast(error.message || 'Unable to report message.');
    }
  };

  const handleMuteConversation = async () => {
    if (!activeConv) return;
    const action = activeConv.isMuted ? 'unmute' : 'mute';
    try {
      const response = await apiPost(`/conversations/${activeConv.id}/${action}`, {});
      setActiveConv((previous) => ({ ...previous, isMuted: response.muted }));
      setConversations((previous) => previous.map((item) =>
        item.id === activeConv.id ? { ...item, isMuted: response.muted } : item
      ));
      showToast(response.muted ? 'Conversation muted.' : 'Conversation unmuted.');
    } catch (error) {
      showToast(error.message || 'Unable to update mute settings.');
    }
  };

  const otherParticipant = activeConv?.participants?.find(
    (p) => p.id?.toString() !== currentUserId
  ) || {
    displayName: 'Orvexa Member',
    initials: 'OM',
    avatarColor: 'blue',
  };

  return (
    <div className="h-full min-[901px]:min-h-[420px] flex flex-col">
      <div className="w-full flex-1 min-h-0 grid grid-cols-1 md:grid-cols-[280px_minmax(0,1fr)] border border-[#e9e9ed] dark:border-slate-800 rounded-2xl overflow-hidden bg-white dark:bg-slate-900 shadow-sm">
        {/* Left Inbox */}
        <div className={`${activeConv ? 'hidden md:flex' : 'flex'} border-r border-[#e9e9ed] dark:border-slate-800 p-3 space-y-1 bg-[#fafafb] dark:bg-slate-950/50 flex-col min-h-0`}>
          <div className="flex items-center justify-between p-2">
            <span className="text-[10px] font-extrabold uppercase text-[#9298a7] dark:text-slate-500">Conversations</span>
            <button
              onClick={() => setNewChatModalOpen(true)}
              title="Start a new message"
              className="text-xs text-[#3f5ce8] dark:text-blue-400 hover:underline font-bold"
            >
              + New
            </button>
          </div>

          <div className="flex-1 overflow-y-auto space-y-1">
            {loading ? (
              <div className="p-3 space-y-3" aria-busy="true" aria-label="Loading conversations">
                {[1, 2, 3, 4].map((idx) => (
                  <div key={idx} className="flex items-center gap-3 p-2 rounded-xl">
                    <div className="lantern-skeleton w-10 h-10 rounded-full shrink-0" />
                    <div className="space-y-2 flex-1 min-w-0">
                      <div className="lantern-skeleton h-3.5 w-28 rounded-full" />
                      <div className="lantern-skeleton h-3 w-40 rounded-full" />
                    </div>
                  </div>
                ))}
              </div>
            ) : conversations.length === 0 ? (
              <div className="p-6 text-center text-xs text-[#8b92a1] dark:text-slate-400 space-y-2">
                <MessageSquare className="w-6 h-6 mx-auto text-[#8b92a1] dark:text-slate-500 opacity-50" />
                <p className="font-semibold text-[#17213f] dark:text-white">No conversations yet</p>
                <p>Send a direct message from someone's profile to start chatting.</p>
                <button
                  onClick={() => setNewChatModalOpen(true)}
                  className="mt-2 text-xs font-bold text-[#3f5ce8] dark:text-blue-400 hover:underline"
                >
                  Start a conversation →
                </button>
              </div>
            ) : (
              conversations.map((c) => {
                const isGroup = c.type === 'circle_group';
                const other = c.participants?.find((p) => p.id?.toString() !== currentUserId) || {};
                const title = isGroup ? c.circleId?.name || 'Circle conversation' : other.displayName || 'Orvexa Member';
                const isSelected = activeConv?.id === c.id;
                return (
                  <button
                    type="button"
                    key={c.id}
                    onClick={() => setActiveConv(c)}
                    className={`flex w-full items-center gap-2.5 p-2.5 rounded-2xl cursor-pointer transition-colors ${
                      isSelected ? 'bg-white dark:bg-slate-800 shadow-2xs border border-[#e9e9ed] dark:border-slate-700' : 'hover:bg-white/60 dark:hover:bg-slate-800/60'
                    }`}
                  >
                    <Avatar
                      initials={isGroup ? 'C' : other.initials || 'OM'}
                      color={isGroup ? 'violet' : other.avatarColor || 'blue'}
                      src={isGroup ? c.circleId?.avatar : other.avatar}
                      size="w-8 h-8 text-[11px]"
                    />
                    <div className="overflow-hidden text-left flex-1 min-w-0">
                      <div className="text-xs font-bold text-[#17213f] dark:text-white truncate">{title}</div>
                      <div className="text-[10px] text-[#737b8d] dark:text-slate-400 truncate">{isGroup ? 'Circle group' : 'Direct message'} · {c.lastMessage || 'Started chat'}</div>
                    </div>
                    {c.unreadCount > 0 && <span className="rounded-full bg-red-500 px-1.5 py-0.5 text-[9px] font-bold text-white">{c.unreadCount}</span>}
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Right Active Chat */}
        <div className={`${activeConv ? 'flex' : 'hidden md:flex'} flex-col justify-between p-3 md:p-5 bg-white dark:bg-slate-900 min-h-0 min-w-0`}>
          {activeConv ? (
            <>
              {(() => {
                const isGroup = activeConv.type === 'circle_group';
                const chatTitle = isGroup ? activeConv.circleId?.name || 'Circle group' : otherParticipant.displayName;
                return (
              <div className="border-b border-[#f0f0f2] dark:border-slate-800 pb-3 flex items-center justify-between">
                <div className="flex min-w-0 items-center gap-1 md:gap-2.5">
                  <button
                    type="button"
                    className="md:hidden p-3 -ml-2"
                    aria-label="Back to conversations"
                    onClick={() => {
                      setActiveConv(null);
                      setMessages([]);
                    }}
                  >
                    <ArrowLeft size={20} />
                  </button>
                  <Avatar
                    initials={isGroup ? 'C' : otherParticipant.initials}
                    color={isGroup ? 'violet' : otherParticipant.avatarColor}
                    src={isGroup ? activeConv.circleId?.avatar : otherParticipant.avatar}
                    size="w-9 h-9 text-xs"
                  />
                  <div className="min-w-0">
                    <div className="max-md:truncate text-xs font-bold text-[#17213f] dark:text-white">{chatTitle}</div>
                    <div className="text-[10px] text-[#5aa789] font-semibold">● {isGroup ? 'Circle group conversation' : 'Direct conversation'}</div>
                    {isGroup && activeCircleInfo && <Link to={`/circles/${activeCircleInfo.slug || activeCircleInfo.id}`} className="mt-1 inline-block text-[10px] font-semibold text-indigo-600 dark:text-indigo-400">{activeCircleInfo.membersCount || 0} members · View Circle</Link>}
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <button onClick={handleMuteConversation} className="text-[10px] font-bold text-slate-500 hover:text-indigo-600 dark:text-slate-400 dark:hover:text-indigo-300">
                    {activeConv.isMuted ? 'Unmute' : 'Mute'}
                  </button>
                  {isGroup && <button onClick={handleLeaveGroup} className="text-[10px] font-bold text-red-500">Leave</button>}
                </div>
              </div>
                );
              })()}

              <div ref={messagesListRef} className="py-4 space-y-3 flex-1 min-h-0 overflow-y-auto">
                {hasMoreMessages && <div className="text-center"><button onClick={handleLoadOlderMessages} disabled={loadingOlderMessages} className="text-[10px] font-bold text-indigo-600 disabled:opacity-50 dark:text-indigo-400">{loadingOlderMessages ? 'Loading…' : 'Load older messages'}</button></div>}
                {messages.length === 0 ? (
                  <div className="py-12 max-md:py-2 text-center text-xs text-[#8b92a1] dark:text-slate-400">
                    Say hello to start the discussion!
                  </div>
                ) : (
                  messages.map((msg) => {
                    const isMine = (msg.senderId?.id || msg.senderId)?.toString() === currentUserId;
                    const messageAge = editWindowTime - new Date(msg.createdAt).getTime();
                    const canEdit = isMine && (
                      activeConv.type !== 'direct' ||
                      (messageAge >= 0 && messageAge <= 60_000)
                    );
                    const hasImages =
                      !msg.deletedAt &&
                      msg.moderationStatus === 'active' &&
                      Array.isArray(msg.attachments) &&
                      msg.attachments.length > 0;
                    const visibleBody =
                      msg.moderationStatus === 'removed'
                        ? 'Message removed'
                        : hasImages && msg.body === 'Photo'
                        ? ''
                        : msg.body;
                    const imageOnly = hasImages && !visibleBody;
                    return (
                      <div key={msg.id} className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}>
                        {activeConv.type === 'circle_group' && !isMine && <span className="mb-1 px-1 text-[9px] font-semibold text-slate-500 dark:text-slate-400">{msg.senderId?.displayName || msg.senderName || 'Circle member'}</span>}
                        <div
                          className={`max-w-[78%] wrap-anywhere rounded-2xl text-xs leading-relaxed ${
                            imageOnly
                              ? 'p-0 bg-transparent'
                              : isMine
                              ? 'px-3.5 py-2 bg-[#3f5ce8] text-white rounded-br-xs'
                              : 'px-3.5 py-2 bg-[#f0f1f4] dark:bg-slate-800 text-[#17213f] dark:text-slate-100 rounded-bl-xs'
                          }`}
                        >
                          {!msg.deletedAt && msg.moderationStatus === 'active' && Array.isArray(msg.attachments) &&
                            msg.attachments.map((attachment, index) => {
                              const src = typeof attachment === 'string' ? attachment : attachment?.url;
                              return src && (
                                <button
                                  key={index}
                                  type="button"
                                  onClick={() => setPreviewImage(src)}
                                  className="block cursor-pointer"
                                  aria-label="View image"
                                >
                                  <MediaImage src={src} alt="Attached photo" className="max-w-full max-h-80 rounded-xl object-contain" />
                                </button>
                              );
                            })}
                          {visibleBody}
                        </div>
                        {canEdit && (
                          <div className="mt-1 flex gap-2 px-1">
                            <button onClick={() => handleEditMessage(msg)} className="text-[9px] font-semibold text-slate-400 hover:text-indigo-500">Edit</button>
                          </div>
                        )}
                        {isMine && (
                          <div className="mt-1 flex gap-2 px-1">
                            <button onClick={() => handleDeleteMessage(msg)} className="text-[9px] font-semibold text-slate-400 hover:text-red-500">Delete</button>
                          </div>
                        )}
                        {!isMine && activeConv.type === 'circle_group' && ['owner', 'admin', 'moderator'].includes(activeCircleInfo?.role) && (
                          <button onClick={() => handleDeleteMessage(msg, true)} className="mt-1 px-1 text-[9px] font-semibold text-red-500">Moderate: remove</button>
                        )}
                        {!isMine && activeConv.type === 'circle_group' && (
                          <button onClick={() => handleReportMessage(msg)} className="mt-1 px-1 text-[9px] font-semibold text-slate-400 hover:text-red-500">Report</button>
                        )}
                        <span className="text-[9px] text-[#9298a7] dark:text-slate-500 mt-0.5 px-1">
                          {msg.createdAt ? new Date(msg.createdAt).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          }) : ''}
                        </span>
                      </div>
                    );
                  })
                )}
              </div>

              <form onSubmit={handleSendMessage} className="border-t border-[#f0f0f2] dark:border-slate-800 pt-3 flex items-center gap-2">
                {objectMediaEnabled && (
                  <label className="cursor-pointer text-indigo-500" title="Send a photo">
                    <ImagePlus className="w-5 h-5" />
                    <input type="file" className="sr-only" aria-label="Send a photo" disabled={sendingPhoto}
                      accept="image/jpeg,image/png,image/webp" onChange={handlePhoto} />
                  </label>
                )}
                <input
                  type="text"
                  required
                  maxLength={5000}
                  value={chatInput}
                  onChange={(event) => {
                    const value = event.target.value;
                    setDrafts((previous) => ({ ...previous, [activeConv.id]: value }));
                  }}
                  placeholder={`Message ${activeConv.type === 'circle_group' ? activeConv.circleId?.name || 'Circle' : otherParticipant.displayName}...`}
                  className="flex-1 min-w-0 px-3.5 py-2.5 rounded-xl border border-[#e9e9ed] dark:border-slate-700 bg-white dark:bg-slate-800 text-[#17213f] dark:text-white placeholder:text-slate-400 text-xs focus:outline-none focus:border-[#3f5ce8]"
                />
                <button
                  type="submit"
                  aria-label="Send message"
                  className="max-md:p-3 bg-[#3f5ce8] hover:bg-[#324ecc] text-white p-2.5 rounded-xl transition-colors cursor-pointer"
                >
                  <Send className="w-4 h-4" />
                </button>
              </form>
            </>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center text-xs text-[#8b92a1] dark:text-slate-400 space-y-2">
              <MessageSquare className="w-9 h-9 opacity-40 mb-1" />
              <span className="font-semibold text-[#17213f] dark:text-white">Select a conversation to start messaging</span>
              <p className="text-[11px] text-[#8b92a1] dark:text-slate-400">Or click "New Chat" to message any community member.</p>
            </div>
          )}
        </div>
      </div>

      {/* New Chat Modal */}
      {newChatModalOpen && (
        <div
          onClick={(e) => e.target === e.currentTarget && setNewChatModalOpen(false)}
          className="fixed inset-0 bg-[#17213f]/40 dark:bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 z-50 animate-in fade-in duration-200"
        >
          <div className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 rounded-3xl max-h-[90dvh] overflow-y-auto p-4 sm:p-7 w-full max-w-md shadow-2xl border border-[#e9e9ed] dark:border-slate-800 space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-[#f0f0f2] dark:border-slate-800">
              <h3 className="text-base font-bold text-[#17213f] dark:text-white">New Direct Message</h3>
              <button
                onClick={() => setNewChatModalOpen(false)}
                className="text-[#8b92a1] dark:text-slate-400 hover:text-[#17213f] dark:hover:text-white p-1 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="relative">
              <Search className="w-4 h-4 text-[#8b92a1] dark:text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                autoFocus
                value={userSearchQuery}
                onChange={(e) => setUserSearchQuery(e.target.value)}
                placeholder="Search member by name or username..."
                className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-[#e9e9ed] dark:border-slate-700 bg-white dark:bg-slate-800 text-[#17213f] dark:text-white placeholder:text-slate-400 text-xs focus:outline-none focus:border-[#3f5ce8]"
              />
            </div>

            <div className="max-h-60 overflow-y-auto divide-y divide-[#f0f0f4] dark:divide-slate-800">
              {searchingUsers ? (
                <div className="py-6 text-center text-xs text-[#8b92a1] dark:text-slate-400">Searching members...</div>
              ) : userSearchResults.length === 0 ? (
                <div className="py-6 text-center text-xs text-[#8b92a1] dark:text-slate-400">No members found</div>
              ) : (
                userSearchResults.map((m) => (
                  <div
                    key={m.id}
                    onClick={() => handleStartChatWithUser(m)}
                    className="p-3 flex items-center justify-between gap-3 hover:bg-[#f7f7f8] dark:hover:bg-slate-800 rounded-xl cursor-pointer transition-colors"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Avatar initials={m.initials || 'OM'} color={m.avatarColor || 'blue'} src={m.avatar} size="w-8 h-8 text-[11px]" />
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-[#17213f] dark:text-white truncate">{m.displayName}</div>
                        <div className="text-[10px] text-[#737b8d] dark:text-slate-400 truncate">@{m.username}</div>
                      </div>
                    </div>
                    <span className="text-[11px] font-bold text-[#3f5ce8] dark:text-blue-400">Chat →</span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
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
