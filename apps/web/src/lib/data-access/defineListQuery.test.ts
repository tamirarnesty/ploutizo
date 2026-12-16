import '@/lib/access/working-set-cleanup';
import { renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { HouseholdHookWrapper } from '@/test/household-hook-harness';
import { resetWorkingSetRegistryForTests } from '@/lib/access/working-set-registry';
import { apiFetch } from '@/lib/queryClient';
import {
  categoriesQueryKey,
  categoriesQueryOptions,
  fetchCategories,
} from './categories/useGetCategories';
import {
  fetchHouseholdMembers,
  householdMembersQueryOptions,
} from './household/useGetHouseholdMembers';
import {
  activeImportDraftsQueryOptions,
  fetchActiveImportDrafts,
  useGetImportDrafts,
} from './imports/useGetImportDrafts';
import {
  fetchImportTargets,
  importTargetsQueryOptions,
} from './imports/useGetImportTargets';
import {
  activeImportDraftsQueryKey,
  importTargetsQueryKey,
} from './imports/queryKeys';
import {
  fetchMerchantRules,
  merchantRulesQueryKey,
  merchantRulesQueryOptions,
} from './merchant-rules/useGetMerchantRules';
import {
  fetchOrgInvitations,
  orgInvitationsQueryKey,
  orgInvitationsQueryOptions,
} from './org/useGetOrgInvitations';
import { fetchTags, tagsQueryKey, tagsQueryOptions } from './tags/useGetTags';

vi.mock('@/lib/access/access-context', async () => {
  const { householdAccessProviderMock } =
    await import('@/test/householdAccessMock');
  return householdAccessProviderMock;
});

vi.mock('@/lib/queryClient', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  apiFetch: vi.fn(),
}));

const lists = [
  {
    name: 'categories',
    queryKey: categoriesQueryKey,
    options: categoriesQueryOptions,
    load: fetchCategories,
    path: '/api/categories',
  },
  {
    name: 'tags',
    queryKey: tagsQueryKey,
    options: tagsQueryOptions,
    load: fetchTags,
    path: '/api/tags',
  },
  {
    name: 'merchant-rules',
    queryKey: merchantRulesQueryKey,
    options: merchantRulesQueryOptions,
    load: fetchMerchantRules,
    path: '/api/merchant-rules',
  },
  {
    name: 'invitations',
    queryKey: orgInvitationsQueryKey,
    options: orgInvitationsQueryOptions,
    load: fetchOrgInvitations,
    path: '/api/households/invitations',
  },
  {
    name: 'household members',
    queryKey: householdMembersQueryOptions.queryKey,
    options: householdMembersQueryOptions,
    load: fetchHouseholdMembers,
    path: '/api/households/members',
  },
  {
    name: 'import targets',
    queryKey: importTargetsQueryKey,
    options: importTargetsQueryOptions,
    load: fetchImportTargets,
    path: '/api/imports/targets',
  },
  {
    name: 'import drafts',
    queryKey: activeImportDraftsQueryKey,
    options: activeImportDraftsQueryOptions,
    load: fetchActiveImportDrafts,
    path: '/api/imports/drafts',
  },
] as const;

describe('plain list queries', () => {
  afterEach(() => {
    resetWorkingSetRegistryForTests();
    vi.mocked(apiFetch).mockReset();
  });

  it.each(lists)('$name query key stays $queryKey', ({ queryKey, options }) => {
    expect(options.queryKey).toEqual(queryKey);
  });

  it.each(lists)(
    '$name GETs $path, forwards the signal, and unwraps data',
    async ({ load, path }) => {
      const signal = new AbortController().signal;
      const rows = [{ id: `${path}-row` }];
      vi.mocked(apiFetch).mockResolvedValue({ data: rows } as never);

      await expect(load(signal)).resolves.toEqual(rows);

      expect(apiFetch).toHaveBeenCalledTimes(1);
      expect(vi.mocked(apiFetch).mock.calls[0]?.[0]).toBe(path);
      expect(vi.mocked(apiFetch).mock.calls[0]?.[2]).toEqual({ signal });
    }
  );

  it('does not fetch import drafts when the hook is disabled', () => {
    vi.mocked(apiFetch).mockResolvedValue({ data: [] } as never);

    const { result } = renderHook(
      () => useGetImportDrafts({ enabled: false }),
      {
        wrapper: HouseholdHookWrapper,
      }
    );

    expect(apiFetch).not.toHaveBeenCalled();
    expect(result.current.data).toBeUndefined();
    expect(result.current.fetchStatus).toBe('idle');
  });

  it('fetches import drafts when the hook is enabled', async () => {
    const rows = [{ id: 'draft-1' }];
    vi.mocked(apiFetch).mockResolvedValue({ data: rows } as never);

    const { result } = renderHook(() => useGetImportDrafts(), {
      wrapper: HouseholdHookWrapper,
    });

    await waitFor(() => {
      expect(result.current.data).toEqual(rows);
    });
    expect(apiFetch).toHaveBeenCalledTimes(1);
    expect(vi.mocked(apiFetch).mock.calls[0]?.[0]).toBe('/api/imports/drafts');
  });
});
