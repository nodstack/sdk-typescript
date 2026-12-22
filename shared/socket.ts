import { join } from "node:path";
import { homedir } from "node:os";
import { createInterface } from "node:readline";
import type { Socket } from "node:net";
export const home = process.env.NODSTACK_HOME ?? join(homedir(), ".nodstack");
export const socketPath = join(home, "host.sock");
export function channel(s: Socket) {
  let size = 0;
  s.on("data", (chunk) => {
    if ((size += chunk.length) > 65536) s.destroy();
  });
  s.on("error", () => s.destroy());
  s.setTimeout(920000, () => s.destroy());
  const lines = createInterface({ input: s });
  s.on("close", () => lines.close());
  const iter = lines[Symbol.asyncIterator]();
  return {
    send(data: unknown) {
      if (s.destroyed) throw Error("Disconnected");
      s.write(JSON.stringify(data) + "\n");
    },
    async read() {
      const next = await iter.next();
      if (next.done) throw Error("Disconnected");
      return JSON.parse(next.value) as unknown;
    },
  };
}
