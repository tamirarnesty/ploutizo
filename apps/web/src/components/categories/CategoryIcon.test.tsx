import { render, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { CategoryIcon } from '@/components/categories/CategoryIcon';

describe('CategoryIcon', () => {
  it('renders the stored icon at the requested size', async () => {
    render(<CategoryIcon name="ShoppingCart" size={16} />);

    await waitFor(() => {
      expect(document.querySelector('svg.lucide-shopping-cart')).toBeTruthy();
    });
    expect(document.querySelector('svg.lucide-shopping-cart')).toHaveAttribute(
      'width',
      '16'
    );
  });

  it('forwards className to the rendered icon', async () => {
    render(
      <CategoryIcon
        name="ShoppingCart"
        size={20}
        className="text-muted-foreground"
      />
    );

    await waitFor(() => {
      expect(document.querySelector('svg.lucide-shopping-cart')).toBeTruthy();
    });
    expect(document.querySelector('svg.lucide-shopping-cart')).toHaveClass(
      'text-muted-foreground'
    );
  });

  it('falls back to Tag for unknown names without console errors', () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    render(<CategoryIcon name="NotARealLucideIcon" size={16} />);

    expect(document.querySelector('svg.lucide-tag')).toBeTruthy();
    expect(document.querySelector('svg.lucide-tag')).toHaveAttribute(
      'width',
      '16'
    );
    expect(errorSpy).not.toHaveBeenCalled();
    errorSpy.mockRestore();
  });

  it('falls back to Tag when name is null', () => {
    render(<CategoryIcon name={null} size={16} />);

    expect(document.querySelector('svg.lucide-tag')).toBeTruthy();
  });
});
