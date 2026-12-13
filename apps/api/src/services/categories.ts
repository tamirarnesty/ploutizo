import { db } from '@ploutizo/db';
import { legacyOrgDb } from '@ploutizo/db/org';
import type {
  createCategorySchema,
  updateCategorySchema,
} from '@ploutizo/validators';
import { NotFoundError } from '../lib/errors';
import type { z } from 'zod';
import {
  archiveCategory,
  insertCategory,
  listOrgCategories,
  reorderOrgCategories,
  restoreCategory,
  updateCategoryRow,
} from '@/data/categories';

export const reorderCategories = async (
  orgId: string,
  orderedIds: string[]
) => {
  await db.transaction(async (tx) => {
    await reorderOrgCategories(legacyOrgDb(orgId, tx), orderedIds);
  });
};

export const listCategories = async (
  orgId: string,
  options?: { includeArchived?: boolean }
) => {
  return listOrgCategories(legacyOrgDb(orgId), options);
};

export const createCategory = async (
  orgId: string,
  data: z.infer<typeof createCategorySchema>
) => {
  return insertCategory(legacyOrgDb(orgId), data);
};

export const updateCategory = async (
  id: string,
  orgId: string,
  data: z.infer<typeof updateCategorySchema>
) => {
  const updated = await updateCategoryRow(legacyOrgDb(orgId), id, data);
  if (!updated) throw new NotFoundError('Category not found.');
  return updated;
};

export const archiveCategoryById = async (id: string, orgId: string) => {
  const updated = await archiveCategory(legacyOrgDb(orgId), id);
  if (!updated) throw new NotFoundError('Category not found.');
  return updated;
};

export const restoreCategoryById = async (id: string, orgId: string) => {
  const updated = await restoreCategory(legacyOrgDb(orgId), id);
  if (!updated) {
    throw new NotFoundError('Category not found or already active.');
  }
  return updated;
};
