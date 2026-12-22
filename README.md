# Nodstack TypeScript SDK

Typed client and wire format for [Nodstack](https://github.com/nodstack). The connector and the MCP server are built on it.

> [!NOTE]
> Early development. Source only, with no npm release yet.

## Install

You need Node 26 and pnpm 11.

```sh
git clone https://github.com/nodstack/sdk-typescript.git
cd sdk-typescript
pnpm install --frozen-lockfile
pnpm check
```

## Ask a question

This needs a paired, running [connector](https://github.com/nodstack/connector).

```ts
import { run } from "./index.ts";

const result = await run(
  {
    title: "Which format?",
    reason: "Prepare a draft",
    context: "Report",
    consequences: "Draft only",
    options: ["HTML", "Markdown"],
  },
  crypto.randomUUID(),
  AbortSignal.timeout(240_000),
);

console.log(result.response.action);
```

Never treat an advisory response as permission to execute a tool.

## Entry points

| Import | Contents |
| --- | --- |
| `@nodstack/sdk-typescript` | `ask`, `run`, `remote` and the wire schemas |
| `@nodstack/sdk-typescript/client` | Decision requests through the local connector |
| `@nodstack/sdk-typescript/remote` | HTTP client for the server |
| `@nodstack/sdk-typescript/socket` | Local socket transport |
| `@nodstack/sdk-typescript/wire` | Zod schemas and types |

## Documentation

[Setup and security limits](https://github.com/nodstack/docs)

## License

[MIT](LICENSE)
