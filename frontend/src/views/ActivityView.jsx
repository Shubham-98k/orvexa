import { notificationLink, notificationLabel } from '../utils/notificationLink';
import { useState, useEffect } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import { Bell, CheckCheck, AlertTriangle, ArrowRight } from 'lucide-react';
import Avatar from '../components/common/Avatar';
import { apiGet, apiPost } from '../api/client';

export default function ActivityView() {
  const { showToast, notificationRevision, setUnreadCount } = useOutletContext?.() || { showToast: () => {} };
  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let active = true;
    const loadNotifications = async () => {
      try {
        const notificationsRes = await apiGet('/notifications');
        let nextNotifications = notificationsRes?.notifications || [];
        if (notificationsRes?.unreadCount > 0) {
          await apiPost('/notifications/read-all', {});
          if (active) setUnreadCount?.(0);
          nextNotifications = nextNotifications.map((notification) => ({
            ...notification,
            isRead: true,
          }));
        }
        if (!active) return;
        setNotifications(nextNotifications);
      } catch (err) {
        if (active) {
          showToast?.(err.message || 'Unable to load notifications');
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    loadNotifications();
    return () => {
      active = false;
    };
  }, [notificationRevision, setUnreadCount, showToast]);

  const handleMarkAllRead = async () => {
    try {
      await apiPost('/notifications/read-all', {});
      setUnreadCount?.(0);
      setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
      showToast?.('All notifications marked as read');
    } catch (err) {
      showToast?.(err.message || 'Unable to mark notifications as read');
    }
  };

  return (
    <div className="space-y-6 font-sans">
      <div
        className="flex max-sm:flex-col max-sm:items-start items-center justify-between rounded-2xl border p-5 sm:p-6"
        style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border)' }}
      >
        <div>
          <div className="text-[11px] font-extrabold uppercase tracking-[1.1px] text-[#e66c68] mb-1">
            NOTIFICATIONS CENTER
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight leading-tight" style={{ color: 'var(--ink)' }}>
            Notifications
          </h1>
          <p className="text-xs sm:text-[13.5px] mt-1" style={{ color: 'var(--muted)' }}>
            Stay up to date with conversations, replies, mentions, and community notices.
          </p>
        </div>

        {notifications.length > 0 && (
          <button
            onClick={handleMarkAllRead}
            className="max-sm:min-h-11 max-sm:-mb-3 whitespace-nowrap text-xs font-bold text-[#3f5ce8] dark:text-blue-400 hover:underline flex items-center gap-1.5 cursor-pointer"
          >
            <CheckCheck className="w-4 h-4" />
            <span>Mark all read</span>
          </button>
        )}
      </div>

      {loading ? (
        <div className="space-y-2.5" aria-busy="true" aria-label="Loading notifications">
          {[1, 2, 3, 4].map((idx) => (
            <div key={idx} className="border border-[#e9e9ed] dark:border-slate-800 rounded-2xl p-4 flex items-start gap-3.5 bg-white dark:bg-slate-900">
              <div className="lantern-skeleton w-9 h-9 rounded-full shrink-0" />
              <div className="space-y-2 flex-1">
                <div className="lantern-skeleton h-3.5 w-3/4 rounded-full" />
                <div className="lantern-skeleton h-3 w-1/3 rounded-full" />
              </div>
            </div>
          ))}
        </div>
      ) : notifications.length === 0 ? (
        <div className="py-16 text-center text-xs text-[#8b92a1] border border-dashed border-[#e9e9ed] dark:border-slate-800 rounded-3xl space-y-2 bg-white dark:bg-slate-900">
          <Bell className="w-8 h-8 text-[#8b92a1] mx-auto opacity-50" />
          <p className="font-semibold text-[#17213f] dark:text-white">No new notifications right now.</p>
          <p>When someone mentions you, upvotes your discussion, or replies, it will show up here.</p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {notifications.map((n) => {
            const to = notificationLink(n);
            const Row = to ? Link : 'div';
            const isModeration = n.type === 'content_deleted' || n.type === 'moderation';
            return (
              <Row
                {...(to ? { to } : {})}
                key={n.id}
                data-feed-item={n.id}
                className={`border rounded-2xl p-4 flex items-start gap-3.5 transition-colors ${to ? 'hover:ring-1 hover:ring-sky-500' : ''} ${
                  isModeration
                    ? 'border-red-200 bg-red-50/60 dark:border-red-900/60 dark:bg-red-950/20'
                    : n.isRead
                    ? 'border-[#e9e9ed] dark:border-slate-800 bg-white dark:bg-slate-900'
                    : 'border-[#3f5ce8]/20 bg-[#f7f9ff] dark:bg-blue-950/20'
                }`}
              >
                {isModeration ? (
                  <div className="w-8 h-8 rounded-full bg-red-100 dark:bg-red-900/40 text-red-600 dark:text-red-300 flex items-center justify-center shrink-0">
                    <AlertTriangle className="w-4 h-4" />
                  </div>
                ) : (
                  <Avatar
                    initials={n.actorInitials || 'OP'}
                    color={n.actorColor || 'purple'}
                    size="w-8 h-8 text-xs"
                  />
                )}
                <div className="flex-1 text-xs leading-relaxed text-[#38425b] dark:text-slate-300">
                  <div className="font-bold text-[#17213f] dark:text-white">
                    {n.title || `${n.actorName} interacted with your content`}
                  </div>
                  {isModeration && (n.reason || n.message) ? (
                    <div className="mt-1 text-xs text-red-700 dark:text-red-300 bg-white/70 dark:bg-slate-900/60 p-2 rounded-xl border border-red-200 dark:border-red-900/40">
                      Reason: {n.reason || n.message}
                    </div>
                  ) : n.message && (
                    <p className="mt-1 break-words text-[var(--muted)]">{n.message}</p>
                  )}
                  <div className="text-[10px] text-[#9298a7] dark:text-slate-500 mt-1">
                    {to ? (
                      <span className="flex items-center flex-wrap gap-2">
                        <time dateTime={n.createdAt}>{new Date(n.createdAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}</time>
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--accent-ink)]">
                          {notificationLabel(n)}
                          <ArrowRight size={13} />
                        </span>
                      </span>
                    ) : n.timeText || new Date(n.createdAt).toLocaleDateString()}
                  </div>
                </div>
              </Row>
            );
          })}
        </div>
      )}
    </div>
  );
}
