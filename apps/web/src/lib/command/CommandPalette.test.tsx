import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FileUp, Tags } from 'lucide-react';
import { currentLocation, renderWithRouter } from '@/test/testRouter';
import { makeImportDraftSummary } from '@/components/imports/test-fixtures/importDraft';
import { useGetImportDrafts } from '@/lib/data-access/imports';
import { CommandPalette } from './CommandPalette';
import { CommandPaletteContextProvider } from './useCommandPalette';

const commandMocks = vi.hoisted(() => ({
  drafts: [] as ReturnType<typeof makeImportDraftSummary>[] | undefined,
  query: {} as Record<string, unknown>,
}));

vi.mock('@/lib/data-access/imports', () => ({
  useGetImportDrafts: vi.fn(() => ({
    data: commandMocks.drafts,
    ...commandMocks.query,
  })),
}));

vi.mock('@/lib/command/getCommandGroups', () => ({
  getCommandGroups: (
    _router: unknown,
    drafts: ReturnType<typeof makeImportDraftSummary>[] = []
  ) => {
    const staticGroups = [
      {
        heading: 'Navigation',
        commands: [
          {
            type: 'nav',
            id: 'nav-dashboard',
            label: 'Dashboard',
            to: '/dashboard',
            icon: FileUp,
          },
        ],
      },
      {
        heading: 'Settings',
        commands: [
          {
            type: 'nav',
            id: 'nav-settings-categories',
            label: 'Categories & Tags',
            to: '/settings/categories',
            icon: Tags,
          },
        ],
      },
    ];

    if (drafts.length === 0) return staticGroups;

    return [
      {
        heading: 'Continue Import',
        commands: drafts.map((draft) => ({
          type: 'import-draft',
          id: `import-draft-${draft.id}`,
          label: 'Visa · ••1234 — august.csv',
          draftId: draft.id,
          icon: FileUp,
        })),
      },
      ...staticGroups,
    ];
  },
}));

const draft = makeImportDraftSummary();

const palette = (open = true) => (
  <CommandPaletteContextProvider value={{ open, setOpen: vi.fn() }}>
    <CommandPalette />
  </CommandPaletteContextProvider>
);
const renderPalette = (open = true) =>
  renderWithRouter(palette(open), { at: '/dashboard' });

const failDrafts = (refetch = vi.fn(() => Promise.resolve({}))) => {
  commandMocks.drafts = undefined;
  commandMocks.query = { isFetchedAfterMount: true, refetch };
  return refetch;
};

describe('CommandPalette', () => {
  beforeEach(() => {
    Element.prototype.scrollIntoView = vi.fn();
    commandMocks.drafts = [];
    commandMocks.query = { isFetchedAfterMount: true };
    vi.mocked(useGetImportDrafts).mockClear();
  });

  it('only subscribes to drafts while the palette is open', async () => {
    await renderPalette(false);
    expect(useGetImportDrafts).toHaveBeenCalledWith({ enabled: false });

    vi.mocked(useGetImportDrafts).mockClear();
    await renderPalette(true);
    expect(useGetImportDrafts).toHaveBeenCalledWith({ enabled: true });
  });

  it('places Continue Import first and resumes the draft', async () => {
    const user = userEvent.setup();
    commandMocks.drafts = [draft];
    const { router } = await await renderPalette();

    const headings = [...document.querySelectorAll('[cmdk-group-heading]')].map(
      (heading) => heading.textContent
    );
    expect(headings).toEqual(['Continue Import', 'Navigation', 'Settings']);

    await user.click(screen.getByText('Visa · ••1234 — august.csv'));

    await waitFor(() =>
      expect(currentLocation(router).pathname).toBe(`/import/${draft.id}`)
    );
  });

  it('says nothing about drafts while they load for the first time', async () => {
    commandMocks.drafts = undefined;
    commandMocks.query = { isFetchedAfterMount: false, isFetching: true };
    await renderPalette();

    expect(screen.queryByText(/Couldn't/)).not.toBeInTheDocument();
  });

  it('says the drafts failed, and keeps the other commands working', async () => {
    const user = userEvent.setup();
    const refetch = failDrafts();
    const { router } = await await renderPalette();

    expect(screen.getByRole('alert')).toHaveTextContent(
      "Couldn't load import drafts"
    );
    await user.type(screen.getByRole('combobox'), 'categ{Enter}');

    await waitFor(() =>
      expect(currentLocation(router).pathname).toBe('/settings/categories')
    );
    expect(refetch).not.toHaveBeenCalled();
  });

  it('keeps saying so when a search matches no command', async () => {
    const user = userEvent.setup();
    failDrafts();
    await renderPalette();
    await user.type(screen.getByRole('combobox'), 'august');

    expect(screen.getByText("Couldn't load import drafts")).toBeVisible();
  });

  it('loads the drafts again from the keyboard, then goes back to the search', async () => {
    const user = userEvent.setup();
    let finish = (_result: object) => {};
    const refetch = failDrafts(
      vi.fn(() => new Promise<object>((resolve) => (finish = resolve)))
    );
    const { rerender, router } = await await renderPalette();
    await user.type(screen.getByRole('combobox'), 'aug');
    await user.tab();
    const retry = screen.getByRole('button', { name: 'Try again' });
    expect(retry).toHaveFocus();
    await user.keyboard('{Enter}');

    expect(refetch).toHaveBeenCalledOnce();
    expect(currentLocation(router).pathname).toBe('/dashboard');
    commandMocks.query = { ...commandMocks.query, isFetching: true };
    await rerender(palette());
    expect(retry).toHaveFocus();
    expect(retry).toHaveAttribute('aria-disabled', 'true');

    commandMocks.drafts = [draft];
    await rerender(palette());
    finish({ data: [draft] });

    expect(await screen.findByText('Visa · ••1234 — august.csv')).toBeVisible();
    expect(screen.queryByText(/Couldn't/)).not.toBeInTheDocument();
    const input = screen.getByRole('combobox');
    await waitFor(() => expect(input).toHaveFocus());
    expect(input).toHaveValue('aug');
  });
});
