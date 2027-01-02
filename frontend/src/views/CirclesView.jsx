import MediaImage from '../components/common/MediaImage';
import { useEffect, useState } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import { ArrowRight, Check, ChevronDown, Compass, Heart, MessageCircle, Sparkles, LockKeyhole, Plus, Search, Users } from 'lucide-react';
import { apiGet, apiPost } from '../api/client';
import { useAuth } from '../hooks/useAuth';

export default function CirclesView() {
  const { onOpenCreate, showToast } = useOutletContext();
  const { user } = useAuth();
  const [circles, setCircles] = useState([]);
  const [categories, setCategories] = useState([]);
  const [category, setCategory] = useState('All');
  const [scope, setScope] = useState('all');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [invitationState, setInvitationState] = useState({ userId: null, invitations: [] });
  const userId = user?.id?.toString() || null;
  const invitations = invitationState.userId === userId ? invitationState.invitations : [];

  useEffect(() => {
    apiGet('/circles/categories')
      .then((response) => setCategories(response.categories || []))
      .catch((requestError) => setError(requestError.message || 'Unable to load Circle categories.'));
  }, []);

  useEffect(() => {
    if (!userId) return undefined;
    let active = true;
    apiGet('/circles/invitations')
      .then((response) => {
        if (active) setInvitationState({ userId, invitations: response.invitations || [] });
      })
      .catch((requestError) => showToast(requestError.message || 'Unable to load Circle invitations.'));
    return () => { active = false; };
  }, [showToast, userId]);

  useEffect(() => {
    let active = true;
    const timer = setTimeout(() => {
      const params = new URLSearchParams();
      if (category !== 'All') params.set('category', category);
      if (search.trim()) params.set('q', search.trim());
      if (scope === 'joined') params.set('scope', 'joined');
      setLoading(true);
      setError('');
      apiGet(`/circles${params.size ? `?${params}` : ''}`)
        .then((response) => {
          if (active) setCircles(response.circles || []);
        })
        .catch((requestError) => {
          if (active) setError(requestError.message || 'Unable to load Circles.');
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    }, 180);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [category, scope, search]);

  const handleJoin = async (circle) => {
    try {
      const response = await apiPost(`/circles/${circle.id}/join`, {});
      setCircles((previous) => previous.map((item) => item.id === circle.id
        ? { ...item, joined: response.joined, membershipStatus: response.status, membersCount: response.membersCount ?? item.membersCount }
        : item));
      showToast(response.status === 'pending' ? 'Join request sent.' : 'Joined Circle!');
    } catch (requestError) {
      showToast(requestError.message || 'Unable to join this Circle.');
    }
  };

  const handleInvitation = async (invitation, decision) => {
    try {
      await apiPost(`/circles/${invitation.circleId.id}/invitations/${invitation.id}/${decision}`, {});
      setInvitationState((previous) => ({
        ...previous,
        invitations: previous.invitations.filter((item) => item.id !== invitation.id),
      }));
      showToast(decision === 'accept' ? 'Circle invitation accepted.' : 'Invitation declined.');
    } catch (requestError) {
      showToast(requestError.message || 'Unable to respond to this invitation.');
    }
  };

  return (
    <div className="@container space-y-5 text-(--ink)">
      <header className="relative isolate overflow-hidden rounded-3xl bg-[#12244c] p-6 @2xl:px-9 @2xl:py-8 text-white">
        <div aria-hidden="true" className="absolute -z-10 inset-y-0 right-0 w-[44%] hidden @2xl:grid place-items-center bg-[radial-gradient(ellipse_at_center,#3059ac,transparent_70%)]">
          <div className="relative size-40 -rotate-12">
            {[160, 248, 336, 424].map(size => (
              <span key={size} style={{ width: size, height: size }}
                className="absolute left-1/2 top-1/2 -translate-1/2 rounded-full border border-blue-200/25" />
            ))}
            <MessageCircle className="absolute top-7 left-5 size-28 fill-sky-400 stroke-sky-400 drop-shadow-xl" />
            <Heart className="absolute top-16 left-14 size-10 fill-white stroke-white" />
            <MessageCircle className="absolute -right-6 top-1 size-20 rotate-25 -scale-x-100 fill-[#ff845f] stroke-[#ff845f]" />
            <span className="absolute -right-1 top-5 text-2xl font-black rotate-25">•••</span>
            <Sparkles className="absolute -left-10 top-4 size-9 text-amber-300 fill-amber-300" />
            <Sparkles className="absolute -right-8 bottom-2 size-7 text-sky-200 fill-sky-200" />
          </div>
        </div>
        <div className="@2xl:w-[58%]">
          <h1 className="text-3xl @2xl:text-4xl font-extrabold tracking-tight">Find your people<span className="text-sky-400">.</span></h1>
          <p className="text-sm mt-2 text-blue-100">Explore Circles where people share your interests.</p>
          <button onClick={() => onOpenCreate('Circle')}
            className="mt-5 inline-flex items-center gap-2 rounded-full bg-white px-4 py-2.5 text-[13px] font-bold text-[#12244c] hover:bg-blue-100 transition-colors cursor-pointer">
            <Plus size={16} strokeWidth={2.5} /> Create Circle
          </button>
        </div>
      </header>

      <div className="flex flex-wrap items-center gap-3">
        <div className="flex gap-5 mr-auto" role="group" aria-label="Circle membership">
          {['all', 'joined'].map(value => (
            <button key={value} aria-pressed={scope === value} onClick={() => setScope(value)}
              className="flex items-center gap-1.5 py-2.5 border-b-2 border-transparent text-[13px] font-bold text-(--muted) hover:text-(--ink) aria-pressed:text-(--accent-ink) aria-pressed:border-current cursor-pointer">
              {value === 'all' ? <><Compass size={16} /> Discover</> : <><Users size={16} /> Joined Circles</>}
            </button>
          ))}
        </div>
        <div className="flex max-[400px]:flex-col gap-2 w-full @3xl:w-auto">
          <label className="relative flex-1 min-w-0 @3xl:w-64">
            <Search className="size-4 absolute left-3 top-1/2 -translate-y-1/2 text-(--muted)" />
            <input type="search" aria-label="Search Circles by name, topic, or tag"
              value={search} onChange={(event) => setSearch(event.target.value)}
              placeholder="Search Circles"
              className="w-full h-10 pl-9 pr-3 rounded-xl border border-(--border) bg-(--surface) text-[13px]" />
          </label>
          <label className="relative min-[400px]:max-w-[48%]">
            <select aria-label="Category" value={category} onChange={(event) => setCategory(event.target.value)}
              className="appearance-none max-[400px]:w-full max-w-full pl-3 pr-8 h-10 rounded-xl border border-(--border) bg-(--surface) text-[13px] cursor-pointer">
              <option value="All">All categories</option>
              {categories.map(item => <option key={item} value={item}>{item}</option>)}
            </select>
            <ChevronDown className="pointer-events-none absolute right-3 top-3 size-4" />
          </label>
        </div>
      </div>

      {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">{error}</p>}

      {invitations.length > 0 && (
        <section className="rounded-2xl border border-indigo-100 dark:border-indigo-900/50 bg-indigo-50/60 dark:bg-indigo-950/20 p-4">
          <h2 className="text-sm font-extrabold text-[#17213f] dark:text-white">Circle invitations</h2>
          <div className="mt-3 space-y-2">
            {invitations.map((invitation) => (
              <div key={invitation.id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-xl bg-white/70 dark:bg-slate-900/60 p-3">
                <div><p className="text-xs font-bold text-[#17213f] dark:text-white">{invitation.circleId?.name || 'Circle'}</p><p className="text-[10px] text-slate-500 dark:text-slate-400">{invitation.circleId?.description}</p></div>
                <div className="flex gap-2"><button onClick={() => handleInvitation(invitation, 'accept')} className="rounded-lg bg-[#3f5ce8] px-3 py-1.5 text-[10px] font-bold text-white">Accept</button><button onClick={() => handleInvitation(invitation, 'decline')} className="rounded-lg bg-slate-100 dark:bg-slate-800 px-3 py-1.5 text-[10px] font-bold text-slate-600 dark:text-slate-300">Decline</button></div>
              </div>
            ))}
          </div>
        </section>
      )}

      <div className="grid grid-cols-1 @xl:grid-cols-2 @4xl:grid-cols-3 gap-5">
        {loading ? (
          [1, 2, 3, 4, 5, 6].map((idx) => (
            <div key={idx} className="border border-[#e9e9ed] dark:border-slate-800 rounded-2xl overflow-hidden bg-white dark:bg-slate-900" aria-busy="true">
              <div className="lantern-skeleton h-32 w-full" />
              <div className="p-5 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-2 flex-1">
                    <div className="lantern-skeleton h-4 w-36 rounded-lg" />
                    <div className="lantern-skeleton h-2.5 w-20 rounded-full" />
                  </div>
                  <div className="lantern-skeleton h-3.5 w-16 rounded-full" />
                </div>
                <div className="lantern-skeleton h-3 w-full rounded-full" />
                <div className="lantern-skeleton h-3 w-4/5 rounded-full" />
              </div>
            </div>
          ))
        ) : circles.length === 0 ? (
          <div className="col-span-full py-16 text-center text-xs text-[#8b92a1] dark:text-slate-400 border border-dashed border-[#e9e9ed] dark:border-slate-700 rounded-2xl">
            <p className="font-semibold text-[#17213f] dark:text-white">No Circles found.</p>
            <p className="mt-1">Try another search or create the first community.</p>
          </div>
        ) : circles.map((circle) => (
          <article key={circle.id} className="group flex flex-col min-w-0 overflow-hidden rounded-2xl border border-(--border) bg-(--surface) transition-shadow hover:shadow-lg">
            <Link to={`/circles/${circle.slug || circle.id}`} className="block flex-1">
              <div className="relative grid place-items-center overflow-hidden h-32 bg-linear-to-br from-sky-500 to-indigo-800 text-white">
                {circle.coverImage
                  ? <MediaImage src={circle.coverImage} alt="" className="absolute inset-0 size-full object-cover motion-safe:transition-transform duration-500 group-hover:scale-105" />
                  : <span className="text-4xl font-extrabold">{circle.icon || '✧'}</span>}
                <span className="absolute left-3 top-3 flex items-center gap-1.5 bg-black/65 backdrop-blur-md rounded-full px-2.5 py-1 text-[11px] font-semibold">
                  {circle.visibility !== 'public' && <LockKeyhole size={12} aria-label="Private Circle" />}
                  {circle.category}
                </span>
              </div>
              <div className="p-4">
                <h2 className="text-lg font-bold tracking-tight leading-tight wrap-anywhere">{circle.name}</h2>
                <div className="mt-2 flex items-center gap-1.5 text-xs text-(--ink-2)">
                  <Users size={14} /> {circle.membersCount || 0} {Number(circle.membersCount) === 1 ? 'member' : 'members'}
                </div>
                <p className="mt-3 text-[13px] leading-5 text-(--ink-2) line-clamp-3 wrap-anywhere">{circle.description}</p>
              </div>
            </Link>
            <div className="mx-4 py-3 border-t border-(--border) flex items-center justify-between gap-2">
              <span className="flex items-center gap-1 text-xs text-(--ink-2)">
                {circle.joined ? <><Check size={15} className="text-emerald-500" /> Joined</>
                  : circle.membershipStatus === 'pending' ? 'Request pending' : circle.joinPolicy === 'invite_only' ? 'Invite only' : circle.joinPolicy === 'approval_required' ? 'Approval required' : 'Open to join'}
              </span>
              {circle.joined ? (
                <Link to={`/circles/${circle.slug || circle.id}`} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-full text-xs font-bold bg-(--accent-soft) text-(--accent-ink) hover:underline">View Circle <ArrowRight size={14} /></Link>
              ) : circle.membershipStatus === 'pending' ? (
                <button disabled className="px-3.5 py-1.5 rounded-xl text-xs font-bold bg-amber-100 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300">Requested</button>
              ) : (
                <button
                  disabled={circle.joinPolicy === 'invite_only'}
                  onClick={() => handleJoin(circle)}
                  className="px-3.5 py-1.5 rounded-xl text-xs font-bold bg-[#3f5ce8] hover:bg-[#324ecc] text-white disabled:opacity-50"
                >
                  {circle.joinPolicy === 'approval_required' ? 'Request to join' : circle.joinPolicy === 'invite_only' ? 'Invite only' : 'Join Circle'}
                </button>
              )}
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}
