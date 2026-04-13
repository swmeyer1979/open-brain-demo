/**
 * Cosine similarity between two equal-length numeric vectors.
 * Returns a value in [-1, 1]; higher means more similar.
 */
export function cosineSimilarity(a: Float32Array, b: Float32Array): number {
  if (a.length !== b.length) {
    throw new Error(
      `cosineSimilarity: dimension mismatch (${a.length} vs ${b.length})`,
    );
  }
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    const x = a[i]!;
    const y = b[i]!;
    dot += x * y;
    normA += x * x;
    normB += y * y;
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

/** Pack a Float32Array into a Buffer for SQLite BLOB storage. */
export function vectorToBlob(vec: Float32Array): Buffer {
  return Buffer.from(vec.buffer, vec.byteOffset, vec.byteLength);
}

/** Unpack a Buffer (SQLite BLOB) back into a Float32Array. */
export function blobToVector(blob: Buffer): Float32Array {
  // Copy to a fresh ArrayBuffer so alignment is guaranteed.
  const ab = new ArrayBuffer(blob.byteLength);
  new Uint8Array(ab).set(blob);
  return new Float32Array(ab);
}
