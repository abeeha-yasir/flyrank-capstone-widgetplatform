const { Pool } = require('pg');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
});

pool.on('error', (err) => {
  // A dropped idle connection should never crash the whole process.
  console.error('[db] unexpected error on idle client', err);
});

async function query(text, params) {
  return pool.query(text, params);
}

module.exports = { pool, query };
