# Check the camera and outward steps in both cities

- Local timestamp / acting role / milestone: 2026-12-08 14:49:25.223707 EST / tester / Shared camera zoom across both cities
- Requested scope: Test the first integrated production-matching build with real Chrome inputs.
- Starting repository state: Both cities share the camera wait and outward action.
- Work performed / changed files: Opened Washington, Union and Torrey Pines with held downloads. Tried wheel bursts on cold close-ups, a long Torrey Pines pinch, a failed Washington tile followed by a real pin retry, a physical Bobst roof click, and a cold Washington-to-Union arrow.
- Decisions: Check when the map moves separately from the guide's arrival event. Verify a separate gesture is required for the globe.
- Checks and evidence: The first three real clicks moved in 8.1 ms, 13.8 ms and 23.7 ms. Settled and pending close-ups returned to the city overview before a separate wheel reached the globe. Ninety trusted touch moves over one long pinch took one outward step. Retry, the Bobst selection, and the cold sibling arrow passed.
- Resulting state / acceptance: The main behaviors pass. The follow-up build adds a correction that keeps buildings visible during the entirety of a sibling rollback.
- Remaining work and handoff: Recheck that targeted return and repeat real computer-control inputs on the corrected build.
