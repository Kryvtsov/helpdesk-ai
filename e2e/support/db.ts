import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";
import type * as Pg from "../../server/node_modules/@types/pg/index.js";
import type * as BetterAuthCrypto from "../../server/node_modules/better-auth/dist/crypto/index.mjs";
import { databaseUrl, serverDir } from "./env.ts";

// pg and better-auth are dependencies of the server package, so resolve them from there.
const serverRequire = createRequire(path.join(serverDir, "package.json"));
const pg = serverRequire("pg") as typeof Pg;
const { hashPassword } = (await import(
  pathToFileURL(serverRequire.resolve("better-auth/crypto")).href
)) as typeof BetterAuthCrypto;

export type Role = "admin" | "agent";

export type TestUser = {
  id: string;
  name: string;
  email: string;
  password: string;
  role: Role;
};

// Prisma stores UTC in columns without a time zone, so compute times in SQL rather than passing Dates.
const NOW = `(now() AT TIME ZONE 'utc')`;

// Direct access to the test database, for creating users and changing what the UI can't.
export class TestDb {
  private readonly pool = new pg.Pool({ connectionString: databaseUrl, max: 2 });

  // Creates a user the same way as server/src/scripts/seed-admin.ts.
  // With `credential: false`, the user has no password account and can't sign in.
  async createUser(
    overrides: Partial<Omit<TestUser, "id">> = {},
    { credential = true } = {},
  ): Promise<TestUser> {
    const id = randomUUID();
    const user: TestUser = {
      id,
      name: `Test User ${id.slice(0, 8)}`,
      email: `user-${id}@test.local`,
      password: `Password-${id}`,
      role: "agent",
      ...overrides,
    };

    await this.pool.query(
      `INSERT INTO "user" (id, name, email, "emailVerified", role, "createdAt", "updatedAt")
       VALUES ($1, $2, $3, true, $4::"Role", ${NOW}, ${NOW})`,
      [user.id, user.name, user.email, user.role],
    );
    if (credential) {
      await this.pool.query(
        `INSERT INTO account (id, "userId", "accountId", "providerId", password, "createdAt", "updatedAt")
         VALUES ($1, $2, $2, 'credential', $3, ${NOW}, ${NOW})`,
        [randomUUID(), user.id, await hashPassword(user.password)],
      );
    }
    return user;
  }

  async findUser(email: string): Promise<{ id: string; name: string; role: Role } | undefined> {
    const { rows } = await this.pool.query(`SELECT id, name, role FROM "user" WHERE email = $1`, [email]);
    return rows[0];
  }

  async setRole(userId: string, role: Role) {
    await this.pool.query(`UPDATE "user" SET role = $2::"Role" WHERE id = $1`, [userId, role]);
  }

  // Also deletes the user's sessions and accounts (ON DELETE CASCADE).
  async deleteUser(userId: string) {
    await this.pool.query(`DELETE FROM "user" WHERE id = $1`, [userId]);
  }

  async passwordHash(userId: string): Promise<string> {
    const { rows } = await this.pool.query(`SELECT password FROM account WHERE "userId" = $1`, [userId]);
    return rows[0].password;
  }

  async countSessions(userId: string): Promise<number> {
    const { rows } = await this.pool.query(`SELECT count(*)::int AS count FROM session WHERE "userId" = $1`, [userId]);
    return rows[0].count;
  }

  async deleteSessions(userId: string) {
    await this.pool.query(`DELETE FROM session WHERE "userId" = $1`, [userId]);
  }

  // Makes the user's sessions expire this many hours from now; negative for already expired.
  async setSessionExpiry(userId: string, hours: number) {
    await this.pool.query(
      `UPDATE session SET "expiresAt" = ${NOW} + make_interval(hours => $2) WHERE "userId" = $1`,
      [userId, hours],
    );
  }

  async hoursUntilSessionExpiry(userId: string): Promise<number> {
    const { rows } = await this.pool.query(
      `SELECT (extract(epoch FROM "expiresAt" - ${NOW}) / 3600)::float AS hours FROM session WHERE "userId" = $1`,
      [userId],
    );
    return rows[0].hours;
  }

  async close() {
    await this.pool.end();
  }
}
