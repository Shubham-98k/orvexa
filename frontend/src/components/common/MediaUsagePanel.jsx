import { useEffect, useState } from 'react';
import { HardDrive, RefreshCw, ChevronDown } from 'lucide-react';
import { apiGet, apiPatch } from '../../api/client';

const metrics = { storage: 'Storage', writes: 'Writes & lists', reads: 'Reads' };
const modes = { normal: 'Normal', 'read-only': 'Pause uploads', paused: 'Pause all media' };
const format = (metric, n) => metric === 'storage'
  ? n < 1000000 ? n.toLocaleString() + ' B' : (n / 1000000).toLocaleString() + ' MB'
  : n.toLocaleString();

export default function MediaUsagePanel() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [collapsed, setCollapsed] = useState(true);

  useEffect(() => {
    let active = true;
    apiGet('/admin/media').then(value => {
      if (active) setData(value);
    }).catch(err => { if (active) setError(err.message); });
    return () => { active = false; };
  }, []);

  async function update(mode) {
    if (mode && !window.confirm('Change media access for everyone on ' + data.bucket + ' to “' + modes[mode] + '”?')) return;
    setBusy(true);
    setError('');
    try {
      setData(await (mode ? apiPatch('/admin/media', { mode }) : apiGet('/admin/media')));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  if (data?.disabled) return null;
  return (
    <section
      className="rounded-2xl border p-5 text-slate-900 dark:text-white"
      style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border)' }}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => setCollapsed((prev) => !prev)}
          aria-expanded={!collapsed}
          className="flex flex-1 items-center gap-2 text-left text-sm font-bold cursor-pointer"
        >
          <HardDrive size={18} />
          <span>Media storage &amp; usage</span>
          <ChevronDown
            size={16}
            className={`transition-transform duration-200 ${collapsed ? '' : 'rotate-180'}`}
          />
        </button>
        {!collapsed && (
          <button
            type="button"
            disabled={busy}
            onClick={() => update()}
            className="flex items-center gap-1 text-xs font-semibold text-teal-700 dark:text-teal-300 cursor-pointer"
          >
            <RefreshCw size={14} /> Refresh
          </button>
        )}
      </div>
      {!collapsed && (
        <div className="mt-4 space-y-4">
          {error && <p role="alert" className="text-xs text-red-500">{error}</p>}
          {data && <>
            <div className="grid gap-5 md:grid-cols-3">
              {Object.entries(metrics).map(([key, label]) => {
                const used = data.used[key];
                const limit = data.limits[key];
                const reached = used >= limit;
                const warn = data.warnings.includes(key);
                return (
                  <div key={key} className="space-y-2 text-xs">
                    <div className="flex justify-between gap-2 font-semibold">
                      <span>{label}</span>
                      {warn && <span className="text-amber-600 dark:text-amber-400">{reached ? 'Limit reached' : 'Near limit'}</span>}
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                      <div className={`h-full rounded-full ${reached ? 'bg-red-500' : warn ? 'bg-amber-500' : 'bg-teal-500'}`}
                        style={{ width: (limit ? Math.min(100, used / limit * 100) : 100) + '%' }} />
                    </div>
                    <p className="tabular-nums">{format(key, used)} / {format(key, limit)}</p>
                  </div>
                );
              })}
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {data.bucket} · Operations reset {data.next} UTC · {data.scanning ? 'Checking inventory' :
                data.reconciledAt ? 'Inventory checked ' + new Date(data.reconciledAt).toLocaleString() : 'Awaiting first inventory'}
            </p>
            <div className="flex flex-wrap gap-2">
              {Object.entries(modes).map(([key, label]) => (
                <button key={key} type="button" aria-pressed={data.mode === key} disabled={busy || data.mode === key}
                  onClick={() => update(key)} className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold aria-pressed:border-teal-600 aria-pressed:bg-teal-600 aria-pressed:text-white dark:border-slate-700 cursor-pointer">
                  {label}
                </button>
              ))}
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">Pausing all media blocks new storage requests, including image reads and inventory checks. Quotas still apply in normal mode.</p>
          </>}
        </div>
      )}
    </section>
  );
}
