import { Hono } from 'hono';
import { z } from 'zod';
import {
  batchUpdateImportDraftRowsSchema,
  continueImportDraftSchema,
  createImportDraftSchema,
  finalizeImportDraftSchema,
  importHistoryQuerySchema,
  openStatementSchema,
} from '@ploutizo/validators';
import type { AppEnv } from '@/types';
import { NotFoundError } from '@/lib/errors';
import { appValidator } from '@/lib/validator';
import {
  createImportDraft,
  discardImportDraft,
  getImportDraft,
  getImportExampleCsv,
  listActiveImportDrafts,
  listImportTargets,
  updateImportDraftRows,
} from '@/services/imports';
import {
  getStatementImport,
  listImportCards,
  openStatement,
} from '@/services/import-statements';
import { listImportHistory } from '@/services/import-history';
import { continueImportDraft } from '@/services/import-continue';
import { finalizeImportDraft } from '@/services/import-finalize';

const importsRouter = new Hono<AppEnv>();

importsRouter.get('/targets', async (c) => {
  const org = c.get('org');
  const rows = await listImportTargets(org);
  return c.json({ data: rows });
});

importsRouter.get('/cards', async (c) => {
  return c.json({ data: await listImportCards(c.get('org')) });
});

importsRouter.post(
  '/statements',
  appValidator('json', openStatementSchema),
  async (c) => {
    const result = await openStatement(c.get('org'), c.req.valid('json'));
    return c.json({ data: result }, result.kind === 'opened' ? 201 : 200);
  }
);

importsRouter.get('/statements/:id', async (c) => {
  const id = c.req.param('id');
  // Postgres rejects anything else as a server error.
  if (!z.uuid().safeParse(id).success) {
    throw new NotFoundError('Import not found.');
  }
  return c.json({ data: await getStatementImport(c.get('org'), id) });
});

importsRouter.get('/drafts', async (c) => {
  const org = c.get('org');
  const rows = await listActiveImportDrafts(org);
  return c.json({ data: rows });
});

importsRouter.post(
  '/drafts',
  appValidator('json', createImportDraftSchema),
  async (c) => {
    const org = c.get('org');
    const input = c.req.valid('json');
    const result = await createImportDraft(org, input);
    if (result.kind === 'mapping_required') {
      return c.json(result);
    }
    return c.json(result, result.meta.reusedExisting ? 200 : 201);
  }
);

importsRouter.get('/drafts/:id', async (c) => {
  const org = c.get('org');
  const id = c.req.param('id');
  // Postgres rejects anything else as a server error.
  if (!z.uuid().safeParse(id).success) {
    throw new NotFoundError('Import draft not found.');
  }
  const row = await getImportDraft(org, id);
  return c.json({ data: row });
});

importsRouter.delete('/drafts/:id', async (c) => {
  const org = c.get('org');
  const row = await discardImportDraft(org, c.req.param('id'));
  return c.json({ data: row });
});

importsRouter.post(
  '/drafts/:id/continue',
  appValidator('json', continueImportDraftSchema),
  async (c) => {
    const org = c.get('org');
    const { rowIds } = c.req.valid('json');
    const preview = await continueImportDraft(org, {
      batchId: c.req.param('id'),
      rowIds,
    });
    return c.json({ data: preview });
  }
);

importsRouter.post(
  '/drafts/:id/finalize',
  appValidator('json', finalizeImportDraftSchema),
  async (c) => {
    const org = c.get('org');
    const { rowIds } = c.req.valid('json');
    const result = await finalizeImportDraft(org, {
      batchId: c.req.param('id'),
      rowIds,
    });
    return c.json({ data: result });
  }
);

importsRouter.patch(
  '/drafts/:id/rows',
  appValidator('json', batchUpdateImportDraftRowsSchema),
  async (c) => {
    const org = c.get('org');
    const input = c.req.valid('json');
    const result = await updateImportDraftRows(org, c.req.param('id'), input);
    return c.json({
      data: result.rows,
      ...(result.refundTargetFacts
        ? { refundTargetFacts: result.refundTargetFacts }
        : {}),
    });
  }
);

importsRouter.get(
  '/history',
  appValidator('query', importHistoryQuerySchema),
  async (c) => {
    const org = c.get('org');
    const query = c.req.valid('query');
    const page = await listImportHistory(org, query);
    return c.json(page);
  }
);

importsRouter.get('/normalized-example.csv', (c) => {
  c.header('Content-Type', 'text/csv; charset=utf-8');
  c.header(
    'Content-Disposition',
    'attachment; filename="ploutizo-normalized-import-example.csv"'
  );
  return c.body(getImportExampleCsv());
});

export { importsRouter };
