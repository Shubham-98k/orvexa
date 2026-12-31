import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { apiGet } from "../api/client";
import { useAuth } from "../hooks/useAuth";

// Search results page (/search?q=...&type=...&page=...).
// The URL holds the search state, so reload, shared links and Back restore it.

// `type` is the value sent to GET /search; `label` is what the user sees.
const TABS = [
  { type: "users", label: "People" },
  { type: "posts", label: "Posts" },
  { type: "discussions", label: "Discussions" },
  { type: "knowledge", label: "Knowledge" },
];
const LIMIT = 10;

// Expects the paged response { items, total, page, limit }.
// Anything else is treated as an error so the page shows Retry.
async function loadResults(query) {
  const data = await apiGet(`/search?${new URLSearchParams(query)}`);
  if (!Array.isArray(data?.items)) throw new Error("Unexpected search response");
  return data;
}

// Route that a result opens. Posts open on Discover with their comments expanded.
function getLink(type, item) {
  if (type === "users" && item.username) return `/profile/${encodeURIComponent(item.username)}`;
  if (type === "posts") return `/discover?postId=${encodeURIComponent(item.id)}`;
  if (type === "discussions") return `/discussions/${item.id}`;
  if (type === "knowledge") return `/knowledge/${item.id}`;
  return null;
}

// One result card, shared by all tabs. People and content use different fields.
function ResultCard({ type, item }) {
  const isPerson = type === "users";
  const name = isPerson ? item.displayName || item.username : item.authorName;
  const title = isPerson ? name : item.title || "Untitled";
  const text = isPerson ? item.headline || item.bio : item.summary || item.body;
  const link = getLink(type, item);

  const content = (
    <>
      {item.avatar ? (
        <img className="sr-avatar" src={item.avatar} alt="" />
      ) : (
        <span className="sr-avatar" aria-hidden="true">
          {item.initials || item.authorInitials || "?"}
        </span>
      )}
      <div className="sr-body">
        <h3>{title}</h3>
        {isPerson ? (
          <p className="sr-muted">@{item.username}</p>
        ) : (
          name && <p className="sr-muted">{name}{item.circleName && ` in ${item.circleName}`}</p>
        )}
        {typeof text === "string" && <p className="sr-text">{text}</p>}
        {item.tags?.length > 0 && (
          <div className="sr-tags">
            {item.tags.map((tag) => <span key={tag}>{tag}</span>)}
          </div>
        )}
      </div>
    </>
  );

  return link ? (
    <Link className="sr-card sr-link" to={link}>{content}</Link>
  ) : (
    <article className="sr-card">{content}</article>
  );
}

// Scoped by the "sr-" prefix. Colors come from the app theme, so dark mode works.
const css = `
.sr { max-width: 720px; margin: 0 auto; padding: 24px 16px; }
.sr h2 { margin: 0 0 4px; font-size: 24px; font-weight: 700; overflow-wrap: anywhere; }
.sr-muted { color: var(--muted); margin: 0; font-size: 13px; }
.sr-tabs { display: flex; gap: 8px; margin: 20px 0; overflow-x: auto; padding: 2px; }
.sr button { font: inherit; color: var(--ink); cursor: pointer; background: var(--surface);
  border: 1px solid var(--border); border-radius: 999px; padding: 8px 16px; }
.sr-tabs button[aria-selected="true"] { background: var(--accent-soft); color: var(--accent-ink);
  border-color: transparent; font-weight: 700; }
.sr-list { list-style: none; margin: 0; padding: 0; display: grid; gap: 12px; }
.sr-card { display: flex; gap: 14px; padding: 16px; background: var(--surface);
  border: 1px solid var(--border); border-radius: 14px; color: var(--ink); text-decoration: none; }
.sr-link:hover { border-color: var(--accent); }
.sr-avatar { width: 44px; height: 44px; flex: none; border-radius: 50%; object-fit: cover;
  display: grid; place-items: center; background: var(--accent-soft); color: var(--accent-ink); font-weight: 700; }
.sr-body { min-width: 0; overflow-wrap: anywhere; }
.sr-body h3 { margin: 0 0 2px; font-size: 16px; font-weight: 700; }
.sr-text { margin: 8px 0 0; font-size: 14px; display: -webkit-box; -webkit-line-clamp: 2;
  -webkit-box-orient: vertical; overflow: hidden; }
.sr-tags { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 10px; }
.sr-tags span { font-size: 12px; padding: 2px 10px; border: 1px solid var(--border); border-radius: 999px; }
.sr-state { padding: 40px 16px; text-align: center; border: 1px dashed var(--border); border-radius: 14px; }
.sr-pager { display: flex; justify-content: space-between; align-items: center; margin-top: 20px; }
.sr button:disabled { opacity: .4; cursor: default; }
.sr-form { display: none; gap: 8px; margin-bottom: 16px; }
.sr-form input { flex: 1; min-width: 0; font-size: 16px; padding: 8px 14px; color: var(--ink);
  background: var(--surface); border: 1px solid var(--border); border-radius: 999px; }
@media (max-width: 767px) { .sr-form { display: flex; } }
@media (max-width: 600px) {
  .sr { padding: 16px 0; }
  .sr h2 { font-size: 20px; }
  .sr-tabs { display: grid; grid-template-columns: repeat(4, auto); gap: 2px; padding: 4px;
    overflow: visible; background: var(--surface); border: 1px solid var(--border); border-radius: 12px; }
  .sr .sr-tabs button { border: 0; border-radius: 8px; padding: 8px 2px; font-size: 12px; }
  .sr .sr-tabs button[aria-selected="true"] { background: var(--accent-soft); color: var(--accent-ink); }
  .sr-card { gap: 10px; padding: 12px; }
  .sr-avatar { width: 36px; height: 36px; font-size: 13px; }
  .sr-state { padding: 28px 12px; }
}
`;

export default function SearchResultsPage() {
  // Read and validate the search state from the URL.
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const q = (params.get("q") || "").trim();
  const type = TABS.some((t) => t.type === params.get("type")) ? params.get("type") : "users";
  const page = Math.max(1, parseInt(params.get("page"), 10) || 1);

  // A result is shown only if its key matches the current user, query, tab and page.
  const key = `${user?.id ?? "guest"}|${q}|${type}|${page}`;
  const [result, setResult] = useState({ key: "" });
  const [attempt, setAttempt] = useState(0);

  // `attempt` changes on Retry to run the same search again.
  useEffect(() => {
    if (!q) return;
    let stale = false; // Ignore responses that arrive after the query has changed
    setResult({ key: "" });
    loadResults({ q, type, page, limit: LIMIT })
      .then((data) => !stale && setResult({ key, data }))
      .catch(() => !stale && setResult({ key, error: true }));
    return () => { stale = true; };
  }, [q, type, page, key, attempt]);

  // Still loading until the stored result matches the current key.
  const loading = result.key !== key;
  const data = loading ? null : result.data;
  const pages = data ? Math.max(1, Math.ceil(data.total / LIMIT)) : 1;
  // Any change goes back to page 1 unless a page is passed in.
  const go = (next) => setParams({ q, type, page: 1, ...next });

  return (
    <div className="sr">
      <style>{css}</style>
      {/* Small screens only: the topbar search is not visible there. */}
      <form
        key={q}
        className="sr-form"
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          const next = new FormData(e.currentTarget).get("q").trim();
          if (next) setParams({ q: next, type, page: 1 });
        }}
      >
        <input type="search" name="q" defaultValue={q} placeholder="Search Orvexa" aria-label="Search Orvexa" />
        <button type="submit">Search</button>
      </form>
      <h2>{q ? `Results for “${q}”` : "Search"}</h2>
      {data && <p className="sr-muted">{data.total} found</p>}

      <div className="sr-tabs" role="tablist">
        {TABS.map((t) => (
          <button key={t.type} role="tab" aria-selected={t.type === type} onClick={() => go({ type: t.type })}>
            {t.label}
          </button>
        ))}
      </div>

      <div aria-live="polite">
        {!q ? (
          <p className="sr-state">Type something in the search box to begin.</p>
        ) : loading ? (
          <p className="sr-state">Searching…</p>
        ) : result.error ? (
          <div className="sr-state">
            <p>Search didn’t load. Check your connection and try again.</p>
            <button onClick={() => setAttempt((n) => n + 1)}>Retry</button>
          </div>
        ) : data.items.length === 0 ? (
          <p className="sr-state">No matches here. Try another word or tab.</p>
        ) : (
          <ul className="sr-list">
            {data.items.map((item) => (
              <li key={item.id}>
                <ResultCard type={type} item={item} />
              </li>
            ))}
          </ul>
        )}
      </div>

      {data && data.total > 0 && (
        <div className="sr-pager">
          <button disabled={page <= 1} onClick={() => go({ type, page: page - 1 })}>Previous</button>
          <span className="sr-muted">Page {page} of {pages}</span>
          <button disabled={page >= pages} onClick={() => go({ type, page: page + 1 })}>Next</button>
        </div>
      )}
    </div>
  );
}