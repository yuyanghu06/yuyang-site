# Plan immediate district camera motion

- Local timestamp / acting role / milestone: 2026-12-04 16:55:26.617537 EST / planner / Immediate San Diego zone zoom
- Requested scope: Fix the click-to-zoom delay and push the reviewed fix to dev.
- Starting repository state: Dev and origin/dev point to 829b18a. Other local avatar, settings, and project records are already present.
- Work performed / changed files: Traced district selection, camera framing, model loading, resize, and cancellation. Selected map-runtime.tsx and its folder guide as the complete implementation scope.
- Decisions: Start the camera on the loaded overview, then commit the district after detail finishes. Keep the overview in charge of selection while waiting. Use the destination camera bounds, including Park Village’s waterfall framing.
- Checks and evidence: Previous local production Chrome measured 5.24 seconds to first motion with a four-second file hold, and 16 ms after the same model was prepared. The source confirms the camera waits for the detail request.
- Resulting state / acceptance: Plan accepted for implementation. Chrome acceptance requires all three cold pins, cancellation, retry, warm reuse, and landmark selection.
- Remaining work and handoff: Implement the runtime change, then check it in Chrome and run the production build.
