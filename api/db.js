const { neon } = require('@neondatabase/serverless');

let sql = null;

// Lazy init so a missing env var does not crash the function at import time.
function getSql() {
  if (!sql) {
    const url = process.env.DATABASE_URL;
    if (!url) {
      throw new Error('DATABASE_URL is not set');
    }
    sql = neon(url);
  }
  return sql;
}

/**
 * Run a parameterized query. Returns an array of row objects.
 * Usage: await query('SELECT * FROM users WHERE id = $1', [id])
 */
async function query(text, params = []) {
  try {
    return await getSql().query(text, params);
  } catch (err) {
    // Preserve Postgres error codes (e.g. 23505 unique, 23503 foreign key)
    console.error('[db] query failed:', err.code || '', err.message);
    throw err;
  }
}

/** Returns the first row or null. */
async function queryOne(text, params = []) {
  const rows = await query(text, params);
  return rows[0] || null;
}

module.exports = { query, queryOne };
