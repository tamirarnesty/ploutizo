import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { MerchantRule } from '@ploutizo/validators';
import { ApiReply, fakeApi } from '@/test/fakeApi';
import type { ApiAnswer } from '@/test/fakeApi';
import { RuleForm } from './RuleForm';

/** Answers each save of the rule; reads find empty lists. */
const sendRule = vi.fn<ApiAnswer>();

beforeEach(() => {
  sendRule.mockReset();
  fakeApi.answer = (request) =>
    request.method === 'GET' ? { data: [] } : sendRule(request);
});

const INVALID = "This pattern isn't valid. Check the brackets and slashes.";

const regexRule: MerchantRule = {
  id: 'rule-1',
  orgId: 'org-1',
  pattern: '^A',
  matchType: 'regex',
  renameTo: null,
  categoryId: null,
  assigneeId: null,
  priority: 0,
  createdAt: '2026-01-01T00:00:00.000Z',
};

const renderForm = (rule: MerchantRule | null) => {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <RuleForm rule={rule} onClose={vi.fn()} />
    </QueryClientProvider>
  );
  return {
    user: userEvent.setup(),
    pattern: screen.getByRole('textbox', { name: 'Pattern' }),
    save: screen.getByRole('button', { name: 'Save rule' }),
  };
};

describe('RuleForm', () => {
  it('asks for the text to match and moves focus to it', async () => {
    const { user, pattern, save } = renderForm(null);
    await user.click(save);

    await vi.waitFor(() => expect(pattern).toHaveFocus());
    expect(pattern).toHaveAccessibleDescription('Enter the text to match.');
    expect(sendRule).not.toHaveBeenCalled();
  });

  it('clears an invalid pattern message as soon as the pattern is right', async () => {
    const { user, pattern } = renderForm(regexRule);
    await user.type(pattern, '(');
    expect(pattern).toHaveAccessibleDescription('');
    await user.tab();
    expect(pattern).toHaveAccessibleDescription(INVALID);

    await user.type(pattern, 'B');
    expect(pattern).toHaveAccessibleDescription(INVALID);
    await user.type(pattern, ')');
    expect(pattern).toHaveAccessibleDescription('');
  });

  it('moves focus to a pattern that the server rejects', async () => {
    sendRule.mockReturnValue(
      new ApiReply(400, { error: { code: 'INVALID_REGEX' } })
    );
    const { user, pattern, save } = renderForm(regexRule);
    await user.click(save);

    await vi.waitFor(() =>
      expect(pattern).toHaveAccessibleDescription(INVALID)
    );
    expect(pattern).toHaveFocus();

    await user.tab();
    expect(pattern).toHaveAccessibleDescription(INVALID);
    await user.type(pattern, 'B');
    expect(pattern).toHaveAccessibleDescription('');
  });

  it('lets a rejected pattern be saved once the match type makes it right', async () => {
    sendRule.mockReturnValueOnce(
      new ApiReply(400, { error: { code: 'INVALID_REGEX' } })
    );
    const { user, pattern, save } = renderForm(regexRule);
    await user.click(save);
    await vi.waitFor(() =>
      expect(pattern).toHaveAccessibleDescription(INVALID)
    );
    expect(save).toBeDisabled();

    const [matchType] = screen.getAllByRole('combobox');
    await user.click(matchType);
    await user.click(await screen.findByRole('option', { name: 'Contains' }));
    expect(pattern).toHaveAccessibleDescription('');
    expect(save).toBeEnabled();
  });
});
