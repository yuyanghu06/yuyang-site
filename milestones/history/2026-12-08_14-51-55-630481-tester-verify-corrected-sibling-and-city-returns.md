# Check sibling rollback and both city returns on the final build

- Local timestamp / acting role / milestone: 2026-12-08 14:51:55.630481 EST / tester / Shared camera zoom across both cities
- Requested scope: Recheck the corrected production build after keeping the city scenery visible during a sibling rollback.
- Starting repository state: The final runtime keeps compact Manhattan scenery through a canceled or failed transfer until the return camera settles.
- Work performed / changed files: Repeated held Washington and Torrey Pines pin clicks, real wheel bursts, and a rotated Washington arrow with a Union tile held. Used browser Back on the sibling trip.
- Decisions: Check the mid-return picture as well as the final view so a short building gap is detectable.
- Checks and evidence: Washington moved in 18.2 ms and Torrey Pines in 9.6 ms while files were held. Four New York tiles and the regional San Diego model were canceled by the respective wheel bursts. Each took 14 trusted inputs and still required a separate scroll for the globe. The sibling arrow moved in 14.4 ms, Back canceled the held Union tile, and the return kept buildings visible until Washington detail reappeared.
- Resulting state / acceptance: Final headless Chrome checks pass with no uncaught browser errors.
- Remaining work and handoff: Pair these results with the separate computer-control checks and final review.
