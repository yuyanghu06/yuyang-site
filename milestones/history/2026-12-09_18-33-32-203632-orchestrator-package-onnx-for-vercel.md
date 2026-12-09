# Package the model runner for Vercel

- Local timestamp / acting role / milestone: 2026-12-09T18:33:32.203632-05:00 / Orchestrator / Epoch-102 chat release.
- Requested scope: Finish activating the model on main after verifying the shared caption rules.
- Starting repository state: Main was acd35b9. The live app served direct Astra drafts. Railway logs show all three authenticated model files returned HTTP 200 to the live app.
- Work performed / changed files: Added the ONNX JavaScript glue file to route tracing and added a safe reason code for model loading failures.
- Decisions: Keep the existing model, renderer, and Railway service. Log only known reason codes and optional HTTP status.
- Checks and evidence: Copying only the old traced files reproduced a missing JavaScript module error. Copying the three files in the corrected trace ran both model graphs and returned 1,003 finite decoder scores. The production build and TypeScript checks passed.
- Resulting state / acceptance: The release package includes the missing loader.
- Remaining work and handoff: Confirm Vercel loads the model and the public API returns a rewritten reply.
