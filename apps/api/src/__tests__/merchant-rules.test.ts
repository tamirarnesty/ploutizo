import { beforeEach, describe, expect, it, vi } from 'vitest';
import { merchantRulesRouter } from '../routes/merchant-rules';
import { createRouteTestApp } from './testUtils';
import {
  insertMerchantRule,
  listOrgMerchantRules,
  removeMerchantRule,
  reorderOrgMerchantRules,
  updateMerchantRuleRow,
} from '@/data/merchant-rules';

vi.mock('@clerk/hono', () => ({
  getAuth: vi.fn(() => ({ orgId: 'org_test123' })),
}));
vi.mock('@ploutizo/db', () => ({
  db: {
    transaction: vi.fn((fn: (tx: unknown) => Promise<unknown>) => fn({})),
  },
}));
vi.mock('@/data/merchant-rules', () => ({
  listOrgMerchantRules: vi.fn(),
  insertMerchantRule: vi.fn(),
  updateMerchantRuleRow: vi.fn(),
  removeMerchantRule: vi.fn(),
  reorderOrgMerchantRules: vi.fn(),
}));

const ruleRow = {
  id: 'rule_1',
  orgId: 'org_test123',
  pattern: 'AMAZON',
  matchType: 'contains',
  renameTo: 'Amazon',
  categoryId: null,
  assigneeId: null,
  priority: 0,
  createdAt: new Date().toISOString(),
};

beforeEach(() => {
  vi.mocked(listOrgMerchantRules).mockReset();
  vi.mocked(listOrgMerchantRules).mockResolvedValue([]);
  vi.mocked(insertMerchantRule).mockResolvedValue(ruleRow as never);
  vi.mocked(updateMerchantRuleRow).mockResolvedValue(ruleRow as never);
  vi.mocked(removeMerchantRule).mockResolvedValue({ id: 'rule_1' });
  vi.mocked(reorderOrgMerchantRules).mockResolvedValue(undefined);
});

const app = createRouteTestApp((testApp) => {
  testApp.route('/', merchantRulesRouter);
});

describe('POST /api/merchant-rules', () => {
  it('returns 201 on valid contains rule', async () => {
    const res = await app.request('/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pattern: 'AMAZON', matchType: 'contains' }),
    });
    expect(res.status).toBe(201);
  });
  it('returns 400 INVALID_REGEX on invalid regex pattern', async () => {
    const res = await app.request('/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pattern: '[invalid(regex', matchType: 'regex' }),
    });
    expect(res.status).toBe(400);
    const body = (await res.json()) as { error: { code: string } };
    expect(body.error.code).toBe('INVALID_REGEX');
  });
  it('returns 201 on valid regex pattern', async () => {
    const res = await app.request('/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pattern: '^AMAZON.*', matchType: 'regex' }),
    });
    expect(res.status).toBe(201);
  });
  it('returns 400 on missing pattern', async () => {
    const res = await app.request('/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ matchType: 'exact' }),
    });
    expect(res.status).toBe(400);
  });
});

describe('PATCH /api/merchant-rules/reorder', () => {
  it('returns 200 on valid reorder', async () => {
    const res = await app.request('/reorder', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        orderedIds: [
          '550e8400-e29b-41d4-a716-446655440000',
          '6ba7b810-9dad-11d1-80b4-00c04fd430c8',
        ],
      }),
    });
    expect(res.status).toBe(200);
  });
});

describe('DELETE /api/merchant-rules/:id', () => {
  it('returns 204 when rule exists', async () => {
    const res = await app.request('/rule_1', { method: 'DELETE' });
    expect(res.status).toBe(204);
  });

  it('returns 404 when rule is missing', async () => {
    vi.mocked(removeMerchantRule).mockResolvedValueOnce(null);

    const res = await app.request('/rule_missing', { method: 'DELETE' });
    expect(res.status).toBe(404);
    const body = (await res.json()) as { error: { code: string } };
    expect(body.error.code).toBe('NOT_FOUND');
  });
});
