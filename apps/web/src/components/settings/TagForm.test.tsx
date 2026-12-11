import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Tag } from '@ploutizo/validators';
import { TagForm } from '@/components/settings/TagForm';

const mocks = vi.hoisted(() => ({
  renameMutate: vi.fn(),
  renameHookIds: [] as string[],
}));

vi.mock('@/lib/data-access/tags', () => ({
  useRenameTag: (id?: string) => {
    mocks.renameHookIds.push(id ?? '');
    return { mutateAsync: mocks.renameMutate };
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
    mocks.renameHookIds.length = 0;
    mocks.renameMutate.mockResolvedValue({ ...tag, name: 'trip' });
  });

  it('prefills the current name and saves the trimmed rename', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(<TagForm tag={tag} onClose={onClose} />);

    const input = screen.getByLabelText('Name');
    expect(input).toHaveValue('vacation');
    expect(mocks.renameHookIds).toContain('tag_1');

    await user.clear(input);
    await user.type(input, '  trip  ');
    await user.click(screen.getByRole('button', { name: 'Save tag' }));

    expect(mocks.renameMutate).toHaveBeenCalledWith({ name: 'trip' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('shows an inline validation error for an empty name', async () => {
    const user = userEvent.setup();
    render(<TagForm tag={tag} onClose={vi.fn()} />);

    await user.clear(screen.getByLabelText('Name'));

    expect(
      await screen.findByText('Tag name is required.')
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Save tag' }));

    expect(mocks.renameMutate).not.toHaveBeenCalled();
  });
});
