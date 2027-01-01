export default {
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
