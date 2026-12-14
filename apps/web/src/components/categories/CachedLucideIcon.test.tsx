import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CachedLucideIcon } from '@/components/categories/CachedLucideIcon';
import type * as LucideDynamic from 'lucide-react/dynamic';

vi.mock('lucide-react/dynamic', async (importOriginal) => {
  const actual = await importOriginal<typeof LucideDynamic>();

  return {
    ...actual,
    DynamicIcon: ({
      name,
      size,
      className,
      fallback,
    }: {
      name: string;
      size?: number | string;
      className?: string;
      fallback?: () => React.JSX.Element | null;
    }) => (
      <div
        data-testid="dynamic-icon"
        data-name={name}
        data-size={size}
        className={className}
      >
        <div data-testid="dynamic-icon-fallback">{fallback?.()}</div>
      </div>
    ),
  };
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('CachedLucideIcon', () => {
  it('renders DynamicIcon with kebab name for a known PascalCase icon', () => {
    render(<CachedLucideIcon name="ShoppingCart" size={16} />);

    const stub = screen.getByTestId('dynamic-icon');
    expect(stub).toHaveAttribute('data-name', 'shopping-cart');
    expect(stub).toHaveAttribute('data-size', '16');
    expect(document.querySelector('svg.lucide-tag')).toBeNull();
  });

  it('falls back to Tag for unknown icon names without calling console.error', () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    render(<CachedLucideIcon name="NotARealLucideIcon" size={16} />);

    expect(document.querySelector('svg.lucide-tag')).toBeTruthy();
    expect(screen.queryByTestId('dynamic-icon')).toBeNull();
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it('falls back to Tag when name is null', () => {
    render(<CachedLucideIcon name={null} size={16} />);

    expect(document.querySelector('svg.lucide-tag')).toBeTruthy();
    expect(screen.queryByTestId('dynamic-icon')).toBeNull();
  });

  it('renders a sized fallback span with the requested size and className', () => {
    render(
      <CachedLucideIcon
        name="ShoppingCart"
        size={20}
        className="text-muted-foreground"
      />
    );

    const fallbackSlot = screen.getByTestId('dynamic-icon-fallback');
    const span = fallbackSlot.querySelector('span[aria-hidden="true"]');
    expect(span).toBeTruthy();
    expect(span).toHaveClass('text-muted-foreground');
    expect(span).toHaveStyle({
      width: '20px',
      height: '20px',
      display: 'inline-block',
    });
  });
});
