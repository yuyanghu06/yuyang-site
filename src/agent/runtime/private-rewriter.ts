import "server-only";

import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { Tokenizer } from "@huggingface/tokenizers";
import type { InferenceSession, Tensor } from "onnxruntime-web";

const TOKENIZER_SHA256 = "aa81ff9823a3249d87ae978b31f1e72226d77d63f9488115eb9bd76462699c70";
// Trust only the private epoch-102 export when loading files from the hosted origin.
const HOSTED_MODEL_FILES = {
  "tokenizer.json": { bytes: 53_245, sha256: TOKENIZER_SHA256 },
  "encoder.onnx": {
    bytes: 1_646_818,
    sha256: "7d3faf7f57ab37f9711688124289db368cc0d19120af8d67bc61479a74aedf1c",
  },
  "decoder.onnx": {
    bytes: 2_180_396,
    sha256: "2b26c7290c3b05f6d18287baf849e63fdfe0da9a9068692728924eef7fff98b2",
  },
} as const;
const START_TOKEN = 1000;
const END_TOKEN = 1001;
const VOCAB_SIZE = 1003;
const CONTEXT_LENGTH = 1024;
const MAX_REPLY_TOKENS = 128;

type RewriteParts = (prose: string[]) => Promise<readonly string[] | null>;
type TensorConstructor = typeof Tensor;
type ModelFile = keyof typeof HOSTED_MODEL_FILES;
type ReadModelFile = (name: ModelFile) => Promise<Buffer>;
type LoadFailure = "missing_config" | "invalid_origin" | "http_status" | "download"
  | "artifact_verification" | "local_file" | "tokenizer" | "onnx_import" | "onnx_init" | "unexpected";
let loaded: { source: string; promise: Promise<RewriteParts | null> } | undefined;
const reportedFailures = new Set<LoadFailure>();

class ModelLoadError extends Error {
  constructor(readonly kind: LoadFailure, readonly status?: number) {
    super(kind);
  }
}

function reportLoadFailure(kind: LoadFailure, status?: number) {
  if (reportedFailures.has(kind)) return;
  reportedFailures.add(kind);
  console.warn("[Agent][Style model unavailable]", JSON.stringify({ kind, status }));
}

async function fetchModelFile(endpoint: string, token: string, name: ModelFile) {
  let url: URL;
  try {
    url = new URL(`/model/${name}`, endpoint);
  } catch {
    throw new ModelLoadError("invalid_origin");
  }
  if (url.protocol !== "https:" || url.username || url.password) {
    throw new ModelLoadError("invalid_origin");
  }
  let response: Response;
  try {
    response = await fetch(url, {
      headers: { Authorization: `Bearer ${token}` },
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(8_000),
    });
  } catch {
    throw new ModelLoadError("download");
  }
  if (!response.ok) {
    await response.body?.cancel().catch(() => undefined);
    throw new ModelLoadError("http_status", response.status);
  }
  if (!response.body) throw new ModelLoadError("artifact_verification");

  const { bytes, sha256 } = HOSTED_MODEL_FILES[name];
  const file = Buffer.alloc(bytes);
  const reader = response.body.getReader();
  let offset = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (offset + value.length > bytes) {
        await reader.cancel().catch(() => undefined);
        throw new ModelLoadError("artifact_verification");
      }
      file.set(value, offset);
      offset += value.length;
    }
  } catch (error) {
    if (error instanceof ModelLoadError) throw error;
    throw new ModelLoadError("download");
  } finally {
    reader.releaseLock();
  }
  if (offset !== bytes || createHash("sha256").update(file).digest("hex") !== sha256) {
    throw new ModelLoadError("artifact_verification");
  }
  return file;
}

function tokenTensor(TensorClass: TensorConstructor, ids: number[]) {
  return new TensorClass("int64", BigInt64Array.from(ids, BigInt), [1, ids.length]);
}

function chooseToken(logits: Tensor, temperature: number) {
  const scores = logits.data;
  if (!(scores instanceof Float32Array) || scores.length !== VOCAB_SIZE) return -1;
  // The model may end a reply, but the start and separator tokens are reserved.
  let choice = -1;
  let best = -Infinity;
  for (let id = 0; id <= END_TOKEN; id += 1) {
    const score = scores[id];
    if (id !== START_TOKEN && Number.isFinite(score) && score > best) {
      choice = id;
      best = score;
    }
  }
  if (temperature === 0 || choice < 0) return choice;

  const weights = new Float64Array(END_TOKEN + 1);
  let total = 0;
  for (let id = 0; id <= END_TOKEN; id += 1) {
    if (id === START_TOKEN || !Number.isFinite(scores[id])) continue;
    const weight = Math.exp((scores[id] - best) / temperature);
    weights[id] = weight;
    total += weight;
  }
  let remaining = Math.random() * total;
  for (let id = 0; id <= END_TOKEN; id += 1) {
    remaining -= weights[id];
    if (remaining < 0) return id;
  }
  return choice;
}

async function createRewriter(readModelFile: ReadModelFile, defaultTemperature: number): Promise<RewriteParts> {
  const configuredTemperature = Number(process.env.PORTFOLIO_REWRITER_TEMPERATURE?.trim() || defaultTemperature);
  const temperature = Number.isFinite(configuredTemperature) && configuredTemperature >= 0
    ? configuredTemperature
    : defaultTemperature;

  const [tokenizerFile, encoderModel, decoderModel] = await Promise.all([
    readModelFile("tokenizer.json"),
    readModelFile("encoder.onnx"),
    readModelFile("decoder.onnx"),
  ]);
  if (createHash("sha256").update(tokenizerFile).digest("hex") !== TOKENIZER_SHA256) {
    throw new ModelLoadError("artifact_verification");
  }
  let tokenizer: Tokenizer;
  try {
    tokenizer = new Tokenizer(JSON.parse(tokenizerFile.toString("utf8")), {});
  } catch {
    throw new ModelLoadError("tokenizer");
  }
  const ort = await import("onnxruntime-web/wasm").catch(() => {
    throw new ModelLoadError("onnx_import");
  });
  ort.env.wasm.numThreads = 1;
  const options: InferenceSession.SessionOptions = { executionProviders: ["wasm"] };
  const encoder = await ort.InferenceSession.create(new Uint8Array(encoderModel), options).catch(() => {
    throw new ModelLoadError("onnx_init");
  });
  const decoder = await ort.InferenceSession.create(new Uint8Array(decoderModel), options).catch(async () => {
    await encoder.release().catch(() => undefined);
    throw new ModelLoadError("onnx_init");
  });

  async function rewrite(input: string) {
    const ids = tokenizer.encode(input, { add_special_tokens: false }).ids;
    if (!ids.length || ids.some((id) => id >= START_TOKEN)) return null;
    const source = [START_TOKEN, ...ids, END_TOKEN];
    const limit = Math.min(MAX_REPLY_TOKENS, CONTEXT_LENGTH - source.length);
    if (limit <= 0) return null;

    const { encoded } = await encoder.run({ source_ids: tokenTensor(ort.Tensor, source) });
    const prefix = [START_TOKEN];
    for (let step = 0; step < limit; step += 1) {
      const { logits } = await decoder.run({ decoder_ids: tokenTensor(ort.Tensor, prefix), encoded });
      const token = chooseToken(logits, temperature);
      if (token < 0) return null;
      if (token === END_TOKEN) {
        return tokenizer.decode(prefix.slice(1), { skip_special_tokens: false }).trim() || null;
      }
      prefix.push(token);
    }
    return null;
  }

  return async (prose) => {
    try {
      const rewritten: string[] = [];
      for (const segment of prose) {
        const reply = await rewrite(segment);
        if (reply === null) return null;
        rewritten.push(reply);
      }
      return rewritten;
    } catch {
      return null;
    }
  };
}

/** Load once per configured server process. The caller serves the original draft on a miss. */
export function loadPortfolioRewriter(): Promise<RewriteParts | null> {
  const directory = process.env.PORTFOLIO_REWRITER_DIR?.trim();
  const hostedUrl = process.env.STYLE_REWRITER_URL?.trim() ?? "";
  const hostedToken = process.env.STYLE_REWRITER_TOKEN?.trim() ?? "";
  if (!directory && (!hostedUrl || !hostedToken)) {
    reportLoadFailure("missing_config");
    return Promise.resolve(null);
  }

  const source = directory ? `file:${directory}` : `remote:${hostedUrl}`;
  if (loaded?.source === source) return loaded.promise;
  const readModelFile: ReadModelFile = directory
    ? (name) => readFile(join(directory, name)).catch(() => {
      throw new ModelLoadError("local_file");
    })
    : (name) => fetchModelFile(hostedUrl, hostedToken, name);
  const entry = {
    source,
    promise: createRewriter(readModelFile, directory ? 0 : 0.1).catch((error: unknown) => {
      if (loaded === entry) loaded = undefined;
      if (error instanceof ModelLoadError) reportLoadFailure(error.kind, error.status);
      else reportLoadFailure("unexpected");
      return null;
    }),
  };
  loaded = entry;
  return entry.promise;
}
