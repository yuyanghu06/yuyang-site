import { createHash, timingSafeEqual } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { join } from "node:path";

const directory = process.env.PORTFOLIO_REWRITER_DIR?.trim();
const token = process.env.STYLE_REWRITER_TOKEN?.trim();
if (!directory || !token) throw new Error("The private model origin requires a model directory and token.");

const files = new Map(await Promise.all(
  ["encoder.onnx", "decoder.onnx", "tokenizer.json"].map(async (name) => {
    const file = await readFile(join(directory, name));
    if (!file.length) throw new Error("A private model file is empty.");
    return [`/model/${name}`, file];
  }),
));
const digest = (text) => createHash("sha256").update(text).digest();
const authorized = digest(`Bearer ${token}`);

createServer((request, response) => {
  response.setHeader("Cache-Control", "no-store, no-transform");
  if (request.method === "GET" && request.url === "/health") {
    response.writeHead(200).end("ok");
    return;
  }
  const file = request.method === "GET" ? files.get(request.url) : undefined;
  if (!file) {
    response.writeHead(404).end();
    return;
  }
  if (!timingSafeEqual(digest(request.headers.authorization ?? ""), authorized)) {
    response.writeHead(401).end();
    return;
  }
  response.writeHead(200, {
    "Content-Length": file.length,
    "Content-Type": "application/octet-stream",
  }).end(file);
}).listen(Number(process.env.PORT ?? 8080), process.env.HOST ?? "0.0.0.0");
