# Share camera setup and pending close-up handling

- Local timestamp / acting role / milestone: 2026-12-08 14:49:25.190931 EST / coder / Shared camera zoom across both cities
- Requested scope: Use one camera setup, wait path, and outward action for New York and San Diego.
- Starting repository state: The input controller calls the shared outward action. New York still started its camera after model preparation.
- Work performed / changed files: Combined the geographic pose and the city zoom waits. Kept loaded city scenery visible during a preview. A cold New York sibling move displays the cached city overview. Its failure or Back return holds that scenery until the source camera settles. Both cities use a compact error notice so the original pin can be clicked again.
- Decisions: Use the pending close-up's actual parent for outward input. Wait for the city overview to finish its return before another outward gesture can leave for the globe. Guide and landmark arrival stay behind the detail check.
- Checks and evidence: Targeted ESLint, TypeScript and whitespace passed. Independent source review confirmed coverage of the sibling rollback.
- Resulting state / acceptance: Shared runtime and styles are integrated with the new input path.
- Remaining work and handoff: Rebuild after the rollback correction and repeat the browser check at the two neighborhood positions.
