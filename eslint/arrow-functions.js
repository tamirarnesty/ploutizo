import preferArrowFunctions from 'eslint-plugin-prefer-arrow-functions';

import ploutizo from './ploutizo-plugin.mjs';

/**
 * Every function is an arrow function. `ploutizo/only-arrow-functions` reports
 * the rest. `prefer-arrow-functions` converts them under `lint:fix`, and skips
 * any it can't convert safely, such as one used above where it is declared.
 */
export const arrowFunctions = {
  plugins: { ploutizo, 'prefer-arrow-functions': preferArrowFunctions },
  rules: {
    'ploutizo/only-arrow-functions': 'error',
    'prefer-arrow-functions/prefer-arrow-functions': [
      'error',
      // Leaves shorthand methods, `{ create(context) {} }`, as they are.
      { allowObjectProperties: true },
    ],
  },
};
