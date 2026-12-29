import type { Page } from '@playwright/test';

// A late font can still move the wordmark by 0.0001. More is a page moving.
export const MAX_SHIFT = 0.0005;

type LayoutShift = PerformanceEntry & {
  value: number;
  sources: { node: Node | null }[];
};

declare global {
  interface Window {
    layoutShifts: { value: number; moved: string[] }[];
  }
}

export const recordLayoutShifts = (page: Page) =>
  page.addInitScript(() => {
    const describe = (node: Node | null) => {
      const tag = node instanceof Element ? node.tagName.toLowerCase() : 'text';
      return `${tag} "${node?.textContent?.trim().slice(0, 40) ?? ''}"`;
    };
    window.layoutShifts = [];
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries() as LayoutShift[]) {
        window.layoutShifts.push({
          value: entry.value,
          moved: entry.sources.map(({ node }) => describe(node)),
        });
      }
    }).observe({ type: 'layout-shift', buffered: true });
  });

export const readLayoutShift = (page: Page) =>
  page.evaluate(() => ({
    total: window.layoutShifts.reduce((sum, { value }) => sum + value, 0),
    moved: window.layoutShifts.flatMap(({ moved }) => moved).join(', '),
  }));

/** Fonts and two frames, so a late paint is in before layout shift is read. */
export const settlePaint = async (page: Page) => {
  await page.evaluate(() => document.fonts.ready);
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        requestAnimationFrame(() => {
          requestAnimationFrame(() => resolve());
        });
      })
  );
};
