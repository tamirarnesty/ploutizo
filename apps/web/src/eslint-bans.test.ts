import { Linter } from 'eslint';
import { describe, expect, it } from 'vitest';
import config from '../eslint.config';

// Behavioral guard for the mechanical bans: lint real snippets through the
// actual web config and assert which rules fire (not message text or config shape).
const linter = new Linter();

const lint = (
  code: string,
  filename = 'src/components/settings/TagsSettingsSection.tsx'
) => linter.verify(code, config as never, filename);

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

  it('allows the sanctioned fetch site in queryClient', () => {
    expect(
      ruleIds(
        "export const go = () => fetch('/api/x');",
        'src/lib/queryClient.ts'
      )
    ).not.toContain('no-restricted-syntax');
  });

  it('bans casts in onValueChange handlers', () => {
    expect(
      ruleIds(
        'export const P = () => <div onValueChange={(v) => v as string} />;'
      )
    ).toContain('no-restricted-syntax');
  });

  it('bans casts in SelectValue render props', () => {
    expect(
      ruleIds(
        'export const P = () => <SelectValue>{(v: string) => v as string}</SelectValue>;'
      )
    ).toContain('no-restricted-syntax');
  });

  it('allows storage access inside lib/prefs', () => {
    expect(
      ruleIds(
        "export const read = () => localStorage.getItem('k');",
        'src/lib/prefs/probe.ts'
      )
    ).not.toContain('no-restricted-globals');
  });
});
