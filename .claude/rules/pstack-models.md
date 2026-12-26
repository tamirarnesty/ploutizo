# pstack model configuration for Claude Code. One line per role. Cursor reads `.cursor/rules/pstack-models.mdc`.
# defaults: 3
# budget: small (medium)
feature, refactoring: opus medium
bug-fix: opus medium
perf-issue: opus high
hillclimb: opus medium
judgment and prose: inherit-parent
arena runners: opus medium, sonnet medium
arena cross-judge pool: inherit-parent
swarm workers: sonnet medium
interrogate reviewers: opus high, sonnet medium
