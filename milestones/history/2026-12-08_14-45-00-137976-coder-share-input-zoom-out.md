# Send wheel and pinch through the shared outward action

- Local timestamp / acting role / milestone: 2026-12-08 14:45:00.137976 EST / coder / Shared camera zoom across both cities
- Requested scope: Make each city zoom-out input use one runtime action.
- Starting repository state: Wheel and Escape independently calculated a parent from the visible view. Touch used the wheel quiet-period timer.
- Work performed / changed files: Updated input-controller.ts and its folder guide. Wheel and supported Escape actions call zoomOutOneLevel. Physical city pinches remember the outward step until a finger lifts, while the existing wheel gesture timeout remains.
- Decisions: Keep globe pinch behavior and the current Escape shortcut scope. Ignore repeated Escape keydown events.
- Checks and evidence: Targeted ESLint, whitespace, and actual-source input tests passed for wheel batching, delayed motion during a pinch, latch reset, Escape repeat, inward paths, globe pinch, and listener cleanup.
- Resulting state / acceptance: Input side ready. The runtime owns the returned view and its preparation.
- Remaining work and handoff: Integrate the shared callback and verify real browser inputs in both cities.
