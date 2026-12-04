# Style rewriter

This Node.js service turns a completed website reply into text in Yuyang's writing style. It runs the reviewed epoch-12 checkpoint at temperature 0.2. It reads the previous tokens' attention values from memory when generating the next token. Railway runs the service on the CPU.

- `server.mjs` checks the weights against the reviewed export and loads them at startup. It serves `GET /health` for readiness and a bearer-protected `POST /rewrite` that reads and returns a JSON object with a `text` field. For a reply with several paragraphs, it rewrites each existing paragraph and keeps the original blank lines between them. If any paragraph produces only whitespace, the request fails. The server keeps reply text out of its logs.
- `model.mjs` reads the float32 weights and generates a rewrite of up to 128 tokens in the 1,024-token combined window.
- `tokenizer.json` is the original [TinyGPT tokenizer](https://huggingface.co/shibatch/tinygptossmoe3m/blob/0c9ea36f844e31177ba85a97a9679cd21c3ca63c/hf/tokenizer.json). Keep its SHA-256 at `aa81ff9823a3249d87ae978b31f1e72226d77d63f9488115eb9bd76462699c70` for this model.
- `LICENSE-tokenizer` is the upstream MIT license for the tokenizer.
- `package.json` and `package-lock.json` pin the Node.js tokenizer dependency and define the startup command.
- `export_weights.py` extracts the model tensors from the trusted training checkpoint. Python and PyTorch are used only for export.
- `Dockerfile` builds the Railway container from the staged runtime files and weights.
- `.gitignore` keeps generated weights and local Python cache files out of source control.

## Prepare a Railway upload

Create a private temporary directory outside the repository. Copy `Dockerfile`, `package.json`, `package-lock.json`, `server.mjs`, `model.mjs`, `tokenizer.json`, and `LICENSE-tokenizer` into it. Run `uv run export_weights.py <epoch-12.pt> <temporary-directory>/weights.f32` locally. Give Railway only this temporary folder and set `STYLE_REWRITER_TOKEN` through its service settings. Set the health check to `/health`. Keep the trained checkpoint and exported weights out of Git and the website's public files.
