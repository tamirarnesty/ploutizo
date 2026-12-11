import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Tag } from '@ploutizo/validators';
import { TagForm } from '@/components/settings/TagForm';

const mocks = vi.hoisted(() => ({
  renameMutate: vi.fn(),
}));

vi.mock('@/lib/data-access/tags', () => ({
  useRenameTag: () => ({ mutateAsync: mocks.renameMutate }),
}));

const tag: Tag = {
  id: 'tag_1',
  orgId: 'org_a',
  name: 'vacation',
  colour: null,
  archivedAt: null,
  createdAt: '2026-01-01T00:00:00.000Z',
};

describe('TagForm', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.renameMutate.mockResolvedValue({ ...tag, name: 'travel' });
  });

  it('submits the trimmed new name and closes on success', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(<TagForm tag={tag} onClose={onClose} />);

    const input = screen.getByLabelText('Name');
    expect(input).toHaveValue('vacation');

    await user.clear(input);
    await user.type(input, '  travel  ');
    await user.click(screen.getByRole('button', { name: 'Save tag' }));

    await waitFor(() => {
      expect(mocks.renameMutate).toHaveBeenCalledWith({ name: 'travel' });
    });
    await waitFor(() => {
      expect(onClose).toHaveBeenCalledTimes(1);
    });
  });

  it('shows a validation error inline when the name is empty', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(<TagForm tag={tag} onClose={onClose} />);

    await user.clear(screen.getByLabelText('Name'));
    await user.click(screen.getByRole('button', { name: 'Save tag' }));

    expect(
      await screen.findByText('Tag name is required.')
    ).toBeInTheDocument();
    expect(mocks.renameMutate).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });
});
