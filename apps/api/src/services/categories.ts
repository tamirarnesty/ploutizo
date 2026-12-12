import { db } from '@ploutizo/db';
import { legacyOrgDb } from '@ploutizo/db/org';
import type {
  createCategorySchema,
  updateCategorySchema,
} from '@ploutizo/validators';
import { NotFoundError } from '../lib/errors';
import type { z } from 'zod';
import * as categories from '@/data/categories';

export const reorderCategories = async (
  orgId: string,
  orderedIds: string[]
) => {
  await db.transaction(async (tx) => {
    await categories.reorder(legacyOrgDb(orgId, tx), orderedIds);
  });
};

export const listCategories = async (
  orgId: string,
  options?: { includeArchived?: boolean }
) => {
  return categories.list(legacyOrgDb(orgId), options);
};

export const createCategory = async (
  orgId: string,
  data: z.infer<typeof createCategorySchema>
) => {
  return categories.insert(legacyOrgDb(orgId), data);
};

export const updateCategory = async (
  id: string,
  orgId: string,
  data: z.infer<typeof updateCategorySchema>
) => {
  const updated = await categories.update(legacyOrgDb(orgId), id, data);
  if (!updated) throw new NotFoundError('Category not found.');
  return updated;
};

export const archiveCategoryById = async (id: string, orgId: string) => {
  const updated = await categories.archive(legacyOrgDb(orgId), id);
  if (!updated) throw new NotFoundError('Category not found.');
  return updated;
};

export const restoreCategoryById = async (id: string, orgId: string) => {
  const updated = await categories.restore(legacyOrgDb(orgId), id);
  if (!updated) {
    throw new NotFoundError('Category not found or already active.');
  }
  return updated;
};
