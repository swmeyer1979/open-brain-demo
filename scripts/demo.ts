/**
 * Standalone demo — exercises the memory pipeline without MCP.
 *
 *   node --experimental-strip-types scripts/demo.ts
 *
 * Or after `npm run build`:
 *   node dist/scripts/demo.js
 *
 * Uses an in-memory SQLite database so it leaves nothing on disk.
 */
import { MemoryDB } from "../src/db.ts";
import { makeEmbedder } from "../src/embedder.ts";

async function main(): Promise<void> {
  const embedder = makeEmbedder();
  const db = new MemoryDB(":memory:");

  console.log(
    `open-brain-demo  embedder=${embedder.name}  dim=${embedder.dim}\n`,
  );

  const seed = [
    { content: "Sam prefers TypeScript with strict mode.", type: "preference" },
    { content: "The MCP server uses stdio transport.", type: "fact" },
    { content: "Cosine similarity is a JS one-liner.", type: "note" },
    { content: "SQLite WAL mode makes concurrent reads cheap.", type: "fact" },
    { content: "Espresso is better than drip coffee.", type: "opinion" },
    { content: "Vector databases are overkill at small N.", type: "opinion" },
  ];

  console.log("remember:");
  for (const s of seed) {
    const vec = await embedder.embed(s.content);
    const id = db.insert(s.content, s.type, vec);
    console.log(`  #${id}  [${s.type}]  ${s.content}`);
  }
  console.log(`  -> ${db.count()} memories stored\n`);

  const queries = [
    "what does Sam like to write code in?",
    "how does the demo talk to clients?",
    "best way to make coffee",
  ];

  for (const q of queries) {
    console.log(`recall: "${q}"`);
    const vec = await embedder.embed(q);
    const hits = db.recall(vec, 3);
    for (const h of hits) {
      console.log(
        `  score=${h.score.toFixed(3)}  #${h.id} [${h.type}]  ${h.content}`,
      );
    }
    console.log();
  }

  db.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
