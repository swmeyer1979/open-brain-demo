import Database from "better-sqlite3";
import {
  blobToVector,
  cosineSimilarity,
  vectorToBlob,
} from "./similarity.js";

export interface MemoryRow {
  id: number;
  content: string;
  type: string;
  created_at: string;
  vector: Float32Array;
}

export interface RecallHit {
  id: number;
  content: string;
  type: string;
  created_at: string;
  score: number;
}

/**
 * MemoryDB — thin wrapper around SQLite for the demo memories table.
 *
 * Schema is single-table on purpose. Vectors are stored as raw Float32 BLOBs.
 * Similarity search is brute-force cosine in JS — fine for thousands of rows,
 * which is the right scope for a personal-memory demo. For millions of rows
 * you would swap in sqlite-vec, pgvector, or a dedicated vector DB.
 */
export class MemoryDB {
  private readonly db: Database.Database;

  constructor(path = "open-brain-demo.db") {
    this.db = new Database(path);
    this.db.pragma("journal_mode = WAL");
    this.init();
  }

  private init(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS memories (
        id         INTEGER PRIMARY KEY AUTOINCREMENT,
        content    TEXT NOT NULL,
        type       TEXT NOT NULL DEFAULT 'general',
        vector     BLOB NOT NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE INDEX IF NOT EXISTS idx_memories_created_at
        ON memories(created_at DESC);
    `);
  }

  insert(content: string, type: string, vector: Float32Array): number {
    const stmt = this.db.prepare(
      `INSERT INTO memories (content, type, vector) VALUES (?, ?, ?)`,
    );
    const info = stmt.run(content, type, vectorToBlob(vector));
    return Number(info.lastInsertRowid);
  }

  delete(id: number): boolean {
    const info = this.db.prepare(`DELETE FROM memories WHERE id = ?`).run(id);
    return info.changes > 0;
  }

  browse(limit = 20): MemoryRow[] {
    const rows = this.db
      .prepare(
        `SELECT id, content, type, created_at, vector
         FROM memories
         ORDER BY created_at DESC
         LIMIT ?`,
      )
      .all(limit) as Array<{
      id: number;
      content: string;
      type: string;
      created_at: string;
      vector: Buffer;
    }>;
    return rows.map((r) => ({ ...r, vector: blobToVector(r.vector) }));
  }

  /** Brute-force cosine search across all rows. */
  recall(queryVec: Float32Array, limit = 5): RecallHit[] {
    const rows = this.db
      .prepare(
        `SELECT id, content, type, created_at, vector FROM memories`,
      )
      .all() as Array<{
      id: number;
      content: string;
      type: string;
      created_at: string;
      vector: Buffer;
    }>;

    const scored: RecallHit[] = rows.map((r) => ({
      id: r.id,
      content: r.content,
      type: r.type,
      created_at: r.created_at,
      score: cosineSimilarity(queryVec, blobToVector(r.vector)),
    }));

    scored.sort((a, b) => b.score - a.score);
    return scored.slice(0, limit);
  }

  count(): number {
    const row = this.db
      .prepare(`SELECT COUNT(*) AS n FROM memories`)
      .get() as { n: number };
    return row.n;
  }

  close(): void {
    this.db.close();
  }
}
