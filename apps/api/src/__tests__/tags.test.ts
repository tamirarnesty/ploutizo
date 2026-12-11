import { beforeEach, describe, expect, it, vi } from 'vitest';
import { tagsRouter } from '../routes/tags';
import { createRouteTestApp } from './testUtils';

const mocks = vi.hoisted(() => ({
  updateRows: [
    {
      id: 'tag_1',
      orgId: 'org_test123',
      name: 'renamed',
      colour: null,
      archivedAt: null,
      createdAt: new Date().toISOString(),
    },
  ] as unknown[],
  setValues: [] as unknown[],
  whereValues: [] as unknown[],
}));

vi.mock('@clerk/hono', () => ({
  getAuth: vi.fn(() => ({ orgId: 'org_test123' })),
}));
vi.mock('@ploutizo/db', () => ({
  db: {
    select: vi.fn().mockReturnValue({
      from: vi.fn().mockReturnValue({
        where: vi
          .fn()
          .mockReturnValue({ orderBy: vi.fn().mockResolvedValue([]) }),
      }),
    }),
    insert: vi.fn().mockReturnValue({
      values: vi.fn().mockReturnValue({
        returning: vi.fn().mockResolvedValue([
          {
            id: 'tag_1',
            orgId: 'org_test123',
            name: 'vacation',
            colour: null,
            archivedAt: null,
            createdAt: new Date().toISOString(),
          },
        ]),
      }),
    }),
    update: vi.fn().mockReturnValue({
      set: vi.fn().mockImplementation((values: unknown) => {
        mocks.setValues.push(values);
        return {
          where: vi.fn().mockImplementation((condition: unknown) => {
            mocks.whereValues.push(condition);
            return {
              returning: vi
                .fn()
                .mockImplementation(async () => mocks.updateRows),
            };
          }),
        };
      }),
    }),
  },
}));
vi.mock('@ploutizo/db/schema', () => ({ tags: {} }));

const app = createRouteTestApp((testApp) => {
  testApp.route('/', tagsRouter);
});

beforeEach(() => {
  mocks.updateRows = [
    {
      id: 'tag_1',
      orgId: 'org_test123',
      name: 'renamed',
      colour: null,
      archivedAt: null,
      createdAt: new Date().toISOString(),
    },
  ];
  mocks.setValues.length = 0;
  mocks.whereValues.length = 0;
});

describe('POST /api/tags', () => {
  it('returns 201 with created tag', async () => {
    const res = await app.request('/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'vacation' }),
    });
    expect(res.status).toBe(201);
    const body = (await res.json()) as { data: { name: string } };
    expect(body.data.name).toBe('vacation');
  });
  it('returns 400 on missing name', async () => {
    const res = await app.request('/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    expect(res.status).toBe(400);
  });
});

describe('PATCH /api/tags/:id', () => {
  it('returns 200 with renamed tag', async () => {
    const res = await app.request('/tag_1', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'renamed' }),
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { data: { name: string } };
    expect(body.data.name).toBe('renamed');
    expect(mocks.setValues).toContainEqual({ name: 'renamed' });
    expect(JSON.stringify(mocks.whereValues)).toContain('org_test123');
  });

  it('returns 400 on missing name', async () => {
    const res = await app.request('/tag_1', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    expect(res.status).toBe(400);
    const body = (await res.json()) as { error: { code: string } };
    expect(body.error.code).toBe('VALIDATION_ERROR');
  });

  it('returns 400 on empty name', async () => {
    const res = await app.request('/tag_1', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: '' }),
    });
    expect(res.status).toBe(400);
    const body = (await res.json()) as { error: { code: string } };
    expect(body.error.code).toBe('VALIDATION_ERROR');
  });

  it('returns 404 when the tag is not found in the household', async () => {
    mocks.updateRows = [];
    const res = await app.request('/missing', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'renamed' }),
    });
    expect(res.status).toBe(404);
    const body = (await res.json()) as { error: { code: string } };
    expect(body.error.code).toBe('NOT_FOUND');
  });
});
