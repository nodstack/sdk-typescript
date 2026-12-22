import { z } from "zod";
export const key = z.string().regex(/^[A-Za-z0-9_-]{1,100}$/);
const text = z.string().min(1).max(1024),
  label = z.string().min(1).max(120);
export const topic = z.enum([
  "scope",
  "design",
  "architecture",
  "content",
  "priorities",
]);
const mode = z.enum(["allow", "notify", "ask", "deny"]);
export const gateAction = z.enum(["list", "read", "edit", "write", "shell"]);
const restricted = z.enum(["ask", "deny"]);
export const policy = z.strictObject({
  host: key,
  agent: label,
  revision: z.int().nonnegative(),
  choice: mode,
  clarification: mode,
  approval: restricted,
  tools: z
    .strictObject({
      list: mode,
      read: mode,
      edit: restricted,
      write: restricted,
      shell: restricted,
    })
    .optional(),
  sharedPreference: z.string().trim().max(400).optional(),
  alwaysAsk: z.array(topic).max(5),
});
export const proposal = z
  .strictObject({
    schemaVersion: z.literal(1),
    sessionId: key,
    invocationId: key,
    project: label,
    agent: label,
    kind: z.enum(["choice", "approval", "clarification"]),
    title: label,
    context: text,
    reason: text,
    consequences: text,
    blocking: z.boolean(),
    advisoryTopic: topic.optional(),
    ttlSeconds: z.int().min(1).max(3600),
    options: z
      .array(z.strictObject({ id: key, label }))
      .min(2)
      .max(8)
      .optional(),
    recommendedOptionId: key.optional(),
    operation: z
      .strictObject({
        name: z.enum(["createFixture", "reviewOnly", "toolGate"]),
        action: gateAction.optional(),
        cwd: text,
        target: text,
        content: text,
        base: text,
      })
      .optional(),
  })
  .superRefine((p, c) => {
    const ids = new Set(p.options?.map((o) => o.id));
    if (
      (p.kind === "choice") !== !!p.options ||
      (p.kind === "approval") !== !!p.operation ||
      (p.operation && p.advisoryTopic) ||
      (p.operation?.name === "toolGate") !== !!p.operation?.action ||
      ids.size !== (p.options?.length ?? 0) ||
      (p.recommendedOptionId && !ids.has(p.recommendedOptionId))
    )
      c.addIssue({ code: "custom", message: "invalid proposal" });
  });
const rev = { expectedRevision: z.int().positive() };
export const response = z.discriminatedUnion("action", [
  z.strictObject({
    ...rev,
    action: z.literal("select"),
    optionId: key,
    instruction: text.optional(),
  }),
  z.strictObject({ ...rev, action: z.literal("answer"), instruction: text }),
  z.strictObject({
    ...rev,
    action: z.literal("request_changes"),
    instruction: text,
  }),
  z.strictObject({ ...rev, action: z.literal("approve") }),
  z.strictObject({ ...rev, action: z.literal("delegate") }),
  z.strictObject({ ...rev, action: z.literal("reject") }),
]);
export const binding = z.strictObject({
  ...rev,
  sessionId: key,
  invocationId: key,
});
export const result = binding.extend({
  execution: z.enum(["succeeded", "failed", "skipped", "unknown"]),
  summary: text,
});
export const snapshot = z.strictObject({
  id: z.uuid(),
  host: key,
  request: proposal,
  revision: z.int().positive(),
  createdAt: z.iso.datetime(),
  expiresAt: z.iso.datetime(),
  status: z.enum(["pending", "answered", "cancelled", "expired"]),
  response: response.optional(),
  automation: z.enum(["allow", "notify", "deny"]).optional(),
  delivery: z.enum(["waiting", "acknowledged", "undeliverable"]),
  execution: z.enum(["unknown", "succeeded", "failed", "skipped"]),
  summary: text.optional(),
});
export const device = z.strictObject({
  token: z.string().regex(/^[a-f0-9]{32,512}$/),
  environment: z.enum(["sandbox", "production"]),
});
export const pairing = z.strictObject({
  host: key,
  secret: z.string().regex(/^[a-f0-9]{64}$/),
});
export const confirm = z.strictObject({ host: key });
export type Decision = z.infer<typeof snapshot>;
export type Proposal = z.infer<typeof proposal>;
export function allowed(p: Proposal, r: z.infer<typeof response>) {
  switch (r.action) {
    case "delegate":
      return !!p.advisoryTopic && !p.operation && p.kind !== "approval";
    case "select":
      return !!p.options?.some((o) => o.id === r.optionId);
    case "answer":
      return p.kind === "clarification";
    case "approve":
      if (p.operation?.name === "toolGate") return !!p.operation.action;
      return (
        p.operation?.name === "createFixture" &&
        p.operation.base === "absent" &&
        p.operation.content === "Nodstack test\n" &&
        p.operation.target === "fixture.txt"
      );
    default:
      return true;
  }
}
