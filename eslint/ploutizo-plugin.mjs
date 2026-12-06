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
            'Inline org filter. Compose a scope helper from src/lib/queries/scope.ts (ADR 0003: activeTransactions, activeAccounts, categoriesForOrg, accountInOrg, categoryInOrg, ...). If no helper can express this query, add a line-level disable with a reason: // eslint-disable-next-line ploutizo/no-inline-org-filter -- <why>',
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

export default {
  meta: { name: 'ploutizo' },
  rules: {
    'no-inline-org-filter': noInlineOrgFilter,
    'require-disable-reason': requireDisableReason,
  },
};
