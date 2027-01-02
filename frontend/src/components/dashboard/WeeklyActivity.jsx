import { useState } from 'react';
import { ArrowRight, TrendingUp } from 'lucide-react';

export default function WeeklyActivity({ days, stats, onAnalytics }) {
  const [metric, setMetric] = useState('total');
  const counts = days.map((day) => Number(day[metric]) || 0);
  const max = Math.max(1, ...counts);
  const total = counts.reduce((sum, n) => sum + n, 0);

  return (
    <section className="weekly-activity">
      <div className="weekly-heading">
        <span className="dashboard-kicker"><TrendingUp /> Last 7 days</span>
        <button type="button" onClick={onAnalytics}>Analytics <ArrowRight /></button>
      </div>
      <div className="weekly-heading">
        <h2>{metric === 'total' ? 'Community contributions' : 'New members'}</h2>
        <div className="weekly-controls">
          <button type="button" aria-pressed={metric === 'total'} onClick={() => setMetric('total')}>Content</button>
          <button type="button" aria-pressed={metric === 'users'} onClick={() => setMetric('users')}>New members</button>
        </div>
      </div>
      {total ? (
        <div className="weekly-bars">
          {days.map((day, i) => (
            <div key={day.date} title={`${day.date}: ${counts[i]}`}>
              <div>
                <span>{counts[i]}</span>
                <i style={{ height: `${counts[i] / max * 84}%` }} />
              </div>
              <time dateTime={day.date}>
                {new Date(`${day.date}T00:00:00`).toLocaleDateString(undefined, { weekday: 'short' })}
              </time>
            </div>
          ))}
        </div>
      ) : (
        <p className="weekly-empty">{metric === 'total' ? 'No content published' : 'No new members'} in the last 7 days.</p>
      )}
      <p className="weekly-caption">
        {metric === 'total'
          ? `All time · ${stats?.posts ?? 0} posts · ${stats?.discussions ?? 0} discussions · ${stats?.knowledge ?? 0} knowledge guides`
          : `${total.toLocaleString()} new members in the last 7 days`}
      </p>
    </section>
  );
}
