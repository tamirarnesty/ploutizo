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
            'Inline org filter. Compose a scope helper from src/lib/queries/scope.ts (ADR 0003: activeTransactions, activeAccounts, categoriesForOrg, accountInOrg, categoryInOrg, ...). If no helper fits, add the file to the override list in apps/api/eslint.config.js with a reason.',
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

const STORAGE_GLOBALS = new Set(['localStorage', 'sessionStorage']);

const storageGlobalOf = (node) => {
  if (node.type !== 'MemberExpression' || node.computed) return null;
  if (node.object.type === 'Identifier' && STORAGE_GLOBALS.has(node.object.name)) {
    return node.object.name;
  }
  if (
    node.object.type === 'MemberExpression' &&
    !node.object.computed &&
    node.object.object.type === 'Identifier' &&
    node.object.object.name === 'window' &&
    node.object.property.type === 'Identifier' &&
    STORAGE_GLOBALS.has(node.object.property.name)
  ) {
    return node.object.property.name;
  }
  return null;
};

const noDirectStorage = {
  meta: {
    type: 'problem',
    docs: {
      description:
        'No direct localStorage/sessionStorage access; use the typed stores in src/lib/prefs',
    },
    schema: [],
  },
  create(context) {
    return {
      MemberExpression(node) {
        const global = storageGlobalOf(node);
        if (!global) return;
        context.report({
          node,
          message: `Direct ${global} access. Use a typed store from src/lib/prefs (or sessionPref for sessionStorage) so keys, serialization, and SSR behavior stay in one place.`,
        });
      },
    };
  },
};

const noRawFetch = {
  meta: {
    type: 'problem',
    docs: {
      description:
        'No raw fetch() in web components/hooks; go through apiFetch/apiSend in data-access hooks',
    },
    schema: [],
  },
  create(context) {
    return {
      CallExpression(node) {
        const callee = node.callee;
        const isBareFetch =
          callee.type === 'Identifier' && callee.name === 'fetch';
        const isWindowFetch =
          callee.type === 'MemberExpression' &&
          !callee.computed &&
          callee.object.type === 'Identifier' &&
          callee.object.name === 'window' &&
          callee.property.type === 'Identifier' &&
          callee.property.name === 'fetch';
        if (!isBareFetch && !isWindowFetch) return;
        context.report({
          node,
          message:
            'Raw fetch() bypasses the validated response contracts. Use apiFetch/apiSend (src/lib/queryClient.ts) inside a data-access hook.',
        });
      },
    };
  },
};

export default {
  meta: { name: 'ploutizo' },
  rules: {
    'no-inline-org-filter': noInlineOrgFilter,
    'require-disable-reason': requireDisableReason,
    'no-direct-storage': noDirectStorage,
    'no-raw-fetch': noRawFetch,
  },
};
