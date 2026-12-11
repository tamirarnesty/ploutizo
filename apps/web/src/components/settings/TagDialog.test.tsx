import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { Tag } from '@ploutizo/validators';
import { TagDialog } from '@/components/settings/TagDialog';
import { expectOverlayMounted } from '@/test/overlayCloseContract';

vi.mock('@/components/settings/TagForm', () => ({
  TagForm: ({ tag }: { tag: Tag | null }) => (
    <div data-testid="tag-form">{tag?.name}</div>
  ),
}));

const mockTag: Tag = {
  id: 'tag-1',
  orgId: 'org-1',
  name: 'vacation',
  colour: null,
  archivedAt: null,
  createdAt: '2026-01-01T00:00:00.000Z',
};

describe('TagDialog overlay contract', () => {
  it('keeps dialog content mounted through the close animation', () => {
    const { rerender } = render(
      <TagDialog open onOpenChange={vi.fn()} tag={mockTag} />
    );

    expect(screen.getByTestId('tag-form')).toBeInTheDocument();
    expect(screen.getByText('Edit tag')).toBeInTheDocument();

    rerender(<TagDialog open={false} onOpenChange={vi.fn()} tag={mockTag} />);

    expectOverlayMounted('dialog');
    expect(screen.getByTestId('tag-form')).toBeInTheDocument();
    expect(screen.getByText('Edit tag')).toBeInTheDocument();
    expect(screen.getByTestId('tag-form')).toHaveTextContent('vacation');
  });
});
