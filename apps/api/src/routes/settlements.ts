import { Hono } from 'hono';
import { createSettlementSchema } from '@ploutizo/validators';
import { appValidator } from '../lib/validator';
import {
  createSettlement,
  getSettlementBalances,
} from '../services/settlements';
import type { AppEnv } from '../types';

const settlementsRouter = new Hono<AppEnv>();

// GET / — settlement balances per account, per member
settlementsRouter.get('/', async (c) => {
  const org = c.get('org');
  const result = await getSettlementBalances(org);
  return c.json(result);
});

// POST / — record a settlement payment
settlementsRouter.post(
  '/',
  appValidator('json', createSettlementSchema),
  async (c) => {
    const org = c.get('org');
    const data = c.req.valid('json');
    const row = await createSettlement(org, data);
    return c.json({ data: row }, 201);
  }
);

export { settlementsRouter };
