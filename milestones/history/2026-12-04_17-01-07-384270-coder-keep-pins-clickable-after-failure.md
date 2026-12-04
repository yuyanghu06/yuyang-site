# Keep pins clickable after a failed load

- Local timestamp / acting role / milestone: 2026-12-04 17:01:07.384270 EST / coder / Immediate San Diego zone zoom
- Requested scope: Keep the existing district retry instruction visible while a visitor can see and click the restored overview.
- Starting repository state: Injected failure restored the camera, but the old full-screen notice covered the pins in both development and a production build.
- Work performed / changed files: Added a compact district-only alert to the map runtime and stylesheet. It allows pointer input through and clears when navigation starts again or leaves the overview. Updated the runtime and styles folder guides.
- Decisions: Keep existing copy and the other city-error display. This notice gives a working path to the retry the app already asks the visitor to make.
- Checks and evidence: Targeted ESLint and whitespace checks passed.
- Resulting state / acceptance: The district-specific notice is ready for browser retest.
- Remaining work and handoff: Verify the physical pin receives the retry, the alert clears, and the fresh model succeeds in the final production build.
