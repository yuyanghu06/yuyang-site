# Verify the live website style rewriter

Vercel deployed website commit `55b739b` to www.yuyang-hu.org. Deployment `dpl_3VkjbZ9bNytpmaeMPPZZonqHtuzA` showed Ready. Railway deployment `5b8fa234-ebfc-4219-af6f-a64737321cba` showed Success and loaded the private epoch-12 weights.

The Railway readiness check returned 200, an attempt to download the weights returned 404, and an unauthenticated rewrite returned 401. Three authorized requests returned revised text, including a two-paragraph draft that kept its exact original separator.

The public homepage returned 200. Two real guide requests each emitted one completed rewritten reply with the expected events. The GitHub request kept the exact approved URL. In the browser, a visitor question displayed rewritten captions with Next controls, followed by the clickable GitHub link and Done.

The original dev checkout remains in place. The model can still repeat wording or miss details on some longer answers.
