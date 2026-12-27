import { Linter } from 'eslint';
import { describe, expect, it } from 'vitest';
import config from '../eslint.config';

// Behavioral guard for the mechanical bans: lint real snippets through the
// actual web config and assert which rules fire (not message text or config shape).
const linter = new Linter();

const linted = new Set<string>();

const lint = (
  code: string,
  filename = 'src/components/settings/TagsSettingsSection.tsx'
) => {
  const run = () => linter.verify(code, config as never, filename);
  // In CI, typescript-eslint parses the first lint of each file from disk, not from `code`.
  if (!linted.has(filename)) {
    linted.add(filename);
    run();
  }
  return run();
};

const ruleIds = (code: string, filename?: string) =>
  lint(code, filename).map((problem) => problem.ruleId);

// Warm the typed parser at module scope: first parse of the full web config exceeds per-test timeouts.
lint('export const warmup = 1;');

describe('web eslint mechanical bans', () => {
  it('bans React.forwardRef member calls', () => {
    expect(
      ruleIds(
        "import * as React from 'react';\nexport const P = React.forwardRef(() => null);"
      )
    ).toContain('no-restricted-syntax');
    expect(
      ruleIds(
        "import React from 'react';\nexport const P = React.forwardRef(() => null);"
      )
    ).toContain('no-restricted-syntax');
  });

  it('bans raw fetch in all global-object forms', () => {
    for (const code of [
      "export const go = () => fetch('/api/x');",
      "export const go = () => globalThis.fetch('/api/x');",
      "export const go = () => window['fetch']('/api/x');",
    ]) {
      expect(ruleIds(code)).toContain('no-restricted-syntax');
    }
  });

  it('bans direct storage access including bare and globalThis forms', () => {
    for (const code of [
      "export const read = () => localStorage.getItem('k');",
      "export const read = () => globalThis.sessionStorage.getItem('k');",
      'export const store = sessionStorage;',
      'export const storage = window.localStorage;',
      'export const persist = createJSONStorage(() => localStorage);',
    ]) {
      expect(ruleIds(code)).toContain('no-restricted-globals');
    }
  });

  it('bans dynamic next imports', () => {
    expect(ruleIds("export const load = () => import('next/link');")).toContain(
      'no-restricted-syntax'
    );
  });

  it('bans every hand-made part of a component that skips the design system', () => {
    const planted = `
export const PlantedPanel = ({ onClose }: { onClose: () => void }) => (
  <div role="dialog" aria-label="Planted">
    <button type="button" className="bg-blue-600" onClick={onClose}>
      Close
    </button>
    <select aria-label="Pick" />
    <table />
    <p style={{ color: '#ff0000' }}>Text</p>
  </div>
);`;
    const errors = lint(planted)
      .filter(({ severity }) => severity === 2)
      .map(({ ruleId, message }) => `${ruleId}: ${message.split('.')[0]}`);
    expect(errors).toEqual([
      'ploutizo/no-raw-controls: Raw role="dialog"',
      'ploutizo/no-raw-controls: Raw <button>',
      'shadcn/no-raw-colors: "bg-blue-600" uses the raw Tailwind palette and no declared theme color is close to it',
      'ploutizo/no-raw-controls: Raw <select>',
      'ploutizo/no-raw-controls: Raw <table>',
      'ploutizo/no-inline-colours: Inline colour "#ff0000"',
    ]);
  });

  it.each([
    "{isAlert ? 'alertdialog' : 'dialog'}",
    '{`dialog`}',
    '{`${isAlert ? "alertdialog" : "dialog"}`}',
  ])('bans the hand-made dialog role=%s', (role) => {
    expect(
      ruleIds(
        `export const A = ({ isAlert }: { isAlert: boolean }) => <div role=${role} data-alert={isAlert} />;`
      )
    ).toContain('ploutizo/no-raw-controls');
  });

  it.each([
    'dark:hover:bg-red-500/20',
    'border-l-emerald-300',
    'text-white',
    'bg-[#fff]',
    'bg-[oklch(0.5_0.1_200)]',
    'fill-[var(--color-sky-400)]',
    'bg-[var(--color-black)]',
    'text-(--color-white)',
    'bg-(--color-black)',
    'dark:hover:bg-(--color-red-500)/20',
    'text-(color:--color-olive-500)',
    'border-t-(--color-sky-50,red)',
    'shadow-[0_1px_2px_rgb(0_0_0/0.1)]',
    'shadow-[0_0_var(--blur)_#fff]',
    'bg-[linear-gradient(var(--a),#fff)]',
  ])('bans the colour class %s', (className) => {
    for (const code of [
      `export const A = () => <p className="flex ${className}" />;`,
      `export const TONES = { a: 'flex ${className}' };`,
    ]) {
      expect(ruleIds(code)).toContainEqual(
        expect.stringMatching(
          /^(shadcn\/no-(raw-colors|arbitrary-values)|ploutizo\/no-inline-colours)$/
        )
      );
    }
  });

  it.each([
    "<p style={{ color: '#f00' }} />",
    '<rect fill="rgb(0 0 0)" />',
    '<Bar color="#fff" />',
  ])('bans the inline colour in %s', (jsx) => {
    expect(ruleIds(`export const A = () => ${jsx};`)).toContain(
      'ploutizo/no-inline-colours'
    );
  });

  it('allows theme tokens, category colour tokens and url(#id) references', () => {
    for (const code of [
      "export const a = 'text-success-foreground bg-chart-1/40 border-border';",
      "export const a = 'text-transparent bg-current w-[calc(100%-1rem)]';",
      "export const a = 'border-(--color-border) bg-(--color-chart-1)/40';",
      "export const a = { 'red-500': 'var(--color-red-500)' };",
      'export const A = () => <rect fill="url(#fade)" />;',
      `export const A = () => <rect fill="url('#fade')" />;`,
      "export const A = () => <i style={{ color: 'var(--chart-1)' }} />;",
    ]) {
      expect(ruleIds(code)).not.toContainEqual(
        expect.stringMatching(/^shadcn\/|no-inline-colours$/)
      );
    }
  });

  it.each([
    ['named', '&apos;'],
    ['decimal', '&#39;'],
    ['hexadecimal', '&#x27;'],
  ])('bans %s HTML entities in JSX, tests included', (_kind, entity) => {
    for (const jsx of [
      `<p>Couldn${entity}t load</p>`,
      `<p title="Couldn${entity}t load" />`,
    ]) {
      const code = `export const A = () => ${jsx};`;
      for (const filename of [
        'src/components/LoadError.tsx',
        'src/components/theme-toggle.test.tsx',
      ]) {
        expect(ruleIds(code, filename)).toContain('ploutizo/no-html-entities');
      }
    }
  });

  it('reports only the real entity next to a plain ampersand', () => {
    const found = ruleIds(
      'export const A = () => <p>AT&T; can&apos;t load</p>;'
    ).filter((ruleId) => ruleId === 'ploutizo/no-html-entities');
    expect(found).toHaveLength(1);
  });

  it('allows plain ampersands, escapes and entities in ordinary strings', () => {
    for (const code of [
      "export const A = () => <p>Couldn't load “fees & charges”, AT&T; retry</p>;",
      "export const A = () => <p>{'\\u00A0'}</p>;",
      'export const A = () => <a href="/import?from=a&to=b">Import</a>;',
      "export const url = '/import?from=a&to=b';",
      "export const escape = (s: string) => s.replaceAll('<', '&lt;');",
    ]) {
      expect(ruleIds(code)).not.toContain('ploutizo/no-html-entities');
    }
  });

  it('allows raw elements in test stubs only', () => {
    const code = 'export const A = () => <input aria-label="Amount" />;';
    expect(ruleIds(code)).toContain('ploutizo/no-raw-controls');
    for (const filename of [
      'src/test/mockInputGroup.tsx',
      'src/lib/amount.test.tsx',
      'src/lib/amount.spec.tsx',
    ]) {
      expect(ruleIds(code, filename)).not.toContain('ploutizo/no-raw-controls');
    }
  });

  it('allows the sanctioned fetch site in queryClient', () => {
    expect(
      ruleIds(
        "export const go = () => fetch('/api/x');",
        'src/lib/queryClient.ts'
      )
    ).not.toContain('no-restricted-syntax');
  });
});
