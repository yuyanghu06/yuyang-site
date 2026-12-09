# Current project milestone

## Epoch-102 chat release

The initial Vercel build downloaded the model but could not load a missing ONNX JavaScript file. Adding the file to the route package restored inference in a test using only the files from the corrected trace. [Packaging fix](history/2026-12-09_18-33-32-203632-orchestrator-package-onnx-for-vercel.md)

The epoch-102 chat rewriter uses the same dialogue renderer, character break rules, and Next buttons as the tour scripts. All 56 authored pages across 20 scripts match main exactly. Bobst still starts with its original 94-character caption. Chrome displayed a real rewritten reply in three pages with the exact GitHub link and Done on the last page.

Vercel runs the rewrite at 0.1 with files fetched from the site’s existing authenticated Railway service. Git stores the code only. If loading or rewriting fails, the site uses the Astra draft.

[Plan the release without changing caption breaks](history/2026-12-09_18-26-55-588620-planner-plan-main-caption-release.md) · [Prepare the chat rewriter for main](history/2026-12-09_18-26-55-588621-coder-port-epoch-102-to-main.md) · [Check generated and authored dialogue pages](history/2026-12-09_18-26-55-588622-tester-check-captions-before-main.md) · [Accept the epoch-102 release candidate](history/2026-12-09_18-26-55-588623-evaluator-accept-epoch-102-main-candidate.md)

## Shared camera zoom across both cities

New York still waits for all neighborhood scenery before starting the camera move. San Diego already moves first. During a pending San Diego close-up, zoom-out uses the city overview as its starting level and can skip straight to the globe.

The goal is to start close-up camera moves with the city map already loaded, then show the detailed scene and guide once ready. Each outward gesture should return one level, including while the close-up is still loading. Implementation and computer-control QA use the main checkout at `24e8dff`, which matches production and retains its mobile and New York changes.

Baseline Chrome reproduced both problems on the production-matching build. A four-second hold on one New York tile delayed the first camera frame for 4.46 seconds. A single outward wheel event during a held San Diego close-up arrived at the globe. The input controller now sends outward inputs to the shared action and limits a city pinch to one outward step until a finger lifts. The shared camera starts NYC and San Diego close-ups while detail downloads, and one outward action uses the close-up's parent. The first integrated browser run verified both cities, the long pinch, NYC retry, landmark selection and a cold move between NYC neighborhoods. Review found a potential gap if old neighborhood tiles returned before the camera; the corrected runtime keeps overview geometry visible through the return. The final production build, lint, TypeScript and independent review passed. Chrome measured 18.2 ms before Washington camera motion and 9.6 ms before Torrey Pines motion with their files held. Computer-control QA confirmed both New York parks return to Manhattan, and Torrey Pines returns to San Diego during and after loading. The separate outward step reaches the globe. The changes are in the local main checkout.

See the [shared zoom milestone](shared-city-zoom/info.md).

## Immediate San Diego zone zoom

Clicking any San Diego district pin starts the camera with the overview already loaded. The map shows detailed scenery and enables the district guide and landmarks when preparation succeeds. Back or Escape can still cancel or redirect the trip.

The runtime now starts the camera while the overview stays visible. The existing detail request, view switch, and guide rules still control arrival. A superseded load cannot complete the trip, and a failed load returns the camera to overview framing. Targeted ESLint and whitespace checks pass.

The starting branch is `dev` at `829b18a`. A previous local production Chrome test with a deliberate four-second download hold measured 5.24 seconds from a Torrey Pines pin click to the first zoom frame, compared with 16 ms after the region model was in memory.

Independent Chrome checks passed immediate motion, final scenery alignment, landmark selection, Back, Escape, retarget, warm reuse and narrow Park Village framing. A local production test measured 13 ms to Torrey Pines’s first zoom frame with a four-second hold. The injected failure revealed that the existing full-screen error message hides the restored map and blocks retries. Review requested a compact district error notice that leaves the pins usable.

An independent check on the final production build saw the recovered overview and compact error notice. A physical pin click made a fresh request and cleared the notice while the request was still held. Torrey Pines opened after the request finished. In a separate run of the four-second hold, the final production build rendered its first zoom frame in 4.2 ms and finished the model download 5.33 seconds after the click. This timing is from controlled local Chrome, and the model still takes time to download. The full production build, TypeScript, lint and whitespace checks passed.

Independent review accepted the change and dev was pushed as `22644a5`. On 2026-12-07, the user requested a push to production `main`. The production branch starts at `0d880a5`. The map changes are now ported onto main's camera code. Main keeps its existing arrival check, mobile drawing settings, and deferred New York ground and waterfront. Full lint and the production build pass. Chrome verified motion during a held request, visual alignment with dev, warm cache reuse, physical pin retry, and Manhattan arrival. A physical Torrey Highlands Plaza click opened its close-up after the district loaded. Independent review accepted this main release. GitHub main and Vercel production serve `24e8dff` at www.yuyang-hu.org. The live Torrey Pines browser check showed movement during the held request and correct arrival after it finished. Release work is complete.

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
- [Plan the San Diego zoom release on main](history/2026-12-07_14-59-26-715528-planner-plan-main-zone-zoom-release.md)
- [Port the zone zoom and retry fix to main](history/2026-12-07_15-00-18-786232-coder-port-zoom-to-main.md)
- [Verify the integrated main build in Chrome](history/2026-12-07_15-01-11-554362-tester-verify-integrated-main-in-chrome.md)
- [Accept the main release candidate](history/2026-12-07_15-01-30-247610-evaluator-accept-main-zoom-release.md)
- [Prepare the verified main publication](history/2026-12-07_15-01-30-276204-orchestrator-prepare-main-publication.md)
- [Verify the San Diego zoom fix on the public site](history/2026-12-07_15-03-25-667633-orchestrator-verify-live-main-zoom.md)
- [Plan one shared camera path for both cities](history/2026-12-08_14-43-39-680454-planner-plan-one-shared-camera-path.md)
- [Send wheel and pinch through the shared outward action](history/2026-12-08_14-45-00-137976-coder-share-input-zoom-out.md)
- [Share camera setup and pending close-up handling](history/2026-12-08_14-49-25-190931-coder-share-camera-and-pending-view.md)
- [Check the camera and outward steps in both cities](history/2026-12-08_14-49-25-223707-tester-verify-both-cities-first-build.md)
- [Check sibling rollback and both city returns on the final build](history/2026-12-08_14-51-55-630481-tester-verify-corrected-sibling-and-city-returns.md)
- [Accept shared zoom and one-level return](history/2026-12-08_14-51-55-660830-evaluator-accept-shared-city-zoom.md)
- [Complete browser computer-control QA](history/2026-12-08_14-51-55-689731-orchestrator-complete-computer-control-qa.md)
- [Plan the shared zoom push to main](history/2026-12-08_15-43-26-354219-planner-plan-shared-zoom-production-push.md)
- [Accept the staged shared zoom release](history/2026-12-08_15-44-03-294801-evaluator-accept-staged-shared-zoom-release.md)
