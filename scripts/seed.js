// Creates two demo tenants and one widget each, so tenant isolation
// (Probe / Requirement: "tenant A cannot read tenant B's data") is easy to
// demonstrate immediately after `docker compose up` + `npm run migrate`.
require('dotenv').config();
const bcrypt = require('bcryptjs');
const { v4: uuidv4 } = require('uuid');
const { pool } = require('../src/db');

async function main() {
  const client = await pool.connect();
  try {
    const passwordHash = await bcrypt.hash('demo-password-123', 10);

    const tenantA = await client.query(
      `INSERT INTO tenants (id, email, password_hash)
       VALUES ($1, $2, $3)
       ON CONFLICT (email) DO UPDATE SET email = EXCLUDED.email
       RETURNING id, email`,
      [uuidv4(), 'tenant-a@example.com', passwordHash]
    );
    const tenantB = await client.query(
      `INSERT INTO tenants (id, email, password_hash)
       VALUES ($1, $2, $3)
       ON CONFLICT (email) DO UPDATE SET email = EXCLUDED.email
       RETURNING id, email`,
      [uuidv4(), 'tenant-b@example.com', passwordHash]
    );

    const widgetA = await client.query(
      `INSERT INTO widgets (id, tenant_id, type, title, description, fields, button_text)
       VALUES ($1, $2, 'signup_form', 'Newsletter Signup', 'Get our weekly digest',
               $3::jsonb, 'Subscribe')
       RETURNING id`,
      [
        uuidv4(),
        tenantA.rows[0].id,
        JSON.stringify([
          { name: 'name', label: 'Name', type: 'text', required: true },
          { name: 'email', label: 'Email', type: 'email', required: true },
        ]),
      ]
    );

    await client.query(
      `INSERT INTO widgets (id, tenant_id, type, title, description, fields, button_text)
       VALUES ($1, $2, 'cta', 'Book a Demo', 'Talk to sales', $3::jsonb, 'Book now')`,
      [
        uuidv4(),
        tenantB.rows[0].id,
        JSON.stringify([
          { name: 'email', label: 'Work email', type: 'email', required: true },
        ]),
      ]
    );

    console.log('[seed] tenant A:', tenantA.rows[0].email, tenantA.rows[0].id);
    console.log('[seed] tenant B:', tenantB.rows[0].email, tenantB.rows[0].id);
    console.log('[seed] demo widget (tenant A):', widgetA.rows[0].id);
    console.log('[seed] password for both demo accounts: demo-password-123');
  } finally {
    client.release();
    await pool.end();
  }
}

main().catch((err) => {
  console.error('[seed] failed:', err.message);
  process.exit(1);
});
