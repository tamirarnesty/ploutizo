import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { Tag } from '@ploutizo/validators';
import { TagRenameDialog } from '@/components/settings/TagRenameDialog';
import { expectOverlayMounted } from '@/test/overlayCloseContract';

vi.mock('@/components/settings/TagRenameForm', () => ({
  TagRenameForm: () => <div data-testid="tag-rename-form" />,
}));

const mockTag: Tag = {
  id: 'tag_1',
  orgId: 'org-1',
  name: 'vacation',
  colour: null,
  archivedAt: null,
  createdAt: '2026-01-01T00:00:00.000Z',
};

describe('TagRenameDialog overlay contract', () => {
  it('keeps dialog content mounted through the close animation', () => {
    const { rerender } = render(
      <TagRenameDialog open onOpenChange={vi.fn()} tag={mockTag} />
    );

    expect(screen.getByTestId('tag-rename-form')).toBeInTheDocument();
    expect(screen.getByText('Rename tag')).toBeInTheDocument();

    rerender(
      <TagRenameDialog open={false} onOpenChange={vi.fn()} tag={mockTag} />
    );

    expectOverlayMounted('dialog');
    expect(screen.getByTestId('tag-rename-form')).toBeInTheDocument();
    expect(screen.getByText('Rename tag')).toBeInTheDocument();
  });
});
