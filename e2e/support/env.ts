import { readFileSync } from "node:fs";
import path from "node:path";
import { parseEnv } from "node:util";

export const serverDir = path.join(import.meta.dirname, "../../server");

const env = parseEnv(readFileSync(path.join(serverDir, ".env.test"), "utf8"));

function required(name: string): string {
  const value = env[name];
  if (!value) throw new Error(`${name} must be set in server/.env.test.`);
  return value;
}

export const databaseUrl = required("DATABASE_URL");
if (!new URL(databaseUrl).pathname.endsWith("_test")) {
  throw new Error('Refusing to connect: the database name in server/.env.test must end in "_test".');
}

export const clientOrigin = new URL(required("CLIENT_ORIGIN")).origin;
export const serverUrl = `http://localhost:${required("PORT")}`;

export const admin = {
  email: required("ADMIN_EMAIL"),
  password: required("ADMIN_PASSWORD"),
  name: env.ADMIN_NAME ?? "Admin",
};
