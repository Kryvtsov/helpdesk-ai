import cors from "cors";
import express from "express";
import { toNodeHandler } from "better-auth/node";
import { auth, CLIENT_IP_HEADER } from "./auth.ts";
import { prisma } from "./db.ts";
import { CLIENT_ORIGIN } from "./env.ts";
import { errorHandler } from "./middleware/errorHandler.ts";

const app = express();
const port = process.env.PORT ?? 3001;

app.use(
  cors({
    origin: CLIENT_ORIGIN,
    credentials: true,
  }),
);

// Better Auth rate limits by this header. Always overwrite it so clients can't pick their own IP.
// Behind a reverse proxy, set Express's "trust proxy" to match it; otherwise all users share one limit.
app.use("/api/auth", (req, _res, next) => {
  req.headers[CLIENT_IP_HEADER] = req.ip ?? "";
  next();
});

app.all("/api/auth/{*any}", toNodeHandler(auth));

app.use(express.json());

app.get("/api/health", async (_req, res) => {
  await prisma.$queryRaw`SELECT 1`;
  res.json({ status: "ok", database: "connected" });
});

app.use(errorHandler);

app.listen(port, () => {
  console.log(`Server listening on http://localhost:${port}`);
});
