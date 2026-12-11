import { beforeEach, describe, expect, it, vi } from 'vitest';
import { tagsRouter } from '../routes/tags';
import { createRouteTestApp } from './testUtils';

const tagWriteMocks = vi.hoisted(() => ({
  updateRows: [] as Record<string, unknown>[],
  lastUpdateSet: null as Record<string, unknown> | null,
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
      set: vi.fn((values: Record<string, unknown>) => {
        tagWriteMocks.lastUpdateSet = values;
        return {
          where: vi.fn().mockReturnValue({
            returning: vi
              .fn()
              .mockImplementation(() =>
                Promise.resolve(tagWriteMocks.updateRows)
              ),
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
  beforeEach(() => {
    tagWriteMocks.lastUpdateSet = null;
    tagWriteMocks.updateRows = [
      {
        id: 'tag_1',
        orgId: 'org_test123',
        name: 'renamed',
        colour: null,
        archivedAt: null,
        createdAt: new Date().toISOString(),
      },
    ];
  });

  it('returns 200 with renamed tag and writes the new name', async () => {
    const res = await app.request('/tag_1', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'renamed' }),
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { data: { id: string; name: string } };
    expect(body.data).toMatchObject({ id: 'tag_1', name: 'renamed' });
    expect(tagWriteMocks.lastUpdateSet).toEqual({ name: 'renamed' });
  });

  it('returns 404 when no tag matches the id in the caller org', async () => {
    tagWriteMocks.updateRows = [];

    const res = await app.request('/missing_tag', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'renamed' }),
    });
    expect(res.status).toBe(404);
    const body = (await res.json()) as { error: { code: string } };
    expect(body.error.code).toBe('NOT_FOUND');
  });

  it('returns 400 on missing name without writing', async () => {
    const res = await app.request('/tag_1', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    expect(res.status).toBe(400);
    const body = (await res.json()) as { error: { code: string } };
    expect(body.error.code).toBe('VALIDATION_ERROR');
    expect(tagWriteMocks.lastUpdateSet).toBeNull();
  });

  it('returns 400 on empty name without writing', async () => {
    const res = await app.request('/tag_1', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: '' }),
    });
    expect(res.status).toBe(400);
    const body = (await res.json()) as { error: { code: string } };
    expect(body.error.code).toBe('VALIDATION_ERROR');
    expect(tagWriteMocks.lastUpdateSet).toBeNull();
  });
});
