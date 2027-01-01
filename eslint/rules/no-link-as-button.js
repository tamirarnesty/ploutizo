const LINK_ELEMENT = /^(Link|a)$/;

export default {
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
