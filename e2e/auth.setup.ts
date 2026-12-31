import { admin } from "./support/env.ts";
import { test as setup } from "./support/fixtures.ts";
import { adminSession, agentSession, signInViaApi } from "./support/sessions.ts";

setup("save an admin session", async ({ request }) => {
  await signInViaApi(request, admin);
  await request.storageState({ path: adminSession });
});

setup("save an agent session", async ({ request, db }) => {
  await signInViaApi(request, await db.createUser({ role: "agent" }));
  await request.storageState({ path: agentSession });
});
