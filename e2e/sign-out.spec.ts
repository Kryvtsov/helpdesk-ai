import type { Page } from "@playwright/test";
import type { TestUser } from "./support/db.ts";
import { expect, test } from "./support/fixtures.ts";
import { expectHomePage, expectSignedOut, getSessionCookie, holdRequests, signInViaApi } from "./support/sessions.ts";

const SESSION_URL = "**/api/auth/get-session";
const SIGN_OUT_URL = "**/api/auth/sign-out";

const signOutButton = (page: Page) => page.getByRole("button", { name: "Sign out" });

let user: TestUser;

// Signing out deletes the session, so every test uses its own user.
test.beforeEach(async ({ page, context, db }) => {
  user = await db.createUser({ role: "admin" });
  await signInViaApi(context.request, user);
  await page.goto("/");
  await expectHomePage(page, user);
});

test("signs out, and the old cookie no longer works", async ({ page, context, db }) => {
  const oldCookie = await getSessionCookie(context);
  await signOutButton(page).click();
  await expectSignedOut(page);
  expect(await db.countSessions(user.id)).toBe(0);
  await expect(getSessionCookie(context)).rejects.toThrow("no session cookie");

  await context.addCookies([oldCookie]);
  await page.goto("/");
  await expectSignedOut(page);
});

test("the back button doesn't show protected pages after signing out", async ({ page }) => {
  await page.getByRole("link", { name: "Users" }).click();
  await expect(page.getByRole("heading", { name: "Users" })).toBeVisible();
  await signOutButton(page).click();
  await expectSignedOut(page);

  await page.goBack();
  await expectSignedOut(page);
});

test("signs out other tabs of the same browser", async ({ page, context }) => {
  const otherTab = await context.newPage();
  await otherTab.goto("/users");
  await expect(otherTab.getByRole("heading", { name: "Users" })).toBeVisible();

  await signOutButton(page).click();
  await expectSignedOut(page);
  await expectSignedOut(otherTab);
});

test("doesn't sign out the same user on another device", async ({ page, browser }) => {
  const otherDevice = await browser.newContext();
  await signInViaApi(otherDevice.request, user);

  await signOutButton(page).click();
  await expectSignedOut(page);

  const otherPage = await otherDevice.newPage();
  await otherPage.goto("/");
  await expectHomePage(otherPage, user);
  await otherDevice.close();
});

test("another user can sign in after signing out", async ({ page, db }) => {
  const agent = await db.createUser({ role: "agent" });
  await signOutButton(page).click();
  await expectSignedOut(page);

  await page.getByLabel("Email").fill(agent.email);
  await page.getByLabel("Password").fill(agent.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expectHomePage(page, agent);
  await expect(page.getByRole("link", { name: "Users" })).toHaveCount(0);
});

test("shows the login page after signing out, even if the session refresh fails", async ({ page, db }) => {
  await page.route(SESSION_URL, (route) => route.abort("connectionrefused"));
  const refreshFailed = page.waitForEvent("requestfailed", (request) => request.url().endsWith("/get-session"));
  await signOutButton(page).click();
  await refreshFailed;

  expect(await db.countSessions(user.id)).toBe(0);
  await expectSignedOut(page);
});

test("disables the button while signing out", async ({ page }) => {
  const held = await holdRequests(page, SIGN_OUT_URL);

  await signOutButton(page).click();
  await expect(page.getByRole("button", { name: "Signing out…" })).toBeDisabled();
  held.release();
  await expectSignedOut(page);
});

for (const failure of ["server error", "network failure"] as const) {
  test(`stays signed in after a ${failure}, and can retry`, async ({ page }) => {
    await page.route(SIGN_OUT_URL, (route) =>
      failure === "server error" ? route.fulfill({ status: 500 }) : route.abort("connectionrefused"),
    );
    await signOutButton(page).click();
    await expect(page.getByRole("alert")).toHaveText("Sign out failed. Please try again.");
    await expectHomePage(page, user);

    await page.unroute(SIGN_OUT_URL);
    await signOutButton(page).click();
    await expectSignedOut(page);
  });
}
