import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Tag } from '@ploutizo/validators';
import { TagForm } from '@/components/settings/TagForm';

const mocks = vi.hoisted(() => ({
  updateMutate: vi.fn(),
}));

vi.mock('@/lib/data-access/tags', () => ({
  useUpdateTag: () => ({ mutateAsync: mocks.updateMutate }),
}));

const tag: Tag = {
  id: 'tag-1',
  orgId: 'org-1',
  name: 'vacation',
  colour: null,
  archivedAt: null,
  createdAt: '2026-01-01T00:00:00.000Z',
};

describe('TagForm', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.updateMutate.mockResolvedValue({ ...tag, name: 'holiday' });
  });

  it('shows the required-name error inline and does not save', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(<TagForm tag={tag} onClose={onClose} />);

    const nameInput = screen.getByLabelText('Name');
    expect(nameInput).toHaveValue('vacation');

    await user.clear(nameInput);

    expect(screen.getByText('Tag name is required.')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Save tag' }));

    expect(mocks.updateMutate).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('renames the tag with the trimmed name and closes on success', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(<TagForm tag={tag} onClose={onClose} />);

    const nameInput = screen.getByLabelText('Name');
    await user.clear(nameInput);
    await user.type(nameInput, ' holiday ');

    await user.click(screen.getByRole('button', { name: 'Save tag' }));

    await waitFor(() => {
      expect(mocks.updateMutate).toHaveBeenCalledWith({ name: 'holiday' });
    });
    await waitFor(() => {
      expect(onClose).toHaveBeenCalledTimes(1);
    });
  });
});
