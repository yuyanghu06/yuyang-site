# Plan one shared camera path for both cities

- Local timestamp / acting role / milestone: 2026-12-08 14:43:39.680454 EST / planner / Shared camera zoom across both cities
- Requested scope: Start New York zooms promptly using the same map runtime as San Diego, restore one-level zoom-out, and check both flows with computer control.
- Starting repository state: The main checkout is at 24e8dff with prior local project records. Only San Diego starts its close-up camera during detail loading.
- Work performed / changed files: Traced the camera, New York tile loader, destination route, mouse wheel, pinch, and Escape. New York waits for roughly 70 tiles and landmark setup. During a preview the outward input reads the installed city overview and treats the globe as its parent.
- Decisions: Use a shared camera pose and pending-trip path. Keep both cities' existing parents. Route outward gestures through one action and allow the next globe step after the city overview returns.
- Checks and evidence: The New York loader already keeps the compact overview, roads, and park scenery available. The existing parent table gives Washington and Union the Manhattan overview and each San Diego district the San Diego overview.
- Resulting state / acceptance: Plan accepted. The runtime and input controller changes have separate file owners.
- Remaining work and handoff: Implement both paths, verify cold and warm transitions with held files, then repeat real inputs with computer control.
