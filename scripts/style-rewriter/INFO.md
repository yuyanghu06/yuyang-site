# Private style model export

The server runs the trained encoder-decoder through ONNX Runtime's CPU WebAssembly backend. The export keeps the encoder and decoder in separate files so the server can encode each prose segment once, then generate its reply one token at a time. It uses the pinned TinyGPT tokenizer from the training project.

Run the exporter from the website root. Use the epoch-102 checkpoint, its TinyGPT tokenizer, and a new directory inside an existing private parent folder.

```sh
PYTHONPATH=/path/to/message-pretraining uv run --no-project --python 3.12 \
  --with torch==2.15.0 --with tokenizers==0.22.2 \
  --with onnx==1.23.2 --with onnxscript==0.7.2 \
  python scripts/style-rewriter/export-onnx.py \
  --checkpoint /private/path/epoch-102.pt \
  --tokenizer /private/path/tokenizer.json \
  --output /private/path/website-rewriter
```

Set the server-only environment variable `PORTFOLIO_REWRITER_DIR` to the export directory before starting the site. It contains `encoder.onnx`, `decoder.onnx`, and `tokenizer.json`. Keep all three outside Git and the web root.

Set `PORTFOLIO_REWRITER_TEMPERATURE=0.1` to use the tested sampling setting. The local default is zero and chooses the most likely token at each step. It uses a total source-and-reply limit of 1,024 tokens and a reply limit of 128 tokens. It keeps the original draft if the model is unavailable, replies with empty text, or reaches a limit before ending.

## Host the private epoch-102 files

Stage `serve-model.mjs` and the three exported files in a private deployment directory outside this repository. Put the exported files in its `model/` subfolder. A private Railway upload can use this Dockerfile in the staging directory.

```dockerfile
FROM node:22-alpine
WORKDIR /app
COPY serve-model.mjs .
COPY model/ ./model/
ENV PORTFOLIO_REWRITER_DIR=/app/model
USER node
CMD ["node", "serve-model.mjs"]
```

Give the container user read access to the three staged files. Set `STYLE_REWRITER_TOKEN` in the origin's service settings. Railway's readiness probe calls `GET /health`, which returns only readiness. File requests require the bearer token, and the origin accepts only the three exact paths.

On the website server, set `STYLE_REWRITER_URL` to the origin's HTTPS address and `STYLE_REWRITER_TOKEN` to the same token. With no local directory configured, the website fetches the files on its first chat request and verifies their exact sizes and SHA-256 hashes before use. The hosted default temperature is 0.1. The website runs inference itself and sends no reply text to the file origin.

## Direct files

- `export-onnx.py` exports ONNX opset 18 graphs from the training checkpoint and copies the matching tokenizer into a private directory.
- `serve-model.mjs` serves the three private model files to the website over authenticated requests.
- `INFO.md` explains how to export and configure the private runtime files.
