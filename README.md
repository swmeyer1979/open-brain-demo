# open-brain-demo

A minimal Model Context Protocol (MCP) server that gives an LLM a persistent semantic memory in ~400 lines of TypeScript.

## Architecture

```mermaid
flowchart LR
    Client["MCP Client<br/>(Claude Desktop / Cursor)"]
    Server["open-brain-demo<br/>MCP Server"]
    Embedder["Embedder<br/>Demo (hash) | OpenAI"]
    DB[("SQLite<br/>memories table")]

    Client -- "stdio: tools/call" --> Server
    Server -- "embed(text)" --> Embedder
    Embedder -- "Float32[d]" --> Server
    Server -- "INSERT / SELECT vector BLOB" --> DB
    DB -- "rows" --> Server
    Server -- "tools/call result" --> Client
```

## Sequence: remember and recall

```mermaid
sequenceDiagram
    autonumber
    participant C as MCP Client
    participant S as open-brain-demo
    participant E as Embedder
    participant D as SQLite

    Note over C,D: remember(content)
    C->>S: tools/call remember
    S->>E: embed(content)
    E-->>S: vector
    S->>D: INSERT (content, type, vector BLOB)
    D-->>S: id
    S-->>C: "Remembered #id"

    Note over C,D: recall(query)
    C->>S: tools/call recall
    S->>E: embed(query)
    E-->>S: query vector
    S->>D: SELECT id, content, vector
    D-->>S: rows
    S->>S: cosine similarity + top-K sort
    S-->>C: ranked hits
```

## Why

LLMs are stateless. Anything you tell a model in turn N is gone by turn N+10 unless it lives in the context window or in an external store. MCP lets a model reach into that external store through a uniform tool interface. This repo is the smallest honest example: store text, retrieve text by meaning, nothing else.

## Quick start

```bash
git clone https://github.com/swmeyer1979/openbrain-demo.git
cd openbrain-demo
npm install

# Run the standalone demo (no MCP, no external services)
npm run demo
```

Expected output (truncated):

```
open-brain-demo  embedder=demo-hash-64  dim=64

remember:
  #1  [preference]  Sam prefers TypeScript with strict mode.
  #2  [fact]        The MCP server uses stdio transport.
  ...

recall: "what does Sam like to write code in?"
  score=0.412  #1 [preference]  Sam prefers TypeScript with strict mode.
  ...
```

Run as an MCP server over stdio:

```bash
npm run build
npm start
```

## Claude Desktop config

Add to `~/Library/Application Support/Claude/claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "open-brain-demo": {
      "command": "node",
      "args": ["/absolute/path/to/openbrain-demo/dist/index.js"],
      "env": {
        "OPEN_BRAIN_DEMO_DB": "/absolute/path/to/open-brain-demo.db"
      }
    }
  }
}
```

To use real embeddings, set `OPENAI_API_KEY` in the `env` block. The server detects it on startup and switches from the demo hash embedder to `text-embedding-3-small`.

## Tools

| Name       | Args                                | Description                                         |
| ---------- | ----------------------------------- | --------------------------------------------------- |
| `remember` | `content: string, type?: string`    | Store a note. Returns the new memory id.            |
| `recall`   | `query: string, limit?: number`     | Top-K semantic search by cosine similarity.         |
| `browse`   | `limit?: number`                    | List the most recently stored memories.             |
| `forget`   | `id: number`                        | Delete a memory by id.                              |

## Architecture walkthrough

Following the diagram above:

1. The **MCP Client** (Claude Desktop, Cursor, Continue, etc.) speaks JSON-RPC over stdio. It calls `tools/list` once, then `tools/call` per user intent.
2. The **server** (`src/index.ts`) registers four tools, validates arguments with `zod`, and dispatches to the storage layer.
3. The **embedder** (`src/embedder.ts`) is a tiny interface with two implementations. `DemoEmbedder` is a deterministic 64-dim hash bag — enough vocabulary overlap to demonstrate ranking with zero downloads. `OpenAIEmbedder` uses `text-embedding-3-small` (1536 dims) when `OPENAI_API_KEY` is present.
4. **SQLite** (`src/db.ts`) stores rows of `(id, content, type, vector BLOB, created_at)`. Vectors are raw `Float32Array` bytes.
5. **Recall** is brute-force cosine similarity in JS (`src/similarity.ts`). At small N (thousands of memories) this is faster than any index and removes a dependency. Swap in `sqlite-vec`, `pgvector`, or a dedicated vector DB when you outgrow it.

The whole thing is intentionally one file per concept. There is no plugin system, no abstraction layer, and no clever DI container.

## Stack

| Layer       | Choice                                 | Version |
| ----------- | -------------------------------------- | ------- |
| Language    | TypeScript                             | ^5.6    |
| Runtime     | Node.js                                | >=22    |
| MCP         | `@modelcontextprotocol/sdk`            | ^1.0    |
| Storage     | `better-sqlite3`                       | ^11.3   |
| Validation  | `zod`                                  | ^3.23   |

Total runtime dependencies: 3.

## Status

Demo / reference implementation. Runs with zero external services using the built-in demo embedder. Wire in `OPENAI_API_KEY` to use real embeddings.

For the production version (richer schema, semantic typing, multi-source sync, contact and job-application graphs), see Sam Meyer's private `open-brain` project.

## License

MIT
