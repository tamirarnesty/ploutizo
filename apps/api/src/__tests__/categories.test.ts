import { beforeEach, describe, expect, it, vi } from 'vitest';
import { categoriesRouter } from '../routes/categories';
import { createRouteTestApp } from './testUtils';
import * as categoriesData from '@/data/categories';

vi.mock('@clerk/hono', () => ({
  getAuth: vi.fn(() => ({ orgId: 'org_test123' })),
}));
vi.mock('@ploutizo/db', () => ({
  db: {
    transaction: vi.fn((fn: (tx: unknown) => Promise<unknown>) => fn({})),
  },
}));
vi.mock('@/data/categories', () => ({
  list: vi.fn(),
  insert: vi.fn(),
  update: vi.fn(),
  archive: vi.fn(),
  restore: vi.fn(),
  reorder: vi.fn(),
}));

const categoryRow = {
  id: 'cat_1',
  orgId: 'org_test123',
  name: 'Food',
  icon: 'UtensilsCrossed',
  colour: 'green-500',
  sortOrder: 0,
  archivedAt: null,
  createdAt: new Date().toISOString(),
};

beforeEach(() => {
  vi.mocked(categoriesData.list).mockReset();
  vi.mocked(categoriesData.list).mockResolvedValue([]);
  vi.mocked(categoriesData.insert).mockResolvedValue(categoryRow as never);
  vi.mocked(categoriesData.update).mockResolvedValue({
    ...categoryRow,
    name: 'Food Updated',
    icon: null,
  } as never);
  vi.mocked(categoriesData.archive).mockResolvedValue(categoryRow as never);
  vi.mocked(categoriesData.restore).mockResolvedValue(categoryRow as never);
  vi.mocked(categoriesData.reorder).mockResolvedValue(undefined);
});

const app = createRouteTestApp((testApp) => {
  testApp.route('/', categoriesRouter);
});

describe('GET /api/categories', () => {
  it('returns 200 with data array', async () => {
    const res = await app.request('/');
    expect(res.status).toBe(200);
    const body = (await res.json()) as { data: unknown[] };
    expect(Array.isArray(body.data)).toBe(true);
  });
});

describe('POST /api/categories', () => {
  it('returns 201 with created category', async () => {
    const res = await app.request('/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Food',
        icon: 'UtensilsCrossed',
        colour: 'green-500',
      }),
    });
    expect(res.status).toBe(201);
    const body = (await res.json()) as { data: { id: string } };
    expect(body.data).toHaveProperty('id');
  });
  it('returns 400 on missing colour', async () => {
    const res = await app.request('/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Food' }),
    });
    expect(res.status).toBe(400);
    const body = (await res.json()) as { error: { code: string } };
    expect(body.error.code).toBe('VALIDATION_ERROR');
  });
  it('returns 400 on missing name', async () => {
    const res = await app.request('/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ icon: 'ShoppingCart' }),
    });
    expect(res.status).toBe(400);
    const body = (await res.json()) as { error: { code: string } };
    expect(body.error.code).toBe('VALIDATION_ERROR');
  });
});

describe('PATCH /api/categories/:id/restore', () => {
  it('returns 200 with restored category', async () => {
    const res = await app.request('/cat_1/restore', { method: 'PATCH' });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { data: { id: string } };
    expect(body.data).toHaveProperty('id');
  });
});

describe('PATCH /api/categories/reorder', () => {
  it('returns 200 with ok true', async () => {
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
