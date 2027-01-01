const HTML_ENTITY = /&(?:#\d+|#x[\da-f]+|[a-z][a-z\d]*);/gi;

export default {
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
