import { beforeEach, describe, expect, it } from 'vitest';
import { writeCookie } from '@/lib/cookies/persistent-cookie';
import { persistPageSize, readPageSize } from './pageSize';

describe('page size preference', () => {
  beforeEach(() => {
    writeCookie('page_size_transactions', '');
    writeCookie('page_size_accounts', '');
  });

  it('reads back the size picked for that table only', () => {
    persistPageSize('transactions', 50);

    expect(readPageSize('transactions')).toBe(50);
    expect(readPageSize('accounts')).toBe(10);
  });

  it('does not keep a size the table does not offer', () => {
    persistPageSize('transactions', 50);
    persistPageSize('transactions', 999);

    expect(readPageSize('transactions')).toBe(50);
  });

  it('uses the default for a cookie holding anything else', () => {
    writeCookie('page_size_transactions', '999');

    expect(readPageSize('transactions')).toBe(25);
  });
});
