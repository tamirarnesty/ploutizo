import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Tag } from '@ploutizo/validators';
import { TagForm } from '@/components/settings/TagForm';

const mocks = vi.hoisted(() => ({
  updateMutate: vi.fn(),
}));

vi.mock('@/lib/data-access/tags', () => ({
  useUpdateTag: () => ({ mutateAsync: mocks.updateMutate }),
  useRenameTag: () => ({ mutateAsync: mocks.updateMutate }),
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
    mocks.updateMutate.mockResolvedValue({ ...tag, name: 'holiday' });
  });

  it('submits the trimmed new name on save', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(<TagForm tag={tag} onClose={onClose} />);

    const input = screen.getByLabelText('Name');
    expect(input).toHaveValue('vacation');

    await user.clear(input);
    await user.type(input, ' holiday ');
    await user.click(screen.getByRole('button', { name: 'Save tag' }));

    expect(mocks.updateMutate).toHaveBeenCalledWith({ name: 'holiday' });
    expect(onClose).toHaveBeenCalled();
  });

  it('shows a validation error inline when the name is cleared', async () => {
    const user = userEvent.setup();
    render(<TagForm tag={tag} onClose={vi.fn()} />);

    const input = screen.getByLabelText('Name');
    await user.clear(input);

    expect(screen.getByText('Tag name is required.')).toBeInTheDocument();
  });

  it('does not submit when the name is empty', async () => {
    const user = userEvent.setup();
    render(<TagForm tag={tag} onClose={vi.fn()} />);

    await user.clear(screen.getByLabelText('Name'));
    await user.click(screen.getByRole('button', { name: 'Save tag' }));

    expect(mocks.updateMutate).not.toHaveBeenCalled();
    expect(screen.getByText('Tag name is required.')).toBeInTheDocument();
  });
});
