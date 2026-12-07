# Plan the San Diego zoom release on main

- Local timestamp / acting role / milestone: 2026-12-07 14:59:26.715528 EST / planner / Immediate San Diego zone zoom
- Requested scope: Push the previously verified San Diego zone zoom fix to GitHub main.
- Starting repository state: Dev contains 22644a5. GitHub main and the live Vercel site are at 0d880a5. The existing main checkout has local session records and is suitable for the release.
- Work performed / changed files: Compared the two branches and simulated porting the runtime changes. Confirmed the model files, loading code, and dependencies match.
- Decisions: Carry over the camera and retry changes with their guides. Keep main’s wider arrival-readiness check and its existing mobile, New York and guide behavior.
- Checks and evidence: Read-only merge simulation found a single runtime overlap in the settled-view check, where main already checks both cities’ readiness and waits.
- Resulting state / acceptance: Plan accepted. Main needs a small source port and final browser checks before publication.
- Remaining work and handoff: Port the fix in the existing main worktree and run full lint, build and Chrome checks.
