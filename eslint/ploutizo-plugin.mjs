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
            'Inline org filter. Compose a scope helper from src/data/scope.ts (activeTransactions, activeAccounts, categoriesForOrg, accountInOrg, categoryInOrg, ...). If no helper fits, add a helper to src/data/scope.ts.',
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
          return (
            variable.defs?.some((d) => d.type === 'ImportBinding') ?? false
          );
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

const UI_REPLACEMENTS = {
  button: 'Button',
  input: 'Input, InputGroupInput, Checkbox, RadioGroup or FileField',
  select: 'Select or Combobox',
  textarea: 'Textarea',
  label: 'FieldLabel or Label',
  dialog: 'Dialog, AlertDialog or Sheet',
  table: 'Table or DataGrid',
  caption: 'TableCaption',
  thead: 'TableHeader',
  tbody: 'TableBody',
  tfoot: 'TableFooter',
  tr: 'TableRow',
  th: 'TableHead',
  td: 'TableCell',
};

const LIST_REPLACEMENT = 'GridPicker, Combobox or Select';

const ROLE = "JSXAttribute[name.name='role']";
const HTML_ROLE = `JSXOpeningElement[name.name=/^[a-z]/] > ${ROLE}`;

const noRawControls = {
  meta: {
    type: 'problem',
    docs: {
      description:
        'No raw controls, tables or hand-made dialogs and lists; compose @ploutizo/ui',
    },
    schema: [],
  },
  create(context) {
    const report = (node, found, replacement) =>
      context.report({
        node,
        message: `Raw ${found}. Use ${replacement} from @ploutizo/ui/components (packages/ui/AGENTS.md).`,
      });
    return {
      JSXOpeningElement(node) {
        if (node.name.type !== 'JSXIdentifier') return;
        const tag = node.name.name;
        if (Object.hasOwn(UI_REPLACEMENTS, tag)) {
          report(node, `<${tag}>`, UI_REPLACEMENTS[tag]);
        }
      },
      [`${HTML_ROLE} Literal[value=/^(alert)?dialog$/]`]: (node) =>
        report(node, `role="${node.value}"`, UI_REPLACEMENTS.dialog),
      [`${HTML_ROLE} TemplateElement[value.raw=/^(alert)?dialog$/]`]: (node) =>
        report(node, `role="${node.value.raw}"`, UI_REPLACEMENTS.dialog),
      // Components too: a Button with role="option" is still a hand-made list.
      [`${ROLE} Literal[value=/^(listbox|option)$/]`]: (node) =>
        report(node, `role="${node.value}"`, LIST_REPLACEMENT),
      [`${ROLE} TemplateElement[value.raw=/^(listbox|option)$/]`]: (node) =>
        report(node, `role="${node.value.raw}"`, LIST_REPLACEMENT),
    };
  },
};

const COLOUR_LITERAL =
  /(?<!url\(['"]?)#[\da-f]{3,8}\b|(?<![a-z-])(?:rgb|hsl|hwb|lab|lch|oklab|oklch)a?\(/i;
// Palette shades have two or three digits; theme tokens such as chart-1 have one.
const PALETTE_SHORTHAND =
  /[a-z-]+-\((?:[a-z-]+:)?--color-(?:white|black|[a-z]+-\d{2,3})(?:,[^)]*)?\)/;
const COLOUR_ATTRIBUTE =
  'JSXAttribute[name.name=/^(style|color|fill|stroke|stopColor)$/]';

const noInlineColours = {
  meta: {
    type: 'problem',
    docs: {
      description:
        'No literal colours in JSX style and colour attributes, or palette colours in Tailwind variable shorthand',
    },
    schema: [],
  },
  create(context) {
    const check = (pattern, label, example) => (node) => {
      const text = node.type === 'Literal' ? node.value : node.value.raw;
      const match = typeof text === 'string' ? pattern.exec(text) : null;
      if (!match) return;
      context.report({
        node,
        message: `${label} "${match[0]}". Use a theme token from packages/ui/src/styles/globals.css (for example ${example}).`,
      });
    };
    const checkValue = check(COLOUR_LITERAL, 'Inline colour', 'var(--chart-1)');
    const checkClass = check(PALETTE_SHORTHAND, 'Palette colour', 'bg-chart-1');
    return {
      [`${COLOUR_ATTRIBUTE} Literal`]: checkValue,
      [`${COLOUR_ATTRIBUTE} TemplateElement`]: checkValue,
      Literal: checkClass,
      TemplateElement: checkClass,
    };
  },
};

const HTML_ENTITY = /&(?:#\d+|#x[\da-f]+|[a-z][a-z\d]*);/gi;

const noHtmlEntities = {
  meta: {
    type: 'problem',
    docs: {
      description: 'No HTML entities in JSX text or attributes',
    },
    schema: [],
  },
  create(context) {
    const { sourceCode } = context;
    const check = (node, quoteLength) => {
      const start = node.range[0] + quoteLength;
      const text = sourceCode.text.slice(start, node.range[1] - quoteLength);
      for (const { 0: entity, index } of text.matchAll(HTML_ENTITY)) {
        // The parser decodes real entities, so a match still in the value is plain text, as in "AT&T;".
        if (node.value.includes(entity)) continue;
        context.report({
          loc: {
            start: sourceCode.getLocFromIndex(start + index),
            end: sourceCode.getLocFromIndex(start + index + entity.length),
          },
          message: `HTML entity "${entity}". Write the character itself. If JSX text can't hold it or it can't be seen, use a string expression such as {'<'} or {'\\u00A0'}.`,
        });
      }
    };
    return {
      JSXText: (node) => check(node, 0),
      'JSXAttribute > Literal': (node) => check(node, 1),
    };
  },
};

const LINK_ELEMENT = /^(Link|a)$/;

const noLinkAsButton = {
  meta: {
    type: 'problem',
    docs: {
      description:
        'A Button rendering a link announces it as a button; style the link instead',
    },
    schema: [],
  },
  create(context) {
    return {
      "JSXOpeningElement[name.name='Button'] > JSXAttribute[name.name='render'] > JSXExpressionContainer > JSXElement"(
        node
      ) {
        const { name } = node.openingElement;
        if (name.type !== 'JSXIdentifier' || !LINK_ELEMENT.test(name.name)) {
          return;
        }
        context.report({
          node,
          message: `Button with render={<${name.name}>} gives the link role="button", so screen readers announce a button. Render <${name.name} className={buttonVariants({ variant, size })}> from @ploutizo/ui/components/button-variants instead.`,
        });
      },
    };
  },
};

const GROUP = "JSXElement[openingElement.name.name='InputGroup']";
const ADDON = "JSXElement[openingElement.name.name='InputGroupAddon']";
const POPUP =
  'JSXElement[openingElement.name.name=/(Popover|Dialog|Sheet|Menu|Combobox|Select|Tooltip)Content$/]';
// The group's own parts, or a primitive that draws one, such as ComboboxPrimitive.Input.
const CONTROL =
  'JSXElement:matches([openingElement.name.name=/^InputGroup(Input|Textarea)$/], [openingElement.name.property.name=/^(Input|Textarea)$/])';
const PLAIN_CONTROL = 'JSXOpeningElement[name.name=/^(Input|Textarea)$/]';
const HAS_CONTROL = `:has(${CONTROL}:not(${POPUP} *))`;
// Siblings cover `{cond && <InputGroupAddon />}` and fragments. One that holds a control too is checked inside.
const ADDON_SIBLING = `:matches(${ADDON}, :has(${ADDON}):not(${HAS_CONTROL}))`;
const CONTROL_SIBLING = `:matches(${CONTROL}, ${HAS_CONTROL}):not(${ADDON})`;

const inputGroupStructure = {
  meta: {
    type: 'problem',
    docs: {
      description:
        'InputGroup takes its own control parts, with addons after the control',
    },
    schema: [],
  },
  create(context) {
    return {
      // A popup opened from the group is drawn outside it, so its inputs are plain.
      [`${GROUP} ${PLAIN_CONTROL}:not(${GROUP} ${POPUP} *)`](node) {
        context.report({
          node,
          message: `Plain <${node.name.name}> inside InputGroup draws a second border and focus ring. Use InputGroup${node.name.name} from @ploutizo/ui/components/input-group.`,
        });
      },
      [`:matches(JSXElement, JSXFragment) > ${ADDON_SIBLING} ~ ${CONTROL_SIBLING}`](
        node
      ) {
        context.report({
          node,
          message:
            'InputGroupAddon before the control breaks focus order. Put InputGroupInput or InputGroupTextarea first, and set the visual side with align on the addon ("inline-start", "inline-end", "block-start" or "block-end").',
        });
      },
    };
  },
};

const noDirectErrorToast = {
  meta: {
    type: 'problem',
    docs: {
      description: 'Error toasts go through showFailureToast',
    },
    schema: [],
  },
  create(context) {
    return {
      "CallExpression[callee.object.name='toast'][callee.property.name='error']"(
        node
      ) {
        context.report({
          node,
          message:
            'Direct toast.error. Show a failure with showFailureToast (lib/showFailureToast.ts), so it stays until dismissed and its button says "Try again".',
        });
      },
    };
  },
};

const onlyArrowFunctions = {
  meta: {
    type: 'suggestion',
    docs: {
      description: 'Every function is an arrow function or a method',
    },
    schema: [],
  },
  create(context) {
    const report = (node) => {
      // A generator has no arrow form.
      if (node.generator) return;
      context.report({
        node,
        message:
          'Write an arrow function. Where one cannot work (it needs its own `this`, or is called with `new`), write a method or a class.',
      });
    };
    return {
      FunctionDeclaration: report,
      ':not(MethodDefinition, Property[method=true], Property[kind=/^[gs]et$/]) > FunctionExpression':
        report,
    };
  },
};

export default {
  meta: { name: 'ploutizo' },
  rules: {
    'input-group-structure': inputGroupStructure,
    'no-direct-error-toast': noDirectErrorToast,
    'no-html-entities': noHtmlEntities,
    'no-inline-colours': noInlineColours,
    'no-inline-org-filter': noInlineOrgFilter,
    'no-link-as-button': noLinkAsButton,
    'no-import-then-export': noImportThenExport,
    'no-raw-controls': noRawControls,
    'only-arrow-functions': onlyArrowFunctions,
    'require-disable-reason': requireDisableReason,
  },
};
