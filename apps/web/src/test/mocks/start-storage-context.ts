export const getStartContext = () => ({
  contextAfterGlobalMiddlewares: { clerkInitialState: {} },
});

export const runWithStartContext = <T>(_context: unknown, fn: () => T) => fn();
