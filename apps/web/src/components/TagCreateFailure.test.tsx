import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Toaster } from '@ploutizo/ui/components/sonner';
import { toast } from '@ploutizo/ui/components/sonner-api';
import { createTagSchema } from '@ploutizo/validators';
import { getQueryClient } from '@/lib/queryClient';
import { fakeApi } from '@/test/fakeApi';
import type { ApiAnswer } from '@/test/fakeApi';
import { mockTag } from '@/test/overlayFixtures';
import { TagsSettingsSection } from './settings/TagsSettingsSection';
import { TransactionTagPicker } from './transactions/TransactionTagPicker';

const server = {
  failing: true,
  answer: Promise.resolve(),
};

const respond: ApiAnswer = async ({ method, body }) => {
  if (method !== 'POST') return { data: [] };
  await server.answer;
  if (server.failing) throw new Error('made-up failure');
  const { name } = createTagSchema.parse(body);
  return { data: { ...mockTag(), name } };
};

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
    fakeApi.answer = respond;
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
