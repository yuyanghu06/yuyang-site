# Plan the release without changing caption breaks

- Local timestamp / acting role / milestone: 2026-12-09T18:26:55.588620-05:00 / Planner / Epoch-102 chat release.
- Requested scope: Compare main with the tested preview and identify the exact caption behavior to preserve.
- Starting repository state: Main was 7db8fc4. The epoch-102 rewriter ran on a separate local preview.
- Work performed / changed files: Traced AI replies and scripted text into the same caption renderer. Identified the existing private model service as the deployment path.
- Decisions: Port the chat integration from the preview onto main. Preserve existing break rules and main’s other work.
- Checks and evidence: Parity check for all 20 authored source dialogues passed.
- Resulting state / acceptance: Plan accepted. Verify exact captions, browser controls, the private files, and a production build.
- Remaining work and handoff: Verify the production release of the tested candidate.
