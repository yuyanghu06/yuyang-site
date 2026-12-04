# Current project milestone

## Immediate San Diego zone zoom

Clicking any San Diego district pin starts the camera with the overview already loaded. The map shows detailed scenery and enables the district guide and landmarks when preparation succeeds. Back or Escape can still cancel or redirect the trip.

The runtime now starts the camera while the overview stays visible. The existing detail request, view switch, and guide rules still control arrival. A superseded load cannot complete the trip, and a failed load returns the camera to overview framing. Targeted ESLint and whitespace checks pass.

The starting branch is `dev` at `829b18a`. A previous local production Chrome test with a deliberate four-second download hold measured 5.24 seconds from a Torrey Pines pin click to the first zoom frame, compared with 16 ms after the region model was in memory.

Independent Chrome checks passed immediate motion, final scenery alignment, landmark selection, Back, Escape, retarget, warm reuse and narrow Park Village framing. A local production test measured 13 ms to Torrey Pines’s first zoom frame with a four-second hold. The injected failure revealed that the existing full-screen error message hides the restored map and blocks retries. Review requested a compact district error notice that leaves the pins usable.

An independent check on the final production build saw the recovered overview and compact error notice. A physical pin click made a fresh request and cleared the notice while the request was still held. Torrey Pines opened after the request finished. In a separate run of the four-second hold, the final production build rendered its first zoom frame in 4.2 ms and finished the model download 5.33 seconds after the click. This timing is from controlled local Chrome, and the model still takes time to download. The full production build, TypeScript, lint and whitespace checks passed.

Independent review accepted the change. Release target is `origin/dev`.

See the [milestone guide](san-diego-zone-zoom/info.md) and [earlier project state](../milestone/current.md).

## Passes

- [Plan immediate district camera motion](history/2026-12-04_16-55-26-617537-planner-plan-immediate-camera.md)
- [Start the zone zoom during loading](history/2026-12-04_16-56-40-878588-coder-start-zone-zoom-during-load.md)
- [Check district zoom and cancellation in Chrome](history/2026-12-04_16-59-56-545772-tester-check-zone-motion-and-cancellation.md)
- [Review the zone zoom and failure recovery](history/2026-12-04_16-59-56-575130-evaluator-review-failure-recovery.md)
- [Keep pins clickable after a failed load](history/2026-12-04_17-01-07-384270-coder-keep-pins-clickable-after-failure.md)
- [Verify pin retry on the final production build](history/2026-12-04_17-02-09-050475-tester-verify-production-pin-retry.md)
- [Accept the camera and retry fix](history/2026-12-04_17-02-53-273255-evaluator-accept-camera-and-retry-fix.md)
- [Prepare the reviewed dev release](history/2026-12-04_17-02-53-301127-orchestrator-prepare-reviewed-dev-release.md)
