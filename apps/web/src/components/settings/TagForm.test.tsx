import { render, screen } from '@testing-library/react';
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
  orgId: 'org_1',
  name: 'vacation',
  colour: null,
  archivedAt: null,
  createdAt: '2026-01-01T00:00:00.000Z',
};

describe('TagForm', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.renameMutate.mockResolvedValue({ ...tag, name: 'holiday' });
  });

  it('prefills the tag name and submits the trimmed rename', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(<TagForm tag={tag} onClose={onClose} />);

    const input = screen.getByLabelText('Name');
    expect(input).toHaveValue('vacation');

    await user.clear(input);
    await user.type(input, '  holiday  ');
    await user.click(screen.getByRole('button', { name: 'Save tag' }));

    expect(mocks.renameMutate).toHaveBeenCalledWith({
      id: 'tag_1',
      name: 'holiday',
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('shows an inline error and does not submit when the name is blank', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(<TagForm tag={tag} onClose={onClose} />);

    const input = screen.getByLabelText('Name');
    await user.clear(input);

    expect(screen.getByText('Tag name is required.')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Save tag' }));

    expect(mocks.renameMutate).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });
});
