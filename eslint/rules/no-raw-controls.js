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

export default {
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
