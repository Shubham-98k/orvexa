import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight, ArrowUpRight, BookOpen, Check, ChevronRight,
  Heart, Menu, MessageCircle, MessagesSquare, Moon, Pause, Play, Sun, Users, X,
} from 'lucide-react';
import { apiGet } from '../api/client';
import { useAuth } from '../hooks/useAuth';
import { useDarkMode } from '../hooks/useDarkMode';
import { DOODLES } from '../components/DoodleLetters';
import MediaImage from '../components/common/MediaImage';
import Avatar from '../components/common/Avatar';
import {
  Basil, CircleWorld, GuideCover, Plane, Sticker, StudioFrame,
} from '../components/landing/LandingArt';
import './LandingPage.css';

const shortcuts = [
  ['feed', 'Daily feed', '/app'],
  ['talks', 'Discussions', '/app', 'Discussions'],
  ['guides', 'Guides', '/app', 'Knowledge'],
  ['circles', 'Circles', '/circles'],
  ['library', 'My library', '/library'],
  ['people', 'People', '/people'],
];

const starterGuides = [
  {
    title: 'Ask a question people can answer',
    summary: 'Give your post a little context. Say what you tried, what happened and where you got stuck.',
    to: '/app',
    action: 'Explore the feed',
  },
  {
    title: 'Start a conversation in a Circle',
    summary: 'Pick a topic you enjoy, check the group rules and reply to someone with a tip from your own experience.',
    to: '/circles',
    action: 'Find a Circle',
  },
  {
    title: 'Write a guide worth saving',
    summary: 'Start with the result, break the process into steps and include an example someone else can try.',
    to: '/knowledge/studio',
    action: 'Write a guide',
  },
];

function Brand({ onClick }) {
  return (
    <a className="lp-brand" href="#top" onClick={onClick} aria-label="Orvexa home">
      <img src="/orvexa-logo.png" alt="" width="37" height="37" />
      <span aria-hidden="true">
        {[...'orvexa'].map((letter, i) => {
          const Doodle = DOODLES[i];
          return <span key={letter} style={{ '--i': i }}>{letter}<Doodle /></span>;
        })}
      </span>
    </a>
  );
}

function Header({ user }) {
  const { darkMode, toggleDarkMode } = useDarkMode();
  const [menu, setMenu] = useState(false);
  const menuButton = useRef(null);

  function closeMenu() {
    if (menu) {
      setMenu(false);
      menuButton.current.focus();
    }
  }

  return (
    <header className="lp-header" onKeyDown={(event) => event.key === 'Escape' && closeMenu()}
      onBlur={(event) => {
        if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setMenu(false);
      }}>
      <div className="lp-wrap lp-nav">
        <Brand onClick={() => setMenu(false)} />
        <button type="button" className="lp-menu lp-round" aria-controls="landing-nav"
          aria-expanded={menu} aria-label={menu ? 'Close menu' : 'Open menu'}
          ref={menuButton} onClick={() => setMenu(!menu)}>
          {menu ? <X /> : <Menu />}
        </button>
        <div id="landing-nav" className={menu ? 'lp-links is-open' : 'lp-links'}>
          <nav aria-label="Main" onClick={() => setMenu(false)}>
            <Link to="/app">Explore feed</Link>
            <a href="#how-it-helps">How it works</a>
            <a href="#guides">Guides</a>
            <a href="#circles">Circles</a>
          </nav>
        </div>
        {menu && <button className="lp-dismiss" aria-label="Dismiss menu" tabIndex={-1} onClick={closeMenu} />}
        <div className="lp-actions">
          <button className="lp-round" onClick={toggleDarkMode}
            aria-label={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}>
            {darkMode ? <Sun size={20} /> : <Moon size={20} />}
          </button>
          {!user && <Link to="/login">Log in</Link>}
          <Link className="lp-button lp-small" to={user ? '/app' : '/signup'}>
            {user ? 'Open Orvexa' : 'Join free'} <ArrowRight size={16} />
          </Link>
        </div>
      </div>
    </header>
  );
}

const motionPreference = window.matchMedia('(prefers-reduced-motion: reduce)');

function subscribeMotion(listener) {
  motionPreference.addEventListener('change', listener);
  return () => motionPreference.removeEventListener('change', listener);
}

function useReducedMotion() {
  return useSyncExternalStore(subscribeMotion, () => motionPreference.matches);
}

function uniquePreviews(items) {
  const ids = new Set();
  const labels = new Set();
  return items.filter(item => {
    const label = (item.title || item.name || item.body || '').trim().toLowerCase().replace(/\s+/g, ' ');
    if (!label || ids.has(item.id) || labels.has(label)) return false;
    ids.add(item.id);
    labels.add(label);
    return true;
  });
}

function HeroPreviews({ feed, circles, guides, discussions, step }) {
  const posts = (feed || []).filter(item => item.type === 'post');
  const topics = uniquePreviews([
    ...(feed || []).filter(item => item.type === 'discussion'),
    ...(discussions || []),
  ]);
  // Alternate actual posts and discussions, including any extras from the longer list.
  const entries = uniquePreviews(Array.from({ length: Math.max(posts.length, topics.length) },
    (_, i) => [posts[i], topics[i]]).flat().filter(Boolean));
  const reads = uniquePreviews([
    ...(feed || []).filter(item => item.type === 'knowledge'),
    ...(guides || []),
  ]);
  const groups = uniquePreviews(circles || []);

  // Skip slots with no alternatives. Each change mounts only the incoming card.
  const decks = [entries, groups, reads];
  const rotating = decks.filter(deck => deck.length > 1);
  function current(deck) {
    if (deck.length < 2) return deck[0];
    const turns = Math.ceil((step - rotating.indexOf(deck)) / rotating.length);
    return deck[turns % deck.length];
  }
  const entry = current(entries);
  const guide = current(reads);
  const circle = current(groups);
  const isPost = entry?.type === 'post';

  if (feed && circles && guides && discussions && !entry && !guide && !circle) {
    return (
      <>
        <Link className="lp-preview lp-circle lp-fallback" to="/circles">
          <Sticker name="circles" />Circles
        </Link>
        <a className="lp-preview lp-read lp-fallback" href="#guides">
          <Sticker name="guides" />Guides
        </a>
        <Link className="lp-preview lp-question lp-fallback" to="/app">
          <Sticker name="feed" />Daily feed
        </Link>
      </>
    );
  }

  return (
    <>
      {circle && (
        <Link key={circle.id} to={`/circles/${encodeURIComponent(circle.slug || circle.id)}`} className="lp-preview lp-circle">
          {circle.avatar ? <MediaImage src={circle.avatar} alt="" /> : <Sticker name="circles" />}
          <div>
            <b>{circle.name}</b>
            <small>Circle · {circle.membersCount} {Number(circle.membersCount) === 1 ? 'member' : 'members'}</small>
          </div>
        </Link>
      )}
      {guide && (
        <Link key={guide.id} to={`/knowledge/${guide.id}`} className="lp-preview lp-read">
          {guide.coverImage ? <MediaImage src={guide.coverImage} alt="" /> : <Sticker name="guides" />}
          <div>
            <span className="lantern-type-badge lantern-type-badge--knowledge">Guide</span>
            <b className="lp-preview-title">{guide.title}</b>
            <small>{guide.readTime}</small>
          </div>
        </Link>
      )}
      {entry && (
        <Link key={entry.id} to={isPost ? `/app?postId=${entry.id}` : `/discussions/${entry.id}`} className="lp-preview lp-question">
          <div className="lp-person">
            <Avatar src={entry.authorAvatar} initials={entry.authorInitials}
              color={entry.authorColor} size="w-8 h-8 text-xs" />
            <div>
              <b>{entry.authorName}</b>
              <span className={`lantern-type-badge lantern-type-badge--${isPost ? 'post' : 'discussion'}`}>
                {isPost ? 'Post' : 'Discussion'}
              </span>
            </div>
          </div>
          <b className="lp-preview-title">{entry.title || entry.body}</b>
          <div className="lp-reactions">
            <Heart size={14} />{isPost ? entry.likeCount : entry.voteCount ?? entry.votes}
            <MessageCircle size={14} />{entry.commentsCount}
          </div>
        </Link>
      )}
    </>
  );
}

function HeroArt({ previews }) {
  const reduced = useReducedMotion();
  const [failed, setFailed] = useState(false);
  const [playing, setPlaying] = useState(false);
  const video = useRef(null);
  const still = reduced || failed;
  const poster = '/hero-community.png';

  const art = useRef(null);
  const [step, setStep] = useState(0);
  useEffect(() => {
    if (!playing || still || Object.values(previews).some(items => !items)) return;
    const timer = setInterval(() => {
      if (document.hidden || art.current?.querySelector('.lp-preview:is(:hover, :focus-within)')) return;
      setStep(current => current + 1);
    }, 2000);
    return () => clearInterval(timer);
  }, [playing, still, previews]);

  function toggleVideo() {
    if (video.current.paused) video.current.play().catch(() => setFailed(true));
    else video.current.pause();
  }

  return (
    <div ref={art} className="lp-art" data-playing={playing && !still}>
      <div className="lp-studio">
        {still ? (
          <img className="lp-scene" src={poster} alt="" />
        ) : (
          <video ref={video} className="lp-scene" aria-hidden="true" autoPlay muted loop playsInline
            poster={poster} src="/hero-community.mp4" onError={() => setFailed(true)}
            onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} />
        )}
        <StudioFrame />
      </div>
      <Plane className="lp-plane" />
      <Sticker name="heart" className="lp-heart" />
      <Sticker name="star" className="lp-star" />
      <HeroPreviews {...previews} step={step} />
      {!still && (
        <button className="lp-round lp-pause" onClick={toggleVideo}
          aria-label={playing ? 'Pause illustration' : 'Play illustration'}>
          {playing ? <Pause size={15} fill="currentColor" /> : <Play size={15} fill="currentColor" />}
        </button>
      )}
    </div>
  );
}

function Hero(previews) {
  return (
    <section className="lp-hero">
      <div className="lp-wrap lp-intro">
        <div>
          <h1>What’s on<br />your mind?</h1>
          <p className="lp-deck">
            Make a post, ask a question, or message a friend. When a discussion turns into a guide worth keeping, save it to your library.
          </p>
          <div className="lp-actions">
            <Link className="lp-button" to="/app">Browse the feed <ArrowRight size={18} /></Link>
            <Link className="lp-more" to="/people">Find people <ChevronRight size={17} /></Link>
          </div>
        </div>
        <HeroArt previews={previews} />
      </div>
      <nav id="features" aria-label="Explore Orvexa" className="lp-wrap lp-shortcuts">
        {shortcuts.map(([name, label, to, feedScope]) => (
          <Link key={name} to={to} state={{ feedScope }}><Sticker name={name} />{label}</Link>
        ))}
      </nav>
    </section>
  );
}

const steps = [
  {
    title: 'Ask your Circle',
    body: 'Share a photo or a question with a group that knows the topic. People can reply right under your post.',
    label: 'Post in Urban Gardening',
    example: 'My basil looks happy in the morning and droops by lunch. What am I missing?',
  },
  {
    title: 'Compare notes',
    body: 'Turn a post into a discussion. Ask follow-up questions and see which answers other members found helpful.',
    label: 'Discussion in Urban Gardening',
    example: '“How fast does the soil dry out?”',
    reply: '“Mine did that too! A bigger pot helped it hold moisture through the afternoon.”',
  },
  {
    title: 'Keep the good advice',
    body: 'Collect the tips that worked in a guide for the next person. Bookmark it in your library so you can find it again.',
    label: 'Guide in Urban Gardening',
    example: 'How I rescued my windowsill basil',
    tips: ['Check the soil before watering', 'Give crowded roots a bigger pot', 'Make sure extra water can drain'],
  },
];

function Walkthrough() {
  const [step, setStep] = useState(0);
  const active = steps[step];
  return (
    <section id="how-it-helps" className="lp-band">
      <div className="lp-wrap lp-section lp-split">
        <div>
          <p className="lp-kicker">How it works</p>
          <h2>See how a question grows</h2>
          <div className="lp-steps">
            {steps.map((item, index) => (
              <button key={item.title} aria-pressed={step === index} aria-controls="lp-example"
                onClick={() => setStep(index)}>
                <span>{index + 1}</span>
                <strong>{item.title}</strong>
                <ChevronRight size={19} />
                {step === index && <small>{item.body}</small>}
              </button>
            ))}
          </div>
        </div>
        <div className="lp-demo" id="lp-example" aria-live="polite">
          <article key={active.title}>
            <div className="lp-example-label">
              <Sticker name={['feed', 'talks', 'guides'][step]} />
              <span><small>Example</small>{active.label}</span>
            </div>
            <h3>{active.example}</h3>
            {active.reply && <p>{active.reply}</p>}
            {active.tips?.map(tip => <p key={tip}><Check size={15} />{tip}</p>)}
          </article>
          <Basil grown={step === 2} />
        </div>
      </div>
    </section>
  );
}

function Guides({ guides }) {
  const starters = guides?.length === 0;
  return (
    <section id="guides" className="lp-wrap lp-section">
      <div className="lp-section-heading">
        <div>
          <h2><BookOpen />{starters ? 'Quick start guides' : 'Community guides'}</h2>
          <p>{starters ? 'Three ways to get started on Orvexa.' : 'Practical advice from people who’ve tried it.'}</p>
        </div>
        <Link to="/app" state={{ feedScope: 'Knowledge' }} className="lp-more">
          Browse guides <ArrowRight size={17} />
        </Link>
      </div>
      <div className="lp-guides" aria-busy={!guides}>
        {!guides && starterGuides.map((guide, i) => (
          <div className="lp-guide lp-placeholder" key={guide.to} aria-hidden="true">
            <GuideCover index={i} />
          </div>
        ))}
        {(starters ? starterGuides : guides)?.map((guide, i) => (
          <Link className={starters ? 'lp-guide lp-starter' : 'lp-guide'} key={guide.id || guide.to} to={starters ? guide.to : `/knowledge/${guide.id}`}>
            <GuideCover index={i} />
            <div>
              {!starters && <div className="lp-meta"><span>{guide.category || 'Guide'}</span>{guide.readTime}</div>}
              <h3>{guide.title}</h3>
              <p>{guide.summary || guide.excerpt}</p>
              <div className="lp-byline">
                {starters ? guide.action : `By ${guide.authorName || 'Orvexa member'}`}
                <ArrowUpRight size={18} />
              </div>
            </div>
          </Link>
        ))}
      </div>
    </section>
  );
}

function Discussions({ discussions }) {
  if (!discussions?.length) return null;
  return (
    <section id="discussions" className="lp-wrap lp-section">
      <div className="lp-section-heading">
        <h2><MessagesSquare />Questions from the community</h2>
        <Link className="lp-more" to="/app" state={{ feedScope: 'Discussions' }}>
          All discussions <ArrowRight size={17} />
        </Link>
      </div>
      <div className="lp-threads">
        {discussions.map(item => (
          <Link key={item.id} to={`/discussions/${item.id}`}>
            <Avatar initials={item.authorInitials} color={item.authorColor} src={item.authorAvatar}
              size="w-10 h-10 text-sm" />
            <div>
              <h3>{item.title}</h3>
              <p>{[item.authorName, item.circleName || item.category].filter(Boolean).join(' · ')}</p>
            </div>
            <span><MessageCircle size={16} />{item.commentsCount} {item.commentsCount === 1 ? 'reply' : 'replies'}</span>
            <ArrowUpRight size={18} />
          </Link>
        ))}
      </div>
    </section>
  );
}

function Circles({ circles }) {
  return (
    <section id="circles" className="lp-wrap lp-section lp-split">
      <div>
        <h2><Users />Find your Circle</h2>
        <p>Join a group around an interest you love. Each Circle has its own posts, discussions and group chat.</p>
        <div className="lp-list">
          {circles?.map((circle, index) => (
            <Link key={circle.id} to={`/circles/${encodeURIComponent(circle.slug || circle.id)}`}>
              <Sticker name={['people', 'talks', 'circles'][index]} />
              <div>
                <h3>{circle.name}</h3>
                <span>{circle.category || 'Community'} · {circle.membersCount} {Number(circle.membersCount) === 1 ? 'member' : 'members'}</span>
                <p>{circle.description}</p>
              </div>
              <ArrowUpRight size={19} />
            </Link>
          ))}
        </div>
        <Link to="/circles" className="lp-more">Explore all Circles <ArrowRight size={17} /></Link>
      </div>
      <CircleWorld />
    </section>
  );
}

function Footer({ user }) {
  return (
    <footer>
      <div className="lp-wrap lp-footer">
        <div><Brand /><p>A place to share what you know and ask what you don’t.</p></div>
        <div>
          <h3>Explore</h3>
          <Link to="/app">Daily feed</Link>
          <Link to="/app" state={{ feedScope: 'Knowledge' }}>Guides</Link>
          <Link to="/circles">Circles</Link>
          <Link to="/people">People</Link>
        </div>
        <div>
          <h3>Your space</h3>
          <Link to="/library">My library</Link>
          <Link to="/messages">Messages</Link>
          <Link to="/knowledge/studio">Write a guide</Link>
        </div>
        <div>
          <h3>Account</h3>
          {user ? <Link to="/profile">My profile</Link> :
            <><Link to="/login">Log in</Link><Link to="/signup">Create account</Link></>}
          <a href="#top">Back to top ↑</a>
        </div>
      </div>
      <div className="lp-wrap lp-legal">© {new Date().getFullYear()} Orvexa</div>
    </footer>
  );
}

function useCommunityPreview(endpoint, field, limit = 3) {
  const [items, setItems] = useState(null);
  useEffect(() => {
    let active = true;
    apiGet(endpoint).then(data => {
      const results = data[field] ?? (field === 'circles' ? data.discoverCircles : []);
      if (active) setItems(Array.isArray(results) ? results.slice(0, limit) : []);
    }).catch(() => {
      // Preview access can expire while the public landing page remains available.
      if (active) setItems([]);
    });
    return () => { active = false; };
  }, [endpoint, field, limit]);
  return items;
}

export default function LandingPage() {
  const { user } = useAuth();
  const feed = useCommunityPreview('/feed?filter=for-you&page=1&limit=30', 'items', 30);
  const guides = useCommunityPreview('/knowledge?limit=3', 'articles');
  const circles = useCommunityPreview('/circles', 'circles', 12);
  const discussions = useCommunityPreview('/discussions?limit=3&sort=latest', 'discussions');

  return (
    <div className="landing" id="top">
      <Header user={user} />
      <main>
        <Hero feed={feed} guides={guides} discussions={discussions} circles={circles} />
        <Guides guides={guides} />
        <Discussions discussions={discussions} />
        <Walkthrough />
        <Circles circles={circles?.slice(0, 3)} />
        <section className="lp-wrap lp-join">
          <Sticker name="talks" />
          <div>
            <h2>Join the conversation</h2>
            <p>{user ? 'Share an idea or pick up a conversation.' : 'Join for free to post, reply and save your favorite finds.'}</p>
          </div>
          <Link className="lp-button" to={user ? '/app' : '/signup'}>
            {user ? 'Open Orvexa' : 'Join Orvexa free'} <ArrowRight size={18} />
          </Link>
          <Plane />
        </section>
      </main>
      <Footer user={user} />
    </div>
  );
}
