import { useEffect, useState } from 'react';
import { apiGet } from '../../api/client';
import { History, RefreshCw, ShieldAlert } from 'lucide-react';

const formatDate = (value) => {
  if (!value) return 'Date unavailable';

  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? 'Date unavailable'
    : date.toLocaleString();
};

const formatLabel = (value) =>
  (value || 'Unknown event').replaceAll('_', ' ');

export default function AccountModerationTimeline({ userId }) {
  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadedUserId, setLoadedUserId] = useState(null);
  const [error, setError] = useState(null);
  const [retryCount, setRetryCount] = useState(0);

  useEffect(() => {
    let active = true;

    const loadHistory = async () => {
      setLoading(true);
      setEvents([]);
      setError(null);
      setLoadedUserId(null);

      if (!userId) {
        setLoading(false);
        setError('No account selected.');
        return;
      }

      try {
        const data = await apiGet(
          `/admin/users/${encodeURIComponent(userId)}/moderation-history`
        );

        if (active) {
          setEvents(Array.isArray(data.events) ? data.events : []);
          setLoadedUserId(userId);
        }
      } catch (err) {
        if (active) {
          setError(
            err.status === 403
              ? 'Access denied. Staff permission is required.'
              : err.message || 'Unable to load moderation history.'
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    };

    loadHistory();

    return () => {
      active = false;
    };
  }, [userId, retryCount]);

  const retry = () => setRetryCount((count) => count + 1);

  if (loading || (!error && loadedUserId !== userId)) {
    return (
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-6 text-center">
        <RefreshCw className="w-5 h-5 animate-spin mx-auto mb-2 text-teal-600" />
        <p className="text-sm text-slate-500">Loading moderation history...</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-xl border border-red-200 dark:border-red-900 p-5 text-center">
        <ShieldAlert className="w-6 h-6 mx-auto mb-2 text-red-500" />
        <p className="text-sm text-red-600 dark:text-red-400">{error}</p>

        {error.includes('Access denied') ? null : (
          <button
            type="button"
            onClick={retry}
            className="mt-3 inline-flex items-center gap-2 rounded-lg bg-slate-100 dark:bg-slate-800 px-3 py-2 text-xs font-semibold"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Retry
          </button>
        )}
      </div>
    );
  }

  if (events.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-8 text-center">
        <History className="w-7 h-7 mx-auto mb-2 text-slate-400" />
        <p className="text-sm text-slate-500">
          No moderation history found for this account.
        </p>
      </div>
    );
  }

  return (
    <section className="space-y-4">
      <h3 className="text-sm font-bold text-slate-900 dark:text-white">
        Account Moderation History
      </h3>

      <div className="space-y-3">
        {events.map((event) => (
          <article
            key={`${event.safeRecordReference?.type || 'event'}-${event.recordId}`}
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm font-semibold capitalize text-slate-800 dark:text-white">
                {formatLabel(event.eventType)}
              </span>

              <span className="text-xs text-slate-500">
                {formatDate(event.timestamp)}
              </span>
            </div>

            {event.reason && (
              <p className="mt-2 text-xs text-slate-600 dark:text-slate-300">
                Reason: {event.reason}
              </p>
            )}

            {event.reporterId && (
              <p className="mt-2 text-xs text-slate-500">
                Reporter: {event.reporterName || event.reporterId}
              </p>
            )}

            {event.reportedSubjectId && (
              <p className="mt-1 text-xs text-slate-500">
                Reported account: {event.reportedSubjectId}
              </p>
            )}

            {event.contentAuthorId && (
              <p className="mt-1 text-xs text-slate-500">
                Content author ID: {event.contentAuthorId}
              </p>
            )}

            {event.staffActorId && (
              <p className="mt-1 text-xs text-slate-500">
                Staff actor: {event.staffActorName || event.staffActorId}
              </p>
            )}

            {event.outcome && (
              <p className="mt-2 text-xs font-semibold text-teal-700 dark:text-teal-400 capitalize">
                Outcome: {formatLabel(event.outcome)}
              </p>
            )}

            {event.safeRecordReference && (
              <p className="mt-2 text-[10px] text-slate-400">
                Record reference: {event.safeRecordReference.type} · {event.safeRecordReference.id}
              </p>
            )}
          </article>
        ))}
      </div>
    </section>
  );
}