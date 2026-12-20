import type { Request, RequestHandler, Response } from "express";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { nameProblem } from "../security/names";
import type { Tx } from "../tenant/tenant";

export const uuidSchema = z.string().uuid();

/** Verified identity and workspace of this request (set by authenticate; never from the client). */
export function ctxOf(req: Request) {
  return { userId: req.auth!.userId, accountId: req.tenant!.accountId };
}

/** Async handler wrapper: rejected promises reach the error middleware instead of hanging the request. */
export function h(fn: (req: Request, res: Response) => Promise<unknown>): RequestHandler {
  return (req, res, next) => { fn(req, res).catch(next); };
}

export function badRequest(res: Response, error: z.ZodError) {
  return res.status(400).json({ message: nameProblem(error) ?? "Please check the details and try again", fields: error.issues.map((i) => i.path.join(".")) });
}

export const notFound = (res: Response) => res.status(404).json({ message: "Not found" });

/** Append to the audit trail (verified user + workspace come from the signed context inside the database). */
export async function audit(tx: Tx, action: string, entity: string, id: string, meta: Record<string, unknown> = {}) {
  await tx.execute(sql`select app.write_audit(${action}::text, ${entity}::text, ${id}::uuid, ${JSON.stringify(meta)}::jsonb)`);
}

/** Map database permission errors (42501) to 403 and everything else to the generic handler. */
export function dbErrorHandler(err: unknown, _req: Request, res: Response, next: (e?: unknown) => void) {
  if (res.headersSent) return next(err);
  if ((err as { name?: string })?.name === "MulterError") {
    return res.status((err as { code?: string }).code === "LIMIT_FILE_SIZE" ? 413 : 400).json({ message: "The upload was rejected" });
  }
  if ((err as { name?: string })?.name === "SecretUnreadableError") return res.status(409).json({ message: "The stored secret can no longer be read. Send the full set again with replace: true.", code: "secret_unreadable" });
  const code = (err as { code?: string })?.code;
  if (code === "42501") return res.status(403).json({ message: "Forbidden" });
  if (code === "23505") return res.status(409).json({ message: "Conflict" });
  if (code === "23514" || code === "23503" || code === "22001" || code === "22023" || code === "23502") return res.status(400).json({ message: "Please check the details and try again" });
  console.error("v2 route error:", err instanceof Error ? err.message.split("params:")[0].slice(0, 300) : "unknown");
  res.status(500).json({ message: "Something went wrong" });
}
