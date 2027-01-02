import { useEffect, useState } from 'react';
import { apiGet, apiPost } from '../../api/client';

export default function GoogleButton({ link = false, signup = false }) {
  const [enabled, setEnabled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const result = new URLSearchParams(window.location.search).get('google');
  useEffect(() => {
    const reset = () => setBusy(false);
    window.addEventListener('pageshow', reset);
    apiGet('/auth/google/status').then(data => setEnabled(data.enabled)).catch(() => {});
    return () => window.removeEventListener('pageshow', reset);
  }, []);
  if (!enabled) return null;
  async function begin() {
    setBusy(true);
    setError('');
    try {
      const { url } = await apiPost(link ? '/auth/google/link' : '/auth/google/start', {});
      const target = new URL(url);
      if (target.origin !== 'https://accounts.google.com' || target.pathname !== '/o/oauth2/v2/auth' ||
          target.username || target.password) throw new Error();
      window.location.assign(target.href);
    } catch {
      setBusy(false);
      setError('Google sign-in is unavailable. Please try again later.');
    }
  }
  const message = error || (result === 'linked' ? 'Google account linked.' : result === 'failed' &&
    (link ? 'Link failed. Use a verified Google account with the same email.' :
      'Google sign-in failed. If you already have an account, sign in with your password and link Google in Settings.'));

  return <div className="my-5">
    <button type="button" onClick={begin} disabled={busy} aria-busy={busy}
      className="flex w-full items-center justify-center gap-2.5 rounded-xl border border-[#cbd2df] bg-white px-4 py-3 text-sm font-medium text-[#1f2937] shadow-sm transition-colors hover:bg-[#f5f7ff] hover:border-[#8194eb] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3f5ce8] disabled:opacity-60 cursor-pointer disabled:cursor-wait dark:bg-[#131314] dark:text-[#e3e3e3] dark:border-[#747775] dark:hover:bg-[#222326]">
      <svg aria-hidden="true" width="18" height="18" viewBox="0 0 18 18">
        <path fill="#4285F4" d="M17.64 9.205c0-.639-.057-1.252-.164-1.841H9v3.481h4.844c-.209 1.125-.843 2.078-1.796 2.716v2.258h2.909c1.702-1.567 2.683-3.875 2.683-6.614Z"/>
        <path fill="#34A853" d="M9 18c2.43 0 4.467-.806 5.956-2.181l-2.909-2.258c-.806.54-1.836.859-3.047.859-2.344 0-4.328-1.583-5.036-3.71H.957v2.332A9 9 0 0 0 9 18Z"/>
        <path fill="#FBBC05" d="M3.964 10.71A5.41 5.41 0 0 1 3.682 9c0-.593.102-1.17.282-1.71V4.958H.957A9 9 0 0 0 0 9c0 1.452.348 2.827.957 4.042l3.007-2.332Z"/>
        <path fill="#EA4335" d="M9 3.58c1.321 0 2.508.454 3.441 1.346l2.581-2.581C13.463.892 11.426 0 9 0A9 9 0 0 0 .957 4.958L3.964 7.29C4.672 5.163 6.656 3.58 9 3.58Z"/>
      </svg>
      {busy ? 'Opening Google…' : link ? 'Link Google account' : 'Continue with Google'}
    </button>
    {message && <p role="status" className="mt-3 text-xs leading-relaxed text-(--ink)">{message}</p>}
    {!link && <div className="mt-5 flex items-center gap-3 text-xs text-[#606a80] dark:text-(--ink-2)">
      <span className="h-px flex-1 bg-[#e0e4ec] dark:bg-(--border-strong)" />
      {signup ? 'or sign up with email' : 'or continue with email/username'}
      <span className="h-px flex-1 bg-[#e0e4ec] dark:bg-(--border-strong)" />
    </div>}
  </div>;
}
