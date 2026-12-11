import { beforeEach, describe, expect, it, vi } from 'vitest';
import { tagsRouter } from '../routes/tags';
import { createRouteTestApp } from './testUtils';

const { mockUpdateReturning } = vi.hoisted(() => ({
  mockUpdateReturning: vi.fn(),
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
      set: vi.fn().mockReturnValue({
        where: vi.fn().mockReturnValue({ returning: mockUpdateReturning }),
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
    mockUpdateReturning.mockReset();
    mockUpdateReturning.mockResolvedValue([
      {
        id: 'tag_1',
        orgId: 'org_test123',
        name: 'renamed',
        colour: null,
        archivedAt: null,
        createdAt: new Date().toISOString(),
      },
    ]);
  });

  it('returns 200 with renamed tag', async () => {
    const res = await app.request('/tag_1', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'renamed' }),
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { data: { id: string; name: string } };
    expect(body.data.id).toBe('tag_1');
    expect(body.data.name).toBe('renamed');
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
    mockUpdateReturning.mockResolvedValue([]);
    const res = await app.request('/tag_missing', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'renamed' }),
    });
    expect(res.status).toBe(404);
    const body = (await res.json()) as {
      error: { code: string; message: string };
    };
    expect(body.error.code).toBe('NOT_FOUND');
    expect(body.error.message).toBe('Tag not found.');
  });
});
