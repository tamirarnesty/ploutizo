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

const makeTag = (name: string): Tag => ({
  id: 'tag_1',
  orgId: 'org_1',
  name,
  colour: null,
  archivedAt: null,
  createdAt: '2026-01-01T00:00:00.000Z',
});

describe('TagForm', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.renameMutate.mockResolvedValue(makeTag('renamed'));
  });

  it('prefills the current name and renames with the trimmed value on save', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(<TagForm tag={makeTag('vacation')} onClose={onClose} />);

    const input = screen.getByLabelText('Name');
    expect(input).toHaveValue('vacation');

    await user.click(input);
    await user.clear(input);
    await user.type(input, '  renamed  ');
    await user.click(screen.getByRole('button', { name: 'Save tag' }));

    expect(mocks.renameMutate).toHaveBeenCalledWith({ name: 'renamed' });
    expect(onClose).toHaveBeenCalled();
  });

  it('shows an inline error and does not rename when the name is empty', async () => {
    const user = userEvent.setup();
    render(<TagForm tag={makeTag('vacation')} onClose={vi.fn()} />);

    const input = screen.getByLabelText('Name');
    await user.click(input);
    await user.clear(input);

    expect(await screen.findByText('Tag name is required.')).toBeVisible();

    await user.click(screen.getByRole('button', { name: 'Save tag' }));

    expect(mocks.renameMutate).not.toHaveBeenCalled();
  });

  it('shows an inline error and does not rename when the name is only whitespace', async () => {
    const user = userEvent.setup();
    render(<TagForm tag={makeTag('vacation')} onClose={vi.fn()} />);

    const input = screen.getByLabelText('Name');
    await user.click(input);
    await user.clear(input);
    await user.type(input, '   ');

    expect(await screen.findByText('Tag name is required.')).toBeVisible();

    await user.click(screen.getByRole('button', { name: 'Save tag' }));

    expect(mocks.renameMutate).not.toHaveBeenCalled();
  });
});
