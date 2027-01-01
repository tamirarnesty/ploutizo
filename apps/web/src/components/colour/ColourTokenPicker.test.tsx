import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ColourTokenPicker } from '@/components/colour/ColourTokenPicker';
import { mockGridPickerHeight } from '@/test/gridPicker';

const optionNames = () =>
  screen
    .getAllByRole('gridcell')
    .map((option) => option.getAttribute('aria-label'));

const trigger = () =>
  screen.getByRole('combobox', { name: /^Category colour/ });

const highlighted = () => {
  const id = screen
    .getByRole('combobox', { name: 'Search colours' })
    .getAttribute('aria-activedescendant');
  return id && document.getElementById(id)?.getAttribute('aria-label');
};

beforeEach(() => {
  mockGridPickerHeight();
});

describe('ColourTokenPicker', () => {
  it('shows the selected colour on the trigger', () => {
    render(<ColourTokenPicker value="teal-600" onChange={vi.fn()} />);

    expect(
      screen.getByRole('combobox', { name: 'Category colour: Teal 600' })
    ).toBeInTheDocument();
  });

  it('marks the selected swatch when the popover opens', async () => {
    const user = userEvent.setup();
    render(<ColourTokenPicker value="red-500" onChange={vi.fn()} />);

    await user.click(trigger());

    expect(
      await screen.findByRole('gridcell', { name: 'Red 500', selected: true })
    ).toBeInTheDocument();
  });

  it('narrows to one hue when searching by hue name', async () => {
    const user = userEvent.setup();
    render(<ColourTokenPicker value="red-500" onChange={vi.fn()} />);

    await user.click(trigger());
    await user.type(
      await screen.findByPlaceholderText('Search colours…'),
      'fuchsia'
    );

    expect(optionNames()).toEqual([
      'Fuchsia 300',
      'Fuchsia 400',
      'Fuchsia 500',
      'Fuchsia 600',
      'Fuchsia 700',
    ]);
  });

  it('narrows to a single swatch when searching by hue and shade', async () => {
    const user = userEvent.setup();
    render(<ColourTokenPicker value="red-500" onChange={vi.fn()} />);

    await user.click(trigger());
    await user.type(
      await screen.findByPlaceholderText('Search colours…'),
      'sky 300'
    );

    expect(optionNames()).toEqual(['Sky 300']);
  });

  it('clears search when the popover reopens', async () => {
    const user = userEvent.setup();
    render(<ColourTokenPicker value="red-500" onChange={vi.fn()} />);

    await user.click(trigger());
    await user.type(
      await screen.findByPlaceholderText('Search colours…'),
      'fuchsia'
    );
    await user.click(screen.getByRole('gridcell', { name: 'Fuchsia 700' }));
    await user.click(trigger());

    expect(await screen.findByPlaceholderText('Search colours…')).toHaveValue(
      ''
    );
  });

  it('calls onChange with the clicked swatch token and closes', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<ColourTokenPicker value="red-500" onChange={onChange} />);

    await user.click(trigger());
    await user.type(
      await screen.findByPlaceholderText('Search colours…'),
      'fuchsia'
    );
    await user.click(screen.getByRole('gridcell', { name: 'Fuchsia 700' }));

    expect(onChange).toHaveBeenCalledWith('fuchsia-700');
    expect(trigger()).toHaveAttribute('aria-expanded', 'false');
  });

  it('moves between hues and shades with the arrow keys and picks with Enter', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const onSubmit = vi.fn();
    render(
      <form onSubmit={onSubmit}>
        <ColourTokenPicker value="red-500" onChange={onChange} />
      </form>
    );

    await user.tab();
    await user.keyboard('{Enter}');
    await waitFor(() => expect(highlighted()).toBe('Red 500'));

    await user.keyboard('{ArrowDown}');
    expect(highlighted()).toBe('Orange 500');
    await user.keyboard('{ArrowRight}');
    expect(highlighted()).toBe('Orange 600');
    await user.keyboard('{ArrowUp}');
    expect(highlighted()).toBe('Red 600');
    await user.keyboard('{ArrowLeft}{ArrowLeft}{Enter}');

    expect(onChange).toHaveBeenCalledExactlyOnceWith('red-400');
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('keeps the colour when someone types on the closed trigger', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<ColourTokenPicker value="red-500" onChange={onChange} />);

    await user.tab();
    await user.keyboard('sky');

    expect(onChange).not.toHaveBeenCalled();
  });
});
