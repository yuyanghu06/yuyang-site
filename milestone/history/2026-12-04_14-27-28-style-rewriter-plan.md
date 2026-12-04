# Plan the website style rewrite

The user asked the existing website guide to finish its full reply, run it through the trained rewriter at temperature 0.2, and then use the deterministic caption formatter to display the result. The user authorized deployment and a completion alert.

Production is the Vercel `yuyang-site` project at www.yuyang-hu.org. The isolated main checkout was fast-forwarded to deployed commit `7891229`. The regular dev checkout already had unrelated work.

The verified epoch-12 checkpoint is the one the user reviewed at 0.2. Epoch 13 triggered the training stop when validation loss rose. The Node.js rewrite service belongs in the existing Railway project and will hold the private weights. The public repository will hold the service code and public tokenizer. Vercel and Railway have server-side credentials for this connection.

The planner traced the final-response branch in `src/agent/runtime/run-agent.ts` and the client caption splitter. Test that one complete final draft enters the rewriter, that the browser receives rewritten prose and preserved approved links, and that the regular status and command events still work. Verify the model against Python before testing the deployed service and a full website reply.
