import pg from 'pg';

const { Pool } = pg;
let pool;

export const getPool = () => {
  if (!process.env.DATABASE_URL) {
    throw new Error('DATABASE_URL must be set before using PostgreSQL.');
  }

  if (!pool) {
    pool = new Pool({ connectionString: process.env.DATABASE_URL });
    pool.on('error', (error) => {
      console.error('[Database] Unexpected PostgreSQL pool error:', error);
    });
  }

  return pool;
};

export const query = (text, params = []) => getPool().query(text, params);

export const withTransaction = async (callback) => {
  const client = await getPool().connect();

  try {
    await client.query('BEGIN');
    const result = await callback(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    try {
      await client.query('ROLLBACK');
    } catch (rollbackError) {
      throw new AggregateError(
        [error, rollbackError],
        'The database transaction failed and its rollback also failed.'
      );
    }
    throw error;
  } finally {
    client.release();
  }
};

export const closePool = async () => {
  if (!pool) return;
  const currentPool = pool;
  pool = undefined;
  await currentPool.end();
};
