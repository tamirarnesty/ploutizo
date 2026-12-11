import { Hono } from 'hono';
import { createTagSchema, updateTagSchema } from '@ploutizo/validators';
import { appValidator } from '../lib/validator';
import {
  archiveTagById,
  createTag,
  listTags,
  renameTagById,
} from '../services/tags';
import type { AppEnv } from '../types';

const tagsRouter = new Hono<AppEnv>();

tagsRouter.get('/', async (c) => {
  const orgId = c.get('principal').activeHouseholdId;
  const rows = await listTags(orgId);
  return c.json({ data: rows });
});

tagsRouter.post('/', appValidator('json', createTagSchema), async (c) => {
  const orgId = c.get('principal').activeHouseholdId;
  const data = c.req.valid('json');
  const row = await createTag(orgId, data);
  return c.json({ data: row }, 201);
});

tagsRouter.patch('/:id', appValidator('json', updateTagSchema), async (c) => {
  const orgId = c.get('principal').activeHouseholdId;
  const id = c.req.param('id');
  const data = c.req.valid('json');
  const updated = await renameTagById(id, orgId, data);
  return c.json({ data: updated });
});

tagsRouter.delete('/:id/archive', async (c) => {
  const orgId = c.get('principal').activeHouseholdId;
  const id = c.req.param('id');
  const updated = await archiveTagById(id, orgId);
  return c.json({ data: updated });
});

export { tagsRouter };
