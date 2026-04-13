import { createHash } from "node:crypto";

/**
 * Embedder interface. Implementations turn text into a fixed-length vector.
 */
export interface Embedder {
  readonly name: string;
  readonly dim: number;
  embed(text: string): Promise<Float32Array>;
}

/**
 * DemoEmbedder — deterministic, hash-based text embedder.
 *
 * NOT a real semantic model. It hashes word tokens into a fixed number of
 * buckets (the "dimensions"), accumulates token counts, then L2-normalizes.
 * The result is stable across runs and yields nonzero cosine similarity for
 * documents that share vocabulary, which is enough to demonstrate the
 * remember/recall pipeline with zero external dependencies.
 *
 * Use OpenAIEmbedder (or any real embedding model) for production semantics.
 */
export class DemoEmbedder implements Embedder {
  readonly name = "demo-hash-64";
  readonly dim: number;

  constructor(dim = 64) {
    this.dim = dim;
  }

  async embed(text: string): Promise<Float32Array> {
    const vec = new Float32Array(this.dim);
    const tokens = text
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, " ")
      .split(/\s+/)
      .filter(Boolean);

    for (const tok of tokens) {
      const h = createHash("sha256").update(tok).digest();
      // Use first 4 bytes as bucket index, next 4 as a sign-ish weight.
      const idx = h.readUInt32BE(0) % this.dim;
      const sign = (h.readUInt32BE(4) & 1) === 0 ? 1 : -1;
      vec[idx]! += sign;
    }

    // L2 normalize so cosine similarity behaves.
    let norm = 0;
    for (let i = 0; i < vec.length; i++) norm += vec[i]! * vec[i]!;
    norm = Math.sqrt(norm);
    if (norm > 0) {
      for (let i = 0; i < vec.length; i++) vec[i]! /= norm;
    }
    return vec;
  }
}

/**
 * OpenAIEmbedder — wraps the OpenAI embeddings endpoint.
 *
 * Activated automatically when OPENAI_API_KEY is set. Uses
 * text-embedding-3-small (1536 dims) by default. No SDK dependency — calls
 * the REST endpoint with fetch.
 */
export class OpenAIEmbedder implements Embedder {
  readonly name = "openai-text-embedding-3-small";
  readonly dim = 1536;
  private readonly apiKey: string;
  private readonly model = "text-embedding-3-small";

  constructor(apiKey: string) {
    this.apiKey = apiKey;
  }

  async embed(text: string): Promise<Float32Array> {
    const res = await fetch("https://api.openai.com/v1/embeddings", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify({ input: text, model: this.model }),
    });
    if (!res.ok) {
      const body = await res.text();
      throw new Error(`OpenAI embeddings failed: ${res.status} ${body}`);
    }
    const json = (await res.json()) as {
      data: { embedding: number[] }[];
    };
    const arr = json.data[0]?.embedding;
    if (!arr) throw new Error("OpenAI embeddings: empty response");
    return Float32Array.from(arr);
  }
}

/**
 * Pick an embedder based on environment.
 * - OPENAI_API_KEY set => OpenAIEmbedder
 * - otherwise          => DemoEmbedder (zero deps, runs offline)
 */
export function makeEmbedder(): Embedder {
  const key = process.env.OPENAI_API_KEY;
  if (key && key.length > 0) return new OpenAIEmbedder(key);
  return new DemoEmbedder();
}
