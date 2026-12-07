import { useEffect, useState, useCallback, useRef } from 'react';
import { Link } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ArrowRight,
  BookOpen,
  Compass,
  Layers,
  MessageSquare,
  Users,
  Bookmark,
  MessageCircle,
  Sun,
  Moon,
  PenLine,
} from 'lucide-react';
import { apiGet } from '../api/client';
import { useAuth } from '../hooks/useAuth';
import { DOODLES } from '../components/DoodleLetters';

const HERO_COMMUNITY_ART = '/hero-community.jpg';
const PHRASE_TOKENS = [
  { char: 'o', doodleIdx: 0 },
  { char: 'r', doodleIdx: 1 },
  { char: 'v', doodleIdx: 2 },
  { char: 'e', doodleIdx: 3 },
  { char: 'x', doodleIdx: 4 },
  { char: 'a', doodleIdx: 5 },
];

const EVERYDAY_FEATURES = [
  {
    id: 'feed',
    title: 'A calm feed you actually enjoy reading',
    description:
      'See updates, photos, and stories from people you follow or topics you like. Open comments right on the card and reply without losing your place.',
    icon: Compass,
    href: '/app',
    cta: 'Browse the feed',
  },
  {
    id: 'talks',
    title: 'Turn quick posts into real conversations',
    description:
      'When a post gets great questions, move it into a proper group talk so everyone’s answers stay neat, readable, and easy to follow.',
    icon: MessageCircle,
    href: '/app',
    cta: 'See live talks',
  },
  {
    id: 'guides',
    title: 'Save the best advice as simple guides',
    description:
      'Write down what you know—or turn a helpful group chat into a clean step-by-step guide that others can read anytime.',
    icon: PenLine,
    href: '/knowledge',
    cta: 'Read guides',
  },
  {
    id: 'circles',
    title: 'Join friendly groups (Circles)',
    description:
      'Find your crowd around books, tech, design, fitness, or everyday hobbies. Each Circle has its own posts, rules, and live group chat.',
    icon: Layers,
    href: '/circles',
    cta: 'Explore Circles',
  },
  {
    id: 'library',
    title: 'Keep a personal shelf of favorites',
    description:
      'Bookmark posts, conversations, and guides with one click so great tips never get buried in your history.',
    icon: Bookmark,
    href: '/library',
    cta: 'Open My Library',
  },
  {
    id: 'people',
    title: 'Message friends and meet new people',
    description:
      'Follow writers you enjoy, check out their profiles, and chat one-on-one or in group conversations.',
    icon: Users,
    href: '/people',
    cta: 'Find people',
  },
];

const HOW_IT_HELPS = [
  {
    id: 'share',
    tab: 'Share an update',
    title: 'Start with a simple post or question',
    body: 'Share a photo, a lesson from your week, or a question you have been thinking about. Friends and members can like, save, and reply right below.',
    exampleQuote: '"Anyone else finding that smaller teams get twice as much done with fewer meetings?"',
    exampleMeta: 'Posted in Discover · 28 likes · 6 replies',
    href: '/app',
    cta: 'Try posting on Orvexa',
  },
  {
    id: 'talk',
    tab: 'Talk it through',
    title: 'Keep everyone’s thoughts together in one place',
    body: 'Instead of losing good replies in a noisy feed, turn your post into an open group conversation where people can add their own take and upvote helpful answers.',
    exampleQuote: '14 people shared how they run weekly check-ins without burning out their teams.',
    exampleMeta: 'Open conversation · 14 replies',
    href: '/app',
    cta: 'Explore conversations',
  },
  {
    id: 'keep',
    tab: 'Keep what’s useful',
    title: 'Save or write a guide people can actually use later',
    body: 'Turn the best takeaways into a clean guide with headings and photos—or simply bookmark someone else’s guide to your personal shelf.',
    exampleQuote: 'A practical 5-minute guide anyone on your team can read months from now.',
    exampleMeta: 'Saved by 220 readers',
    href: '/knowledge',
    cta: 'Browse community guides',
  },
];

const FALLBACK_GUIDES = [
  {
    _id: 'preview-k-1',
    title: 'How Small Teams Ship Reliable Software Without Burnout',
    summary:
      'Simple habits for clearer handoffs, calmer launches, and keeping systems easy to maintain.',
    authorName: 'Rahul Mehta',
    category: 'Work',
    readTime: '6 min read',
  },
  {
    _id: 'preview-k-2',
    title: 'Building a Friendly Remote Team Culture That Actually Feels Human',
    summary:
      'Replace endless status meetings with clear notes, trust, and space for real conversations.',
    authorName: 'Jamie Scott',
    category: 'Culture',
    readTime: '5 min read',
  },
  {
    _id: 'preview-k-3',
    title: 'Everyday Mental Models for Making Better Decisions',
    summary:
      'Easy ways to break down big problems and spot what really matters before you jump in.',
    authorName: 'Alicia Lee',
    category: 'Thinking',
    readTime: '4 min read',
  },
];

const FALLBACK_CIRCLES = [
  {
    _id: 'preview-c-1',
    slug: 'tech-enthusiasts',
    name: 'Tech Enthusiasts',
    category: 'Technology',
    description: 'Friendly chats about tools, apps, coding, and how things work.',
    membersCount: 42,
  },
  {
    _id: 'preview-c-2',
    slug: 'design-lovers',
    name: 'Design Lovers',
    category: 'Design',
    description: 'Share creative work, get kind feedback, and talk about good design.',
    membersCount: 31,
  },
  {
    _id: 'preview-c-3',
    slug: 'ai-and-future',
    name: 'AI & Future',
    category: 'Everyday Tech',
    description: 'Real-world ways people are using new tools at work and in daily life.',
    membersCount: 28,
  },
];

export default function LandingPage() {
  const { user } = useAuth();
  const [darkMode, setDarkMode] = useState(
    () => localStorage.getItem('orvexa_dark_mode') === 'true'
  );
  const [activeTab, setActiveTab] = useState('share');
  const [stages, setStages] = useState(() => PHRASE_TOKENS.map(() => 'letter'));
  const animatingRef = useRef(false);
  const [guides, setGuides] = useState(FALLBACK_GUIDES);
  const [circles, setCircles] = useState(FALLBACK_CIRCLES);
  const [heroImgOk, setHeroImgOk] = useState(true);

  const runMorphSequence = useCallback(() => {
    if (animatingRef.current) return undefined;
    animatingRef.current = true;
    setStages(PHRASE_TOKENS.map(() => 'hidden'));

    const timers = [];
    PHRASE_TOKENS.forEach((_, idx) => {
      const stepDelay = idx * 105;
      timers.push(
        setTimeout(() => {
          setStages((prev) => {
            const next = [...prev];
            next[idx] = 'doodle';
            return next;
          });
        }, 120 + stepDelay)
      );
      timers.push(
        setTimeout(() => {
          setStages((prev) => {
            const next = [...prev];
            next[idx] = 'letter';
            return next;
          });
        }, 640 + stepDelay)
      );
    });

    timers.push(
      setTimeout(() => {
        animatingRef.current = false;
      }, 720 + PHRASE_TOKENS.length * 105)
    );

    return () => {
      timers.forEach(clearTimeout);
      animatingRef.current = false;
    };
  }, []);

  useEffect(() => {
    const cleanup = runMorphSequence();
    return cleanup;
  }, [runMorphSequence]);

  useEffect(() => {
    if (darkMode) {
      document.documentElement.classList.add('dark');
      localStorage.setItem('orvexa_dark_mode', 'true');
    } else {
      document.documentElement.classList.remove('dark');
      localStorage.setItem('orvexa_dark_mode', 'false');
    }
  }, [darkMode]);

  useEffect(() => {
    let active = true;
    Promise.all([
      apiGet('/knowledge?limit=3').catch(() => null),
      apiGet('/circles').catch(() => null),
    ]).then(([knowRes, circleRes]) => {
      if (!active) return;
      if (knowRes?.articles?.length > 0) {
        setGuides(knowRes.articles.slice(0, 3));
      }
      const rawCircles = circleRes?.circles || circleRes?.discoverCircles || [];
      if (rawCircles.length > 0) {
        setCircles(rawCircles.slice(0, 3));
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const currentHelp = HOW_IT_HELPS.find((item) => item.id === activeTab) || HOW_IT_HELPS[0];

  return (
    <div
      className={`min-h-screen transition-colors duration-200 ${
        darkMode ? 'dark bg-[#12101a] text-[#f3effb]' : 'bg-white text-[#17213f]'
      } font-sans`}
    >
      {/* Top Navbar */}
      <header className="sticky top-0 z-40 border-b border-[#e9e9ed] dark:border-white/10 bg-white/95 dark:bg-[#12101a]/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-5 py-3.5">
          <Link to="/" className="flex items-center gap-2.5 group">
            <img
              src="/orvexa-logo.png"
              alt="Orvexa"
              className="h-7 w-7 rounded-none object-contain transition-transform group-hover:scale-105"
            />
            <span className="text-[22px] font-black tracking-[-1.2px] text-[#17213f] dark:text-white">
              orvexa
            </span>
          </Link>

          <nav
            className="hidden md:flex items-center gap-6 text-[13.5px] font-semibold text-[#38425b] dark:text-[#cfc7df]"
            aria-label="Primary navigation"
          >
            <a href="#features" className="hover:text-[#3f5ce8] dark:hover:text-[#93c5fd] transition-colors">
              Features
            </a>
            <a href="#how-it-helps" className="hover:text-[#3f5ce8] dark:hover:text-[#93c5fd] transition-colors">
              How it helps
            </a>
            <Link to="/knowledge" className="hover:text-[#3f5ce8] dark:hover:text-[#93c5fd] transition-colors">
              Guides
            </Link>
            <Link to="/circles" className="hover:text-[#3f5ce8] dark:hover:text-[#93c5fd] transition-colors">
              Circles
            </Link>
          </nav>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setDarkMode((prev) => !prev)}
              className="h-9 w-9 flex items-center justify-center border border-[#e9e9ed] dark:border-white/15 bg-[#f7f7f8] dark:bg-[#1b1726] text-[#38425b] dark:text-[#f3effb] hover:bg-[#ececf0] dark:hover:bg-[#252033] cursor-pointer transition-colors"
              aria-label={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
              title={darkMode ? 'Light mode' : 'Dark mode'}
            >
              {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>

            <Link
              to="/app"
              className="hidden sm:inline-flex items-center px-3.5 py-2 text-[13px] font-semibold border border-[#e9e9ed] dark:border-white/15 text-[#17213f] dark:text-[#f3effb] hover:bg-[#f7f7f8] dark:hover:bg-white/5 transition-colors"
              style={{ borderRadius: '4px' }}
            >
              Explore Feed
            </Link>

            {user ? (
              <Link
                to="/app"
                className="inline-flex items-center gap-1.5 bg-[#3f5ce8] hover:bg-[#324ecc] px-4 py-2 text-[13px] font-bold text-white transition-colors"
                style={{ borderRadius: '4px' }}
              >
                <span>Open Orvexa</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            ) : (
              <>
                <Link
                  to="/login"
                  className="px-3.5 py-2 text-[13px] font-semibold text-[#17213f] dark:text-[#f3effb] hover:bg-[#f7f7f8] dark:hover:bg-white/5 transition-colors"
                  style={{ borderRadius: '4px' }}
                >
                  Log In
                </Link>
                <Link
                  to="/signup"
                  className="inline-flex items-center gap-1.5 bg-[#3f5ce8] hover:bg-[#324ecc] px-4 py-2 text-[13px] font-bold text-white transition-colors"
                  style={{ borderRadius: '4px' }}
                >
                  <span>Join Free</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      <main>
        {/* Hero Section with Blue-Palette Community Illustration & Floating Frosted Card */}
        <section className="relative overflow-hidden border-b border-[#e9e9ed] dark:border-white/10 min-h-[540px] lg:min-h-[600px] flex items-center">
          {heroImgOk && (
            <img
              src={HERO_COMMUNITY_ART}
              alt="People collaborating and sharing ideas around a blue studio table"
              onError={() => setHeroImgOk(false)}
              className="absolute inset-0 h-full w-full object-cover object-right-bottom"
            />
          )}
          <div
            className={
              darkMode
                ? 'absolute inset-0 bg-gradient-to-r from-[#12101a]/88 via-[#12101a]/55 to-[#12101a]/30'
                : 'absolute inset-0 bg-gradient-to-r from-white/60 via-transparent to-transparent'
            }
          />

          <div className="relative mx-auto w-full max-w-6xl px-5 py-12 lg:py-16">
            <div className="max-w-lg rounded-2xl border border-white/80 dark:border-white/15 bg-white/82 dark:bg-[#12101a]/88 p-6 sm:p-8 shadow-2xl backdrop-blur-md space-y-5">
              {/* Animated Orvexa Doodle Wordmark */}
              <div
                onClick={runMorphSequence}
                title="Click to replay doodle animation"
                className="inline-flex items-center gap-3 cursor-pointer select-none"
              >
                <img
                  src="/orvexa-logo.png"
                  alt="Orvexa"
                  className="h-10 w-10 rounded-none object-contain shrink-0"
                />
                <div
                  aria-label="orvexa"
                  className="flex items-center text-[42px] sm:text-[52px] font-black tracking-[-0.045em] text-[#17213f] dark:text-white leading-none"
                >
                  {PHRASE_TOKENS.map((token, index) => {
                    const stage = stages[index];
                    const DoodleComponent = DOODLES[token.doodleIdx];
                    return (
                      <span
                        key={token.char}
                        className="relative inline-flex items-center justify-center min-w-[0.44em] h-[1.1em]"
                      >
                        <AnimatePresence mode="popLayout">
                          {stage === 'doodle' && (
                            <motion.span
                              key="doodle"
                              initial={{ scale: 0.2, opacity: 0, rotate: -18, y: 10 }}
                              animate={{ scale: 1, opacity: 1, rotate: 0, y: 0 }}
                              exit={{ scale: 0.4, opacity: 0, rotate: 12, y: -8 }}
                              transition={{
                                type: 'spring',
                                stiffness: 420,
                                damping: 20,
                              }}
                              className="inline-flex items-center justify-center px-0.5"
                            >
                              <DoodleComponent />
                            </motion.span>
                          )}

                          {stage === 'letter' && (
                            <motion.span
                              key="letter"
                              initial={{ scale: 0.5, opacity: 0, y: 8 }}
                              animate={{ scale: 1, opacity: 1, y: 0 }}
                              transition={{
                                type: 'spring',
                                stiffness: 380,
                                damping: 24,
                              }}
                              className="inline-block"
                            >
                              {token.char}
                            </motion.span>
                          )}
                        </AnimatePresence>
                      </span>
                    );
                  })}
                </div>
              </div>

              <h1 className="text-3xl font-black leading-[1.1] tracking-tight text-[#17213f] dark:text-white sm:text-4xl">
                Share ideas. Talk it out. Keep what matters.
              </h1>

              <p className="text-sm sm:text-[15.5px] leading-relaxed text-[#38425b] dark:text-[#cfc7df]">
                A calm social space to post everyday thoughts, chat with people in topic Circles,
                and turn helpful answers into simple guides you can revisit anytime.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <Link
                  to="/app"
                  className="inline-flex items-center gap-2 bg-[#3f5ce8] hover:bg-[#324ecc] px-5 py-2.5 text-sm font-bold text-white shadow-sm transition-colors"
                  style={{ borderRadius: '4px' }}
                >
                  <span>Start exploring</span>
                  <ArrowRight className="h-4 w-4" />
                </Link>
                <a
                  href="#how-it-helps"
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-semibold text-[#17213f] dark:text-white hover:bg-black/5 dark:hover:bg-white/10 transition-colors"
                  style={{ borderRadius: '4px' }}
                >
                  <span>See how it works ↓</span>
                </a>
              </div>
            </div>
          </div>
        </section>

        {/* Blue Story Band */}
        <section className="bg-[#3f5ce8] text-white">
          <div className="mx-auto grid max-w-6xl grid-cols-1 gap-6 px-5 py-11 lg:grid-cols-12 lg:items-center">
            <div className="lg:col-span-6">
              <h2 className="text-2xl font-black leading-tight sm:text-3xl">
                Most social apps make good conversations disappear overnight.
              </h2>
            </div>
            <div className="lg:col-span-6 text-sm leading-relaxed text-white/95 space-y-2.5">
              <p>
                On Orvexa, you don’t have to shout for attention or watch helpful advice scroll away
                forever.
              </p>
              <p>
                Share everyday thoughts, chat with people who genuinely care about the same things,
                and keep the best answers where anyone can find them later.
              </p>
            </div>
          </div>
        </section>

        {/* Everyday Features Section */}
        <section
          id="features"
          className="border-b border-[#e9e9ed] dark:border-white/10 bg-[#f9f9fb] dark:bg-[#151220] py-16"
        >
          <div className="mx-auto max-w-6xl px-5 space-y-10">
            <div className="max-w-2xl space-y-2">
              <p className="text-xs font-extrabold uppercase tracking-[1.1px] text-[#3f5ce8] dark:text-[#93c5fd]">
                What you can do on Orvexa
              </p>
              <h2 className="text-2xl font-black tracking-tight text-[#17213f] dark:text-white sm:text-3xl">
                Simple tools built for real people
              </h2>
              <p className="text-sm text-[#737b8d] dark:text-[#cfc7df]">
                Whether you want to read quietly, ask a question, or run a group—everything feels
                natural from day one.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {EVERYDAY_FEATURES.map((feat) => {
                const Icon = feat.icon;
                return (
                  <article
                    key={feat.id}
                    className="flex flex-col justify-between rounded-lg border border-[#e9e9ed] dark:border-white/10 bg-white dark:bg-[#1b1726] p-6 transition-colors hover:border-[#3f5ce8]/60"
                  >
                    <div className="space-y-3">
                      <span className="inline-flex h-10 w-10 items-center justify-center rounded-md bg-[#eef1ff] dark:bg-[#3f5ce8]/20 text-[#3f5ce8] dark:text-[#93c5fd]">
                        <Icon className="h-5 w-5" />
                      </span>
                      <h3 className="text-base font-bold text-[#17213f] dark:text-white leading-snug">
                        {feat.title}
                      </h3>
                      <p className="text-xs leading-relaxed text-[#38425b] dark:text-[#cfc7df]">
                        {feat.description}
                      </p>
                    </div>
                    <div className="pt-5">
                      <Link
                        to={feat.href}
                        className="inline-flex items-center gap-1.5 text-xs font-bold text-[#3f5ce8] dark:text-[#93c5fd] hover:underline"
                      >
                        <span>{feat.cta}</span>
                        <ArrowRight className="h-3.5 w-3.5" />
                      </Link>
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        </section>

        {/* Interactive How It Helps Section */}
        <section
          id="how-it-helps"
          className="border-b border-[#e9e9ed] dark:border-white/10 bg-white dark:bg-[#12101a] py-16"
        >
          <div className="mx-auto max-w-6xl px-5 space-y-8">
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
              <div className="space-y-1.5">
                <p className="text-xs font-extrabold uppercase tracking-[1.1px] text-[#3f5ce8] dark:text-[#93c5fd]">
                  How it helps
                </p>
                <h2 className="text-2xl font-black text-[#17213f] dark:text-white sm:text-3xl">
                  From a quick thought to something worth keeping
                </h2>
              </div>
              <div className="flex flex-wrap gap-2">
                {HOW_IT_HELPS.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActiveTab(item.id)}
                    className={`px-3.5 py-2 text-xs font-bold border transition-colors cursor-pointer ${
                      activeTab === item.id
                        ? 'border-[#3f5ce8] bg-[#3f5ce8] text-white'
                        : 'border-[#e9e9ed] dark:border-white/15 bg-[#f7f7f8] dark:bg-[#1b1726] text-[#38425b] dark:text-[#cfc7df] hover:bg-[#ececf0] dark:hover:bg-[#252033]'
                    }`}
                  >
                    {item.tab}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-6 rounded-xl border border-[#e9e9ed] dark:border-white/10 bg-[#f9f9fb] dark:bg-[#1b1726] p-6 lg:grid-cols-12 lg:items-center lg:p-8">
              <div className="lg:col-span-6 space-y-3">
                <h3 className="text-xl font-black text-[#17213f] dark:text-white sm:text-2xl">
                  {currentHelp.title}
                </h3>
                <p className="text-sm leading-relaxed text-[#38425b] dark:text-[#cfc7df]">
                  {currentHelp.body}
                </p>
                <div className="pt-2">
                  <Link
                    to={currentHelp.href}
                    className="inline-flex items-center gap-2 bg-[#3f5ce8] hover:bg-[#324ecc] px-4 py-2.5 text-xs font-bold text-white transition-colors"
                    style={{ borderRadius: '4px' }}
                  >
                    <span>{currentHelp.cta}</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </div>

              <div className="lg:col-span-6">
                <div className="rounded-lg border border-[#e9e9ed] dark:border-white/10 bg-white dark:bg-[#12101a] p-5 space-y-2.5">
                  <p className="text-sm font-semibold leading-relaxed text-[#17213f] dark:text-white">
                    {currentHelp.exampleQuote}
                  </p>
                  <p className="text-xs text-[#737b8d] dark:text-[#988eb0]">
                    {currentHelp.exampleMeta}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Live Guides & Circles Showcase */}
        <section className="border-b border-[#e9e9ed] dark:border-white/10 bg-[#f9f9fb] dark:bg-[#151220] py-16">
          <div className="mx-auto max-w-6xl px-5 space-y-12">
            {/* Helpful Guides */}
            <div className="space-y-5">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs font-extrabold uppercase tracking-[1.1px] text-[#3f5ce8] dark:text-[#93c5fd]">
                    Popular reads
                  </p>
                  <h2 className="text-xl font-black text-[#17213f] dark:text-white sm:text-2xl">
                    Helpful guides from members
                  </h2>
                </div>
                <Link
                  to="/knowledge"
                  className="inline-flex items-center gap-1 text-xs font-bold text-[#3f5ce8] dark:text-[#93c5fd] hover:underline"
                >
                  <span>See all guides</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                {guides.map((guide) => (
                  <Link
                    key={guide._id}
                    to={guide._id.startsWith('preview-') ? '/knowledge' : `/knowledge/${guide._id}`}
                    className="group flex flex-col justify-between rounded-lg border border-[#e9e9ed] dark:border-white/10 bg-white dark:bg-[#1b1726] p-5 transition-colors hover:border-[#3f5ce8]/60"
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between text-[11px] font-semibold">
                        <span className="text-[#3f5ce8] dark:text-[#93c5fd]">
                          {guide.category || 'Guide'}
                        </span>
                        <span className="text-[#737b8d] dark:text-[#988eb0]">
                          {guide.readTime || '5 min read'}
                        </span>
                      </div>
                      <h3 className="text-sm font-bold text-[#17213f] dark:text-white group-hover:text-[#3f5ce8] dark:group-hover:text-[#93c5fd] transition-colors line-clamp-2">
                        {guide.title}
                      </h3>
                      <p className="text-xs leading-relaxed text-[#38425b] dark:text-[#cfc7df] line-clamp-3">
                        {guide.summary}
                      </p>
                    </div>
                    <div className="pt-4 text-[11px] font-semibold text-[#737b8d] dark:text-[#988eb0]">
                      By {guide.authorName || 'Orvexa Member'}
                    </div>
                  </Link>
                ))}
              </div>
            </div>

            {/* Topic Circles */}
            <div className="space-y-5">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs font-extrabold uppercase tracking-[1.1px] text-[#3f5ce8] dark:text-[#93c5fd]">
                    Groups to join
                  </p>
                  <h2 className="text-xl font-black text-[#17213f] dark:text-white sm:text-2xl">
                    Friendly Circles waiting for you
                  </h2>
                </div>
                <Link
                  to="/circles"
                  className="inline-flex items-center gap-1 text-xs font-bold text-[#3f5ce8] dark:text-[#93c5fd] hover:underline"
                >
                  <span>Browse all Circles</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                {circles.map((circle) => (
                  <Link
                    key={circle._id}
                    to={
                      circle._id.startsWith('preview-')
                        ? '/circles'
                        : `/circles/${encodeURIComponent(circle.slug || circle._id)}`
                    }
                    className="group rounded-lg border border-[#e9e9ed] dark:border-white/10 bg-white dark:bg-[#1b1726] p-5 space-y-2 transition-colors hover:border-[#3f5ce8]/60"
                  >
                    <div className="flex items-center justify-between text-[11px] font-semibold">
                      <span className="text-[#3f5ce8] dark:text-[#93c5fd]">
                        {circle.category || 'Community'}
                      </span>
                      <span className="text-[#737b8d] dark:text-[#988eb0]">
                        {circle.membersCount || 0} members
                      </span>
                    </div>
                    <h3 className="text-sm font-bold text-[#17213f] dark:text-white group-hover:text-[#3f5ce8] dark:group-hover:text-[#93c5fd] transition-colors">
                      {circle.name}
                    </h3>
                    <p className="text-xs leading-relaxed text-[#38425b] dark:text-[#cfc7df] line-clamp-2">
                      {circle.description}
                    </p>
                  </Link>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* Bottom CTA */}
        <section className="bg-white dark:bg-[#12101a] py-14 border-b border-[#e9e9ed] dark:border-white/10">
          <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-6 px-5 sm:flex-row sm:items-center">
            <div className="space-y-1.5">
              <h2 className="text-2xl font-black text-[#17213f] dark:text-white sm:text-3xl">
                Come see what people are talking about today.
              </h2>
              <p className="text-sm text-[#737b8d] dark:text-[#cfc7df]">
                Browse freely right away, or sign up in seconds to join the conversation.
              </p>
            </div>
            <div className="flex flex-wrap gap-3">
              <Link
                to="/app"
                className="inline-flex items-center gap-2 border border-[#e9e9ed] dark:border-white/15 bg-[#f7f7f8] dark:bg-[#1b1726] hover:bg-[#ececf0] dark:hover:bg-[#252033] px-5 py-3 text-sm font-bold text-[#17213f] dark:text-white transition-colors"
                style={{ borderRadius: '4px' }}
              >
                <span>Open Feed</span>
              </Link>
              <Link
                to="/signup"
                className="inline-flex items-center gap-2 bg-[#3f5ce8] hover:bg-[#324ecc] px-5 py-3 text-sm font-bold text-white transition-colors"
                style={{ borderRadius: '4px' }}
              >
                <span>Join Orvexa Free</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="bg-[#f7f7f8] dark:bg-[#0e0c14] text-[#737b8d] dark:text-[#988eb0]">
        <div className="mx-auto grid max-w-6xl grid-cols-1 gap-8 px-5 py-12 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-3">
            <Link to="/" className="inline-flex items-center gap-2">
              <img src="/orvexa-logo.png" alt="Orvexa" className="h-7 w-7 rounded-none object-contain" />
              <span className="text-xl font-black tracking-[-1.2px] text-[#17213f] dark:text-white">
                orvexa
              </span>
            </Link>
            <p className="text-xs leading-relaxed">
              A calmer place to share everyday thoughts, join topic Circles, and keep helpful guides.
            </p>
          </div>

          <div className="space-y-2 text-xs">
            <h3 className="font-bold uppercase tracking-wider text-[#17213f] dark:text-white">
              Explore
            </h3>
            <ul className="space-y-1.5">
              <li><Link to="/app" className="hover:text-[#3f5ce8] dark:hover:text-[#93c5fd]">Daily Feed</Link></li>
              <li><Link to="/knowledge" className="hover:text-[#3f5ce8] dark:hover:text-[#93c5fd]">Guides</Link></li>
              <li><Link to="/circles" className="hover:text-[#3f5ce8] dark:hover:text-[#93c5fd]">Circles</Link></li>
              <li><Link to="/people" className="hover:text-[#3f5ce8] dark:hover:text-[#93c5fd]">People</Link></li>
            </ul>
          </div>

          <div className="space-y-2 text-xs">
            <h3 className="font-bold uppercase tracking-wider text-[#17213f] dark:text-white">
              Your Space
            </h3>
            <ul className="space-y-1.5">
              <li><Link to="/library" className="hover:text-[#3f5ce8] dark:hover:text-[#93c5fd]">My Library</Link></li>
              <li><Link to="/messages" className="hover:text-[#3f5ce8] dark:hover:text-[#93c5fd] inline-flex items-center gap-1"><MessageSquare className="h-3 w-3" /> Messages</Link></li>
              <li><Link to="/knowledge/studio" className="hover:text-[#3f5ce8] dark:hover:text-[#93c5fd] inline-flex items-center gap-1"><BookOpen className="h-3 w-3" /> Write a Guide</Link></li>
            </ul>
          </div>

          <div className="space-y-2 text-xs">
            <h3 className="font-bold uppercase tracking-wider text-[#17213f] dark:text-white">
              Account
            </h3>
            <ul className="space-y-1.5">
              <li><Link to="/login" className="hover:text-[#3f5ce8] dark:hover:text-[#93c5fd]">Log In</Link></li>
              <li><Link to="/signup" className="hover:text-[#3f5ce8] dark:hover:text-[#93c5fd]">Create Account</Link></li>
              <li><Link to="/profile" className="hover:text-[#3f5ce8] dark:hover:text-[#93c5fd]">My Profile</Link></li>
            </ul>
          </div>
        </div>
        <div className="border-t border-[#e9e9ed] dark:border-white/10 py-4 text-center text-[11px]">
          © {new Date().getFullYear()} Orvexa
        </div>
      </footer>
    </div>
  );
}
