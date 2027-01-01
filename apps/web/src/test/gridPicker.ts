import { vi } from 'vitest';

/** Gives a GridPicker a height, which jsdom doesn't, so it draws its rows. */
export const mockGridPickerHeight = () =>
  vi.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(192);
