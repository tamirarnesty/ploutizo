// @ts-check

import { tanstackConfig } from '@tanstack/eslint-config';

import { arrowFunctions } from '../eslint/arrow-functions.js';
import ploutizo from '../eslint/ploutizo-plugin.mjs';

export default [
  {
    ignores: ['eslint.config.js'],
  },
  ...tanstackConfig,
  arrowFunctions,
  {
    plugins: {
      ploutizo,
    },
    rules: {
      'ploutizo/require-disable-reason': 'error',
    },
  },
];
