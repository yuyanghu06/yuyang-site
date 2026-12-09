# Epoch-102 chat release

The epoch-102 chat rewriter uses the same dialogue renderer, character break rules, and Next buttons as the tour scripts. All 56 authored pages across 20 scripts match main exactly. Bobst still starts with its original 94-character caption. Chrome displayed a real rewritten reply in three pages with the exact GitHub link and Done on the last page. The existing page splitter still uses a 120-character target and considers preferred natural breaks starting at 48 characters. It can finish a sentence beyond the target.

Vercel runs the rewrite at 0.1 with files fetched from the site’s existing authenticated Railway service. Git stores the code only. If loading or rewriting fails, the site uses the Astra draft.

Local production build, model origin tests, and independent review passed. The release was prepared in a separate checkout of production main. [Independent review](../../milestones/history/2026-12-09_18-26-55-588623-evaluator-accept-epoch-102-main-candidate.md)
