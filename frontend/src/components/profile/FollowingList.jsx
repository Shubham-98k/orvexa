import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { X, RefreshCw, ChevronLeft, ChevronRight } from 'lucide-react';
import Avatar from '../common/Avatar';
import { apiGet } from '../../api/client';

export default function FollowingList({ userId, onClose, refreshKey = 0 }) {
  const navigate = useNavigate();
  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const limit = 10;
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const loadFollowing = useCallback(async () => {
    if (!userId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await apiGet(`/users/${userId}/following?page=${page}&limit=${limit}`);
      setItems(res?.items || []);
      setTotal(res?.total ?? 0);
    } catch (err) {
      setError(err.message || 'Failed to load following');
    } finally {
      setLoading(false);
    }
  }, [userId, page, limit]);

  useEffect(() => {
    loadFollowing();
  }, [loadFollowing, refreshKey]);

  const totalPages = Math.max(1, Math.ceil(total / limit));

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={onClose}>
      <div
        className="w-full max-w-md bg-white dark:bg-slate-900 border border-[#e9e9ed] dark:border-slate-800 rounded-3xl shadow-xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#f0f0f2] dark:border-slate-800">
          <h3 className="text-sm font-black text-[#17213f] dark:text-white">
            Following ({total})
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl text-[#737b8d] hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            aria-label="Close following list"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="max-h-[60vh] overflow-y-auto p-4 space-y-2">
          {loading ? (
            <div className="py-10 text-center text-xs text-[#737b8d] dark:text-slate-400">
              Loading following...
            </div>
          ) : error ? (
            <div className="py-8 text-center space-y-3">
              <p className="text-xs text-red-600 dark:text-red-400">{error}</p>
              <button
                type="button"
                onClick={loadFollowing}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#e9e9ed] dark:border-slate-700 text-xs font-bold text-[#17213f] dark:text-white hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Retry
              </button>
            </div>
          ) : items.length === 0 ? (
            <div className="py-10 text-center text-xs text-[#737b8d] dark:text-slate-400">
              Not following anyone yet.
            </div>
          ) : (
            items.map((person) => (
              <button
                key={person.id}
                type="button"
                onClick={() => {
                  onClose();
                  navigate(`/profile/${person.username}`);
                }}
                className="w-full flex items-center gap-3 p-2.5 rounded-2xl hover:bg-slate-50 dark:hover:bg-slate-800/70 text-left cursor-pointer transition-colors"
              >
                <Avatar
                  initials={person.initials || person.displayName?.slice(0, 2).toUpperCase()}
                  color={person.avatarColor || 'purple'}
                  src={person.avatar}
                  size="w-10 h-10 text-sm"
                />
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-bold text-[#17213f] dark:text-white truncate">
                    {person.displayName}
                  </div>
                  <div className="text-[11px] text-[#737b8d] dark:text-slate-400 truncate">
                    @{person.username}
                  </div>
                </div>
              </button>
            ))
          )}
        </div>

        {!loading && !error && total > limit && (
          <div className="flex items-center justify-between px-5 py-3 border-t border-[#f0f0f2] dark:border-slate-800 text-xs">
            <button
              type="button"
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={page <= 1}
              className="inline-flex items-center gap-1 font-bold text-[#17213f] dark:text-white disabled:opacity-40 cursor-pointer"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              Prev
            </button>
            <span className="text-[11px] text-[#737b8d] dark:text-slate-400">
              Page {page} of {totalPages}
            </span>
            <button
              type="button"
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              disabled={page >= totalPages}
              className="inline-flex items-center gap-1 font-bold text-[#17213f] dark:text-white disabled:opacity-40 cursor-pointer"
            >
              Next
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}