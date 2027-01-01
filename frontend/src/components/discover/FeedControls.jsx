import { Layers, LayoutGrid, Rows3, MessageSquare, MessagesSquare, BookOpen } from 'lucide-react';
import { useFeedLayout } from '../../context/FeedLayoutContext';

export default function FeedControls({ activeTab, setActiveTab, counts, centerInGrid = true }) {
  const { feedLayout, toggleFeedLayout } = useFeedLayout();
  const grid = feedLayout === 'grid';
  const centered = grid && centerInGrid;
  const tabs = [
    { id: 'all', label: 'All', icon: Layers },
    { id: 'posts', label: 'Posts', icon: MessageSquare },
    { id: 'discussions', label: 'Discussions', icon: MessagesSquare },
    { id: 'knowledge', label: 'Knowledge', icon: BookOpen },
  ];

  return (
    <div className={centered ? 'grid grid-cols-[38px_minmax(0,1fr)_38px] items-center gap-2' : 'feed-controls flex items-center justify-between gap-2'}>
      <div className={`dashboard-tabs min-w-0 flex-wrap ${centered ? 'col-start-2 justify-center' : 'justify-start'}`}>
        {tabs.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            aria-pressed={activeTab === id}
            onClick={() => setActiveTab(id)}
            className={`dashboard-tab ${activeTab === id ? 'is-active' : ''}`}
          >
            <Icon className="w-3.5 h-3.5" />
            <span>{label}{counts && ` (${counts[id]})`}</span>
          </button>
        ))}
      </div>
      {toggleFeedLayout && (
        <button
          type="button"
          onClick={toggleFeedLayout}
          className="dashboard-tab w-[38px] justify-center shrink-0" style={{ padding: 0 }}
          aria-label={grid ? 'Switch to single column view' : 'Switch to multi-column grid view'}
          title={grid ? 'Single column view' : 'Multi-column grid view'}
        >
          {grid ? <Rows3 size={19} strokeWidth={1.8} /> : <LayoutGrid size={19} strokeWidth={1.8} />}
        </button>
      )}
    </div>
  );
}
