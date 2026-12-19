# cv-tailor — Backlog

Pending work, one entry per item. Format: `~/.claude/workflow/guides/backlog.md`.
Close an item by moving it to the *Done* table with the commit that closed it.

## Open

<!--
### PROJ-1 — What needs doing

**Status:** ready · **Horizon:** next · **Lane:** product
**Depends on:** — · **Needs you:** —

Why it matters and what closes it.
-->

### CVT-1 — Code comments and test names in English

**Status:** ready · **Horizon:** now · **Lane:** foundation
**Depends on:** merge of fix/cli-host-isolation and fix/consent-legal-detection (soft) · **Needs you:** —
**Area:** codebase · **Opened:** 2026-12-19

The repo is public, but its comments and test names are in Spanish (about 98 comment blocks), while
the identifiers and commits are in English. Translate comments, JSDoc and `describe`/`it` names in
one `refactor:` change with no behaviour change, separate from the fixes so reviews stay clean, and
tell the open-question-answers session before it lands so its rebase is easy. UI strings stay in
Spanish: translating the product or adding i18n is a separate feature. Closed when no Spanish
comment or test name is left and the checks pass.

## Done

| Item | Closed | Commit |
|---|---|---|
