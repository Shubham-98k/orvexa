import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight, Plus } from 'lucide-react';
import { apiGet } from '../api/client';

export default function StudioDraftsView() {
  const [drafts, setDrafts] = useState(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    apiGet('/knowledge/drafts')
      .then(result => { if (active) setDrafts(result.drafts || []); })
      .catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [attempt]);

  return (
    <section className="mx-auto max-w-xl py-3">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-5">
        <h1 className="text-2xl font-bold tracking-tight">Studio</h1>
        <Link to="/knowledge/studio" className="inline-flex items-center gap-1.5 bg-(--accent) text-white rounded-xl px-3 min-h-11 text-sm font-semibold">
          <Plus size={18} /> New article
        </Link>
      </div>
      <h2 className="font-semibold mb-2">Your drafts</h2>
      {failed ? (
        <p role="alert">Couldn’t load drafts. <button className="underline" onClick={() => { setFailed(false); setAttempt(value => value + 1); }}>Try again</button></p>
      ) : !drafts ? (
        <p role="status">Loading drafts…</p>
      ) : !drafts.length ? (
        <p className="text-(--muted) text-sm">You have no unfinished articles.</p>
      ) : (
        <ul className="rounded-2xl border border-(--border) bg-(--surface) divide-y divide-(--border)">
          {drafts.map(draft => (
            <li key={draft.id}>
              <Link to={`/knowledge/studio/${draft.id}`} className="flex items-center gap-3 p-4">
                <div className="min-w-0 flex-1">
                  <h3 className="font-semibold line-clamp-2">{draft.title?.trim() || draft.subtitle?.trim() || 'Untitled draft'}</h3>
                  <p className="text-xs text-(--muted) mt-1">
                    {draft.format} · Updated {new Date(draft.updatedAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}
                  </p>
                </div>
                <ChevronRight size={18} className="text-(--muted)" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
