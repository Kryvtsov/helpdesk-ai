// Gets the test database ready: applies migrations, empties every table, and creates the admin user.
// Run by playwright.config.ts before the test server starts.
import { $ } from "bun";
import { prisma } from "../db.ts";

const url = process.env.DATABASE_URL;
const database = url ? new URL(url).pathname.slice(1) : "";

// This script deletes all data, so refuse to touch anything but a test database.
if (!database.endsWith("_test")) {
  console.error(`Refusing to wipe "${database}": the database name must end in "_test".`);
  process.exit(1);
}

await $`bunx prisma migrate deploy`; // also creates the database if it doesn't exist

const tables = await prisma.$queryRaw<{ name: string }[]>`
  SELECT quote_ident(tablename) AS name FROM pg_tables
  WHERE schemaname = current_schema() AND tablename <> '_prisma_migrations'
`;
if (tables.length > 0) {
  await prisma.$executeRawUnsafe(
    `TRUNCATE TABLE ${tables.map((table) => table.name).join(", ")} RESTART IDENTITY CASCADE`,
  );
}

await import("./seed-admin.ts");
await prisma.$disconnect();
