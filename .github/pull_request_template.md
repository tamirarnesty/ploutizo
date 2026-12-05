<!-- Include the issue key in the PR title. This template has five sections only: Summary, Key changes, Evidence, Testing, Merge Danger. Do not add Notes, Open items, or To-do sections. -->

## Summary

- Issue: [<ticket-key>](<ticket link>)

<!-- 1–2 sentences: what was wrong or missing, then what is true after this PR. Add only the background a reviewer needs to see why it matters. One Issue line per ticket. Leave the Issue line out when there is no ticket. -->

## Key changes

**Intended behaviour changes**

<!-- A brief note of each change other code, logs, or contracts will notice. Leave this heading out when there are none. -->

<!-- Optional visual: include one when it shows the shape of the change faster than the bullets (pseudocode, call tree, component tree, file tree, Mermaid, or a diff sketch). Place it above the bullets it supports. -->

- **<area>** ([<file>](<permalink>)): <!-- what changed and why, in one line. Permalink the file at the head commit. -->

## Evidence

<!-- Required. Proof the change works as intended. For a visual change: before and after screenshots or a recording. Otherwise: the observable result (response, log line, or rendered output) before and after. For a bug fix, name the test that failed before and passes now. -->

## Testing

> [!NOTE]
> <!-- Before: how the behaviour looks or feels before this PR -->
> <!-- After: how it looks or feels after -->

Steps:

1. <!-- Step: the exact URL, branch, or environment, and what to inspect. Confirm each step works before writing it. -->

## Merge Danger

**Door:** two-way | one-way. <!-- How to revert, in one line. Two-way when a revert fully undoes the change; one-way when it leaves something behind (a migration, a sent message, deleted data, or a published contract). -->

**Blast Radius:** <!-- A short label for the widest reach of a failure (one page, every consumer of an API, all mobile layouts). Add bullets only for reach a reviewer would not guess. -->
