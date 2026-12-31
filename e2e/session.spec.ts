import { expect, test } from "./support/fixtures.ts";
import { expectHomePage, expectSignedOut, getSessionCookie, holdRequests, signInViaApi } from "./support/sessions.ts";

const SESSION_URL = "**/api/auth/get-session";
const DAY_HOURS = 24;

test("the session survives a reload and works in a new tab", async ({ page, context, db }) => {
  const user = await db.createUser();
  await signInViaApi(context.request, user);

  await page.goto("/");
  await expectHomePage(page, user);
  await page.reload();
  await expectHomePage(page, user);

  const newTab = await context.newPage();
  await newTab.goto("/");
  await expectHomePage(newTab, user);
});

test("the session cookie is HttpOnly, SameSite=Lax, and lasts 7 days", async ({ page, context, db }) => {
  await signInViaApi(context.request, await db.createUser());

  const cookie = await getSessionCookie(context);
  expect(cookie).toMatchObject({ httpOnly: true, sameSite: "Lax", path: "/" });
  const daysLeft = (cookie.expires - Date.now() / 1000) / 86400;
  expect(daysLeft).toBeGreaterThan(6.9);
  expect(daysLeft).toBeLessThanOrEqual(7.01);

  await page.goto("/");
  expect(await page.evaluate(() => document.cookie)).not.toContain(cookie.name);
});

test("clearing the cookie signs the user out", async ({ page, context, db }) => {
  const user = await db.createUser();
  await signInViaApi(context.request, user);
  await page.goto("/");
  await expectHomePage(page, user);

  await context.clearCookies();
  await page.reload();
  await expectSignedOut(page);
});

test("a cookie whose signature doesn't match its token is rejected", async ({ page, context, browser, db }) => {
  const [user, victim] = [await db.createUser(), await db.createUser({ role: "admin" })];
  await signInViaApi(context.request, user);
  const victimContext = await browser.newContext();
  await signInViaApi(victimContext.request, victim);

  const cookie = await getSessionCookie(context);
  const [, signature] = decodeURIComponent(cookie.value).split(".");
  const [victimToken] = decodeURIComponent((await getSessionCookie(victimContext)).value).split(".");
  await victimContext.close();

  for (const forged of [`${victimToken}.${signature}`, `${victimToken}`]) {
    await context.clearCookies();
    await context.addCookies([{ ...cookie, value: encodeURIComponent(forged) }]);
    await page.goto("/");
    await expectSignedOut(page);
  }
});

test("an expired session signs the user out and is deleted", async ({ page, context, db }) => {
  const user = await db.createUser();
  await signInViaApi(context.request, user);
  await db.setSessionExpiry(user.id, -1);

  await page.goto("/");
  await expectSignedOut(page);
  expect(await db.countSessions(user.id)).toBe(0);
});

test("a session deleted in the database stops working", async ({ page, context, db }) => {
  const user = await db.createUser();
  await signInViaApi(context.request, user);
  await page.goto("/");
  await expectHomePage(page, user);

  await db.deleteSessions(user.id);
  await page.reload();
  await expectSignedOut(page);
});

test("deleting a user ends their session", async ({ page, context, db }) => {
  const user = await db.createUser();
  await signInViaApi(context.request, user);
  await page.goto("/");
  await expectHomePage(page, user);

  await db.deleteUser(user.id);
  await page.reload();
  await expectSignedOut(page);
});

test("a session more than a day old is renewed for another 7 days when used", async ({ page, context, db }) => {
  const user = await db.createUser();
  await signInViaApi(context.request, user);
  await db.setSessionExpiry(user.id, 5 * DAY_HOURS);

  await page.goto("/");
  await expectHomePage(page, user);
  expect(await db.hoursUntilSessionExpiry(user.id)).toBeGreaterThan(6.9 * DAY_HOURS);
});

test("browser contexts have separate sessions", async ({ page, context, browser, db }) => {
  const [first, second] = [await db.createUser(), await db.createUser()];
  await signInViaApi(context.request, first);
  await page.goto("/");
  await expectHomePage(page, first);

  const otherContext = await browser.newContext();
  const otherPage = await otherContext.newPage();
  await otherPage.goto("/");
  await expectSignedOut(otherPage);

  await signInViaApi(otherContext.request, second);
  await otherPage.goto("/");
  await expectHomePage(otherPage, second);
  await page.reload();
  await expectHomePage(page, first);
  await otherContext.close();
});

test("shows only a loading state until the session is known", async ({ page, context, db }) => {
  await signInViaApi(context.request, await db.createUser({ role: "admin" }));
  const held = await holdRequests(page, SESSION_URL);

  await page.goto("/users");
  await expect(page.getByText("Loading…")).toBeVisible();
  await expect(page.getByRole("navigation")).toHaveCount(0);
  await expect(page.getByRole("heading")).toHaveCount(0);

  held.release();
  await expect(page.getByRole("heading", { name: "Users" })).toBeVisible();
  await expect(page).toHaveURL("/users");
});

test("hides protected pages while the session can't be checked", async ({ page, context, db }) => {
  const user = await db.createUser();
  await signInViaApi(context.request, user);

  await page.route(SESSION_URL, (route) => route.fulfill({ status: 500 }));
  await page.goto("/");
  await expectSignedOut(page);

  // The session itself is still valid.
  await page.unroute(SESSION_URL);
  await page.reload();
  await expectHomePage(page, user);
});
