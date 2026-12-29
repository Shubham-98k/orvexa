# Orvexa staging media rollout

This release handles static JPEG, PNG and WebP images. The browser sends the original file to Express. Express checks and stores the bytes in private R2. PostgreSQL keeps a relative reference in the existing fields. The frontend resolves it against the API and sends a bearer token when signed in. Existing data URLs and external URLs continue to display. Apply the reviewed dbmate migration `20261229085417_media_usage_limits.sql` through the normal staging deployment before enabling R2. It creates the accounting, inventory and rate limit tables. The separate Base64 conversion remains opt-in.

## 1. Create the staging bucket

1. In [Cloudflare R2](https://developers.cloudflare.com/r2/buckets/create-buckets/), create **orvexa-media-staging** with the default jurisdiction. Leave the public development URL and custom domains disabled. Browser traffic goes through Express so no R2 CORS rule is needed.
2. In R2 Overview, [manage API tokens](https://developers.cloudflare.com/r2/api/tokens/) and create an R2 token with **Object Read & Write** scoped only to that bucket. Copy the **Access Key ID**, **Secret Access Key**, and Cloudflare **Account ID**. The account ID is the 32-character part before `.r2.cloudflarestorage.com`.
3. Keep these credentials in the staging Render service. Never place them in Vite, Workers build settings, Git, screenshots or chat.

## 2. Deploy the readers first

Open the branch against `staging` for review. Deploy the reviewed changes to the staging frontend and backend with the feature flags initially off. Verify existing images still display. Leave production untouched.

On [Render](https://render.com/docs/configure-environment-variables), open **orvexa-staging → Environment**. Verify the Git branch is staging and the database secrets belong to Neon staging. Leave NODE_ENV and the database URLs unchanged. Add these variables and deploy.

| Key | Value |
| --- | --- |
| APP_ENV | staging |
| MEDIA_STORAGE | r2 |
| R2_BUCKET | orvexa-media-staging |
| R2_ACCOUNT_ID | Cloudflare account ID |
| R2_ACCESS_KEY_ID | Bucket-scoped access key ID |
| R2_SECRET_ACCESS_KEY | Matching secret access key |

Set `MEDIA_BILLING_DAY` to the day of the month when the account's R2 usage renews. The app uses midnight UTC and defaults to day 1. Verify the date before enabling traffic. Changing it mid-period can reset counters early. Keep the bucket private and exclusive to this service.

Use the existing backend build and start commands. Include optional npm dependencies for the Linux Sharp binary. Check the service health and deployment logs.

In **Workers & Pages → orvexa-staging → Settings → Build**, add `VITE_R2_MEDIA=true` to build variables for staging and any staging preview builds you want to test. Keep `VITE_API_URL=https://orvexa-staging.onrender.com/api` as a separate build variable. Keep the root `frontend` and build command `npm run build:staging`. Trigger a fresh build. Keep previews pointed at staging.

### Spending safeguards

The app caps staging at **1,000,000,000 stored bytes**, **100,000 Class A requests** and **1,000,000 Class B requests**. These are intentionally smaller than the [Standard free allowance](https://developers.cloudflare.com/r2/pricing/). The proposed future production allocation is 7 GB, 700,000 writes/lists and 7 million reads. Production remains disabled. The app does not coordinate counters across separate databases.

- Check **Admin → Overview → Media storage & usage** as a platform admin. Refresh to see current usage and warnings at 75%. Pause uploads to preserve reads, or pause all media to block new storage requests, including scans. Already reserved operations can finish. Normal mode retains the counters. The Render storage setting still takes precedence.
- On startup and every 15 minutes, Express checks whether a daily scan is due. Each list page is a metered Class A request. Inventory scans briefly block uploads. A first scan is required and inventory older than 48 hours stops uploads. A full scan accounts for pre-existing objects and external deletions without deleting any objects.
- From the staging backend shell run `npm run media:usage` to inspect the ledger or `npm run media:usage -- --reconcile` to request a scan. If a scan fails, the previous storage total remains in force. Pending requests less than ten minutes old defer scans. Investigate repeated failures and check credentials and remaining Class A budget.
- Every stored image consumes a Class A reservation. Migration verification uses a separate Class B reservation, as does each image GET. Automatic SDK retries are disabled. Failures keep operation reservations. An uncertain write keeps its bytes until reconciliation. The migration stops on a quota or storage outage. Inspect skipped rows before rerunning.
- Review the [environment knobs and local tests](README.md#check-media-limits-locally). If starting partway through a billing period, subtract any earlier account usage from the available budget. External console operations, other buckets, direct credentials and mismatched billing periods are outside the application counters. A database restore can rewind counters. Pause traffic and recheck actual usage before resuming.
- These controls cannot guarantee a zero invoice. [Cloudflare spending controls](https://developers.cloudflare.com/billing/manage/spend-management/) do not include R2 in a Workers limit. Monitor actual usage separately and use Standard storage.

## 3. Verify with test accounts

- Upload a small JPEG and a large phone photo. Refresh the feed, open the post, edit it, save to the library and convert to a discussion. Verify the caption and secondary images display. Confirm the API payload uses /media/ references and the bucket contains objects.
- Save and publish drafts. Edit and restore a knowledge version containing an image. Check old Base64 and external images alongside new uploads.
- Test a private circle cover, avatar, circle-only post and group photo. Check a member, an outsider and a signed-out browser. Use the exact GET request to the backend with the outsider's session. Expect 404. After leaving the circle, retry the group attachment. A direct chat photo should only open for participants. Delete a message and retry the image request.
- Check the original URL of a public post without signing in. Test follower-only visibility before and after unfollowing.

## 4. Migrate staging data

Use the [Render shell](https://render.com/docs/ssh) on **orvexa-staging**, in the directory containing the backend package.json. The dry run scans and validates records without writing to PostgreSQL or R2.

```sh
npm run media:migrate
```

Review eligible counts and skipped IDs. Confirm a restorable Neon staging backup and arrange a quiet window before applying. Verify the service and database again. If the plan lacks shell access, use a temporary shell-enabled staging instance through the team's review process. Keep shared credentials out of local development.

```sh
npm run media:migrate -- --apply
npm run media:migrate
```

The apply command checks the staging service name, environment and bucket. It uploads and reads back every object before replacing its row. A concurrent change skips the row. Failed rows remain intact and the command exits nonzero. Resolve any skipped rows and rerun. Expect zero eligible rows and zero failures after completion. Repeat the checks above.

The script scans users, circles, posts, discussions, dashboard drafts, knowledge articles, drafts and versions, saved item snapshots, and message attachments. It handles standard Base64 image data URLs, including embedded Markdown and nested JSON. External URLs, plain text excerpts and unsupported files are outside the conversion. It reuses identical images within a row. Separate snapshots can have independent objects.

## Limits and rollback

- Maximum input is 8 MiB and 25 megapixels. Static photos up to 1600 px on the longest edge and 1,500,000 bytes without detected EXIF, XMP, IPTC or comments retain their encoded bytes after decoding checks. Others are auto-oriented, resized as needed and encoded once as WebP at quality 84. Oversize output is rejected. Chat sends one photo per message.
- Express serves each object after checking visibility. This uses Render bandwidth and database queries. Authors can preview their own uploads and drafts. Deleted chat attachments lose access. Abandoned uploads and superseded or failed writes can leave private unreferenced objects. No automatic purge is included. Avoid blanket bucket expiration because historical versions can still use objects.
- To pause uploads, rebuild staging with VITE_R2_MEDIA disabled first, then switch Render to `MEDIA_STORAGE=r2-readonly`. Keep the credentials, bucket and media-aware readers in place for existing references. The legacy frontend resumes Base64 writes. A complete reversal requires a reviewed restore from backup and reconciliation of later edits.
- Local verification uses `npm test` and `npm run test:media:db` from backend with the local Docker database. The latter uses temporary tables and an in-memory storage mock.
