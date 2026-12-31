import GoogleButton from '../components/auth/GoogleButton';
import { useEffect, useState } from 'react';
import { useNavigate, useOutletContext } from 'react-router-dom';
import { Pencil } from 'lucide-react';
import { apiGet, apiPatch } from '../api/client';

const endpoint = '/users/me/settings/knowledge';

export default function SettingsView() {
  const [allowed, setAllowed] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    let active = true;
    apiGet(endpoint).then(({ allowKnowledgeReuse }) => {
      if (active) setAllowed(allowKnowledgeReuse);
    }).catch((err) => {
      if (active) setError(err.message || 'Could not load settings.');
    });
    return () => { active = false; };
  }, []);

  const update = async (allowKnowledgeReuse) => {
    setSaving(true);
    setSaved(false);
    setError('');
    try {
      const result = await apiPatch(endpoint, { allowKnowledgeReuse });
      setAllowed(result.allowKnowledgeReuse);
      setSaved(true);
    } catch (err) {
      setError(err.message || 'Could not save settings.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-2xl px-4 py-8 text-[var(--ink)]">
      <h1 className="mb-5 text-2xl font-bold">Settings</h1>
      <AccountSettings />
      <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5" aria-labelledby="knowledge-reuse">
        <h2 id="knowledge-reuse" className="mb-3 font-bold">Knowledge reuse</h2>
        <label className="flex items-start justify-between gap-4">
          <span>
            <span className="block font-medium">Allow others to create Knowledge from my content</span>
            <span className="mt-1 block text-sm text-[var(--muted)]">
              Applies to your posts, discussions, and Knowledge articles. Turning it off blocks new drafts and future AI use of your content through this feature. Previously published articles remain available.
            </span>
          </span>
          {allowed !== null && (
            <input
              type="checkbox"
              role="switch"
              checked={allowed}
              disabled={saving}
              onChange={(event) => update(event.target.checked)}
              className="mt-1 h-5 w-5 shrink-0 accent-sky-600"
            />
          )}
        </label>
        {allowed === null && !error && <p role="status" className="mt-3 text-sm">Loading…</p>}
        {saved && <p role="status" className="mt-3 text-sm">Saved</p>}
        {error && <p role="alert" className="mt-3 text-sm text-red-600 dark:text-red-400">{error}</p>}
      </section>
      <NotificationPreferences />
    </div>
  );
}

const notificationOptions = [
  ['replies', 'Replies and contributions'],
  ['likes', 'Likes and upvotes'],
  ['follows', 'New followers'],
  ['mentions', 'Mentions and staff notes'],
];

function NotificationPreferences() {
  const [preferences, setPreferences] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    apiGet('/notifications/preferences')
      .then((result) => { if (active) setPreferences(result.preferences); })
      .catch((err) => { if (active) setError(err.message || 'Could not load notification preferences.'); });
    return () => { active = false; };
  }, []);

  const updatePreference = async (key, enabled) => {
    setSaving(true);
    setError('');
    try {
      const { preferences: saved } = await apiPatch('/notifications/preferences', {
        ...preferences,
        [key]: enabled,
      });
      setPreferences(saved);
    } catch (err) {
      setError(err.message || 'Could not save notification preferences.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="mt-4 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5" aria-labelledby="notification-preferences">
      <h2 id="notification-preferences" className="mb-3 font-bold">Notification preferences</h2>
      {preferences && (
        <div className="divide-y divide-[var(--border)]">
          {notificationOptions.map(([key, label]) => (
            <label key={key} className="flex items-center justify-between gap-4 py-3 text-sm">
              {label}
              <input
                type="checkbox"
                role="switch"
                checked={Boolean(preferences[key])}
                disabled={saving}
                onChange={(event) => updatePreference(key, event.target.checked)}
                className="h-5 w-5 shrink-0 accent-sky-600"
              />
            </label>
          ))}
        </div>
      )}
      {!preferences && !error && <p role="status" className="text-sm">Loading…</p>}
      {error && <p role="alert" className="mt-3 text-sm text-red-600 dark:text-red-400">{error}</p>}
    </section>
  );
}

function AccountSettings() {
  const navigate = useNavigate();
  const { showToast } = useOutletContext() || {};
  const [account, setAccount] = useState(null);
  const [privacy, setPrivacy] = useState({
    profileVisibility: 'public',
    whoCanMessageMe: 'everyone',
    readReceipts: true,
  });
  const [privacySaving, setPrivacySaving] = useState(false);
  const [passwordFields, setPasswordFields] = useState({
    currentPassword: '',
    newPassword: '',
    confirmPassword: '',
  });
  const [passwordSaving, setPasswordSaving] = useState(false);

  const [accountError, setAccountError] = useState('');

  useEffect(() => {
    let active = true;
    apiGet('/users/me').then((response) => {
      if (!active) return;
      const data = response.user || response;
      setAccount(data);
      if (data.privacy) setPrivacy((current) => ({ ...current, ...data.privacy }));
    }).catch((err) => {
      if (active) setAccountError(err.message || 'Unable to load account settings.');
    });
    return () => { active = false; };
  }, []);

  const updatePrivacySetting = async (key, value) => {
    const previous = privacy;
    const next = { ...privacy, [key]: value };
    setPrivacy(next);
    setPrivacySaving(true);
    try {
      const response = await apiPatch('/users/me/privacy', { [key]: value });
      setPrivacy((current) => ({ ...current, ...response.privacy }));
      showToast?.('Privacy settings saved');
    } catch (err) {
      setPrivacy(previous);
      showToast?.(err.message || 'Unable to save privacy settings');
    } finally {
      setPrivacySaving(false);
    }
  };

  const submitPasswordChange = async (event) => {
    event.preventDefault();
    if (passwordFields.newPassword !== passwordFields.confirmPassword) {
      showToast?.('New passwords do not match');
      return;
    }
    setPasswordSaving(true);
    try {
      await apiPatch('/auth/password', {
        currentPassword: passwordFields.currentPassword,
        newPassword: passwordFields.newPassword,
      });
      setPasswordFields({ currentPassword: '', newPassword: '', confirmPassword: '' });
      showToast?.('Password updated');
    } catch (err) {
      showToast?.(err.message || 'Unable to update password');
    } finally {
      setPasswordSaving(false);
    }
  };

  return (
    <section className="grid grid-cols-1 gap-4 mb-4">
      {accountError && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{accountError}</p>}
      <div className="rounded-xl border bg-[var(--surface)] p-5" style={{ borderColor: 'var(--border)' }}>
        <h2 className="text-sm font-bold" style={{ color: 'var(--ink)' }}>Account information</h2>
        <div className="mt-3 space-y-2 text-xs">
          <p><span className="font-bold" style={{ color: 'var(--muted)' }}>Username: </span><span style={{ color: 'var(--ink)' }}>@{account?.username || '—'}</span></p>
          <p><span className="font-bold" style={{ color: 'var(--muted)' }}>Email: </span><span style={{ color: 'var(--ink)' }}>{account?.email || '—'}</span></p>
          <p className="text-[11px]" style={{ color: 'var(--muted)' }}>
            Email {account?.emailVerifiedAt ? 'verified' : 'not verified'}
          </p>
        </div>
        <button type="button" onClick={() => navigate('/profile')} className="px-3.5 py-2 rounded-xl border text-xs font-bold flex items-center gap-1.5 cursor-pointer" style={{ borderColor: 'var(--border)' }}>
          <Pencil className="w-3.5 h-3.5" /> Edit Profile
        </button>
      </div>

      <div className="rounded-xl border bg-[var(--surface)] p-5" style={{ borderColor: 'var(--border)' }}>
        <h2 className="text-sm font-bold" style={{ color: 'var(--ink)' }}>Privacy</h2>
        <div className="mt-3 space-y-3">
          <label className="block text-xs font-semibold" style={{ color: 'var(--ink)' }}>
            Profile visibility
            <select
              value={privacy.profileVisibility}
              disabled={!account || privacySaving}
              onChange={(event) => updatePrivacySetting('profileVisibility', event.target.value)}
              className="mt-1 w-full rounded-lg border bg-transparent px-3 py-2"
              style={{ borderColor: 'var(--border)' }}
            >
              <option value="public">Public</option>
              <option value="followers">Followers only</option>
              <option value="private">Private</option>
            </select>
          </label>
          <label className="block text-xs font-semibold" style={{ color: 'var(--ink)' }}>
            Who can message me
            <select
              value={privacy.whoCanMessageMe}
              disabled={!account || privacySaving}
              onChange={(event) => updatePrivacySetting('whoCanMessageMe', event.target.value)}
              className="mt-1 w-full rounded-lg border bg-transparent px-3 py-2"
              style={{ borderColor: 'var(--border)' }}
            >
              <option value="everyone">Everyone</option>
              <option value="peopleIFollow">People I follow</option>
              <option value="nobody">Nobody</option>
            </select>
          </label>
          <button
            type="button"
            disabled={!account || privacySaving}
            role="switch"
            aria-checked={privacy.readReceipts}
            onClick={() => updatePrivacySetting('readReceipts', !privacy.readReceipts)}
            className="w-full flex items-center justify-between rounded-lg border px-3 py-2 text-xs font-semibold cursor-pointer"
            style={{ borderColor: 'var(--border)', color: 'var(--ink)' }}
          >
            <span>Read receipts</span>
            <span className={`w-8 h-4 rounded-full p-0.5 ${privacy.readReceipts ? 'bg-[#3f5ce8]' : 'bg-slate-300'}`}>
              <span className={`block w-3 h-3 rounded-full bg-white transition-transform ${privacy.readReceipts ? 'translate-x-4' : ''}`} />
            </span>
          </button>
        </div>
      </div>

      <div className="rounded-xl border bg-[var(--surface)] p-5" style={{ borderColor: 'var(--border)' }}>
        <h2 className="text-sm font-bold" style={{ color: 'var(--ink)' }}>Password and security</h2>
        <p className="text-xs mt-1 mb-3" style={{ color: 'var(--muted)' }}>Change your password using your current password.</p>
        <GoogleButton link />
        <form onSubmit={submitPasswordChange} className="space-y-2">
          <input
            type="password"
            autoComplete="current-password"
            value={passwordFields.currentPassword}
            onChange={(event) => setPasswordFields((current) => ({ ...current, currentPassword: event.target.value }))}
            aria-label="Current password"
            placeholder="Current password"
            required
            className="w-full rounded-lg border bg-transparent px-3 py-2 text-xs"
            style={{ borderColor: 'var(--border)' }}
          />
          <input
            type="password"
            autoComplete="new-password"
            minLength={8}
            maxLength={128}
            value={passwordFields.newPassword}
            onChange={(event) => setPasswordFields((current) => ({ ...current, newPassword: event.target.value }))}
            aria-label="New password (at least 8 characters)"
            placeholder="New password (at least 8 characters)"
            required
            className="w-full rounded-lg border bg-transparent px-3 py-2 text-xs"
            style={{ borderColor: 'var(--border)' }}
          />
          <input
            type="password"
            autoComplete="new-password"
            minLength={8}
            maxLength={128}
            value={passwordFields.confirmPassword}
            onChange={(event) => setPasswordFields((current) => ({ ...current, confirmPassword: event.target.value }))}
            aria-label="Confirm new password"
            placeholder="Confirm new password"
            required
            className="w-full rounded-lg border bg-transparent px-3 py-2 text-xs"
            style={{ borderColor: 'var(--border)' }}
          />
          <button type="submit" disabled={passwordSaving} className="px-3.5 py-2 rounded-xl bg-[#3f5ce8] text-white text-xs font-bold cursor-pointer disabled:opacity-50">
            {passwordSaving ? 'Updating…' : 'Update password'}
          </button>
        </form>
      </div>
    </section>
  );
}
