import { beforeEach, vi } from 'vitest';
import { getApiBaseUrl } from '@/lib/api-base-url';

/** A request as the API receives it. */
export type ApiRequest = {
  method: string;
  /** The path and query the page asked for, such as `/api/transactions?page=2`. */
  path: string;
  url: URL;
  /** The JSON body, parsed; undefined when there is none. */
  body: unknown;
};

/** A response other than 200 with a JSON body, such as a 409 with an error code. */
export class ApiReply {
  constructor(
    readonly status: number,
    readonly body?: unknown
  ) {}
}

/**
 * What the API answers: a JSON body for a 200, an {@link ApiReply} for another status, or undefined
 * for a 204. Throwing drops the connection, as when the browser is offline.
 */
export type ApiAnswer = (request: ApiRequest) => unknown;

const answerFromLists: ApiAnswer = ({ url }) => {
  if (fakeApi.failing.has(url.pathname)) {
    throw new TypeError(`${url.pathname} failed`);
  }
  const data = fakeApi.lists[url.pathname] ?? [];
  const page = url.searchParams.get('page');
  if (page === null) return { data };
  // A request for a page gets one page holding the whole list.
  const total = Array.isArray(data) ? data.length : 0;
  const limit = Number(url.searchParams.get('limit') ?? total);
  return { data, total, page: Number(page), limit };
};

/**
 * The API, faked at the network. The real `apiFetch` and `apiSend` run, so every answer goes through
 * the same response schema it would in the browser.
 *
 * By default each request is answered from `lists` by path: an unlisted path is an empty list, and a
 * `failing` one drops the connection. Lists hold API rows, so build them from `@/test/overlayFixtures`. Set `answer` in a `beforeEach` to answer any other way.
 */
export const fakeApi = {
  lists: {} as Record<string, unknown>,
  failing: new Set<string>(),
  answer: answerFromLists,
  answerFromLists,
  /**
   * When set, every answer waits here first so a test can see loading
   * (retrying, busy) without a wall-clock delay on every other request.
   */
  gate: null as Promise<void> | null,
  /** Every request since the test began, oldest first. */
  requests: [] as ApiRequest[],
};

/** Holds every API answer until the returned function is called. */
export const holdApi = () => {
  let release = () => {};
  fakeApi.gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  return () => {
    fakeApi.gate = null;
    release();
  };
};

const serve = async (input: RequestInfo | URL, init?: RequestInit) => {
  // `apiFetch` asks for the API's base URL followed by the path.
  const path = String(input).slice(`${getApiBaseUrl()}`.length);
  const url = new URL(path, 'http://localhost');
  const request: ApiRequest = {
    method: init?.method?.toUpperCase() ?? 'GET',
    path: url.pathname + url.search,
    url,
    body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined,
  };
  fakeApi.requests.push(request);
  if (fakeApi.gate) await fakeApi.gate;
  const answer = await fakeApi.answer(request);
  if (answer instanceof ApiReply) {
    return new Response(
      answer.body === undefined ? null : JSON.stringify(answer.body),
      { status: answer.status }
    );
  }
  if (answer === undefined) return new Response(null, { status: 204 });
  return Response.json(answer);
};

beforeEach(() => {
  fakeApi.answer = answerFromLists;
  fakeApi.requests = [];
  fakeApi.gate = null;
  vi.stubGlobal('fetch', serve);
});
