import { useEffect, useState } from 'react';
import { ArrowRight, ChevronDown, Users } from 'lucide-react';
import { apiGet, API_BASE } from '../../api/client';

export default function LocalAccounts({ disabled, onLogin }) {
  const [accounts, setAccounts] = useState([]);
  const [filter, setFilter] = useState('');
  useEffect(() => {
    const hosts = ['localhost', '127.0.0.1'];
    if (!hosts.includes(location.hostname) || !hosts.includes(new URL(API_BASE, location.href).hostname)) return;
    let active = true;
    apiGet('/local/accounts').then(data => {
      if (active) setAccounts(data.accounts || []);
    }).catch(() => {}); // Absent outside a local seeded backend.
    return () => { active = false; };
  }, []);
  if (!accounts.length) return null;
  const matches = accounts.filter(a => [a.name, '@' + a.username, a.role, a.original ? 'original' : '', ...a.circles]
    .join(' ').toLowerCase().includes(filter.trim().toLowerCase()));
  return (
    <details className="group mt-4 rounded-xl border border-indigo-200 dark:border-(--border) bg-indigo-50/50 dark:bg-(--surface-2) text-xs text-[#17213f] dark:text-(--ink)">
      <summary className="flex items-center gap-2 cursor-pointer list-none p-3 font-bold">
        <Users size={15} /> Test accounts ({accounts.length})
        <span className="ml-auto text-[10px] uppercase tracking-wide text-indigo-600 dark:text-indigo-300">Local only</span>
        <ChevronDown size={14} className="group-open:rotate-180" />
      </summary>
      <div className="px-2 pb-2">
        <input type="search" aria-label="Filter test accounts" placeholder="Search name, role or circle"
          value={filter} onChange={e => setFilter(e.target.value)}
          className="w-full rounded-lg border border-slate-200 dark:border-(--border) bg-white dark:bg-(--surface) px-3 py-2 mb-1" />
        <div className="max-h-60 overflow-y-auto divide-y divide-slate-200 dark:divide-(--border)">
          {matches.map(account => (
            <button key={account.id} type="button" disabled={disabled || account.status !== 'active'} onClick={() => onLogin(account.id)}
              aria-label={'Sign in as ' + account.name + ', ' + account.role}
              className="flex w-full items-center gap-2 p-2 text-left hover:bg-indigo-100 dark:hover:bg-(--surface) rounded-lg cursor-pointer disabled:opacity-50">
              <span className="flex-1 min-w-0">
                <strong>{account.name}</strong>
                {account.original && <span className="ml-2 text-[10px] text-indigo-600 dark:text-indigo-300">Original</span>}
                <span className="block text-[11px] opacity-70">@{account.username}</span>
                {account.circles.map(circle => <span className="block text-[10px] opacity-75" key={circle}>{circle}</span>)}
              </span>
               {account.status !== 'active' && <span className="capitalize text-amber-700 dark:text-amber-300">{account.status}</span>}
              <span className="capitalize font-semibold text-indigo-600 dark:text-indigo-300">{account.role}</span>
              <ArrowRight size={14} />
            </button>
          ))}
          {!matches.length && <p className="p-3">No matching accounts.</p>}
        </div>
      </div>
    </details>
  );
}
