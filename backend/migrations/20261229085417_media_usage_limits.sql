-- migrate:up
CREATE TABLE media_usage (
  bucket text PRIMARY KEY,
  storage_bytes bigint NOT NULL DEFAULT 0 CHECK (storage_bytes >= 0),
  period_start date,
  class_a bigint NOT NULL DEFAULT 0 CHECK (class_a >= 0),
  class_b bigint NOT NULL DEFAULT 0 CHECK (class_b >= 0),
  mode text NOT NULL DEFAULT 'normal' CHECK (mode IN ('normal','read-only','paused')),
  reconciled_at timestamptz,
  scan_id uuid,
  scan_until timestamptz
);
INSERT INTO media_usage (bucket) VALUES ('orvexa-media-local'), ('orvexa-media-staging');

CREATE TABLE media_objects (
  bucket text NOT NULL REFERENCES media_usage(bucket),
  object_key text NOT NULL,
  size_bytes bigint NOT NULL CHECK (size_bytes >= 0),
  uploaded_by uuid,
  status text NOT NULL CHECK (status IN ('pending','stored','deleted')),
  created_at timestamptz NOT NULL DEFAULT now(),
  seen_scan uuid,
  PRIMARY KEY (bucket, object_key)
);
CREATE INDEX media_pending ON media_objects(bucket, created_at) WHERE status = 'pending';

CREATE TABLE media_rate_limits (
  bucket text NOT NULL REFERENCES media_usage(bucket),
  identity_hash text NOT NULL,
  started_at timestamptz NOT NULL,
  hits integer NOT NULL,
  PRIMARY KEY (bucket, identity_hash)
);

-- migrate:down
DROP TABLE media_rate_limits;
DROP TABLE media_objects;
DROP TABLE media_usage;
