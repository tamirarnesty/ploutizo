import { describe, expect, it } from 'vitest';
import { getInitials } from './getInitials';

describe('getInitials', () => {
  it.each([
    ['Ada Lovelace', 'AL'],
    ['ada king lovelace', 'AK'],
    ['Home', 'H'],
    // Half an emoji would differ between the server's HTML and the browser.
    ['🏠 Home', '🏠H'],
    ['Home 🏠', 'H🏠'],
    ['', '?'],
    [null, '?'],
  ])('shortens %j to %s', (name, initials) => {
    expect(getInitials(name)).toBe(initials);
  });
});
