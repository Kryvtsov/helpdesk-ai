import { test as base } from "@playwright/test";
import { TestDb } from "./db.ts";

export { expect } from "@playwright/test";

export const test = base.extend<object, { db: TestDb }>({
  db: [
    async ({}, use) => {
      const db = new TestDb();
      await use(db);
      await db.close();
    },
    { scope: "worker" },
  ],
});
