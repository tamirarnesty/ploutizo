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

export default {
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
