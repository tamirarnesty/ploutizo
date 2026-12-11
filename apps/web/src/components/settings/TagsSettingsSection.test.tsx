import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { Tag } from '@ploutizo/validators';
import { TagsSettingsSection } from '@/components/settings/TagsSettingsSection';

const mocks = vi.hoisted(() => ({
  tags: [
    {
      id: 'tag_1',
      orgId: 'org_a',
      name: 'vacation',
      colour: null,
      archivedAt: null,
      createdAt: '2026-01-01T00:00:00.000Z',
    },
    {
      id: 'tag_2',
      orgId: 'org_a',
      name: 'work',
      colour: null,
      archivedAt: null,
      createdAt: '2026-01-01T00:00:00.000Z',
    },
  ] as Tag[],
  createMutate: vi.fn(),
  archiveMutate: vi.fn(),
}));

vi.mock('@/lib/data-access/tags', () => ({
  useGetTags: () => ({ data: mocks.tags, isLoading: false }),
  useCreateTag: () => ({ mutate: mocks.createMutate, isPending: false }),
  useArchiveTag: () => ({ mutate: mocks.archiveMutate }),
  useRenameTag: () => ({ mutateAsync: vi.fn() }),
}));

vi.mock('@/components/settings/TagDialog', () => ({
  TagDialog: ({
    open,
    onOpenChange,
    tag,
  }: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    tag: Tag | null;
  }) =>
    open ? (
      <div data-testid="tag-dialog">
        <span>{tag?.name}</span>
        <button type="button" onClick={() => onOpenChange(false)}>
          Close dialog
        </button>
      </div>
    ) : (
      <div data-testid="tag-dialog-closed" data-tag-name={tag?.name ?? ''} />
    ),
}));

describe('TagsSettingsSection rename', () => {
  it('opens the rename dialog for the edited tag and resets entity on next open', async () => {
    const user = userEvent.setup();
    render(<TagsSettingsSection />);

    const editButtons = screen.getAllByRole('button', { name: 'Edit' });
    expect(editButtons).toHaveLength(2);

    await user.click(editButtons[0]);
    expect(screen.getByTestId('tag-dialog')).toHaveTextContent('vacation');

    await user.click(screen.getByRole('button', { name: 'Close dialog' }));
    expect(screen.getByTestId('tag-dialog-closed')).toHaveAttribute(
      'data-tag-name',
      'vacation'
    );

    await user.click(editButtons[1]);
    expect(screen.getByTestId('tag-dialog')).toHaveTextContent('work');
  });
});
