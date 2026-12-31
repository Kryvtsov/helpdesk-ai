import type { NextFunction, Request, Response } from "express";

// Logs the error and returns a generic message, so responses never include stack traces.
// Must be registered after all routes.
export function errorHandler(err: unknown, _req: Request, res: Response, next: NextFunction) {
  if (res.headersSent) {
    next(err);
    return;
  }

  const status = (err as { status?: unknown } | null)?.status;
  if (typeof status === "number" && status >= 400 && status < 500) {
    res.status(status).json({ error: "Bad request" });
    return;
  }

  console.error(err);
  res.status(500).json({ error: "Internal server error" });
}
