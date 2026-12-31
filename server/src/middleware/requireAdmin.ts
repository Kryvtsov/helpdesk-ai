import type { NextFunction, Request, Response } from "express";
import { Role } from "../generated/prisma/client.ts";

// Must run after requireAuth, which sets req.session.
export function requireAdmin(req: Request, res: Response, next: NextFunction) {
  if (req.session?.user.role !== Role.admin) {
    res.status(403).json({ error: "Forbidden" });
    return;
  }
  next();
}
