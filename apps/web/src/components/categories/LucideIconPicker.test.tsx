import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  Dialog,
  DialogContent,
  DialogTitle,
} from '@ploutizo/ui/components/dialog';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LucideIconPicker } from '@/components/categories/LucideIconPicker';
import { mockGridPickerHeight } from '@/test/gridPicker';

beforeEach(() => {
  mockGridPickerHeight();
});

describe('LucideIconPicker', () => {
  it('finds icons when searching with PascalCase names', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();

    render(<LucideIconPicker value={null} onChange={onChange} />);

    await user.click(screen.getByRole('combobox', { name: 'Select icon' }));
    await user.type(
      await screen.findByPlaceholderText('Search icons…'),
      'ShoppingCart'
    );
    await user.click(screen.getByRole('gridcell', { name: 'ShoppingCart' }));

    expect(onChange).toHaveBeenCalledWith('ShoppingCart');
  });

  it('clears search when the popover reopens', async () => {
    const user = userEvent.setup();

    render(<LucideIconPicker value={null} onChange={vi.fn()} />);

    const trigger = screen.getByRole('combobox', { name: 'Select icon' });
    await user.click(trigger);
    await user.type(
      await screen.findByPlaceholderText('Search icons…'),
      'anchor'
    );
    await user.click(screen.getByRole('gridcell', { name: 'Anchor' }));
    await user.click(trigger);

    expect(await screen.findByPlaceholderText('Search icons…')).toHaveValue('');
  });

  it('virtualizes the full catalog instead of mounting every icon at once', async () => {
    const user = userEvent.setup();

    render(<LucideIconPicker value={null} onChange={vi.fn()} />);

    await user.click(screen.getByRole('combobox', { name: 'Select icon' }));

    expect((await screen.findAllByRole('gridcell')).length).toBeLessThan(100);
  });

  it('closes only the picker on Escape and returns to its trigger', async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();

    render(
      <Dialog open onOpenChange={onOpenChange}>
        <DialogContent>
          <DialogTitle>Edit category</DialogTitle>
          <LucideIconPicker value="Anchor" onChange={vi.fn()} />
        </DialogContent>
      </Dialog>
    );

    const trigger = screen.getByRole('combobox', { name: 'Anchor' });
    await user.click(trigger);
    await screen.findByRole('gridcell', { name: 'Anchor', selected: true });
    await user.keyboard('{ArrowDown}{Escape}');

    await waitFor(() => expect(trigger).toHaveFocus());
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it('marks every icon that shares the chosen name as selected', async () => {
    const user = userEvent.setup();
    render(<LucideIconPicker value="ArrowDown01" onChange={vi.fn()} />);

    await user.click(screen.getByRole('combobox', { name: 'ArrowDown01' }));
    await user.type(
      await screen.findByPlaceholderText('Search icons…'),
      'ArrowDown01'
    );

    expect(
      await screen.findAllByRole('gridcell', {
        name: 'ArrowDown01',
        selected: true,
      })
    ).toHaveLength(2);
  });

  it('names the selected icon when someone points at it, not on opening', async () => {
    const user = userEvent.setup();
    render(<LucideIconPicker value="Anchor" onChange={vi.fn()} />);

    await user.click(screen.getByRole('combobox', { name: 'Anchor' }));
    const option = await screen.findByRole('gridcell', { name: 'Anchor' });
    await waitFor(() => expect(option).toHaveAttribute('data-highlighted'));
    expect(screen.getAllByText('Anchor')).toHaveLength(1);

    await user.hover(option);

    expect(screen.getAllByText('Anchor')).toHaveLength(2);
  });

  it('picks the first match when someone searches and presses Enter', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<LucideIconPicker value="Anchor" onChange={onChange} />);

    await user.click(screen.getByRole('combobox', { name: 'Anchor' }));
    await user.type(
      await screen.findByPlaceholderText('Search icons…'),
      'shopping-c{Enter}'
    );

    expect(onChange).toHaveBeenCalledExactlyOnceWith('ShoppingCartMinus');
  });

  it('keeps the icon when nothing matches and someone presses Enter', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const onSubmit = vi.fn();
    render(
      <form onSubmit={onSubmit}>
        <LucideIconPicker value="Anchor" onChange={onChange} />
      </form>
    );

    await user.click(screen.getByRole('combobox', { name: 'Anchor' }));
    await user.type(
      await screen.findByPlaceholderText('Search icons…'),
      'zzzz{Enter}'
    );

    expect(onChange).not.toHaveBeenCalled();
    expect(onSubmit).not.toHaveBeenCalled();
  });
});
