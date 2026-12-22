# Nodstack TypeScript SDK

Source-only Node 26 client. Install with `pnpm install --frozen-lockfile` and run `pnpm check`. No npm release. With a [paired local connector](https://github.com/nodstack/connector), use an advisory question:

```ts
import { run } from './index.ts';
const result = await run({ title: 'Which format?', reason: 'Prepare a draft', context: 'Report', consequences: 'Draft only', options: ['HTML', 'Markdown'] }, crypto.randomUUID(), AbortSignal.timeout(240000));
console.log(result.response.action);
```

Never interpret an advisory response as permission to execute a tool.
