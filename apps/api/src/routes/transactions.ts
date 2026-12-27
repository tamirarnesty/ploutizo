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
    const orgId = c.get('principal').activeHouseholdId;
    const data = c.req.valid('json');
    const row = await createTransaction(orgId, data);
    return c.json({ data: row }, 201);
  }
);

// GET / — paginated list with filtering and sort
transactionsRouter.get(
  '/',
  appValidator('query', transactionListQuerySchema),
  async (c) => {
    const orgId = c.get('principal').activeHouseholdId;
    const params = c.req.valid('query');
    const result = await listTransactions(orgId, params);
    return c.json(result);
  }
);

// GET /:id — single transaction with joined response
transactionsRouter.get('/:id', async (c) => {
  const orgId = c.get('principal').activeHouseholdId;
  const id = c.req.param('id');
  const row = await getTransaction(orgId, id);
  return c.json({ data: row });
});

// PATCH /:id/restore — undo soft delete
// IMPORTANT: declared before PATCH /:id so Hono matches '/restore' path segment correctly
transactionsRouter.patch('/:id/restore', async (c) => {
  const orgId = c.get('principal').activeHouseholdId;
  const id = c.req.param('id');
  const result = await restoreTransaction(orgId, id);
  return c.json({ data: result });
});

// PATCH /:id — update fields + replace-all assignees/tags
// patchTransactionSchema = discriminated union + rejects assignees: [] (cannot clear splits via empty array)
transactionsRouter.patch(
  '/:id',
  appValidator('json', patchTransactionSchema),
  async (c) => {
    const orgId = c.get('principal').activeHouseholdId;
    const id = c.req.param('id');
    const data = c.req.valid('json');
    const updated = await updateTransaction(orgId, id, data);
    return c.json({ data: updated });
  }
);

// DELETE /:id — soft delete
transactionsRouter.delete('/:id', async (c) => {
  const orgId = c.get('principal').activeHouseholdId;
  const id = c.req.param('id');
  const result = await deleteTransaction(orgId, id);
  return c.json({ data: result });
});

export { transactionsRouter };
