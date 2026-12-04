const VOCAB_SIZE = 1_003;
const WIDTH = 128;
const HEADS = 4;
const HEAD_WIDTH = WIDTH / HEADS;
const ROTARY_WIDTH = HEAD_WIDTH / 2;
const LAYERS = 4;
const FEED_FORWARD_WIDTH = 256;
const ATTENTION_SCALE = 1 / Math.sqrt(HEAD_WIDTH);

const START = 1000;
const END = 1001;
const SEPARATOR = 1002;
const CONTEXT_LENGTH = 1_024;
const MAX_NEW_TOKENS = 128;
const TEMPERATURE = 0.2;

function parseWeights(bytes) {
  if (bytes.byteLength !== 653_824 * Float32Array.BYTES_PER_ELEMENT) {
    throw new Error("Invalid style model weight size.");
  }
  const source = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const floats = new Float32Array(source.byteLength / Float32Array.BYTES_PER_ELEMENT);
  for (let index = 0; index < floats.length; index++) {
    floats[index] = source.getFloat32(index * Float32Array.BYTES_PER_ELEMENT, true);
  }
  let offset = 0;
  function take(count) {
    const start = offset;
    offset += count;
    return floats.subarray(start, offset);
  }
  const embeddings = take(VOCAB_SIZE * WIDTH);
  const blocks = Array.from({ length: LAYERS }, () => ({
    attentionNorm: take(WIDTH),
    qkv: take(3 * WIDTH * WIDTH),
    attentionOutput: take(WIDTH * WIDTH),
    feedForwardNorm: take(WIDTH),
    feedForwardInput: take(FEED_FORWARD_WIDTH * WIDTH),
    feedForwardOutput: take(WIDTH * FEED_FORWARD_WIDTH),
  }));
  return { embeddings, blocks, outputNorm: take(WIDTH) };
}

function matrixVector(weights, input, output) {
  for (let row = 0; row < output.length; row++) {
    const offset = row * input.length;
    let sum = 0;
    for (let column = 0; column < input.length; column++) {
      sum += weights[offset + column] * input[column];
    }
    output[row] = sum;
  }
}

function rmsNorm(input, weights, output) {
  let squares = 0;
  for (let index = 0; index < input.length; index++) {
    squares += input[index] * input[index];
  }
  const inverseRoot = 1 / Math.sqrt(squares / input.length + 1e-5);
  for (let index = 0; index < input.length; index++) {
    output[index] = input[index] * inverseRoot * weights[index];
  }
}

function addResidual(hidden, update) {
  for (let index = 0; index < hidden.length; index++) {
    hidden[index] += update[index];
  }
}

function gelu(value) {
  // Approximate erf to within 1.5e-7 (Abramowitz and Stegun 7.1.26).
  const magnitude = Math.abs(value) * Math.SQRT1_2;
  const t = 1 / (1 + 0.3275911 * magnitude);
  const polynomial = ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t;
  const erf = Math.sign(value) * (1 - polynomial * Math.exp(-magnitude * magnitude));
  return 0.5 * value * (1 + erf);
}

function rotaryTables() {
  const cosine = new Float32Array(CONTEXT_LENGTH * ROTARY_WIDTH);
  const sine = new Float32Array(cosine.length);
  const frequency = Array.from({ length: ROTARY_WIDTH }, (_, index) =>
    Math.fround(10_000 ** (-2 * index / HEAD_WIDTH)));
  for (let position = 0; position < CONTEXT_LENGTH; position++) {
    for (let index = 0; index < ROTARY_WIDTH; index++) {
      const angle = Math.fround(position * frequency[index]);
      const offset = position * ROTARY_WIDTH + index;
      cosine[offset] = Math.cos(angle);
      sine[offset] = Math.sin(angle);
    }
  }
  return { cosine, sine };
}

const rotary = rotaryTables();

function rotateQueriesAndKeys(qkv, position) {
  const rotaryOffset = position * ROTARY_WIDTH;
  for (let offset = 0; offset < 2 * WIDTH; offset += HEAD_WIDTH) {
    for (let index = 0; index < ROTARY_WIDTH; index++) {
      const left = offset + index;
      const right = left + ROTARY_WIDTH;
      const cosine = rotary.cosine[rotaryOffset + index];
      const sine = rotary.sine[rotaryOffset + index];
      const first = qkv[left];
      const second = qkv[right];
      qkv[left] = first * cosine - second * sine;
      qkv[right] = second * cosine + first * sine;
    }
  }
}

function attend(qkv, cache, position, scores, output) {
  for (let head = 0; head < HEADS; head++) {
    const headOffset = head * HEAD_WIDTH;
    let maximum = -Infinity;
    for (let previous = 0; previous <= position; previous++) {
      const cacheOffset = previous * WIDTH + headOffset;
      let dot = 0;
      for (let index = 0; index < HEAD_WIDTH; index++) {
        dot += qkv[headOffset + index] * cache.keys[cacheOffset + index];
      }
      const score = dot * ATTENTION_SCALE;
      scores[previous] = score;
      maximum = Math.max(score, maximum);
    }

    let denominator = 0;
    for (let previous = 0; previous <= position; previous++) {
      const weight = Math.exp(scores[previous] - maximum);
      scores[previous] = weight;
      denominator += weight;
    }
    for (let index = 0; index < HEAD_WIDTH; index++) {
      let numerator = 0;
      for (let previous = 0; previous <= position; previous++) {
        numerator += scores[previous] * cache.values[previous * WIDTH + headOffset + index];
      }
      output[headOffset + index] = numerator / denominator;
    }
  }
}

function createSequence(weights, capacity) {
  const caches = weights.blocks.map(() => ({
    keys: new Float32Array(capacity * WIDTH),
    values: new Float32Array(capacity * WIDTH),
  }));
  const hidden = new Float32Array(WIDTH);
  const normalized = new Float32Array(WIDTH);
  const qkv = new Float32Array(3 * WIDTH);
  const keys = qkv.subarray(WIDTH, 2 * WIDTH);
  const values = qkv.subarray(2 * WIDTH);
  const scores = new Float64Array(capacity);
  const attended = new Float32Array(WIDTH);
  const update = new Float32Array(WIDTH);
  const feedForward = new Float32Array(FEED_FORWARD_WIDTH);
  const logits = new Float32Array(VOCAB_SIZE);
  let position = 0;

  return {
    addToken(token) {
      hidden.set(weights.embeddings.subarray(token * WIDTH, (token + 1) * WIDTH));

      for (let layer = 0; layer < weights.blocks.length; layer++) {
        const block = weights.blocks[layer];
        const cache = caches[layer];
        rmsNorm(hidden, block.attentionNorm, normalized);
        matrixVector(block.qkv, normalized, qkv);
        rotateQueriesAndKeys(qkv, position);
        cache.keys.set(keys, position * WIDTH);
        cache.values.set(values, position * WIDTH);
        attend(qkv, cache, position, scores, attended);
        matrixVector(block.attentionOutput, attended, update);
        addResidual(hidden, update);

        rmsNorm(hidden, block.feedForwardNorm, normalized);
        matrixVector(block.feedForwardInput, normalized, feedForward);
        for (let index = 0; index < feedForward.length; index++) {
          feedForward[index] = gelu(feedForward[index]);
        }
        matrixVector(block.feedForwardOutput, feedForward, update);
        addResidual(hidden, update);
      }
      position++;
    },
    nextScores() {
      rmsNorm(hidden, weights.outputNorm, normalized);
      matrixVector(weights.embeddings, normalized, logits);
      return logits;
    },
  };
}

function sampleToken(logits, random) {
  logits[START] = -Infinity;
  logits[SEPARATOR] = -Infinity;
  let maximum = -Infinity;
  for (const logit of logits) maximum = Math.max(maximum, logit);

  const cumulativeWeights = new Float64Array(VOCAB_SIZE);
  let total = 0;
  for (let token = 0; token < VOCAB_SIZE; token++) {
    total += Math.exp((logits[token] - maximum) / TEMPERATURE);
    cumulativeWeights[token] = total;
  }
  const draw = random() * total;
  const token = cumulativeWeights.findIndex((weight) => weight > draw);
  if (token < 0) throw new Error("Invalid style model scores.");
  return token;
}

export class DraftTooLongError extends Error {}

export function createStyleRewriter(bytes, tokenizer) {
  const weights = parseWeights(bytes);
  return {
    logitsForTokens(tokenIds) {
      const sequence = createSequence(weights, tokenIds.length);
      for (const token of tokenIds) sequence.addToken(token);
      return sequence.nextScores();
    },
    rewrite(text, random = Math.random) {
      const { ids } = tokenizer.encode(text, { add_special_tokens: false });
      const prefix = [START, ...ids, SEPARATOR];
      const limit = Math.min(MAX_NEW_TOKENS, CONTEXT_LENGTH - prefix.length);
      if (limit <= 0) throw new DraftTooLongError();

      const sequence = createSequence(weights, prefix.length + limit);
      for (const token of prefix) sequence.addToken(token);
      const generated = [];
      for (let index = 0; index < limit; index++) {
        const token = sampleToken(sequence.nextScores(), random);
        if (token === END) break;
        generated.push(token);
        if (index + 1 < limit) sequence.addToken(token);
      }
      if (!generated.length) return "";
      return tokenizer.decode(generated, {
        skip_special_tokens: true,
        clean_up_tokenization_spaces: false,
      });
    },
  };
}
