import { connect } from "node:net";
import { randomUUID } from "node:crypto";
import { mkdtempSync, realpathSync, lstatSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { z } from "zod";
import {
  allowed,
  proposal,
  snapshot,
  topic,
  type Decision,
  type Proposal,
} from "./wire.ts";
import { socketPath, channel } from "./socket.ts";
export const ask = z.strictObject({
  advisoryTopic: topic.optional(),
  title: z.string(),
  reason: z.string(),
  context: z.string(),
  consequences: z.string(),
  options: z.array(z.string()).optional(),
});
export type Job = "report" | "fixture" | z.infer<typeof ask>;
export const secret =
  /bearer\s+|(?:password|token|key)\s*[:=]|-----BEGIN|\b[A-Za-z0-9_\-]{32,}\b/i;
export async function run(
  job: Job,
  sessionId: string,
  signal: AbortSignal,
  options: { path?: string; ttl?: number; agent?: string } = {},
) {
  signal.throwIfAborted();
  if (typeof job === "object" && secret.test(JSON.stringify(job)))
    throw Error("Possible sensitive input withheld");
  const cwd =
      typeof job === "string"
        ? realpathSync(mkdtempSync(join(tmpdir(), "nodstack-")))
        : "",
    base = cwd ? lstatSync(cwd) : null;
  const common = {
    schemaVersion: 1,
    sessionId,
    invocationId: randomUUID(),
    project: "Nodstack demo",
    blocking: true,
    agent: options.agent ?? "Pi",
    ttlSeconds: options.ttl ?? 900,
  };
  const p: Proposal = proposal.parse(
    job === "fixture"
      ? {
          ...common,
          kind: "approval",
          title: "Create the test fixture?",
          context: "The demo checks a single gated write.",
          reason: "Verify one-time approval.",
          consequences: "Creates one new fixture. No overwrite.",
          operation: {
            name: "createFixture",
            cwd,
            target: "fixture.txt",
            content: "Nodstack test\n",
            base: "absent",
          },
        }
      : job === "report"
        ? {
            ...common,
            kind: "choice",
            title: "Which report format?",
            reason: "Markdown is easier to review in Git.",
            context: "Synthetic evaluation: 1 pass and 1 failure.",
            consequences: "Creates report.md or report.html in " + cwd,
            options: [
              { id: "md", label: "Markdown" },
              { id: "html", label: "HTML" },
            ],
            recommendedOptionId: "md",
          }
        : {
            ...common,
            ...job,
            kind: job.options ? "choice" : "clarification",
            options: job.options?.map((label, i) => ({
              label,
              id: `option-${i + 1}`,
            })),
          },
  );
  return exchange(
    p,
    signal,
    options.path,
    typeof job === "string" ? { cwd, base: base! } : undefined,
  );
}

export async function exchange(
  p: Proposal,
  signal: AbortSignal,
  path?: string,
  demo?: { cwd: string; base: ReturnType<typeof lstatSync> },
) {
  signal.throwIfAborted();
  const deadline = performance.now() + p.ttlSeconds * 1000,
    s = connect(path ?? socketPath),
    io = channel(s),
    abort = () => s.destroy();
  signal.addEventListener("abort", abort, { once: true });
  const timer = setTimeout(abort, p.ttlSeconds * 1000);
  try {
    io.send(p);
    const { d, challenge } = z
      .strictObject({ d: snapshot, challenge: z.uuid() })
      .parse(await io.read());
    const r: Decision["response"] = d.response;
    if (
      !isDeepStrictEqual(JSON.parse(JSON.stringify(p)), d.request) ||
      d.status !== "answered" ||
      d.delivery !== "waiting" ||
      d.revision !== 2 ||
      !r ||
      r.expectedRevision !== 1 ||
      !allowed(p, r)
    )
      throw Error("Mismatched invocation");
    io.send(challenge);
    const receipt = z
      .strictObject({ received: z.literal(challenge) })
      .parse(await io.read());
    if (!receipt.received) throw Error("Not acknowledged");
    let execution = "skipped",
      summary = "No action taken.",
      file: string | undefined;
    if (r.action === "reject" || r.action === "request_changes") {
      summary = "Original proposal denied.";
    } else if (r.action === "delegate") {
      if (demo) throw Error("No operation may be delegated");
      summary =
        "Decide the advisory question yourself. This is not authorization for any operation.";
      execution = "unknown";
    } else if (!demo) {
      summary = p.operation
        ? "Pre-tool gate acknowledged. Native permissions and execution not observed."
        : "Answer delivered. Further work not tracked.";
      execution = "unknown";
    } else {
      try {
        const { cwd, base } = demo;
        const st = lstatSync(cwd);
        if (
          !st.isDirectory() ||
          st.dev !== base!.dev ||
          st.ino !== base!.ino ||
          realpathSync(cwd) !== cwd
        )
          throw Error("Directory changed");
        const md = r.action === "select" && r.optionId === "md";
        const note = "instruction" in r ? r.instruction?.trim() : undefined;
        if (note && !/^include (the )?failed cases[.!]?$/i.test(note))
          throw Error("Unsupported correction");
        const body =
          "Evaluation (synthetic)\n\n1 passed, 1 failed.\n" +
          (note ? "\nFailed cases: sample-02\n" : "");
        const target = join(
            cwd,
            p.operation?.target ?? (md ? "report.md" : "report.html"),
          ),
          content =
            p.operation?.content ??
            (md ? "# " + body : "<!doctype html><pre>" + body + "</pre>");
        signal.throwIfAborted();
        if (
          s.destroyed ||
          performance.now() >= deadline ||
          Date.now() >= Date.parse(d.expiresAt)
        )
          throw Error("Expired");
        writeFileSync(target, content, { flag: "wx", mode: 0o600 });
        file = target;
        execution = "succeeded";
        summary = "Created " + target;
      } catch {
        execution = "failed";
        summary =
          "Write not confirmed. Check target, deadline and supported instructions.";
      }
    }
    io.send({ execution, summary });
    if ((await io.read()) !== "saved") throw Error("Outcome unknown");
    signal.throwIfAborted();
    if (
      !demo &&
      (performance.now() >= deadline || Date.now() >= Date.parse(d.expiresAt))
    )
      throw Error("Expired");
    return { id: d.id, response: r, execution, summary, file };
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", abort);
    s.destroy();
  }
}
