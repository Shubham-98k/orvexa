# Orvexa

## What is Orvexa?

Most platforms suffer from one of two problems:
1. **Chat apps & social media (Twitter/Reddit):** Great conversations happen every day, but after 48 hours, they vanish down the feed and are lost forever.
2. **Wikis & docs (Notion/Wikipedia):** Well-organized and permanent, but boring and disconnected from where people actually talk.

Orvexa combines both into one smooth journey:

**Post** (Quick thought) ➔ **Discussion** (Community debate) ➔ **Knowledge** (Permanent guide)

Everything in Orvexa is connected. When you read a Knowledge article, you can click back and see the exact discussion and original post that sparked it.

---

## The Walkthrough

> "Orvexa is a social publishing platform designed around an organic content progression:
> 1. It starts with a **Post** — a casual thought or question.
> 2. When it sparks energy, the author graduates it into a **Discussion** — a dedicated space with nested threads for deep community debate.
> 3. Finally, when the community reaches great conclusions, anyone can click **Create Knowledge** to synthesize the conversation into a permanent, structured Knowledge Article. Best of all, every article keeps a live link back to the discussion and credits the people who contributed the ideas."

---

## Feature Breakdown

### 1. Discover Feed

**What it is:**  
The main homepage where users explore everything happening in the community.

**Nested Features & How They Work:**
* **Smart Interleaved Feed:** Instead of showing 10 posts in a row, the feed intelligently mixes Posts, Discussions, and Knowledge articles so the user always discovers fresh types of content.
* **Trending Cards Carousel:** Big, beautiful colored cards at the top highlighting the hottest discussions with real avatar stacks, total replies, and direct one-click navigation.
* **3 Feed Modes:**
  * **For You:** Algorithmic balance of recent activity and popular content.
  * **Trending:** Uses time-decay math (recent momentum matters more than old high view counts).
  * **Following:** Clean stream of content only from people you follow.
* **Content Type Filter Pills:** One-click filtering between All, Posts, Discussions, and Knowledge.
* **Live Search Bar:** Instant client-side search across titles, author names, tags, and body text without annoying page reloads.
* **True Dark Mode:** System-wide dark mode with dark navy/slate themes that remember your preference across the whole platform.

---

### 2. Posts

**What it is:**  
A quick, casual way to share thoughts, questions, or pictures without needing to write a full article.

**Nested Features & How They Work:**
* **Rich Block Creator Modal:**
  * Write headings, paragraphs, and quotes.
  * Attach images either by uploading your own file, entering an image URL, or choosing from curated presets.
  * Add tags (like `#Design`, `#Engineering`, `#RemoteWork`) and categories.
* **Social Interactions:**
  * **Like:** One-click heart reaction with live counters.
  * **Bookmark/Save:** Save posts to your personal Library for later.
* **Nested Comments (Reddit/YouTube Style):**
  * Clean indentation lines show who is talking to whom.
  * An **OP (Original Poster)** badge highlights when the post author replies.
  * Collapse threads with a single click to hide long arguments and skip to the next comment.
* **Author Control (Edit & Delete):**
  * Only the person who wrote the post (or staff) can edit the text or delete it.
  * Other users never see edit or delete buttons on posts they don't own.

---

### 3. Post-to-Discussion Conversion (Graduation)

**What it is:**  
When a casual post sparks an intense, valuable conversation, the author can "graduate" the post into a full Discussion.

**Nested Features & How They Work:**
* **Preserves the Original Post:** The original post is never deleted. It stays exactly where it was with its original likes and timestamps intact.
* **Migrates All Existing Replies:** Every reply written on the post is automatically transferred into the new Discussion as an initial contribution, keeping original timestamps, authors, and nested reply hierarchy.
* **Lockdown & Single Active Room:**
  * Once converted, the post's comment box turns into a clear notice: *"Conversation moved to Discussion"* with a blue button: **[View Discussion]**.
  * This prevents confusing split conversations where half the people comment on the post and half on the discussion.
* **Safe from Duplication (Idempotent):** Clicking convert twice or retrying will never create duplicate discussions or duplicate comments.
* **Author-Only Permission:** Only the original post author (or an admin) can initiate the conversion.

---

### 4. Discussions

**What it is:**  
A dedicated room built for deep conversations, problem-solving, and brainstorming around a specific challenge.

**Nested Features & How They Work:**
* **Dedicated Full-Page Reader (`/discussions/:id`):** Not a cramped modal popup. Discussions get their own clean reading room.
* **Origin Provenance Banner:** If the discussion was born from a post, a banner at the top announces: *"Originally catalyzed by [Author] in [Post Title]"* with a working link back to the post.
* **Community Upvoting:** Members upvote the discussion topic and individual contributions.
* **Category & Tagging Badges:** Filter by Culture, Tech, Design, Productivity, etc.
* **Inline Discussion Editor:** The discussion author can update the title, premise, tags, and category at any time.

---

### 5. Knowledge Base & The Knowledge Studio

**What it is:**  
The crown jewel of Orvexa. While discussions are great, nobody wants to read 200 comments to find the solution. The Knowledge Base turns that conversation into a structured, permanent article (like an official playbook or guide).

**Nested Features & How They Work:**
* **Create from Anywhere:**
  * **From a Post:** Turn any post directly into knowledge (even with zero replies!).
  * **From a Discussion:** Pull insights from a deep debate.
  * **Independent:** Write a brand new guide from scratch.
* **Smart Outline Builder (Free & Instant):**
  * Orvexa uses built-in smart analysis (TF-IDF keyword grouping) to automatically break the source text into suggested section titles and key takeaways.
  * **Zero Cost:** This runs completely locally on the server without charging for expensive AI tokens.
* **Section Block Editor:** Add headings, summaries, formatted text blocks, and bullet points.
* **Provenance & Source Citations:**
  * At the top of every article, a badge displays: *"Derived from community [Post/Discussion]"*.
  * You can click to see the exact contributors whose comments were synthesized to make the article.
* **Version History & Instant Rollback:**
  * Every time an article is updated, a version snapshot is saved.
  * If a mistake is made, authors can click **Rollback** to restore any previous version.
* **Reading Time Estimator:** Automatically calculates reading time (e.g., `"5 min read"`) based on total words.

---

### 6. Circles

**What it is:**  
The "subreddits" or "spaces" of Orvexa. Circles allow groups of people with shared interests to gather.

**Nested Features & How They Work:**
* **3 Privacy Levels:**
  * **Public:** Anyone can view, join, and post.
  * **Private:** Anyone can see the circle exists, but they must request to join or be invited to view content.
  * **Invite-Only:** Completely hidden unless invited.
* **Circle-Specific Feed:** Posts, discussions, and knowledge created inside a circle appear exclusively on that circle’s page.
* **Circle Management:**
  * The creator is assigned as Circle Admin.
  * Can customize circle avatar, banner cover image, description, and community rules.

---

### 7. User Profiles & Personal Library

**What it is:**  
A user's home base and identity on the platform.

**Nested Features & How They Work:**
* **Comprehensive Profile Page (`/profile/:username`):**
  * Profile photo, custom avatar color, initials, headline, and bio.
  * Followers and Following counters with one-click follow button.
* **3 Dedicated Content Tabs:**
  * **Posts Tab:** All micro-posts published by the user. Clicking opens the post modal.
  * **Discussions Tab:** All discussions started by the user. Clicking takes you straight to the discussion reader.
  * **Knowledge Tab:** All published articles authored by the user.
* **My Library (`/library`):**
  * A private collection of everything you have clicked "Save" or "Bookmark" on across the platform.

---

### 8. Real-time Notifications & Direct Messaging

**What it is:**  
Keeps users connected with one another and alerted to community activity.

**Nested Features & How They Work:**
* **Notifications Hub (`/notifications`):**
  * Alerts when someone replies to your post or discussion.
  * Alerts when someone likes your content or follows you.
  * **Moderation Notices:** If staff deletes a post or discussion, a notification arrives explaining the reason (e.g., *"Removed: Violating community standards"*).
* **Direct Messaging (`/messages`):**
  * Start private 1-on-1 conversations with any member.
  * Real-time chat powered by Socket.IO so messages arrive instantly without refreshing.

---

### 9. Platform Moderation & Admin Console

**What it is:**  
A secure back-office dashboard only accessible to users with the role of moderator or admin.

**Nested Features & How They Work:**
* **System Health & Counter Metrics:** Real-time counters showing total active users, posts, discussions, knowledge guides, circles, and pending reports.
* **User Content Inspection Tool:**
  * Staff can search any user and click **Inspect Content**.
  * A modal displays all posts, discussions, and articles published by that user.
  * **Direct View/Open Buttons:** Staff can click **View** or **Open** to inspect the full item before taking action.
* **Safe Content Removal with Notification Reason:**
  * When an admin deletes inappropriate content, a prompt asks for a reason.


---

## Architecture & Tech Stack

* **Pattern:** Traditional Monolithic MVC (PostgreSQL, Express, React, Node.js)
* **Frontend (`/frontend`):** React 19, Vite, Tailwind CSS v4, Framer Motion, Lucide icons
* **Backend (`/backend`):** Node.js, Express, PostgreSQL (`pg`), Socket.IO

---

## Getting Started

### Local development

Install Docker with Compose v2, Node.js 24 and npm. Only PostgreSQL and MinIO run continuously in Docker. Express and Vite run on your machine. No Cloudflare, AWS or Neon account is needed.

From the repository root, **on first setup** copy the environment templates if the files don't already exist and install both sets of dependencies.

```sh
cp -n backend/.env.example backend/.env
cp -n frontend/.env.example frontend/.env
npm ci --prefix backend
npm ci --prefix frontend
```

For an existing checkout, keep `DATABASE_URL` and `DIRECT_URL` pointed at the Docker database `orvexa_dev` on localhost:5432. Set `NODE_ENV=development`, `APP_ENV=development` and `MEDIA_STORAGE=minio` in `backend/.env`. Replace a previous `MEDIA_STORAGE=legacy` setting. The frontend uses `VITE_API_URL=http://localhost:5001/api`. No R2 keys or frontend media flags are needed locally.

**Start local services** from the repository root.

```sh
docker compose up -d
docker compose ps -a
```

The first run downloads dependencies and builds [MinIO from upstream source](https://github.com/minio/minio/releases/tag/RELEASE.2025-10-15T17-29-55Z) inside Docker. Allow several minutes. Subsequent runs reuse the image. Look for healthy `db` and `minio` services. The one-time `migrate` and `minio-init` jobs should exit with code 0. If either fails, check `docker compose logs migrate minio-init minio` and rerun `docker compose up -d` after resolving the issue.

**Start the app** in two separate terminals from the repository root.

```sh
npm run dev --prefix backend
```

```sh
npm run dev --prefix frontend
```

Open [Orvexa](http://localhost:5173) and check [Express health](http://localhost:5001/health). Upload an image to a post or chat and refresh to verify it loads. Express uses the same image checks, compression and access rules as staging. Local files go to the private `orvexa-media-local` bucket at `127.0.0.1:9000`. Use the [MinIO console](http://127.0.0.1:9001) with username `orvexa-dev` and password `orvexa-local-only` to inspect objects. These credentials are for loopback development only.

Stop Docker services with `docker compose down`. The `pgdata` and `miniodata` volumes persist. **Adding `-v` deletes both local database records and uploaded files.**

### Optional local community for development

A seed is a script that inserts fictional users and activity into **your own Docker database**. Use it to try a busy feed, trace a conversation into a guide, or test another role. You can skip it and use normal signup for a fresh account. Starting Express or running migrations never starts the seed.

#### Existing interns

Keep your existing checkout, Docker volumes, accounts, and `backend/.env`. After pulling the changes, run these commands from the repository root.

```sh
docker compose up -d
docker compose run --rm migrate up
docker compose run --rm migrate status
```

Wait for `Pending: 0` and restart Express if it was running. **No reset is needed.** Do not run `docker compose down -v`. The discussion migration removes the separate heart reactions on discussion replies. Upvotes and downvotes stay intact. Back up any historical hearts you need before migrating. Run the optional seed again after migrating to add the new threaded conversations to existing demo content. The counter migration recalculates follower, following and discussion totals from the relationships and replies already in PostgreSQL. Smaller totals are expected on an older installation with inflated counts.

Your previous logins and content stay in place. The old login-page password list and automatic startup seed are gone. You can remove `SEED_DEMO_DATA` and `DEMO_ACCOUNTS_ENABLED` from your local environment. Both old npm seed commands still work. Continue to **Preview and install** only if you want the additional community.

#### New interns

Follow **Local development** above to install dependencies, copy the two environment templates, and start Docker. Check `docker compose run --rm migrate status` from the repository root. When it shows zero pending migrations, create your own account. **The first signup on an empty database becomes a local admin.** Sign up before seeding if you want that role on your own account. If you seed first, you can still sign up as a regular member and use the demo admin below for staff testing. Each developer has their own copy of the data.

#### Preview and install

Check these settings in your ignored `backend/.env`. Keep the other settings from the template.

```dotenv
NODE_ENV=development
APP_ENV=development
DATABASE_URL=postgres://dev:dev@localhost:5432/orvexa_dev?sslmode=disable
DIRECT_URL=postgres://dev:dev@localhost:5432/orvexa_dev?sslmode=disable
```

From the repository root, preview the inserts in a transaction that rolls back. The preview creates no password file.

```sh
npm run seed:demo:dry-run --prefix backend
```

To keep the data, run the following command once.

```sh
npm run seed:demo --prefix backend
```

Inside `backend/`, the same commands are `npm run seed:demo:dry-run` and `npm run seed:demo`. Refresh the app after the command finishes. No new dependency or separate database service is required.

- The script checks both development flags, both local URLs and the PostgreSQL cluster identifier of the running Compose `db` service. Keep Docker running. If refused, compare the local environment with `backend/.env.example`, check for exported shell overrides, and run `docker compose ps`. Never point the script at Neon, staging or production.
- An unchanged rerun prints an empty set of additions. The script skips existing fixture identities and content. It does not reset passwords, replay follows on existing accounts, restore dismissed notifications, or replace edits. If setup fails, PostgreSQL rolls back the transaction. Resolve the error and rerun the same command.
- A fresh run adds 28 people, 10 circles, 60 published posts, 30 discussions, 20 guides and articles, and one removed post for appeal testing. Counts come from inserted relationships, votes, likes, replies and saves. Activity is dated relative to the first run. There is no background simulator.
- Photos are fixed [Unsplash](https://unsplash.com/) links. The browser needs internet access to display them. The seed writes no files to MinIO. Use an actual upload when testing storage.

#### Sign in and explore

Open [Log in](http://localhost:5173/login) on the local Vite dev server. Expand **Test accounts**, search by name, role or circle, and click a row to sign in. Log out to choose another account. Search for **Original** to find the seven earlier demo profiles. The local seed adds missing original profiles when their usernames and emails are free. Existing accounts keep their passwords and roles. If you changed a password, sign in manually. Restart Express after pulling this feature.

For manual sign-in, the command prints the exact usernames and roles. If a username or email was taken, use the suffixed username it printed. The new accounts share a random password stored only on your machine in the ignored file `backend/.env.seed.local`. Read it locally with `cat backend/.env.seed.local` from the repository root. Keep this file private and keep it with your checkout. If you supplied `DEMO_ACCOUNT_PASSWORD` in your environment before the first run, use that value instead. Changing the setting later never changes an existing password.

| Default username | Try this |
| --- | --- |
| `mira_sen` | Open Slow Frames, follow the contact sheet conversation into its guide, then check the Library, Studio drafts, messages and notifications. |
| `kabir_mehta` | Open the admin dashboard and inspect the reports, activity chart and moderation history. |
| `leela_rao` | Try the moderator view and find the invitation to Across the Clock. |
| `arun_nair` | Open the private Across the Clock circle and review a pending join request. |
| `dev_malhotra` | Inspect the removed workshop listing and its pending appeal. |

Use a second browser profile to chat between accounts. Your personal messages, bookmarks and drafts stay yours. The script only creates activity between its own demo profiles.

### Backend and media tests

From the repository root with Docker services running:

```sh
npm test --prefix backend
npm run test:media:db --prefix backend
npm run test:media:minio --prefix backend
```

The media tests use temporary tables and an isolated test bucket identifier in PostgreSQL for concurrent reservations. The MinIO suite writes real local objects and cleans up only its own test keys. It exercises storage and operation cutoffs, per-user and guest limits, admin controls, chat permissions, concurrent reservations, incomplete scans and migration reruns. The tests use their own limits, leaving your normal usage counters unchanged.

### Check media limits locally

Run `docker compose up -d` after pulling this change so dbmate creates the quota tables. Restart Express and allow the first inventory scan to finish. A PostgreSQL row lock coordinates requests from the API and migration scripts. No Redis server is required.

From the repository root, inspect the counters or request an immediate inventory scan.

```sh
npm run media:usage --prefix backend
npm run media:usage --prefix backend -- --reconcile
```

The second command lists the local bucket and counts each page as one Class A request. Ordinary uploads use the size of the final encoded image and never list the bucket. Express checks on startup and every 15 minutes whether the daily inventory is due. Uploads wait for a completed inventory and return 503 during scans or after 48 hours without a successful scan. A recently uncertain upload delays reconciliation up to ten minutes.

**Manual cutoff test** — Sign in as a platform admin, open **Admin → Overview → Media storage & usage** and refresh the panel. Warnings appear at 75% of each configured cap. Try **Pause uploads** and **Pause all media**, then return to **Normal**. These settings persist in PostgreSQL across restarts. They affect every user sharing that bucket.

To exercise a cutoff without filling the disk, set one variable at a time in `backend/.env`, restart Express and retry the action. Remove the override or restore the default after each check and restart again.

| Variable | Default | Test value | Expected result |
| --- | ---: | ---: | --- |
| MEDIA_MAX_BYTES | 1000000000 | 1 | A photo upload returns 507 |
| MEDIA_MAX_CLASS_A | 100000 | 0 | Uploads and inventory requests return 429 |
| MEDIA_MAX_CLASS_B | 1000000 | 0 | A fresh image read returns 429 and shows a placeholder |
| MEDIA_UPLOADS_PER_MINUTE | 20 | 1 | Second upload by one user within a minute returns 429 |
| MEDIA_READS_PER_MINUTE | 120 | 1 | Second authorized read by one user within a minute returns 429 |
| MEDIA_GUEST_READS_PER_MINUTE | 60 | 1 | Second anonymous read from one IP within a minute returns 429 |

Caps can be lowered only. Storage persists across billing periods. Class A and B counters roll over at midnight UTC on `MEDIA_BILLING_DAY` (default 1, range 1–31, clamped to the last day of shorter months). Existing usage counts toward any reduced cap. Re-enabling normal mode never clears usage. If you test low limits before the first inventory, restore the Class A budget and reconcile first.

### Optional local Base64 migration

Existing Base64 images remain readable. From `backend/`, run `npm run media:migrate` for a read-only preview. After backing up your local data, use `npm run media:migrate -- --apply` if you want to replace eligible images in your local database with MinIO references. Ordinary startup never runs this conversion. Shared staging has a [separate R2 rollout guide](R2_STAGING.md).
