import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Toaster } from '@ploutizo/ui/components/sonner';
import { toast } from '@ploutizo/ui/components/sonner-api';
import { getQueryClient } from '@/lib/queryClient';
import type * as QueryClientModule from '@/lib/queryClient';
import { TagsSettingsSection } from './settings/TagsSettingsSection';
import { TransactionTagPicker } from './transactions/TransactionTagPicker';

const server = vi.hoisted(() => ({
  failing: true,
  answer: Promise.resolve(),
}));

vi.mock('@/lib/queryClient', async (importOriginal) => ({
  ...(await importOriginal<typeof QueryClientModule>()),
  apiFetch: async (_path: string, _schema: unknown, options?: RequestInit) => {
    if (options?.method !== 'POST') return { data: [] };
    await server.answer;
    if (server.failing) throw new Error('made-up failure');
    const { name } = JSON.parse(options.body as string);
    return { data: { id: 'tag_1', name, archivedAt: null } };
  },
}));

const FAILED = "Couldn't create the tag. Try again.";

describe.each([
  { where: 'settings', Field: () => <TagsSettingsSection /> },
  {
    where: 'the transaction form',
    Field: () => <TransactionTagPicker value={[]} onChange={vi.fn()} />,
  },
])('Creating a tag from $where', ({ Field }) => {
  beforeEach(() => {
    getQueryClient().clear();
    server.failing = true;
    server.answer = Promise.resolve();
  });
  afterEach(() => {
    toast.dismiss();
  });

  const renderField = async () => {
    render(
      <QueryClientProvider client={getQueryClient()}>
        <Field />
        <Toaster />
      </QueryClientProvider>
    );
    const input = await screen.findByRole('combobox');
    await waitFor(() => expect(input).toBeEnabled());
    return input;
  };

  it('keeps the typed name when it fails, also once the message is dismissed', async () => {
    const user = userEvent.setup();
    const input = await renderField();
    await user.type(input, 'Holiday');
    await user.click(await screen.findByText('Create "Holiday"'));

    expect(await screen.findByText(FAILED)).toBeInTheDocument();
    await waitFor(() => expect(input).toHaveValue('Holiday'));

    await user.click(screen.getByRole('button', { name: 'Close toast' }));
    await waitFor(() =>
      expect(screen.queryByText(FAILED)).not.toBeInTheDocument()
    );
    expect(input).toHaveValue('Holiday');
  });

  it('keeps a name typed while another tag is being created', async () => {
    const user = userEvent.setup();
    server.failing = false;
    const input = await renderField();
    let answer!: () => void;
    server.answer = new Promise((resolve) => (answer = resolve));
    await user.type(input, 'Holiday');
    await user.click(await screen.findByText('Create "Holiday"'));
    await user.clear(input);
    await user.type(input, 'Cottage');

    expect(getQueryClient().isMutating()).toBe(1);
    answer();
    await waitFor(() => expect(getQueryClient().isMutating()).toBe(0));
    expect(input).toHaveValue('Cottage');
  });

  it('clears the name once the tag is created', async () => {
    const user = userEvent.setup();
    server.failing = false;
    const input = await renderField();
    await user.type(input, 'Holiday{Enter}');
    await waitFor(() => expect(input).toHaveValue(''));
  });
});
