import { useState } from 'react';
import { createPortal } from 'react-dom';
import { Flag, ChevronDown, ChevronUp } from 'lucide-react';
import ReportModal from './ReportModal';
import { useAuth } from '../../hooks/useAuth';

const pageSize = 3;
const parentId = item => {
  const parent = item.parentReplyId ?? item.parentContributionId;
  return parent?.id ?? parent;
};

export function useThreads(comments, target) {
  const [limits, setLimits] = useState({});
  const [added, setAdded] = useState([]);
  const items = new Map(comments.map(item => [item.id, item]));
  const roots = [];
  const children = new Map();
  for (const item of comments) {
    const parent = parentId(item);
    if (!items.has(parent)) roots.push(item);
    else {
      if (!children.has(parent)) children.set(parent, []);
      children.get(parent).push(item);
    }
  }
  const groups = new Map();
  for (const root of roots) {
    const replies = [...(children.get(root.id) || [])];
    for (const reply of replies) replies.push(...(children.get(reply.id) || []));
    groups.set(root.id, replies.sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt)));
  }

  // Keep deep links and newly posted comments visible without opening unrelated threads.
  const pinned = new Set();
  for (let id of [target, ...added]) {
    while (items.has(id) && !pinned.has(id)) {
      pinned.add(id);
      id = parentId(items.get(id));
    }
  }
  function page(list, key = 'comments') {
    const initial = key === 'comments' ? pageSize : 0;
    const limit = limits[key]?.limit ?? initial;
    const showPinned = limits[key]?.target !== target || limits[key]?.added !== added.length;
    const isPinned = item => showPinned && pinned.has(item.id);
    const visible = list.filter((item, index) => index < limit || isPinned(item));
    const remaining = list.length - visible.length;
    function more() {
      let next = limit;
      let count = 0;
      while (next < list.length && count < pageSize) {
        if (!isPinned(list[next])) count++;
        next++;
      }
      setLimits(prev => ({ ...prev, [key]: { ...prev[key], limit: next } }));
    }
    function collapse() {
      setLimits(prev => ({ ...prev, [key]: { limit: initial, target, added: added.length } }));
    }
    return { visible, remaining, more, collapse, expanded: visible.length > initial };
  }
  return { items, roots, groups, page, reveal: id => setAdded(prev => [...prev, id]) };
}

function More({ page, replies = false }) {
  if (!page.remaining && !page.expanded) return null;
  const label = replies ? (page.visible.length ? 'Show more replies' : 'Show replies') : 'Show more comments';
  const button = 'flex items-center gap-1 py-2 hover:underline cursor-pointer';
  return (
    <div className={`flex flex-wrap gap-x-4 text-xs font-semibold text-[var(--accent-ink)] ${replies ? 'ml-10' : 'justify-center'}`}>
      {page.remaining > 0 && (
        <button type="button" onClick={page.more} className={button}>
          <ChevronDown size={15} />{label} ({page.remaining})
        </button>
      )}
      {page.expanded && (
        <button type="button" onClick={page.collapse} className={button}>
          <ChevronUp size={15} />{replies ? 'Hide replies' : 'Show fewer comments'}
        </button>
      )}
    </div>
  );
}

export function ThreadList({ threads, children }) {
  const roots = threads.page(threads.roots);
  return (
    <div className="divide-y divide-[var(--border)]">
      {roots.visible.map(root => {
        const replies = threads.page(threads.groups.get(root.id), root.id);
        return (
          <div key={root.id} className="py-3">
            {children(root)}
            {replies.visible.map(item => {
              const parent = threads.items.get(parentId(item));
              return <div key={item.id} className="ml-8 sm:ml-11 mt-3">
                {children(item, parent, parent !== root)}
              </div>;
            })}
            <More page={replies} replies />
          </div>
        );
      })}
      <More page={roots} />
    </div>
  );
}

export function ReportAction({ item, type = 'contribution', circleId }) {
  const { user } = useAuth();
  const [report, setReport] = useState(false);
  if (!user || user.id === (item.authorId?.id || item.authorId)) return null;
  const label = parentId(item) ? 'Report reply' : 'Report comment';
  return (
    <>
      <button type="button" title={label} aria-label={label} aria-haspopup="dialog"
        className="shrink-0 p-2 cursor-pointer text-[var(--muted)] hover:text-rose-500"
        onClick={event => { event.stopPropagation(); setReport(true); }}>
        <Flag size={14} />
      </button>
      {report && createPortal(<ReportModal targetType={type} targetId={item.id}
        circleId={circleId} onClose={() => setReport(false)} />, document.body)}
    </>
  );
}
