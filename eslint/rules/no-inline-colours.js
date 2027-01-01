const COLOUR_LITERAL =
  /(?<!url\(['"]?)#[\da-f]{3,8}\b|(?<![a-z-])(?:rgb|hsl|hwb|lab|lch|oklab|oklch)a?\(/i;
// Palette shades have two or three digits; theme tokens such as chart-1 have one.
const PALETTE_SHORTHAND =
  /[a-z-]+-\((?:[a-z-]+:)?--color-(?:white|black|[a-z]+-\d{2,3})(?:,[^)]*)?\)/;
const COLOUR_ATTRIBUTE =
  'JSXAttribute[name.name=/^(style|color|fill|stroke|stopColor)$/]';

export default {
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
