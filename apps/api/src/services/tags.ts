import type { OrgDb } from '@ploutizo/db/org';
import type { createTagSchema } from '@ploutizo/validators';
import { NotFoundError } from '../lib/errors';
import type { z } from 'zod';
import { archiveTag, insertTag, listActiveTags } from '@/data/tags';

export const listTags = async (o: OrgDb) => {
  return listActiveTags(o);
};

export const createTag = async (
  o: OrgDb,
  data: z.infer<typeof createTagSchema>
) => {
  return insertTag(o, data);
};

export const archiveTagById = async (o: OrgDb, id: string) => {
  const updated = await archiveTag(o, id);
  if (!updated) throw new NotFoundError('Tag not found.');
  return updated;
};
