import AuthThemeToggle from '../../components/auth/AuthThemeToggle';
import { useEffect, useState } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { Eye, EyeOff, ArrowRight, AlertCircle } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { apiGet } from '../../api/client';

export default function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { login } = useAuth();

  const [emailOrUsername, setEmailOrUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [demoAccounts, setDemoAccounts] = useState([]);

  useEffect(() => {
    let active = true;
    apiGet('/public/demo-accounts')
      .then((response) => {
        if (active && response?.enabled) setDemoAccounts(response.accounts || []);
      })
      .catch((requestError) => {
        console.warn('Demo account list is unavailable:', requestError.message);
      });
    return () => { active = false; };
  }, []);

  const fromLocation = location.state?.from;
  const from = fromLocation
    ? `${fromLocation.pathname || '/app'}${fromLocation.search || ''}${fromLocation.hash || ''}`
    : '/app';

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!emailOrUsername.trim() || !password) {
      setError('Please provide your username/email and password.');
      return;
    }

    try {
      setError('');
      setSubmitting(true);
      await login(emailOrUsername.trim(), password);
      navigate(from, { replace: true });
    } catch (err) {
      setError(err.message || 'Invalid email/username or password. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#f7f7f8] dark:bg-(--bg) flex flex-col justify-center items-center p-4 sm:p-6 font-sans">
      <div className="relative w-full max-w-[420px] bg-white dark:bg-(--surface) rounded-3xl p-7 sm:p-9 border border-[#e9e9ed] dark:border-(--border-strong) shadow-[0_12px_40px_rgba(23,33,63,0.06)]">
        <AuthThemeToggle />
        {/* Brand header */}
        <div className="text-center mb-7">
          <Link to="/" className="inline-flex items-center gap-2 group">
            <img src="/orvexa-logo.png" alt="Orvexa" className="w-8 h-8 rounded-none object-contain shadow-xs transition-transform duration-200 group-hover:scale-105" />
            <span className="text-2xl font-black tracking-[-1.5px] text-[#17213f] dark:text-(--ink)">orvexa</span>
          </Link>
          <h1 className="text-xl font-black text-[#17213f] dark:text-(--ink) mt-3 tracking-tight">Log in to Orvexa</h1>
          <p className="text-xs text-[#737b8d] dark:text-(--ink-2) mt-1">Discover ideas, explore perspectives, and share knowledge.</p>
        </div>

        {error && (
          <div className="mb-5 p-3.5 rounded-xl bg-[#fff0ee] dark:bg-red-950/40 border border-[#fddedb] dark:border-red-900 text-[#bd625e] dark:text-red-300 text-xs flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span className="leading-relaxed">{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-bold text-[#17213f] dark:text-(--ink) mb-1.5" htmlFor="identifier">
              Email or Username
            </label>
            <input
              id="identifier"
              type="text"
              required
              autoFocus
              value={emailOrUsername}
              onChange={(e) => setEmailOrUsername(e.target.value)}
              placeholder="username or email"
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#e9e9ed] dark:border-(--border-strong) text-xs text-[#17213f] dark:text-(--ink) placeholder-[#8b92a1] dark:bg-(--surface-2) focus:outline-none focus:border-[#3f5ce8] focus:ring-2 focus:ring-[#3f5ce8]/10 transition-all"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-bold text-[#17213f] dark:text-(--ink)" htmlFor="password">
                Password
              </label>
              <Link to="/forgot-password" className="text-[11px] font-semibold text-[#3f5ce8] dark:text-(--accent-ink) hover:underline">
                Forgot password?
              </Link>
            </div>
            <div className="relative">
              <input
                id="password"
                type={showPassword ? 'text' : 'password'}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#e9e9ed] dark:border-(--border-strong) text-xs text-[#17213f] dark:text-(--ink) placeholder-[#8b92a1] dark:bg-(--surface-2) focus:outline-none focus:border-[#3f5ce8] focus:ring-2 focus:ring-[#3f5ce8]/10 transition-all pr-10"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-[#8b92a1] dark:text-slate-400 hover:text-[#17213f] dark:hover:text-white p-1"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full mt-2 bg-[#3f5ce8] hover:bg-[#324ecc] text-white py-2.5 px-4 rounded-xl font-bold text-xs shadow-[0_4px_12px_rgba(63,92,232,0.24)] flex items-center justify-center gap-2 transition-transform active:scale-[0.98] cursor-pointer disabled:opacity-60"
          >
            <span>{submitting ? 'Authenticating...' : 'Sign In'}</span>
            {!submitting && <ArrowRight className="w-3.5 h-3.5 stroke-[2.5]" />}
          </button>
        </form>

        {demoAccounts.length > 0 && (
          <details className="mt-4 rounded-xl border border-[#e9e9ed] dark:border-(--border-strong) bg-[#fafafc] dark:bg-(--surface-2) px-3 py-2.5">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-2 text-xs font-bold text-[#17213f] dark:text-(--ink)">
              <span>Test accounts and roles</span>
              <span className="text-[10px] font-medium text-[#737b8d] dark:text-(--ink-2)">{demoAccounts.length} accounts</span>
            </summary>
            <p className="mt-2 text-[10px] leading-relaxed text-[#737b8d] dark:text-(--ink-2)">
              Shared test credentials. Elevated Circle roles are listed by Circle name.
            </p>
            <div className="mt-2 max-h-56 overflow-auto rounded-lg border border-[#e9e9ed] dark:border-(--border-strong) bg-white dark:bg-(--surface)">
              <table className="w-full min-w-[560px] border-collapse text-left text-[10px]">
                <thead className="sticky top-0 bg-slate-50 dark:bg-(--surface-2) text-[#737b8d] dark:text-(--ink-2)">
                  <tr>
                    <th className="px-2.5 py-2 font-semibold">Username / email</th>
                    <th className="px-2.5 py-2 font-semibold">Password</th>
                    <th className="px-2.5 py-2 font-semibold">Roles</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#f0f0f2] dark:divide-(--border)">
                  {demoAccounts.map((account) => (
                    <tr key={account.username} className="align-top text-[#17213f] dark:text-(--ink)">
                      <td className="px-2.5 py-2">
                        <div className="font-bold">{account.username}</div>
                        <div className="mt-0.5 text-[#737b8d] dark:text-(--ink-2)">{account.email}</div>
                      </td>
                      <td className="whitespace-nowrap px-2.5 py-2 font-mono">{account.password}</td>
                      <td className="px-2.5 py-2">
                        <div className="font-semibold">Platform {account.platformRole}</div>
                        {account.circleRoles?.map((circleRole) => (
                          <div key={`${circleRole.circleName}-${circleRole.role}`} className="mt-0.5 text-[#737b8d] dark:text-(--ink-2)">
                            Circle {circleRole.role} · {circleRole.circleName}
                          </div>
                        ))}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        )}

        <div className="mt-6 pt-5 border-t border-[#f0f0f2] dark:border-(--border) text-center">
          <p className="text-xs text-[#737b8d] dark:text-(--ink-2)">
            Don't have an account?{' '}
            <Link to="/signup" state={{ from: fromLocation }} className="font-bold text-[#3f5ce8] dark:text-(--accent-ink) hover:underline">
              Create one now
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
