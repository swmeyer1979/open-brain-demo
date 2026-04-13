#!/usr/bin/env node
/**
 * open-brain-demo MCP server.
 *
 * Exposes four tools over stdio:
 *   remember(content, type?)  — store a note
 *   recall(query, limit?)     — semantic search
 *   browse(limit?)            — list most recent
 *   forget(id)                — delete a note
 */
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";

import { MemoryDB } from "./db.js";
import { makeEmbedder } from "./embedder.js";

const dbPath = process.env.OPEN_BRAIN_DEMO_DB ?? "open-brain-demo.db";
const db = new MemoryDB(dbPath);
const embedder = makeEmbedder();

const RememberArgs = z.object({
  content: z.string().min(1),
  type: z.string().optional(),
});

const RecallArgs = z.object({
  query: z.string().min(1),
  limit: z.number().int().positive().max(50).optional(),
});

const BrowseArgs = z.object({
  limit: z.number().int().positive().max(100).optional(),
});

const ForgetArgs = z.object({
  id: z.number().int().positive(),
});

const server = new Server(
  { name: "open-brain-demo", version: "0.1.0" },
  { capabilities: { tools: {} } },
);

server.setRequestHandler(ListToolsRequestSchema, async () => ({
  tools: [
    {
      name: "remember",
      description:
        "Store a note in semantic memory. Returns the new memory id.",
      inputSchema: {
        type: "object",
        properties: {
          content: { type: "string", description: "The note text to store." },
          type: {
            type: "string",
            description:
              "Optional category (e.g. 'decision', 'fact', 'task'). Default 'general'.",
          },
        },
        required: ["content"],
      },
    },
    {
      name: "recall",
      description:
        "Semantic search over stored memories. Returns top matches by cosine similarity.",
      inputSchema: {
        type: "object",
        properties: {
          query: { type: "string", description: "Natural-language query." },
          limit: {
            type: "number",
            description: "Max results (default 5, max 50).",
          },
        },
        required: ["query"],
      },
    },
    {
      name: "browse",
      description: "List the most recently stored memories.",
      inputSchema: {
        type: "object",
        properties: {
          limit: {
            type: "number",
            description: "Max results (default 20, max 100).",
          },
        },
      },
    },
    {
      name: "forget",
      description: "Delete a memory by id.",
      inputSchema: {
        type: "object",
        properties: {
          id: { type: "number", description: "Memory id to delete." },
        },
        required: ["id"],
      },
    },
  ],
}));

server.setRequestHandler(CallToolRequestSchema, async (req) => {
  const { name, arguments: args } = req.params;

  try {
    switch (name) {
      case "remember": {
        const { content, type } = RememberArgs.parse(args);
        const vec = await embedder.embed(content);
        const id = db.insert(content, type ?? "general", vec);
        return text(
          `Remembered #${id} (type=${type ?? "general"}, embedder=${embedder.name})`,
        );
      }

      case "recall": {
        const { query, limit } = RecallArgs.parse(args);
        const vec = await embedder.embed(query);
        const hits = db.recall(vec, limit ?? 5);
        if (hits.length === 0) return text("No memories yet.");
        return text(
          hits
            .map(
              (h) =>
                `#${h.id} [${h.type}] score=${h.score.toFixed(3)}\n  ${h.content}`,
            )
            .join("\n"),
        );
      }

      case "browse": {
        const { limit } = BrowseArgs.parse(args);
        const rows = db.browse(limit ?? 20);
        if (rows.length === 0) return text("No memories yet.");
        return text(
          rows
            .map(
              (r) =>
                `#${r.id} [${r.type}] ${r.created_at}\n  ${r.content}`,
            )
            .join("\n"),
        );
      }

      case "forget": {
        const { id } = ForgetArgs.parse(args);
        const ok = db.delete(id);
        return text(ok ? `Forgot #${id}` : `No memory with id ${id}`);
      }

      default:
        return text(`Unknown tool: ${name}`, true);
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return text(`Error: ${msg}`, true);
  }
});

function text(s: string, isError = false) {
  return {
    content: [{ type: "text" as const, text: s }],
    isError,
  };
}

async function main(): Promise<void> {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  // Stderr only — stdout is the MCP transport.
  process.stderr.write(
    `open-brain-demo ready (embedder=${embedder.name}, dim=${embedder.dim}, db=${dbPath})\n`,
  );
}

main().catch((err) => {
  process.stderr.write(`fatal: ${err}\n`);
  process.exit(1);
});
