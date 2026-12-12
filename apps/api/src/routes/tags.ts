import { Hono } from 'hono';
import { withOrgDb } from '@ploutizo/db/org';
import { createTagSchema } from '@ploutizo/validators';
import { appValidator } from '../lib/validator';
import { archiveTagById, createTag, listTags } from '../services/tags';
import type { AppEnv } from '../types';

const tagsRouter = new Hono<AppEnv>();

tagsRouter.get('/', async (c) => {
  const rows = await listTags(withOrgDb(c.get('org')));
  return c.json({ data: rows });
});

tagsRouter.post('/', appValidator('json', createTagSchema), async (c) => {
  const data = c.req.valid('json');
  const row = await createTag(withOrgDb(c.get('org')), data);
  return c.json({ data: row }, 201);
});

tagsRouter.delete('/:id/archive', async (c) => {
  const id = c.req.param('id');
  const updated = await archiveTagById(withOrgDb(c.get('org')), id);
  return c.json({ data: updated });
});

export { tagsRouter };
