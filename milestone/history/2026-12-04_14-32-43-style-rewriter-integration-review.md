# Check the website guide and trained rewriter together

The website now sends the complete provider reply through a single authenticated request after tool calls. The browser receives rewritten prose and then uses the existing caption rules. Exact links from the provider remain clickable. The original dev checkout was left in place.

The JavaScript epoch-12 model matched Python tokenization on ten synthetic drafts and matched five sampled replies with the same random draws. The largest next-token score difference was 0.00000668. Additional independent Unicode and whitespace token checks matched all 132 fixtures. The website production build, lint, TypeScript, and tests of the actual API stream and caption formatter passed. A local integration test reached the actual checkpoint-backed Node HTTP service.

The first Railway deployment passed readiness, bearer authentication, and a request rejection for the weight file. The model's generated text changed both representative production drafts. The original weights are absent from Git and were uploaded only to the Railway service.

The evaluator requested a correction for longer drafts. Across nine synthetic four- or three-paragraph examples, whole-draft generation retained 22 of 69 checked fact mentions. A higher output limit retained 25. Rewriting each existing paragraph separately at temperature 0.2 retained 62, though some outputs still repeated phrases. The Railway service will make that change within its single full-draft request. The website has not switched to the rewriter yet.
