# Lint rules

- `rules/`: our own rules, one file each, named after the rule.
- `ploutizo-plugin.mjs`: the list of those rules, which packages load as `ploutizo`.
- The other files here are config that several packages share.

## Adding a rule

1. Look for a published rule first: in the plugins already installed, then
   ESLint's own, then elsewhere. Write one only if none does the job.
2. Put it in `rules/<rule-name>.js`, with its constants and selectors in the same
   file. Rules don't import each other.
3. `meta.docs.description` says what the rule bans. The message says what to write
   instead.
4. Add it to `ploutizo-plugin.mjs`, then turn it on in the `eslint.config` of each
   package it applies to.
5. Prove it with code that should fail and code that should pass, and don't commit
   either. Lint rules have no tests.
