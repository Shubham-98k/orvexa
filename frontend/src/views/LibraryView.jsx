import { useState, useEffect } from 'react';
import { useOutletContext, useNavigate } from 'react-router-dom';
import { Bookmark, ExternalLink, X } from 'lucide-react';
import { apiGet, apiPost } from '../api/client';
import DiscussionDetailModal from '../components/discussion/DiscussionDetailModal';
import PostCard from '../components/discover/PostCard';

export default function LibraryView() {
  const { showToast } = useOutletContext();
  const navigate = useNavigate();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('Saved');
  const [expandedPost, setExpandedPost] = useState(null);
  const [activeDiscussion, setActiveDiscussion] = useState(null);
  const [activeKnowledge, setActiveKnowledge] = useState(null);

  useEffect(() => {
    let active = true;
    apiGet('/library')
      .then((res) => {
        if (active) setItems(res?.items || []);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const filteredItems = activeTab === 'Saved'
    ? items
    : items.filter((item) => item.itemType === activeTab);

  const openItem = async (item) => {
    if (item.itemType === 'post') {
      if (expandedPost?.id === item.itemId) {
        setExpandedPost(null);
        return;
      }
      try {
        const res = await apiGet(`/posts/${item.itemId}`);
        setExpandedPost(res.post);
      } catch (err) {
        showToast(err.message || 'Unable to open this post');
      }
    } else if (item.itemType === 'discussion') {
      setActiveDiscussion(item.content);
    } else if (item.itemType === 'knowledge') {
      if (item.itemId) {
        navigate(`/knowledge/${item.itemId}`);
      } else {
        setActiveKnowledge(item.content);
      }
    }
  };

  const removeSaved = async (item) => {
    try {
      if (item.itemType === 'post') {
        await apiPost(`/posts/${item.itemId}/save`, {});
      } else if (item.itemType === 'knowledge') {
        await apiPost(`/knowledge/${item.itemId}/save`, {});
      }
      setItems((current) => current.filter((saved) => saved.id !== item.id));
      if (expandedPost?.id === item.itemId) setExpandedPost(null);
      showToast('Removed from Saved');
    } catch (err) {
      showToast(err.message || 'Unable to remove saved item');
    }
  };

  return (
    <div className="space-y-6 max-w-3xl mx-auto w-full">
      <div className="pb-4 border-b border-[#f0f0f2] dark:border-slate-800">
        <div className="text-[11px] font-extrabold uppercase tracking-[1.1px] text-[#e66c68] mb-1">
          PERSONAL SPACE
        </div>
        <h1 className="text-2xl sm:text-3xl font-extrabold tracking-[-1.2px] text-[#17213f] dark:text-white leading-tight">
          Your Library
        </h1>
        <p className="text-xs sm:text-[13.5px] text-[#737b8d] dark:text-slate-400 mt-1">
          Everything you have saved, followed, or want to return to later.
        </p>
      </div>

      <div className="flex items-center gap-1.5 overflow-x-auto">
        {[
          ['Saved', 'All'],
          ['post', 'Posts'],
          ['discussion', 'Discussions'],
          ['knowledge', 'Knowledge'],
        ].map(([value, label]) => (
          <button
            key={value}
            type="button"
            onClick={() => setActiveTab(value)}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
              activeTab === value
                ? 'bg-[#e66c68] text-white'
                : 'bg-[#f7f7f8] dark:bg-slate-800 text-[#737b8d] dark:text-slate-300 hover:text-[#17213f] dark:hover:text-white'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="space-y-3">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="rounded-2xl border p-4 flex items-center justify-between gap-4" style={{ borderColor: 'var(--border)' }}>
              <div className="space-y-2 flex-1">
                <div className="h-4 w-16 rounded lantern-skeleton" />
                <div className="h-4 w-2/3 rounded lantern-skeleton" />
                <div className="h-3 w-28 rounded lantern-skeleton" />
              </div>
              <div className="w-8 h-8 rounded-lg lantern-skeleton" />
            </div>
          ))}
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="py-16 text-center text-xs text-[#8b92a1] dark:text-slate-400 border border-dashed border-[#e9e9ed] dark:border-slate-700 rounded-2xl space-y-2">
          <Bookmark className="w-8 h-8 text-[#8b92a1] dark:text-slate-500 mx-auto opacity-50" />
          <p className="font-semibold text-[#17213f] dark:text-white">Your library is empty.</p>
          <p>Click &quot;Save&quot; on any post, discussion or knowledge resource to collect it here.</p>
        </div>
      ) : (
        <div className="space-y-4">
          {filteredItems.map((item) => {
            const isExpanded = item.itemType === 'post' && expandedPost?.id === item.itemId;
            return (
              <div key={item.id} className="space-y-3">
                <div
                  onClick={() => openItem(item)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault();
                      openItem(item);
                    }
                  }}
                  className="w-full cursor-pointer text-left border border-[#e9e9ed] dark:border-slate-800 rounded-2xl p-4 bg-white dark:bg-slate-900 flex items-center justify-between gap-4 shadow-2xs hover:border-[#e66c68]/40 dark:hover:border-slate-700 hover:shadow-xs transition-all"
                >
                  <div className="space-y-1 min-w-0">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-[#c65d59] bg-[#fff0ee] dark:bg-rose-950/40 dark:text-rose-300 px-2 py-0.5 rounded">
                      {item.itemType}
                    </span>
                    <h4 className="text-sm font-bold text-[#17213f] dark:text-white truncate mt-1">{item.title}</h4>
                    <div className="text-xs text-[#737b8d] dark:text-slate-400">By {item.author || 'Author'}</div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={(event) => {
                        event.stopPropagation();
                        removeSaved(item);
                      }}
                      className="p-2 rounded-lg text-[#737b8d] dark:text-slate-400 hover:bg-[#fff0ee] dark:hover:bg-red-950/40 hover:text-[#d56560] dark:hover:text-red-300 cursor-pointer"
                      title="Remove from saved"
                    >
                      <Bookmark className="w-4 h-4 fill-current" />
                    </button>
                    <ExternalLink className="w-4 h-4 text-[#e66c68]" />
                  </div>
                </div>

                {isExpanded && expandedPost && (
                  <div className="max-w-[596px] mx-auto pt-2 pb-4 border-b border-[#e9e9ed] dark:border-slate-800">
                    <PostCard
                      post={expandedPost}
                      initialCommentsOpen={true}
                      onPostUpdated={(updated) =>
                        setExpandedPost((prev) =>
                          prev?.id === updated.id ? { ...prev, ...updated } : prev
                        )
                      }
                      onPostDeleted={() => {
                        setExpandedPost(null);
                        setItems((prev) => prev.filter((s) => s.id !== item.id));
                      }}
                    />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {activeDiscussion && (
        <DiscussionDetailModal
          discussion={activeDiscussion}
          onClose={() => setActiveDiscussion(null)}
          onDiscussionUpdate={(updated) => setActiveDiscussion(updated)}
        />
      )}

      {activeKnowledge && (
        <div
          onClick={(event) => event.target === event.currentTarget && setActiveKnowledge(null)}
          className="fixed inset-0 bg-[#17213f]/40 dark:bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 z-50"
        >
          <article className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 rounded-3xl p-6 sm:p-7 w-full max-w-3xl max-h-[88vh] overflow-y-auto shadow-2xl border border-[#e9e9ed] dark:border-slate-800 space-y-5">
            <div className="flex items-start justify-between gap-4 pb-3 border-b border-[#f0f0f2] dark:border-slate-800">
              <span className="text-[10px] font-bold uppercase text-[#5369ce] bg-[#eef1ff] px-2.5 py-0.5 rounded">{activeKnowledge.category || 'Knowledge'}</span>
              <button type="button" onClick={() => setActiveKnowledge(null)} className="p-1 text-[#737b8d] dark:text-slate-400 hover:text-[#17213f] dark:hover:text-white"><X className="w-5 h-5" /></button>
            </div>
            <h2 className="text-xl sm:text-2xl font-black text-[#17213f] dark:text-white">{activeKnowledge.title}</h2>
            <div className="text-xs text-[#737b8d] dark:text-slate-400">By {activeKnowledge.authorName}</div>
            <p className="text-sm leading-relaxed whitespace-pre-wrap">{activeKnowledge.body || activeKnowledge.summary}</p>
          </article>
        </div>
      )}
    </div>
  );
}
