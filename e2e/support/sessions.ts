import path from "node:path";
import { expect } from "@playwright/test";
import type { APIRequestContext, BrowserContext, Page } from "@playwright/test";
import { clientOrigin } from "./env.ts";

const authDir = path.join(import.meta.dirname, "../.auth");

// Saved by auth.setup.ts, for `test.use({ storageState: ... })`.
// Shared by many tests: never sign out or change these users. Use `signInViaApi` with a new user instead.
export const adminSession = path.join(authDir, "admin.json");
export const agentSession = path.join(authDir, "agent.json");

export const SESSION_COOKIE = "better-auth.session_token";

type Credentials = { email: string; password: string };

// Signs in without the form. With `context.request`, the browser context gets the session cookie.
export async function signInViaApi(request: APIRequestContext, { email, password }: Credentials) {
  const response = await request.post("/api/auth/sign-in/email", {
    headers: { origin: clientOrigin },
    data: { email, password },
  });
  expect(response.status(), "sign-in status").toBe(200);
}

export async function getSessionCookie(context: BrowserContext) {
  const cookie = (await context.cookies()).find(({ name }) => name === SESSION_COOKIE);
  if (!cookie) throw new Error("The browser context has no session cookie.");
  return cookie;
}

export async function expectSignedOut(page: Page) {
  await expect(page.getByRole("heading", { name: "Sign in to Helpdesk" })).toBeVisible();
  await expect(page).toHaveURL("/login");
  await expect(page.getByRole("navigation")).toHaveCount(0);
}

export async function expectHomePage(page: Page, user: { name: string }) {
  await expect(page.getByRole("heading", { name: `Welcome, ${user.name}`, exact: true })).toBeVisible();
  await expect(page).toHaveURL("/");
}

// Holds matching requests until `release` is called, to test loading and pending states.
export async function holdRequests(page: Page, url: string) {
  let release = () => {};
  const released = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(url, async (route) => {
    await released;
    await route.continue();
  });
  return { release };
}
