import { createHash, timingSafeEqual } from "node:crypto";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { Tokenizer } from "@huggingface/tokenizers";
import { createStyleRewriter, DraftTooLongError } from "./model.mjs";

const MAX_BODY_BYTES = 128 * 1024;
const WEIGHTS_SHA256 = "0e66c50dc5046e7b072e1d4998ca84bb9553d4d9e00981009f8c72e2027199bd";
const token = process.env.STYLE_REWRITER_TOKEN;
if (!token) throw new Error("STYLE_REWRITER_TOKEN must be set.");

function digest(value) {
  return createHash("sha256").update(value).digest();
}

const expectedAuthorization = digest(`Bearer ${token}`);
const tokenizerConfig = JSON.parse(readFileSync(new URL("./tokenizer.json", import.meta.url), "utf8"));
const tokenizer = new Tokenizer(tokenizerConfig, {});
const weightsPath = process.env.STYLE_WEIGHTS_PATH || new URL("./weights.f32", import.meta.url);
const weights = readFileSync(weightsPath);
if (digest(weights).toString("hex") !== WEIGHTS_SHA256) {
  throw new Error("Expected the exported epoch-12 weights.");
}
const rewriter = createStyleRewriter(weights, tokenizer);

function rewriteDraft(text) {
  const parts = text.split(/(\r?\n\s*\r?\n)/);
  if (parts.filter((part) => part.trim()).length === 1) {
    return rewriter.rewrite(text);
  }

  for (let index = 0; index < parts.length; index++) {
    if (!parts[index].trim()) continue;
    const rewritten = rewriter.rewrite(parts[index]);
    if (!rewritten.trim()) return "";
    parts[index] = rewritten;
  }
  return parts.join("");
}

function reply(response, status, body) {
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  response.end(JSON.stringify(body));
}

async function readRequest(request) {
  const chunks = [];
  let bytes = 0;
  for await (const chunk of request) {
    bytes += chunk.length;
    if (bytes > MAX_BODY_BYTES) return { status: 413, error: "request_too_large" };
    chunks.push(chunk);
  }
  try {
    const { text } = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    if (typeof text === "string" && text.trim()) return { text };
  } catch {
    // The request is not a JSON reply draft.
  }
  return { status: 400, error: "invalid_request" };
}

const server = createServer(async (request, response) => {
  if (request.method === "GET" && request.url === "/health") {
    reply(response, 200, { ready: true });
    return;
  }

  if (request.method !== "POST" || request.url !== "/rewrite") {
    reply(response, 404, { error: "not_found" });
    return;
  }
  if (!timingSafeEqual(digest(request.headers.authorization ?? ""), expectedAuthorization)) {
    reply(response, 401, { error: "unauthorized" });
    return;
  }

  try {
    const draft = await readRequest(request);
    if (draft.error) {
      reply(response, draft.status, { error: draft.error });
      return;
    }
    const text = rewriteDraft(draft.text);
    if (!text.trim()) {
      reply(response, 422, { error: "empty_rewrite" });
      return;
    }
    reply(response, 200, { text });
  } catch (error) {
    if (error instanceof DraftTooLongError) {
      reply(response, 422, { error: "draft_too_long" });
      return;
    }
    console.error("Style rewrite failed.");
    reply(response, 500, { error: "rewrite_failed" });
  }
});

const port = Number(process.env.PORT ?? 3000);
server.listen(port, "0.0.0.0", () => {
  console.info(`Style rewriter ready on port ${server.address().port}.`);
});
