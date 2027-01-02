import { defineRailway, project, service } from 'railway/iac';

// Production's Railway settings. Merging a change here does nothing by itself:
// run `railway config plan`, then `railway config apply`, from the repo root.

const region = { 'us-east4-eqdc4a': 1 };

export default defineRailway(() => {
  const api = service('api', {
    build: {
      builder: 'RAILPACK',
      buildCommand: 'pnpm --filter api... build',
      watchPatterns: [
        'apps/api/**',
        'packages/db/**',
        'packages/types/**',
        'packages/utils/**',
        'packages/validators/**',
        'packages/telemetry/**',
        'package.json',
        'pnpm-lock.yaml',
        'turbo.json',
        'drizzle.config.ts',
      ],
    },
    // --silent hides pnpm's `$ script` stderr echo so Railway does not paint success as errors.
    preDeploy: 'pnpm --filter @ploutizo/db --silent migrate',
    start: 'node apps/api/dist/index.js',
    healthcheck: '/health',
    replicas: region,
    deploy: {
      restartPolicyType: 'ON_FAILURE',
      restartPolicyMaxRetries: 3,
    },
  });

  const web = service('web', {
    build: {
      builder: 'RAILPACK',
      buildCommand: 'pnpm --filter web... build',
      watchPatterns: [
        'apps/web/**',
        'packages/ui/**',
        'packages/types/**',
        'packages/validators/**',
        'package.json',
        'pnpm-lock.yaml',
        'turbo.json',
      ],
    },
    start: 'node apps/web/.output/server/index.mjs',
    replicas: region,
    deploy: {
      restartPolicyType: 'ON_FAILURE',
      restartPolicyMaxRetries: 3,
    },
  });

  return project('ploutizo', {
    // Leaves every variable on Railway alone. By default the file owns them all.
    variables: { managed: false },
    resources: [api, web],
  });
});
