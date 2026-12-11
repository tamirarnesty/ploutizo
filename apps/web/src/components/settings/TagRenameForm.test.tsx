import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Tag } from '@ploutizo/validators';
import { TagRenameForm } from '@/components/settings/TagRenameForm';

const mocks = vi.hoisted(() => ({
  updateMutate: vi.fn(),
}));

vi.mock('@/lib/data-access/tags', () => ({
  useUpdateTag: () => ({ mutateAsync: mocks.updateMutate }),
}));

const mockTag: Tag = {
  id: 'tag_1',
  orgId: 'org-1',
  name: 'vacation',
  colour: null,
  archivedAt: null,
  createdAt: '2026-01-01T00:00:00.000Z',
};

describe('TagRenameForm', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.updateMutate.mockResolvedValue({ ...mockTag, name: 'renamed' });
  });

  it('prefills the tag name and submits the trimmed name on save', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(<TagRenameForm tag={mockTag} onClose={onClose} />);

    const input = screen.getByLabelText('Name');
    expect(input).toHaveValue('vacation');

    await user.clear(input);
    await user.type(input, '  renamed  ');
    await user.click(screen.getByRole('button', { name: 'Save tag' }));

    expect(mocks.updateMutate).toHaveBeenCalledWith({ name: 'renamed' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('shows a validation error inline when the name is cleared', async () => {
    const user = userEvent.setup();
    render(<TagRenameForm tag={mockTag} onClose={vi.fn()} />);

    const input = screen.getByLabelText('Name');
    await user.clear(input);

    expect(screen.getByText('Tag name is required.')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Save tag' }));

    expect(mocks.updateMutate).not.toHaveBeenCalled();
  });
});
