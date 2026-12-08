-- migrate:up
CREATE TABLE migration_runs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    source_database VARCHAR(120) NOT NULL,
    mode VARCHAR(20) NOT NULL CHECK (mode IN ('dry_run', 'execute')),
    status VARCHAR(20) NOT NULL DEFAULT 'running'
        CHECK (status IN ('running', 'completed', 'failed')),
    error_message TEXT,
    started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    completed_at TIMESTAMPTZ
);

CREATE TABLE migration_id_map (
    source_model VARCHAR(100) NOT NULL,
    source_id VARCHAR(120) NOT NULL,
    target_id UUID NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (source_model, source_id),
    UNIQUE (source_model, target_id)
);

CREATE TABLE migration_checkpoints (
    run_id UUID NOT NULL REFERENCES migration_runs(id) ON DELETE CASCADE,
    source_model VARCHAR(100) NOT NULL,
    last_source_id VARCHAR(120),
    rows_processed BIGINT NOT NULL DEFAULT 0,
    source_count BIGINT,
    target_count BIGINT,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (run_id, source_model)
);

-- migrate:down
DROP TABLE migration_checkpoints;
DROP TABLE migration_id_map;
DROP TABLE migration_runs;
