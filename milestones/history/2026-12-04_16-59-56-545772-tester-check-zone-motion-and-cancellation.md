# Check district zoom and cancellation in Chrome

- Local timestamp / acting role / milestone: 2026-12-04 16:59:56.545772 EST / tester / Immediate San Diego zone zoom
- Requested scope: Check all three pins while their model is held, then check scenery, selection, navigation, and retry.
- Starting repository state: The runtime change and guide are present. The existing full-screen error styles are in use.
- Work performed / changed files: An independent Chrome driver clicked each map pin and measured the first changed camera frame. It checked Back, Escape, retarget, a warm revisit, the plaza roof click, and a 390×844 Park Village view. A separate local production run verified Torrey Pines with a four-second request hold.
- Decisions: Measure motion separately from model completion and arrival. Compare settled screenshots to the earlier release to confirm alignment.
- Checks and evidence: First frames took 7.1 ms for Torrey Pines, 13.1 ms for Park Village, and 14.9 ms for Torrey Highlands during held detail requests. Torrey Pines warm revisit made zero model requests. Back, Escape, retarget, narrow Park Village, and clicking the plaza after Highlands arrival passed. Local production reached first motion in 13 ms with detail still held. Full lint and production build passed.
- Resulting state / acceptance: The intended motion, framing and selection work. An injected fetch failure restored the overview camera and showed the existing retry message, but its full-screen layer blocked physical pin clicks.
- Remaining work and handoff: Expose the same district error message in a compact notice that keeps pins accessible. Run the failure and pin retry on an updated production build.
