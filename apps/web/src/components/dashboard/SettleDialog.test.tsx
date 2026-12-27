import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SettleDialog } from '@/components/dashboard/SettleDialog';
import {
  expectOverlayMounted,
  expectOverlayUnmounted,
} from '@/test/overlayCloseContract';
import { mockSettlementAccount } from '@/test/overlayFixtures';

const form = vi.hoisted(() => ({ throws: false }));

vi.mock('@/components/dashboard/settle-dialog/SettleDialogForm', () => ({
  SettleDialogForm: () => {
    if (form.throws) throw new Error('Form broke');
    return <div data-testid="settle-dialog-form" />;
  },
}));

describe('SettleDialog overlay contract', () => {
  afterEach(() => {
    form.throws = false;
    vi.restoreAllMocks();
  });

  it('unmounts when idle (closed and no account)', () => {
    const { container } = render(
      <SettleDialog open={false} account={null} onClose={vi.fn()} />
    );

    expectOverlayUnmounted('dialog');
    expect(container).toBeEmptyDOMElement();
  });

  it('stays mounted through the close animation when account is still set', () => {
    const account = mockSettlementAccount();
    const { rerender } = render(
      <SettleDialog
        open
        account={account}
        onClose={vi.fn()}
        initialPayToward="mAda"
      />
    );

    expect(screen.getByTestId('settle-dialog-form')).toBeInTheDocument();

    rerender(
      <SettleDialog
        open={false}
        account={account}
        onClose={vi.fn()}
        initialPayToward="mAda"
      />
    );

    expectOverlayMounted('dialog');
    expect(screen.getByTestId('settle-dialog-form')).toBeInTheDocument();
  });

  it('calls onClose when dialog requests close', () => {
    const onClose = vi.fn();
    render(
      <SettleDialog
        open
        account={mockSettlementAccount()}
        onClose={onClose}
        initialPayToward="mAda"
      />
    );

    const closeButton = screen.getByRole('button', { name: /close/i });
    closeButton.click();

    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('can still be closed when its form fails', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    form.throws = true;
    const onClose = vi.fn();
    render(
      <SettleDialog
        open
        account={mockSettlementAccount()}
        onClose={onClose}
        initialPayToward="mAda"
      />
    );
    expect(screen.getByRole('alert')).toBeInTheDocument();

    screen.getByRole('button', { name: /close/i }).click();

    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
