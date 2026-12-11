import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Tag } from '@ploutizo/validators';
import { TagForm } from '@/components/settings/TagForm';

const mocks = vi.hoisted(() => ({
  updateMutate: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('@/lib/data-access/tags', () => ({
  useUpdateTag: () => ({ mutateAsync: mocks.updateMutate }),
}));

const tag: Tag = {
  id: 'tag-1',
  orgId: 'org_1',
  name: 'vacation',
  colour: null,
  archivedAt: null,
  createdAt: '2026-01-01T00:00:00.000Z',
};

describe('TagForm', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.updateMutate.mockResolvedValue(undefined);
  });

  it('prefills the tag name and renames with the trimmed name on save', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(<TagForm tag={tag} onClose={onClose} />);

    const input = screen.getByLabelText('Name');
    expect(input).toHaveValue('vacation');

    await user.clear(input);
    await user.type(input, '  travel  ');
    await user.click(screen.getByRole('button', { name: 'Save tag' }));

    expect(mocks.updateMutate).toHaveBeenCalledWith({ name: 'travel' });
    expect(onClose).toHaveBeenCalled();
  });

  it('shows an inline error and does not rename when the name is empty', async () => {
    const user = userEvent.setup();
    render(<TagForm tag={tag} onClose={vi.fn()} />);

    await user.clear(screen.getByLabelText('Name'));
    await user.click(screen.getByRole('button', { name: 'Save tag' }));

    expect(screen.getByText('Tag name is required.')).toBeInTheDocument();
    expect(mocks.updateMutate).not.toHaveBeenCalled();
  });

  it('shows an inline error when the name is only whitespace', async () => {
    const user = userEvent.setup();
    render(<TagForm tag={tag} onClose={vi.fn()} />);

    const input = screen.getByLabelText('Name');
    await user.clear(input);
    await user.type(input, '   ');
    await user.click(screen.getByRole('button', { name: 'Save tag' }));

    expect(screen.getByText('Tag name is required.')).toBeInTheDocument();
    expect(mocks.updateMutate).not.toHaveBeenCalled();
  });
});
