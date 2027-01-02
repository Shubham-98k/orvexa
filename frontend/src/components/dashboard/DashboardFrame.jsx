export default function DashboardFrame({
  title, description, actions, groups, activeTab, onSelect, navigationLabel, children,
}) {
  return (
    <>
      <header className="dashboard-heading">
        <svg aria-hidden="true" viewBox="0 0 600 160" preserveAspectRatio="none">
          {Array.from({ length: 22 }, (_, i) => (
            <path
              key={i}
              d={`M0 ${160 + i * 4} C180 ${160 - i * 10} 310 ${-150 + i * 18} 600 ${24 + i * 7}`}
              fill="none"
              stroke="currentColor"
            />
          ))}
        </svg>
        <div>
          <h1>{title}</h1>
          <p>{description}</p>
        </div>
        <div className="dashboard-tools">{actions}</div>
      </header>

      <div className="dashboard-workspace">
        <div className="dashboard-tabs dashboard-navigation" role="tablist" aria-label={navigationLabel}>
          {groups.map((group) => (
            <div className="dashboard-nav-group" key={group.title} role="presentation">
              <span className="dashboard-group-label" aria-hidden="true">{group.title}</span>
              {group.items.map(({ id, label, icon: Icon, badge }) => (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={activeTab === id}
                  onClick={() => onSelect(id)}
                  className={`dashboard-tab ${activeTab === id ? 'is-active' : ''}`}
                >
                  <Icon className="h-4 w-4" />
                  <span>{label}</span>
                  {typeof badge === 'number' && badge > 0 && (
                    <span className="rounded-full bg-rose-500 px-1.5 py-0.5 text-[10px] font-bold text-white">
                      {badge}
                    </span>
                  )}
                </button>
              ))}
            </div>
          ))}
        </div>
        <div className="dashboard-body">{children}</div>
      </div>
    </>
  );
}
