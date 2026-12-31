import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiReply, fakeApi } from '@/test/fakeApi';
import type { ApiAnswer } from '@/test/fakeApi';
import { InviteMemberForm } from './InviteMemberForm';
import { MembersInviteFocusProvider } from './members-invite-focus';

const { toast } = vi.hoisted(() => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));
vi.mock('@ploutizo/ui/components/sonner-api', () => ({ toast }));

const renderForm = () => {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MembersInviteFocusProvider>
        <InviteMemberForm />
      </MembersInviteFocusProvider>
    </QueryClientProvider>
  );
  return {
    user: userEvent.setup(),
    email: screen.getByLabelText('Invite member'),
    send: screen.getByRole('button', { name: 'Send invite' }),
  };
};

/** Answers each invite the form sends. */
const invite = vi.fn<ApiAnswer>();

describe('InviteMemberForm', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    invite.mockReset();
    fakeApi.answer = invite;
  });

  it.each([
    { typed: '', message: 'Enter an email address.' },
    { typed: 'grace', message: 'Enter a valid email address.' },
  ])(
    'asks for an email address when "$typed" is sent, until it changes',
    async ({ typed, message }) => {
      const { user, email, send } = renderForm();

      if (typed) await user.type(email, typed);
      await user.click(send);
      expect(await screen.findByRole('alert')).toHaveTextContent(message);
      expect(invite).not.toHaveBeenCalled();

      await user.click(email);
      await user.tab();
      expect(screen.getByRole('alert')).toHaveTextContent(message);

      await user.type(email, 'g');
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    }
  );

  it.each([
    ['ALREADY_MEMBER', 'Already a member of this household.'],
    ['INVITATION_PENDING', 'An invitation is already pending for this email.'],
    ['QUOTA_EXCEEDED', 'Member limit reached for this household.'],
    ['INVALID_EMAIL', 'Enter a valid email address.'],
    ['UNKNOWN', "Couldn't send the invite. Try again."],
  ])(
    'shows %s under the email, without a toast, until the email changes',
    async (code, message) => {
      const { user, email, send } = renderForm();
      invite.mockReturnValueOnce(new ApiReply(400, { error: { code } }));

      await user.type(email, 'grace@example.com');
      await user.click(send);
      expect(await screen.findByRole('alert')).toHaveTextContent(message);
      expect(toast.error).not.toHaveBeenCalled();

      await user.click(email);
      await user.tab();
      expect(screen.getByRole('alert')).toHaveTextContent(message);
      expect(email).toHaveValue('grace@example.com');

      await user.type(email, 'x');
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    }
  );

  it('sends the same email again after the network fails', async () => {
    const { user, email, send } = renderForm();
    invite
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce(undefined);

    await user.type(email, 'grace@example.com');
    await user.click(send);
    expect(await screen.findByRole('alert')).toHaveTextContent(
      "Couldn't send the invite. Try again."
    );

    await user.click(send);
    await waitFor(() => expect(email).toHaveValue(''));
    expect(invite).toHaveBeenCalledTimes(2);
    expect(invite.mock.calls[1]).toEqual(invite.mock.calls[0]);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(toast.success).toHaveBeenCalledExactlyOnceWith(
      'Invite sent to grace@example.com.'
    );
  });

  it('sends one request however often it is pressed, then empties the field', async () => {
    const { user, email, send } = renderForm();
    let finishSend = () => {};
    invite.mockReturnValueOnce(
      new Promise<void>((resolve) => {
        finishSend = resolve;
      })
    );

    await user.type(email, 'grace@example.com');
    await user.dblClick(send);
    await user.type(email, '{Enter}{Enter}');
    expect(send).toBeDisabled();
    expect(invite).toHaveBeenCalledOnce();

    finishSend();
    await waitFor(() => expect(email).toHaveValue(''));
    expect(toast.success).toHaveBeenCalledExactlyOnceWith(
      'Invite sent to grace@example.com.'
    );
    expect(send).toBeEnabled();
  });
});
