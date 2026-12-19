# cv-tailor

Chrome extension (MV3) that tailors a CV to a job posting and fills application forms with user confirmation. Read `SPEC.md` before changing anything.

## Stack
TypeScript, React 19, Vite 5 + @crxjs/vite-plugin, Zod, Anthropic SDK, @react-pdf/renderer. Tests with Vitest 2 (jsdom, Testing Library). A native-messaging host in `host/` lets a local CLI (Claude Code) act as the LLM engine.

## Commands
- Install: `npm install`
- Tests: `npm test`
- Types: `npm run typecheck`
- Build: `npm run build` (extension in `dist/`); `npm run build:debugger` (with the debugger permission, in `dist-debugger/`)
- Local CLI host: `npm run install-host`

## Conventions
- Spec-driven + TDD: each `SPEC.md` criterion is closed by a test in `test/` and marked `[x]`.
- Hexagonal: `src/domain` imports nothing from Chrome, the DOM or the LLM SDK; everything external goes through `src/application/ports.ts`, implemented in `src/adapters/` (download, form, llm, page, pdf, storage).
- UI is MVVM per feature: `src/ui/<feature>/{View,ViewModel,model}` (apply, settings, sidepanel, tailor). No refs to manipulate the DOM; state drives the view.
- Every generated CV passes `guardTailoredCV`, and every drafted answer `guardDraftedAnswers`, before it is shown (anti-hallucination; one rule in `src/domain/invention.ts`).
- Never automate a form submit; legal consents are never filled (`src/domain/form/consent.ts`).
- New technologies seen in real postings go into `src/domain/tech/aliases.ts` with a test in `test/normalizer.test.ts`.
- Functions in `src/adapters/form/in-page.ts` run inside the page: they cannot use anything outside their own body.

## Base branch
`main`
