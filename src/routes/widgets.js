const express = require('express');
const { v4: uuidv4 } = require('uuid');
const { z } = require('zod');
const { requireAuth } = require('../middleware/auth');
const { query } = require('../db');

const router = express.Router();
router.use(requireAuth);

const fieldSchema = z.object({
  name: z.string().min(1),
  label: z.string().min(1),
  type: z.enum(['text', 'email', 'textarea', 'tel']),
  required: z.boolean().optional().default(false),
});

const widgetSchema = z.object({
  type: z.enum(['signup_form', 'cta', 'popover']),
  title: z.string().min(1).max(200),
  description: z.string().max(1000).optional().default(''),
  fields: z.array(fieldSchema).min(1).max(10),
  buttonText: z.string().min(1).max(50).optional().default('Submit'),
  displayOptions: z.record(z.any()).optional().default({}),
});

const widgetUpdateSchema = widgetSchema.partial();

function toApi(row) {
  return {
    id: row.id,
    type: row.type,
    title: row.title,
    description: row.description,
    fields: row.fields,
    buttonText: row.button_text,
    displayOptions: row.display_options,
    isActive: row.is_active,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    embedSnippet: `<script src="${process.env.PUBLIC_BASE_URL || 'http://localhost:3000'}/widget.js?id=${row.id}"></script>`,
  };
}

// CREATE
router.post('/', async (req, res, next) => {
  try {
    const parsed = widgetSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid widget payload', details: parsed.error.flatten() });
    }
    const { type, title, description, fields, buttonText, displayOptions } = parsed.data;

    const result = await query(
      `INSERT INTO widgets (id, tenant_id, type, title, description, fields, button_text, display_options)
       VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7, $8::jsonb)
       RETURNING *`,
      [uuidv4(), req.tenantId, type, title, description, JSON.stringify(fields), buttonText, JSON.stringify(displayOptions)]
    );

    res.status(201).json(toApi(result.rows[0]));
  } catch (err) {
    next(err);
  }
});

// LIST (tenant-scoped)
router.get('/', async (req, res, next) => {
  try {
    const result = await query(
      'SELECT * FROM widgets WHERE tenant_id = $1 ORDER BY created_at DESC',
      [req.tenantId]
    );
    res.json(result.rows.map(toApi));
  } catch (err) {
    next(err);
  }
});

// READ (tenant-scoped — this is the tenant-isolation enforcement point)
router.get('/:id', async (req, res, next) => {
  try {
    const result = await query('SELECT * FROM widgets WHERE id = $1 AND tenant_id = $2', [
      req.params.id,
      req.tenantId,
    ]);
    if (result.rows.length === 0) {
      // Same 404 whether the widget doesn't exist or belongs to another
      // tenant — never leak which case it is.
      return res.status(404).json({ error: 'Widget not found' });
    }
    res.json(toApi(result.rows[0]));
  } catch (err) {
    next(err);
  }
});

// UPDATE (tenant-scoped)
router.patch('/:id', async (req, res, next) => {
  try {
    const parsed = widgetUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid widget payload', details: parsed.error.flatten() });
    }

    const existing = await query('SELECT * FROM widgets WHERE id = $1 AND tenant_id = $2', [
      req.params.id,
      req.tenantId,
    ]);
    if (existing.rows.length === 0) {
      return res.status(404).json({ error: 'Widget not found' });
    }

    const merged = { ...existing.rows[0], ...parsed.data };
    const result = await query(
      `UPDATE widgets
       SET type = $1, title = $2, description = $3, fields = $4::jsonb,
           button_text = $5, display_options = $6::jsonb, updated_at = now()
       WHERE id = $7 AND tenant_id = $8
       RETURNING *`,
      [
        parsed.data.type ?? existing.rows[0].type,
        parsed.data.title ?? existing.rows[0].title,
        parsed.data.description ?? existing.rows[0].description,
        JSON.stringify(parsed.data.fields ?? existing.rows[0].fields),
        parsed.data.buttonText ?? existing.rows[0].button_text,
        JSON.stringify(parsed.data.displayOptions ?? existing.rows[0].display_options),
        req.params.id,
        req.tenantId,
      ]
    );

    res.json(toApi(result.rows[0]));
  } catch (err) {
    next(err);
  }
});

// DELETE (tenant-scoped)
router.delete('/:id', async (req, res, next) => {
  try {
    const result = await query('DELETE FROM widgets WHERE id = $1 AND tenant_id = $2 RETURNING id', [
      req.params.id,
      req.tenantId,
    ]);
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Widget not found' });
    }
    res.status(204).send();
  } catch (err) {
    next(err);
  }
});

module.exports = router;
