import { admin } from "./support/env.ts";
import { expect, test } from "./support/fixtures.ts";
import { adminSession, agentSession, expectHomePage, expectSignedOut, signInViaApi } from "./support/sessions.ts";

test.describe("signed-out visitor", () => {
  for (const path of ["/", "/users"]) {
    test(`is redirected from ${path} to the login page`, async ({ page }) => {
      await page.goto(path);
      await expectSignedOut(page);
    });
  }

  test("sees nothing at an unknown address", async ({ page }) => {
    // There is no "not found" page, so wait for React Router's warning to know that the app has rendered.
    const noMatch = page.waitForEvent("console", (message) => message.text().includes("No routes matched"));
    await page.goto("/users/unknown");
    await noMatch;
    await expect(page.locator("body")).toHaveText("");
  });

  test("lands on the home page after signing in, even when they first opened /users", async ({ page }) => {
    // Intended for now: LoginPage doesn't use the original location yet.
    await page.goto("/users");
    await expectSignedOut(page);
    await page.getByLabel("Email").fill(admin.email);
    await page.getByLabel("Password").fill(admin.password);
    await page.getByRole("button", { name: "Sign in" }).click();
    await expectHomePage(page, admin);
  });
});

test.describe("agent", () => {
  test.use({ storageState: agentSession });

  test("doesn't see the Users link", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("link", { name: "Helpdesk" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Users" })).toHaveCount(0);
  });

  // Routes ignore letter case and a trailing slash, so the check must too.
  for (const path of ["/users", "/USERS/"]) {
    test(`is redirected from ${path} to the home page`, async ({ page }) => {
      await page.goto(path);
      await expect(page.getByRole("heading", { name: /^Welcome, / })).toBeVisible();
      await expect(page).toHaveURL("/");
      await expect(page.getByRole("heading", { name: "Users" })).toHaveCount(0);
    });
  }
});

test.describe("admin", () => {
  test.use({ storageState: adminSession });

  test("opens the Users page from the navigation bar, and directly", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("link", { name: "Users" }).click();
    await expect(page.getByRole("heading", { name: "Users" })).toBeVisible();
    await expect(page).toHaveURL("/users");

    await page.reload();
    await expect(page.getByRole("heading", { name: "Users" })).toBeVisible();
    await expect(page).toHaveURL("/users");
  });
});

test("an admin who becomes an agent loses access on the next page load", async ({ page, context, db }) => {
  const user = await db.createUser({ role: "admin" });
  await signInViaApi(context.request, user);
  await page.goto("/users");
  await expect(page.getByRole("heading", { name: "Users" })).toBeVisible();

  await db.setRole(user.id, "agent");
  await page.reload();
  await expectHomePage(page, user);
  await expect(page.getByRole("link", { name: "Users" })).toHaveCount(0);
});
