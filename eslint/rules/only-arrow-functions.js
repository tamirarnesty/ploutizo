export default {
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
