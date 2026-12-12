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

const SERVER_DB_SOURCE = /^@ploutizo\/db(\/|$)/;

const staticStringValue = (node) => {
  if (node?.type === 'Literal' && typeof node.value === 'string') {
    return node.value;
  }
  if (
    node?.type === 'TemplateLiteral' &&
    node.expressions.length === 0 &&
    node.quasis.length === 1
  ) {
    return node.quasis[0].value.cooked;
  }
  return undefined;
};

const noServerDbImport = {
  meta: {
    type: 'problem',
    docs: {
      description:
        '@ploutizo/db is server-only (apps/api); never import it from browser or shared packages',
    },
    schema: [],
  },
  create(context) {
    const message =
      '@ploutizo/db is server-only (apps/api) — it pulls Drizzle schema and the Postgres client into anything that imports it. Import shared types and contracts from @ploutizo/types or @ploutizo/validators instead.';
    const check = (source, node) => {
      const value = staticStringValue(source);
      if (value !== undefined && SERVER_DB_SOURCE.test(value)) {
        context.report({ node, message });
      }
    };
    return {
      ImportDeclaration(node) {
        check(node.source, node);
      },
      ImportExpression(node) {
        check(node.source, node);
      },
      TSImportEqualsDeclaration(node) {
        check(node.moduleReference?.expression, node);
      },
      CallExpression(node) {
        if (
          node.callee?.object?.name === 'vi' &&
          /^(mock|doMock)$/.test(node.callee.property?.name ?? '')
        ) {
          check(node.arguments[0], node);
        }
      },
    };
  },
};

export default {
  meta: { name: 'ploutizo' },
  rules: {
    'no-inline-org-filter': noInlineOrgFilter,
    'require-disable-reason': requireDisableReason,
    'no-server-db-import': noServerDbImport,
  },
};
