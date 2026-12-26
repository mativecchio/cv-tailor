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

### CVT-4 — Fill the tab that was read, not whichever is active

**Status:** in progress · **Horizon:** now · **Lane:** foundation
**Depends on:** — · **Needs you:** —
**Area:** form · **Opened:** 2026-12-19

`src/adapters/page/active-tab.ts:3` and `attachToActiveTab` (`src/adapters/form/debugger-chooser.ts:10`) query the active tab on every call. Read the form on tab A, switch to tab B where the icon was already clicked, press Fill: the approved values and the CV go into B's form (`id:first_name`, `id:email` match on most ATS). Keep the tabId from the scan and use it in fill and in the debugger; refuse with a clear error if the tab is gone or its URL changed. To be done in its own session.

### CVT-5 — Debugger mode: check what is under the point before a real click

**Status:** ready · **Horizon:** now · **Lane:** foundation
**Depends on:** — · **Needs you:** —
**Area:** form, debugger · **Opened:** 2026-12-19

`debugger-chooser.ts:61,71` sends trusted mouse clicks to computed coordinates without checking the target. `locateInPage` uses `closest('[class*="control"]')`, which also matches wrappers like `form-controls`, and a sticky "Submit application" bar can sit at the option's centre — a trusted click there would submit, breaking "never submit". Before each click, run `document.elementFromPoint(x, y)` in the page and click only inside the dropdown control or its listbox; narrow the selector.

### CVT-6 — Debugger mode: type only into the dropdown that was opened

**Status:** ready · **Horizon:** next · **Lane:** foundation
**Depends on:** — · **Needs you:** —
**Area:** form, debugger · **Opened:** 2026-12-19

`Input.insertText` (`debugger-chooser.ts:64`) types into whatever has focus. If the click did not focus the dropdown, the value is appended to the last field `fillFormInPage` focused (City becomes "BarcelonaSpain"). Check `document.activeElement` is the key's input before typing; on failure clear what was typed as well as pressing Escape.

### CVT-7 — Keep per-field results when the debugger step fails

**Status:** ready · **Horizon:** next · **Lane:** foundation
**Depends on:** — · **Needs you:** —
**Area:** form, debugger · **Opened:** 2026-12-19

`fill-application-form.ts:53` writes every field, then checks the debugger mode or calls `custom.choose`; if either throws (mode turned off, `chrome.debugger.attach` failing with DevTools open) the panel only says "Algo ha fallado" although the page changed. Check `canChooseCustom()` before writing; if `choose` fails, return the filled results plus `rejected` for each custom entry.

### CVT-8 — Compare choice labels without SVG and screen-reader text when filling

**Status:** ready · **Horizon:** next · **Lane:** foundation
**Depends on:** — · **Needs you:** —
**Area:** form · **Opened:** 2026-12-19

Reproduced: a Workable checkbox group whose labels hold an `<svg>` is scanned as `Spanish`, `English`, but `fillFormInPage` compares against raw `labels[0].textContent` ("English SVGs not supported by this browser.") and reports `rejected` (`in-page.ts:206,225`). Strip `<svg>` and sr-only "Required" in fill the same way the scan does (inlined: in-page functions cannot share code).

### CVT-9 — Do not report a reformatted text value as filled

**Status:** ready · **Horizon:** next · **Lane:** foundation
**Depends on:** — · **Needs you:** —
**Area:** form · **Opened:** 2026-12-19

Reproduced: `in-page.ts:235` accepts any non-empty value whose digits match; a value with no digits ("Madrid") always matches, so a page replacing it with something else shows "Rellenado". Compare digits only when the approved value has digits.

### CVT-10 — Look up `name:` keys inside the scanned form, skipping hidden inputs

**Status:** ready · **Horizon:** next · **Lane:** foundation
**Depends on:** — · **Needs you:** —
**Area:** form · **Opened:** 2026-12-19

`find` (`in-page.ts:166`, and the document-wide checkbox lookup at 202) takes `document.getElementsByName(value)[0]`, which can be a `type=hidden` companion input (the Rails pattern Teamtailor uses) or a field in another form, while the scan only looked inside the largest form and skipped hidden inputs. The value then goes into the hidden input and is reported as filled. Search inside the same form the scan chose, with the same `usable` filter.

### CVT-11 — Formless pages (Ashby): do not lose to a small unrelated form

**Status:** ready · **Horizon:** next · **Lane:** foundation
**Depends on:** — · **Needs you:** —
**Area:** form · **Opened:** 2026-12-19

`in-page.ts:59` uses the body only when no `<form>` has a usable control, so a footer newsletter form with one email input wins over the real application on Ashby. Compare the best form's count with the usable controls outside every form and use the body when it has more.

### CVT-12 — Find `field:` keys with the same selector the scan uses

**Status:** ready · **Horizon:** next · **Lane:** foundation
**Depends on:** — · **Needs you:** —
**Area:** form · **Opened:** 2026-12-19

The scan accepts any control without id or name inside `[data-field-path]` (textarea, select, combobox), but `find` (`in-page.ts:165`, and `locateInPage`/`findOptionInPage`/`chosenValueInPage`) searches `[data-field-path="…"] input`. An Ashby textarea without id or name ends up as "Ya no está en la página". Use `input, textarea, select, [role=combobox]` with the `usable` filter.

### CVT-13 — Installer: pin a clean PATH in run-host.sh

**Status:** ready · **Horizon:** later · **Lane:** foundation
**Depends on:** — · **Needs you:** —
**Area:** host · **Opened:** 2026-12-19

`scripts/install-host.mjs:74` writes the PATH `npm run` had, which puts the repo's `node_modules/.bin` (and parent dirs) and npm's node-gyp-bin ahead of the system, so Claude Code and its subprocesses resolve binaries from the repo's dependencies. `JSON.stringify` inside sh double quotes also leaves `$` and backticks unescaped. Drop the node_modules/npm entries and quote with single quotes.

### CVT-2 — Jump to a field on the page from the apply panel

**Status:** ready · **Horizon:** later · **Lane:** product
**Depends on:** QUICK-20261219-open-question-answers, CVT-9, CVT-10, CVT-12 · **Needs you:** —
**Area:** form · **Opened:** 2026-12-19

The panel gets a "Needs attention" counter with next/previous in QUICK-20261219-open-question-answers, but only inside the panel. Clicking a row should scroll the form to that field and highlight it, so drafts, empty required fields and values the page rejected can be checked where they live. Needs a new `FormPort` operation and code in `src/adapters/form/in-page.ts` (self-contained functions). Do it after the in-page fixes.

### CVT-3 — Regenerate a single drafted answer

**Status:** ready · **Horizon:** later · **Lane:** product
**Depends on:** QUICK-20261219-open-question-answers · **Needs you:** —
**Area:** form · **Opened:** 2026-12-19

QUICK-20261219-open-question-answers drafts every open question in one call. A per-row "Regenerate" would redraft one answer without touching the others. It brings a second late-answer case: a result for one row arriving while another is being edited. Same guard and same rules: start unselected, never overwrite a row the user edited.

### CVT-15 — Wordings the matcher and the guard still misread

**Status:** ready · **Horizon:** later · **Lane:** product
**Depends on:** — · **Needs you:** —
**Area:** matcher · **Opened:** 2026-12-24

The matcher reads free text with fixed rules, so some wordings will always slip through. When in doubt they err towards ✗ or a visible rejection. Known and left on purpose: "Front - end tests" and similar (spaced hyphens other than "full - stack" and "back - end") are only searched literally; "wrote docs so the team work better" states teamwork, and "made a strong team work culture" does not; "built the backend, coordinating teams" does not state backend; "English, native payment flows" and "French, C1, English, B2" are rejected; "No frontend, backend only", "Lideré un equipo ágil y backend" and "en el equipo de pagos, backend" do not state backend; "B2 English C1 French" without punctuation is rejected unless the source says the same; a language level in words ("fluent") is not checked in generated text; a language counts only from the profile's `languages`. Do not add a rule per sentence: collect cases seen in real postings or CVs first, and take one only if it lets a false claim through or shows up often. If they pile up, consider asking the LLM to classify each claim, with the guard as the final check.

## Done

| Item | Closed | Commit |
|---|---|---|
