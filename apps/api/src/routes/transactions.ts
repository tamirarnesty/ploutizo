import { Hono } from 'hono';
import {
  createTransactionSchema,
  patchTransactionSchema,
  transactionListQuerySchema,
} from '@ploutizo/validators';
import type { AppEnv } from '@/types';
import { appValidator } from '@/lib/validator';
import { createTransaction } from '@/services/transaction-create';
import {
  deleteTransaction,
  getTransaction,
  listTransactions,
  restoreTransaction,
  updateTransaction,
} from '@/services/transactions';

const transactionsRouter = new Hono<AppEnv>();

// POST / — create transaction
transactionsRouter.post(
  '/',
  appValidator('json', createTransactionSchema),
  async (c) => {
    const org = c.get('org');
    const data = c.req.valid('json');
    const row = await createTransaction(org, data);
    return c.json({ data: row }, 201);
  }
);

// GET / — paginated list with filtering and sort
transactionsRouter.get(
  '/',
  appValidator('query', transactionListQuerySchema),
  async (c) => {
    const org = c.get('org');
    const params = c.req.valid('query');
    const result = await listTransactions(org, params);
    return c.json(result);
  }
);

// GET /:id — single transaction with joined response
transactionsRouter.get('/:id', async (c) => {
  const org = c.get('org');
  const id = c.req.param('id');
  const row = await getTransaction(org, id);
  return c.json({ data: row });
});

// PATCH /:id/restore — undo soft delete
// IMPORTANT: declared before PATCH /:id so Hono matches '/restore' path segment correctly
transactionsRouter.patch('/:id/restore', async (c) => {
  const org = c.get('org');
  const id = c.req.param('id');
  const result = await restoreTransaction(org, id);
  return c.json({ data: result });
});

// PATCH /:id — update fields + replace-all assignees/tags
// patchTransactionSchema = discriminated union + rejects assignees: [] (cannot clear splits via empty array)
transactionsRouter.patch(
  '/:id',
  appValidator('json', patchTransactionSchema),
  async (c) => {
    const org = c.get('org');
    const id = c.req.param('id');
    const data = c.req.valid('json');
    const updated = await updateTransaction(org, id, data);
    return c.json({ data: updated });
  }
);

// DELETE /:id — soft delete
transactionsRouter.delete('/:id', async (c) => {
  const org = c.get('org');
  const id = c.req.param('id');
  const result = await deleteTransaction(org, id);
  return c.json({ data: result });
});

export { transactionsRouter };
