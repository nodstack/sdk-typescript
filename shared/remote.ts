import { randomUUID } from "node:crypto";
import { snapshot, type Proposal } from "./wire.ts";
export function remote(origin: string, token: string) {
  const url = new URL(origin);
  if (
    url.origin !== origin ||
    (url.protocol !== "https:" && origin !== "http://127.0.0.1:8787")
  )
    throw Error("Use an HTTPS origin or the simulator loopback server");
  async function call(path: string, body?: unknown, signal?: AbortSignal) {
    const headers = {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
      "Idempotency-Key": randomUUID(),
    };
    const res = await fetch(origin + "/v1/" + path, {
      method: body ? "POST" : "GET",
      headers,
      body: JSON.stringify(body),
      redirect: "error",
      signal: AbortSignal.any([
        AbortSignal.timeout(5000),
        ...(signal ? [signal] : []),
      ]),
    });
    if (!res.ok) throw Error("Nodstack HTTP " + res.status);
    return res.json();
  }
  return {
    call,
    create: async (p: Proposal) => snapshot.parse(await call("decisions", p)),
    get: async (id: string, signal?: AbortSignal) =>
      snapshot.parse(await call("decisions/" + id, undefined, signal)),
    update: async (
      id: string,
      action: string,
      b: object,
      signal?: AbortSignal,
    ) => snapshot.parse(await call(`decisions/${id}/${action}`, b, signal)),
  };
}
