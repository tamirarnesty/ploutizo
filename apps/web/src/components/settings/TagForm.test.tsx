import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Tag } from '@ploutizo/validators';
import { TagForm } from '@/components/settings/TagForm';

const mocks = vi.hoisted(() => ({
  updateMutate: vi.fn(),
  updateHookIds: [] as string[],
}));

vi.mock('@/lib/data-access/tags', () => ({
  useUpdateTag: (id: string) => {
    mocks.updateHookIds.push(id);
    return { mutateAsync: mocks.updateMutate };
  },
  useRenameTag: (id: string) => {
    mocks.updateHookIds.push(id);
    return { mutateAsync: mocks.updateMutate };
  },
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
    mocks.updateHookIds.length = 0;
    mocks.updateMutate.mockResolvedValue({ ...tag, name: 'holiday' });
  });

  it('prefills the tag name and renames with the update hook', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(<TagForm tag={tag} onClose={onClose} />);

    expect(mocks.updateHookIds).toContain('tag_1');
    expect(screen.getByLabelText('Name')).toHaveValue('vacation');

    await user.clear(screen.getByLabelText('Name'));
    await user.type(screen.getByLabelText('Name'), '  holiday  ');
    await user.click(screen.getByRole('button', { name: 'Save tag' }));

    expect(mocks.updateMutate).toHaveBeenCalledWith({ name: 'holiday' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('shows an inline validation error and does not rename a blank name', async () => {
    const user = userEvent.setup();
    render(<TagForm tag={tag} onClose={vi.fn()} />);

    await user.clear(screen.getByLabelText('Name'));
    await user.click(screen.getByRole('button', { name: 'Save tag' }));

    expect(screen.getByText('Tag name is required.')).toBeInTheDocument();
    expect(mocks.updateMutate).not.toHaveBeenCalled();
  });

  it('shows an inline validation error for a whitespace-only name', async () => {
    const user = userEvent.setup();
    render(<TagForm tag={tag} onClose={vi.fn()} />);

    await user.clear(screen.getByLabelText('Name'));
    await user.type(screen.getByLabelText('Name'), '   ');
    await user.click(screen.getByRole('button', { name: 'Save tag' }));

    expect(screen.getByText('Tag name is required.')).toBeInTheDocument();
    expect(mocks.updateMutate).not.toHaveBeenCalled();
  });
});
