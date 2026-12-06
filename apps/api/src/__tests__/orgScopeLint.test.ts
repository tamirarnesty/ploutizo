import path from 'node:path';
import { ESLint } from 'eslint';
import { describe, expect, it } from 'vitest';

const apiRoot = path.resolve(__dirname, '../..');
const newProdPath = 'src/lib/queries/newThing.ts';

const linter = new ESLint({
  cwd: apiRoot,
  overrideConfigFile: path.join(apiRoot, 'eslint.config.js'),
  overrideConfig: [
    {
      languageOptions: {
        parserOptions: {
          project: false,
        },
      },
    },
  ],
  ruleFilter: ({ ruleId }) => ruleId.startsWith('ploutizo/'),
});

const lintVirtual = async (code: string, relativePath = newProdPath) => {
  const [result] = await linter.lintText(code, {
    filePath: path.join(apiRoot, relativePath),
  });
  return result.messages;
};

describe('org-scope lint guardrail', () => {
  it('flags inline eq, inArray, and nested and(...) orgId filters in new production files', async () => {
    for (const code of [
      'eq(t.orgId, o);',
      'inArray(t.orgId, ids);',
      'and(eq(t.id, id), eq(t.orgId, o));',
    ]) {
      const messages = await lintVirtual(code);
      expect(messages.map((m) => m.ruleId)).toEqual([
        'ploutizo/no-inline-org-filter',
      ]);
      expect(messages[0].message).toContain('src/lib/queries/scope.ts');
    }
  });

  it('flags organizationId in either argument position and computed property access', async () => {
    for (const code of [
      'eq(t.organizationId, o);',
      'eq(o, t.organizationId);',
      "eq(t['organizationId'], o);",
    ]) {
      const messages = await lintVirtual(code);
      expect(messages.map((m) => m.ruleId)).toEqual([
        'ploutizo/no-inline-org-filter',
      ]);
    }
  });

  it('flags reversed arguments and member-expression callees', async () => {
    for (const code of ['eq(o, t.orgId);', 'ops.eq(t.orgId, o);']) {
      const messages = await lintVirtual(code);
      expect(messages.map((m) => m.ruleId)).toEqual([
        'ploutizo/no-inline-org-filter',
      ]);
    }
  });

  it('reports exactly once when both arguments reference orgId', async () => {
    const messages = await lintVirtual('eq(a.orgId, b.orgId);');
    expect(messages.map((m) => m.ruleId)).toEqual([
      'ploutizo/no-inline-org-filter',
    ]);
  });

  it('allows scope helper composition and non-org equality filters', async () => {
    for (const code of [
      'where(and(activeTransactions(orgId), eq(t.id, id)));',
      'eq(t.id, o);',
    ]) {
      const messages = await lintVirtual(code);
      expect(messages).toEqual([]);
    }
  });

  it('exempts scope.ts, test files, and grandfathered query files', async () => {
    const inlineFilter = 'eq(t.orgId, o);';
    for (const filePath of [
      'src/lib/queries/scope.ts',
      'src/lib/queries/newThing.test.ts',
      'src/lib/queries/tags.ts',
    ]) {
      const messages = await lintVirtual(inlineFilter, filePath);
      expect(messages).toEqual([]);
    }
  });

  it('requires a written reason on eslint and oxlint disable directives', async () => {
    const undescribedEslint = await lintVirtual(
      '// eslint-disable-next-line ploutizo/no-inline-org-filter\neq(t.orgId, o);'
    );
    expect(undescribedEslint.map((m) => m.ruleId)).toEqual([
      'ploutizo/require-disable-reason',
    ]);
    expect(undescribedEslint[0].message).toContain('-- <why>');

    const describedEslint = await lintVirtual(
      '// eslint-disable-next-line ploutizo/no-inline-org-filter -- no helper expresses this join yet\neq(t.orgId, o);'
    );
    expect(describedEslint).toEqual([]);

    const undescribedOxlint = await lintVirtual(
      '// oxlint-disable-next-line ploutizo/no-inline-org-filter\neq(t.id, id);'
    );
    expect(undescribedOxlint.map((m) => m.ruleId)).toEqual([
      'ploutizo/require-disable-reason',
    ]);
    expect(undescribedOxlint[0].message).toContain('-- <why>');
  });
});
