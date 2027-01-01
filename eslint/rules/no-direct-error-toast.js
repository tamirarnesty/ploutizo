export default {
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
