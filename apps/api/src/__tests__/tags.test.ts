import { beforeEach, describe, expect, it, vi } from 'vitest';
import { tagsRouter } from '../routes/tags';
import { createRouteTestApp } from './testUtils';
import { archiveTag, insertTag, listActiveTags } from '@/data/tags';

vi.mock('@clerk/hono', () => ({
  getAuth: vi.fn(() => ({ orgId: 'org_test123' })),
}));

vi.mock('@/data/tags', () => ({
  listActiveTags: vi.fn(),
  insertTag: vi.fn(),
  archiveTag: vi.fn(),
}));

const app = createRouteTestApp((testApp) => {
  testApp.route('/', tagsRouter);
});

const tagRow = {
  id: 'tag_1',
  orgId: 'org_test123',
  name: 'vacation',
  colour: null,
  archivedAt: null,
  createdAt: new Date(),
};

beforeEach(() => {
  vi.mocked(listActiveTags).mockResolvedValue([tagRow]);
  vi.mocked(insertTag).mockResolvedValue(tagRow);
  vi.mocked(archiveTag).mockResolvedValue(tagRow);
});

describe('GET /api/tags', () => {
  it('returns 200 with active tags', async () => {
    const res = await app.request('/');
    expect(res.status).toBe(200);
    const body = (await res.json()) as { data: { name: string }[] };
    expect(body.data.map((row) => row.name)).toEqual(['vacation']);
  });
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

describe('DELETE /api/tags/:id/archive', () => {
  it('returns 200 with archived tag', async () => {
    const res = await app.request('/tag_1/archive', { method: 'DELETE' });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { data: { id: string } };
    expect(body.data.id).toBe('tag_1');
  });

  it('returns 404 when the tag is not in the org', async () => {
    vi.mocked(archiveTag).mockResolvedValue(null);
    const res = await app.request('/tag_missing/archive', {
      method: 'DELETE',
    });
    expect(res.status).toBe(404);
  });
});
