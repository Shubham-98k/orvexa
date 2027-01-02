import GoogleButton from '../../components/auth/GoogleButton';
import AuthThemeToggle from '../../components/auth/AuthThemeToggle';
import SignupInterestsStep from '../../components/auth/SignupInterestsStep';
import { useDispatch } from 'react-redux';
import { updateCurrentUser } from '../../store/slices/authSlice';
import { uploadProfilePhoto } from '../../utils/imageUpload';
import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { Eye, EyeOff, ArrowRight, AlertCircle } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';

export default function SignupPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const { register, user, loading: authLoading } = useAuth();
  const dispatch = useDispatch();
  const [photo, setPhoto] = useState(null);
  const [registered, setRegistered] = useState(false);
  const [showInterestsStep, setShowInterestsStep] = useState(false);
  const isGoogleInterestsStep = searchParams.get('step') === 'interests';
  const showInterests = showInterestsStep || (isGoogleInterestsStep && Boolean(user));
  useEffect(() => () => {
    if (photo) URL.revokeObjectURL(photo.preview);
  }, [photo]);

  function selectPhoto(event) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 8 * 1024 * 1024) {
      setError('Choose a JPG, PNG or WebP photo up to 8 MiB.');
      return;
    }
    setError('');
    setPhoto({ file, preview: URL.createObjectURL(file) });
  }

  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const navigateToDiscover = () => {
    const from = location.state?.from;
    navigate(
      from ? `${from.pathname || '/app'}${from.search || ''}${from.hash || ''}` : '/app',
      { replace: true }
    );
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!displayName.trim() || !username.trim() || !email.trim() || !password) {
      setError('Please fill out all required fields.');
      return;
    }

    if (username.trim().length < 3) {
      setError('Username must be at least 3 characters.');
      return;
    }

    if (password.length < 8) {
      setError('Password must be at least 8 characters long.');
      return;
    }

    try {
      setError('');
      setSubmitting(true);
      if (!registered) {
        await register({ displayName: displayName.trim(), username: username.trim(), email: email.trim(), password });
        setRegistered(true);
      }
      if (photo) {
        try {
          const { avatar } = await uploadProfilePhoto(photo.file);
          dispatch(updateCurrentUser({ avatar }));
        } catch {
          setError('Your account is ready, but the photo upload failed. Retry or remove the photo to continue.');
          return;
        }
      }
      setShowInterestsStep(true);
    } catch (err) {
      setError(err.message || 'Registration failed. Please check your details.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#f7f7f8] dark:bg-(--bg) flex flex-col justify-center items-center p-4 sm:p-6 font-sans">
      <div className="relative w-full max-w-[460px] bg-white dark:bg-(--surface) rounded-3xl p-7 sm:p-9 border border-[#e9e9ed] dark:border-(--border-strong) shadow-[0_12px_40px_rgba(23,33,63,0.06)]">
        <AuthThemeToggle />
        {/* Brand header */}
        <div className="text-center mb-6">
          <Link to="/" className="inline-flex items-center gap-2 group">
            <img src="/orvexa-logo.png" alt="Orvexa" className="w-8 h-8 rounded-none object-contain shadow-xs transition-transform duration-200 group-hover:scale-105" />
            <span className="text-2xl font-black tracking-[-1.5px] text-[#17213f] dark:text-(--ink)">orvexa</span>
          </Link>
          <h1 className="text-xl font-black text-[#17213f] dark:text-(--ink) mt-3 tracking-tight">Create your Orvexa account</h1>
          <p className="text-xs text-[#737b8d] dark:text-(--ink-2) mt-1">Join the community to discover, share ideas, and publish knowledge.</p>
        </div>

        {error && (
          <div className="mb-5 p-3.5 rounded-xl bg-[#fff0ee] dark:bg-red-950/40 border border-[#fddedb] dark:border-red-900 text-[#bd625e] dark:text-red-300 text-xs flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span className="leading-relaxed">{error}</span>
          </div>
        )}

        {isGoogleInterestsStep && authLoading && !user ? (
          <div className="py-10 text-center text-xs text-[#737b8d] dark:text-(--ink-2)">
            Finishing your Google sign-up…
          </div>
        ) : showInterests ? (
          <SignupInterestsStep onComplete={navigateToDiscover} onSkip={navigateToDiscover} />
        ) : (
          <>
            <GoogleButton signup />
            <form onSubmit={handleSubmit} className="space-y-3.5">
          <div className="flex items-center gap-3 text-xs text-[var(--ink)]">
            {photo ? <img src={photo.preview} alt="Profile preview" className="size-14 rounded-full object-cover" /> :
              <span className="grid size-14 place-items-center rounded-full bg-[var(--surface-2)] font-bold text-base">
                {displayName.trim().slice(0, 1).toUpperCase() || '+'}
              </span>}
            <div>
              <p className="font-bold mb-1">Profile photo <span className="font-normal text-[var(--muted)]">(optional)</span></p>
              <label className="cursor-pointer text-[var(--accent-ink)] font-semibold focus-within:underline">
                {photo ? 'Change photo' : 'Choose photo'}
                <input className="sr-only" type="file" accept="image/jpeg,image/png,image/webp" disabled={submitting} onChange={selectPhoto} />
              </label>
              {photo && <button type="button" disabled={submitting} className="ml-3" onClick={() => { setPhoto(null); setError(''); }}>Remove</button>}
            </div>
          </div>
          <fieldset disabled={registered || submitting} className="space-y-3.5">
          <div>
            <label className="block text-xs font-bold text-[#17213f] dark:text-(--ink) mb-1" htmlFor="displayName">
              Full / Display Name
            </label>
            <input
              id="displayName"
              type="text"
              required
              autoFocus
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="e.g. Alicia Lee"
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#e9e9ed] dark:border-(--border-strong) text-xs text-[#17213f] dark:text-(--ink) placeholder-[#8b92a1] dark:bg-(--surface-2) focus:outline-none focus:border-[#3f5ce8] focus:ring-2 focus:ring-[#3f5ce8]/10 transition-all"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-[#17213f] dark:text-(--ink) mb-1" htmlFor="username">
              Username
            </label>
            <input
              id="username"
              type="text"
              required
              value={username}
              onChange={(e) => setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ''))}
              placeholder="e.g. alicialee"
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#e9e9ed] dark:border-(--border-strong) text-xs text-[#17213f] dark:text-(--ink) placeholder-[#8b92a1] dark:bg-(--surface-2) focus:outline-none focus:border-[#3f5ce8] focus:ring-2 focus:ring-[#3f5ce8]/10 transition-all"
            />
            <span className="text-[10px] text-[#8b92a1] dark:text-slate-400 mt-0.5 block">Alphanumeric and underscores only (3-30 chars).</span>
          </div>

          <div>
            <label className="block text-xs font-bold text-[#17213f] dark:text-(--ink) mb-1" htmlFor="email">
              Email Address
            </label>
            <input
              id="email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="e.g. alicia@example.com"
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#e9e9ed] dark:border-(--border-strong) text-xs text-[#17213f] dark:text-(--ink) placeholder-[#8b92a1] dark:bg-(--surface-2) focus:outline-none focus:border-[#3f5ce8] focus:ring-2 focus:ring-[#3f5ce8]/10 transition-all"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-[#17213f] dark:text-(--ink) mb-1" htmlFor="password">
              Password
            </label>
            <div className="relative">
              <input
                id="password"
                type={showPassword ? 'text' : 'password'}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="At least 8 characters"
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
            <span className="text-[10px] text-[#8b92a1] dark:text-slate-400 mt-0.5 block">Must be at least 8 characters.</span>
          </div>

          </fieldset>
          <button
            type="submit"
            disabled={submitting}
            className="w-full mt-3 bg-[#3f5ce8] hover:bg-[#324ecc] text-white py-2.5 px-4 rounded-xl font-bold text-xs shadow-[0_4px_12px_rgba(63,92,232,0.24)] flex items-center justify-center gap-2 transition-transform active:scale-[0.98] cursor-pointer disabled:opacity-60"
          >
            <span>{submitting ? 'Saving…' : registered ? (photo ? 'Retry upload' : 'Continue') : 'Create Account'}</span>
            {!submitting && <ArrowRight className="w-3.5 h-3.5 stroke-[2.5]" />}
          </button>
        </form>

        <div className="mt-6 pt-5 border-t border-[#f0f0f2] dark:border-(--border) text-center">
          <p className="text-xs text-[#737b8d] dark:text-(--ink-2)">
            Already have an account?{' '}
            <Link to="/login" state={{ from: location.state?.from }} className="font-bold text-[#3f5ce8] dark:text-(--accent-ink) hover:underline">
              Log in
            </Link>
          </p>
        </div>
          </>
        )}
      </div>
    </div>
  );
}
