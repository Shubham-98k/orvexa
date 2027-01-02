import { createHash, randomUUID } from 'node:crypto';
import { query, withTransaction } from '../db/client.js';

export const mediaError = (status, message) => Object.assign(new Error(message), { status, media: true });
const day = 86_400_000;
const unavailable = () => mediaError(503, 'Media usage tracking unavailable. Please try later.');

function setting(key, fallback, max = fallback, min = 0) {
  const value = Number(process.env[key] ?? fallback);
  if (!Number.isSafeInteger(value) || value < min || value > max) throw unavailable();
  return value;
}

function limits() {
  return {
    storage: setting('MEDIA_MAX_BYTES', 1_000_000_000),
    writes: setting('MEDIA_MAX_CLASS_A', 100_000),
    reads: setting('MEDIA_MAX_CLASS_B', 1_000_000),
  };
}

// Clamp the billing day to the last day of shorter months.
export function billingPeriod(now, start = setting('MEDIA_BILLING_DAY', 1, 31, 1)) {
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth();
  const boundary = m => new Date(Date.UTC(year, m,
    Math.min(start, new Date(Date.UTC(year, m + 1, 0)).getUTCDate())));
  const offset = now < boundary(month) ? -1 : 0;
  return [boundary(month + offset), boundary(month + offset + 1)].map(d => d.toISOString().slice(0, 10));
}

// Serialize decisions across Express replicas and CLI jobs. Never hold the
// PostgreSQL lock during S3 I/O. Refuse requests if accounting cannot commit.
async function locked(bucket, fn) {
  try {
    return await withTransaction(async client => {
      const { rows: [row] } = await client.query(
        'SELECT *, period_start::text AS period FROM media_usage WHERE bucket=$1 FOR UPDATE', [bucket]);
      if (!row) throw unavailable();
      const { rows: [{ now }] } = await client.query('SELECT clock_timestamp() AS now');
      const [period, next] = billingPeriod(now);
      if (!row.period || row.period < period) {
        await client.query('UPDATE media_usage SET period_start=$2,class_a=0,class_b=0 WHERE bucket=$1', [bucket, period]);
        row.class_a = row.class_b = 0;
      }
      return fn(client, row, now, { period, next });
    });
  } catch (err) {
    if (err.media) throw err;
    console.error('[media] accounting error', err.code ?? err.name);
    throw unavailable();
  }
}

export function usage(bucket, mode) {
  return locked(bucket, async (db, row, now, dates) => {
    if (mode !== undefined) {
      if (!['normal','read-only','paused'].includes(mode)) throw mediaError(400, 'Invalid media mode.');
      await db.query('UPDATE media_usage SET mode=$2 WHERE bucket=$1', [bucket, mode]);
      row.mode = mode;
    }
    const used = { storage: Number(row.storage_bytes), writes: Number(row.class_a), reads: Number(row.class_b) };
    const caps = limits();
    const warnings = Object.keys(used).filter(k => used[k] >= caps[k] * 0.75);
    return { bucket, mode: row.mode, ...dates, used, limits: caps, warnings,
      reconciledAt: row.reconciled_at, scanning: row.scan_until > now };
  });
}

async function throttle(db, bucket, actor, write, now) {
  if (!actor) return; // Internal verification and inventory still use global budgets.
  const limit = write ? setting('MEDIA_UPLOADS_PER_MINUTE', 20)
    : actor.user ? setting('MEDIA_READS_PER_MINUTE', 120) : setting('MEDIA_GUEST_READS_PER_MINUTE', 60);
  const identity = createHash('sha256').update([write, actor.user || '', actor.user ? '' : actor.ip].join('|')).digest('hex');
  const { rows } = await db.query(
    `INSERT INTO media_rate_limits AS r (bucket,identity_hash,started_at,hits) VALUES ($1,$2,$3,1)
     ON CONFLICT (bucket,identity_hash) DO UPDATE SET
       started_at = CASE WHEN r.started_at <= $3::timestamptz - interval '1 minute' THEN $3 ELSE r.started_at END,
       hits = CASE WHEN r.started_at <= $3::timestamptz - interval '1 minute' THEN 1 ELSE r.hits+1 END
     RETURNING hits`, [bucket, identity, now]);
  if (rows[0].hits > limit) throw mediaError(429, 'Media rate limit reached. Try again in a minute.');
}

export function reserve(bucket, operation, { key, bytes = 0, actor, scan, verify } = {}) {
  return locked(bucket, async (db, row, now) => {
    const caps = limits();
    const write = operation === 'put';
    const read = operation === 'get';
    if (row.mode === 'paused' || (write && row.mode === 'read-only')) throw mediaError(503, 'Media access paused by admin.');
    if (operation === 'list' && (row.scan_id !== scan || row.scan_until <= now)) throw unavailable();
    if (write) {
      if (!row.reconciled_at || row.scan_until > now || now - row.reconciled_at > 2 * day)
        throw mediaError(503, 'Media inventory pending. Retry after reconciliation.');
      if (Number(row.storage_bytes) + bytes > caps.storage) throw mediaError(507, 'Media storage limit reached.');
    }
    // Skip a migration PUT if we already know its verification GET cannot run.
    if (((read || verify) && Number(row.class_b) >= caps.reads) || (!read && Number(row.class_a) >= caps.writes))
      throw mediaError(429, 'Media operation budget exhausted for this billing period.');
    await throttle(db, bucket, actor, write, now);
    if (write) {
      await db.query(`INSERT INTO media_objects(bucket,object_key,size_bytes,uploaded_by,status)
        VALUES ($1,$2,$3,$4,'pending')`, [bucket, key, bytes, actor?.user ?? null]);
    }
    await db.query(`UPDATE media_usage SET storage_bytes=storage_bytes+$2,
      class_a=class_a+$3, class_b=class_b+$4 WHERE bucket=$1`, [bucket, bytes, read ? 0 : 1, read ? 1 : 0]);
  });
}

export async function stored(bucket, key) {
  const result = await query("UPDATE media_objects SET status='stored' WHERE bucket=$1 AND object_key=$2 AND status='pending'", [bucket, key]);
  if (!result.rowCount) throw unavailable();
}

// A renewable lease excludes uploads during pagination. Failed scans never
// lower the byte counter. Recently uncertain PUTs get time to settle first.
export async function inventory(bucket, listPage, force = false) {
  const scan = randomUUID();
  const acquired = await locked(bucket, async (db, row, now) => {
    if (row.mode === 'paused' || row.scan_until > now ||
        (!force && row.reconciled_at && now - row.reconciled_at < day)) return false;
    const pending = await db.query(`SELECT 1 FROM media_objects WHERE bucket=$1 AND status='pending'
      AND created_at > now() - interval '10 minutes' LIMIT 1`, [bucket]);
    if (pending.rowCount) return false;
    await db.query("UPDATE media_usage SET scan_id=$2,scan_until=now()+interval '5 minutes' WHERE bucket=$1", [bucket, scan]);
    return true;
  });
  if (!acquired) return false;
  try {
    let token;
    do {
      await reserve(bucket, 'list', { scan });
      const page = await listPage(token);
      token = page.NextContinuationToken;
      if (page.IsTruncated && !token) throw unavailable();
      const entries = (page.Contents ?? []).map(o => ({ key: o.Key, size: o.Size }));
      await locked(bucket, async (db, row, now) => {
        if (row.scan_id !== scan || row.scan_until <= now || row.mode === 'paused') throw unavailable();
        await db.query(`INSERT INTO media_objects(bucket,object_key,size_bytes,status,seen_scan)
          SELECT $1,key,size,'stored',$2 FROM jsonb_to_recordset($3::jsonb) AS t(key text,size bigint)
          ON CONFLICT (bucket,object_key) DO UPDATE SET size_bytes=excluded.size_bytes,status='stored',seen_scan=$2`,
        [bucket, scan, JSON.stringify(entries)]);
        await db.query("UPDATE media_usage SET scan_until=now()+interval '5 minutes' WHERE bucket=$1", [bucket]);
        if (token) return;
        await db.query("UPDATE media_objects SET status='deleted' WHERE bucket=$1 AND seen_scan IS DISTINCT FROM $2 AND status <> 'deleted'", [bucket, scan]);
        await db.query(`UPDATE media_usage SET storage_bytes=(SELECT coalesce(sum(size_bytes),0) FROM media_objects
          WHERE bucket=$1 AND seen_scan=$2),reconciled_at=now(),scan_until=NULL,scan_id=NULL WHERE bucket=$1`, [bucket, scan]);
        await db.query("DELETE FROM media_rate_limits WHERE bucket=$1 AND started_at < now()-interval '1 minute'", [bucket]);
      });
    } while (token);
    return true;
  } finally {
    await query('UPDATE media_usage SET scan_until=NULL,scan_id=NULL WHERE bucket=$1 AND scan_id=$2', [bucket, scan]);
  }
}
