import { Hono } from 'hono';
import { createAccountSchema, updateAccountSchema } from '@ploutizo/validators';
import type { AppEnv } from '@/types';
import { appValidator } from '@/lib/validator';
import {
  archiveAccountById,
  createAccount,
  getAccountMembers,
  listAccounts,
  updateAccount,
} from '@/services/accounts';

const accountsRouter = new Hono<AppEnv>();

// GET / — returns accounts for the org, active only unless ?include=archived
accountsRouter.get('/', async (c) => {
  const org = c.get('org');
  const includeArchived = c.req.query('include') === 'archived';
  const rows = await listAccounts(org, includeArchived);
  return c.json({ data: rows });
});

// POST / — create account; optionally assign members
accountsRouter.post(
  '/',
  appValidator('json', createAccountSchema),
  async (c) => {
    const org = c.get('org');
    const data = c.req.valid('json');
    const row = await createAccount(org, data);
    return c.json({ data: row }, 201);
  }
);

// PATCH /:id — update account fields; replace members if memberIds provided
accountsRouter.patch(
  '/:id',
  appValidator('json', updateAccountSchema),
  async (c) => {
    const org = c.get('org');
    const id = c.req.param('id');
    const data = c.req.valid('json');
    const updated = await updateAccount(org, id, data);
    return c.json({ data: updated });
  }
);

// GET /:id/members — return current member rows for one account
accountsRouter.get('/:id/members', async (c) => {
  const org = c.get('org');
  const id = c.req.param('id');
  const rows = await getAccountMembers(org, id);
  return c.json({ data: rows });
});

// DELETE /:id/archive — soft-archive the account by setting archivedAt
accountsRouter.delete('/:id/archive', async (c) => {
  const org = c.get('org');
  const id = c.req.param('id');
  const updated = await archiveAccountById(org, id);
  return c.json({ data: updated });
});

export { accountsRouter };
