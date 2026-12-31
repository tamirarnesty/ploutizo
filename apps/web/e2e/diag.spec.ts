import { execSync } from 'node:child_process';
import { test } from '@playwright/test';

test('font diagnostic', async ({ page, browser }) => {
  const sh = (c: string) =>
    execSync(c, { shell: '/bin/bash' }).toString().trim();
  console.log(
    'DIAG',
    browser.version(),
    sh('. /etc/os-release; echo $PRETTY_NAME')
  );
  console.log(
    'DIAG',
    sh(
      'for f in Arial "Liberation Sans" "Arial:bold" sans-serif; do fc-match "$f" file family; done; fc-list | grep -iE "arial|liberation ?sans|helvet" | sort'
    ).replaceAll('\n', '\nDIAG ')
  );
  await page.goto('/sign-in');
  const out = await page.evaluate(async () => {
    const r: string[] = [];
    for (const n of [
      'Arial',
      'Arial Bold',
      'Liberation Sans',
      'Liberation Sans Bold',
    ]) {
      try {
        await new FontFace('x', `local('${n}')`).load();
        r.push(`${n} ok`);
      } catch {
        r.push(`${n} no`);
      }
    }
    for (const w of [400, 500, 600, 700]) {
      for (const f of [
        "'Geist Variable'",
        "'Geist Fallback'",
        "'Liberation Sans'",
        'sans-serif',
      ]) {
        await document.fonts.load(`${w} 14px ${f}`);
        const s = document.createElement('span');
        s.style.cssText = `position:absolute;white-space:nowrap;letter-spacing:normal;font:${w} 14px ${f}`;
        s.textContent = 'Dec 1 – Dec 31, 2026 View all history';
        document.body.append(s);
        r.push(`${w} ${f} ${s.getBoundingClientRect().width}`);
      }
    }
    return r;
  });
  console.log(out.map((l) => `DIAG ${l}`).join('\n'));
});
