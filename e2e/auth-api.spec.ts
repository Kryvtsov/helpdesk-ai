import { randomUUID } from "node:crypto";
import type { APIResponse } from "@playwright/test";
import { clientOrigin, serverUrl } from "./support/env.ts";
import { expect, test } from "./support/fixtures.ts";
import { signInViaApi } from "./support/sessions.ts";

const UNTRUSTED_ORIGIN = "https://evil.example";

// Browsers always send Origin with these requests; Playwright's API client doesn't.
const headers = { origin: clientOrigin };

async function expectError(response: APIResponse, status: number, code: string) {
  expect(response.status()).toBe(status);
  expect(await response.json()).toMatchObject({ code });
  expect(response.headers()["set-cookie"]).toBeUndefined();
}

test.describe("get-session", () => {
  test("returns null without a session", async ({ request }) => {
    const response = await request.get("/api/auth/get-session");
    expect(response.status()).toBe(200);
    expect(await response.json()).toBeNull();
  });

  test("returns the user and role", async ({ request, db }) => {
    const user = await db.createUser({ role: "agent" });
    await signInViaApi(request, user);

    const response = await request.get("/api/auth/get-session");
    expect(response.headers()["cache-control"]).toContain("no-store");
    expect(await response.json()).toMatchObject({
      user: { id: user.id, email: user.email, name: user.name, role: "agent" },
      session: { userId: user.id },
    });
  });
});

test.describe("sign-up", () => {
  for (const extra of [{}, { role: "admin" }]) {
    test(`is disabled ${"role" in extra ? "when asking for the admin role" : "for the public"}`, async ({ request, db }) => {
      const email = `signup-${randomUUID()}@test.local`;
      const response = await request.post("/api/auth/sign-up/email", {
        headers,
        data: { email, password: "a-valid-password", name: "New User", ...extra },
      });
      await expectError(response, 400, "EMAIL_PASSWORD_SIGN_UP_DISABLED");
      expect(await db.findUser(email)).toBeUndefined();
    });
  }
});

test("users can't change their own role", async ({ request, db }) => {
  const agent = await db.createUser({ role: "agent" });
  await signInViaApi(request, agent);

  for (const data of [{ role: "admin" }, { name: "Renamed", role: "admin" }]) {
    const response = await request.post("/api/auth/update-user", { headers, data });
    await expectError(response, 400, "FIELD_NOT_ALLOWED");
  }
  expect(await db.findUser(agent.email)).toMatchObject({ name: agent.name, role: "agent" });
});

test("account endpoints require a session", async ({ request }) => {
  const responses = [
    await request.post("/api/auth/update-user", { headers, data: { name: "Someone" } }),
    await request.post("/api/auth/change-password", {
      headers,
      data: { currentPassword: "some-password", newPassword: "another-password" },
    }),
    await request.post("/api/auth/revoke-sessions", { headers }),
    await request.get("/api/auth/list-sessions"),
  ];
  for (const response of responses) {
    expect.soft(response.status(), response.url()).toBe(401);
  }
});

test.describe("untrusted origins", () => {
  test("can't sign in", async ({ request, db }) => {
    const user = await db.createUser();
    const response = await request.post("/api/auth/sign-in/email", {
      headers: { origin: UNTRUSTED_ORIGIN },
      data: { email: user.email, password: user.password },
    });
    await expectError(response, 403, "INVALID_ORIGIN");
    expect(await db.countSessions(user.id)).toBe(0);
  });

  test("can't use a signed-in user's cookie, and neither can requests without an origin", async ({ request, db }) => {
    const user = await db.createUser();
    await signInViaApi(request, user);

    const untrusted = await request.post("/api/auth/sign-out", { headers: { origin: UNTRUSTED_ORIGIN } });
    await expectError(untrusted, 403, "INVALID_ORIGIN");
    const missing = await request.post("/api/auth/sign-out");
    await expectError(missing, 403, "MISSING_OR_NULL_ORIGIN");
    expect(await db.countSessions(user.id)).toBe(1);
  });

  test("can't be the redirect target after sign-in", async ({ request, db }) => {
    const user = await db.createUser();
    const response = await request.post("/api/auth/sign-in/email", {
      headers,
      data: { email: user.email, password: user.password, callbackURL: `${UNTRUSTED_ORIGIN}/phish` },
    });
    await expectError(response, 403, "INVALID_CALLBACK_URL");
  });

  test("aren't allowed by CORS", async ({ request }) => {
    // Sent straight to the server, because the Vite proxy may add its own CORS headers.
    const response = await request.get(`${serverUrl}/api/auth/get-session`, { headers: { origin: UNTRUSTED_ORIGIN } });
    expect(response.headers()["access-control-allow-origin"]).toBe(clientOrigin);
  });
});

test.describe("responses don't reveal", () => {
  test("whether an account exists", async ({ request, db }) => {
    const user = await db.createUser();
    const withoutPassword = await db.createUser({}, { credential: false });

    for (const email of [user.email, withoutPassword.email, `unknown-${user.email}`]) {
      const response = await request.post("/api/auth/sign-in/email", {
        headers,
        data: { email, password: "wrong-password" },
      });
      expect(response.status()).toBe(401);
      expect(await response.json()).toEqual({
        code: "INVALID_EMAIL_OR_PASSWORD",
        message: "Invalid email or password",
      });
    }
  });

  test("password hashes", async ({ request, db }) => {
    const user = await db.createUser();
    const hash = await db.passwordHash(user.id);

    const signIn = await request.post("/api/auth/sign-in/email", {
      headers,
      data: { email: user.email, password: user.password },
    });
    const session = await request.get("/api/auth/get-session");
    for (const response of [signIn, session]) {
      const body = await response.text();
      expect(body).toContain(user.email);
      expect(body).not.toContain(hash);
      expect(body).not.toMatch(/"password"/i);
    }
  });

  test("stack traces or file paths for malformed requests", async ({ request }) => {
    const json = { ...headers, "content-type": "application/json" };
    const responses = [
      await request.post("/api/auth/sign-in/email", { headers: json, data: Buffer.from("{not json") }),
      await request.post("/api/auth/sign-in/email", { headers, data: { email: { $ne: null }, password: ["x"] } }),
      // Handled by Express and errorHandler.ts instead of Better Auth.
      await request.post("/api/health", { headers: json, data: Buffer.from("{not json") }),
    ];
    for (const response of responses) {
      expect.soft(response.status(), response.url()).toBe(400);
      expect.soft(await response.text(), response.url()).not.toMatch(/node_modules|\.(ts|js|mjs):\d+|\bat .+\(/);
    }
  });
});
