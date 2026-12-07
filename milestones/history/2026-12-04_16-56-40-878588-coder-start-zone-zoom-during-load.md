# Start the zone zoom during loading

- Local timestamp / acting role / milestone: 2026-12-04 16:56:40.878588 EST / coder / Immediate San Diego zone zoom
- Requested scope: Implement immediate movement for a district trip from the prepared San Diego overview.
- Starting repository state: The dev runtime waited for the detail model and Torrey Pines wave setup before changing the desired camera pose.
- Work performed / changed files: Updated map-runtime.tsx and its folder guide. The same camera setup now aims at the district during a pending load and during the established view switch. Resize uses that district’s authored framing. Failure moves back to the overview, and Back or a new destination abandons the previous camera move.
- Decisions: Keep overview rendering and selection during loading. Existing generation checks still control which request can finish a trip. Leave globe entry, model files, and mesh visibility ownership in their existing code.
- Checks and evidence: Targeted ESLint and git diff --check passed for the two runtime files. Read the installed Next.js development guide.
- Resulting state / acceptance: Implementation ready for independent browser testing and review.
- Remaining work and handoff: Check first rendered motion during a deliberately held file, scenery, selection, and cancellation. Complete the production build before committing.
