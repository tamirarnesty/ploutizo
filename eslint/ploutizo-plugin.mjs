const ORG_PROP = '/^(orgId|organizationId)$/';
const ORG_COLUMN = `:matches([arguments.0.property.name=${ORG_PROP}], [arguments.0.property.value=${ORG_PROP}], [arguments.1.property.name=${ORG_PROP}], [arguments.1.property.value=${ORG_PROP}])`;
const SELECTOR = `CallExpression:matches([callee.name=/^(eq|inArray)$/], [callee.property.name=/^(eq|inArray)$/])${ORG_COLUMN}`;

const noInlineOrgFilter = {
  meta: {
    type: 'problem',
    docs: {
      description:
        'No inline eq/inArray on *.orgId or *.organizationId; use scope helpers',
    },
    schema: [],
  },
  create(context) {
    return {
      [SELECTOR](node) {
        context.report({
          node,
          message:
            'Inline org filter. Compose a scope helper from src/lib/queries/scope.ts (activeTransactions, activeAccounts, categoriesForOrg, accountInOrg, categoryInOrg, ... in src/lib/queries/scope.ts). If no helper fits, add the file to the override list in apps/api/eslint.config.js with a reason.',
        });
      },
    };
  },
};

const DIRECTIVE =
  /^\s*(?:eslint|oxlint)-(disable|disable-line|disable-next-line|enable)\b([\s\S]*)$/;

const requireDisableReason = {
  meta: {
    type: 'problem',
    docs: { description: 'Disable directives must carry a "-- reason"' },
    schema: [],
  },
  create(context) {
    return {
      Program() {
        for (const comment of context.sourceCode.getAllComments()) {
          const match = DIRECTIVE.exec(comment.value);
          if (!match || match[1] === 'enable') continue;
          const idx = match[2].indexOf(' -- ');
          const reason = idx === -1 ? '' : match[2].slice(idx + 4).trim();
          if (reason.length < 3) {
            context.report({
              loc: comment.loc,
              message:
                'Disable directive needs a written reason: "... -- <why>".',
            });
          }
        }
      },
    };
  },
};

const noImportThenExport = {
  meta: {
    type: 'problem',
    docs: {
      description:
        'Ban import-then-export re-exports; every symbol has one source of origin',
    },
    schema: [],
  },
  create(context) {
    const isImport = (node) => {
      if (!node || node.type !== 'Identifier') return false;
      let scope = context.sourceCode.getScope(node);
      while (scope) {
        const variable =
          scope.set?.get(node.name) ??
          scope.variables.find((v) => v.name === node.name);
        if (variable)
          return variable.defs?.some((d) => d.type === 'ImportBinding') ?? false;
        scope = scope.upper;
      }
      return false;
    };
    const report = (node) =>
      context.report({
        node,
        message:
          'Do not re-export an imported binding. Every symbol has one source of origin — remove the import-then-export and have consumers import directly from the origin module instead.',
      });
    return {
      ExportNamedDeclaration(node) {
        if (node.source) return;
        if (node.declaration?.type === 'VariableDeclaration') {
          for (const d of node.declaration.declarations)
            if (isImport(d.init)) report(d);
        } else {
          for (const s of node.specifiers) if (isImport(s.local)) report(s);
        }
      },
      ExportDefaultDeclaration(node) {
        if (isImport(node.declaration)) report(node);
      },
    };
  },
};

export default {
  meta: { name: 'ploutizo' },
  rules: {
    'no-inline-org-filter': noInlineOrgFilter,
    'no-import-then-export': noImportThenExport,
    'require-disable-reason': requireDisableReason,
  },
};
