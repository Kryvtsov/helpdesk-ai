import type { Page } from "@playwright/test";
import { admin } from "./support/env.ts";
import { expect, test } from "./support/fixtures.ts";
import { expectHomePage, expectSignedOut, holdRequests, signInViaApi } from "./support/sessions.ts";

const SIGN_IN_URL = "**/api/auth/sign-in/email";
const INVALID_CREDENTIALS = "Invalid email or password";
const INVALID_EMAIL = "Enter a valid email address.";
const MISSING_PASSWORD = "Enter your password.";

const emailField = (page: Page) => page.getByLabel("Email");
const passwordField = (page: Page) => page.getByLabel("Password");
const submitButton = (page: Page) => page.getByRole("button", { name: "Sign in" });

async function submitLogin(page: Page, email: string, password: string) {
  await emailField(page).fill(email);
  await passwordField(page).fill(password);
  await submitButton(page).click();
}

function countSignInRequests(page: Page) {
  const counter = { count: 0 };
  page.on("request", (request) => {
    if (request.url().endsWith("/api/auth/sign-in/email")) counter.count++;
  });
  return counter;
}

test.beforeEach(async ({ page }) => {
  await page.goto("/login");
});

test.describe("signing in", () => {
  test("shows an empty form with a masked password", async ({ page }) => {
    await expect(page.getByRole("heading", { name: "Sign in to Helpdesk" })).toBeVisible();
    await expect(emailField(page)).toHaveValue("");
    await expect(passwordField(page)).toHaveValue("");
    await expect(passwordField(page)).toHaveAttribute("type", "password");
    await expect(submitButton(page)).toBeEnabled();
    await expect(page.getByRole("alert")).toHaveCount(0);
  });

  test("signs in the seeded admin and opens the home page", async ({ page }) => {
    await submitLogin(page, admin.email, admin.password);
    await expectHomePage(page, admin);
  });

  test("signs in an agent with the Enter key", async ({ page, db }) => {
    const agent = await db.createUser({ role: "agent" });
    await emailField(page).fill(agent.email);
    await passwordField(page).fill(agent.password);
    await passwordField(page).press("Enter");
    await expectHomePage(page, agent);
  });

  test("disables the button while signing in, so the form is sent only once", async ({ page, db }) => {
    const user = await db.createUser();
    const requests = countSignInRequests(page);
    const held = await holdRequests(page, SIGN_IN_URL);

    await submitLogin(page, user.email, user.password);
    await expect(page.getByRole("button", { name: "Signing in…" })).toBeDisabled();
    await passwordField(page).press("Enter");

    held.release();
    await expectHomePage(page, user);
    expect(requests.count).toBe(1);
  });

  test("redirects a signed-in user from /login to the home page", async ({ page, db }) => {
    const user = await db.createUser();
    await signInViaApi(page.context().request, user);
    await page.goto("/login");
    await expectHomePage(page, user);
  });
});

test.describe("validation", () => {
  test("requires both fields, and clears each error once it is fixed", async ({ page }) => {
    const requests = countSignInRequests(page);
    await submitButton(page).click();

    await expect(emailField(page)).toHaveAccessibleDescription(INVALID_EMAIL);
    await expect(passwordField(page)).toHaveAccessibleDescription(MISSING_PASSWORD);
    await expect(emailField(page)).toBeFocused();

    await emailField(page).fill("someone@test.local");
    await expect(page.getByText(INVALID_EMAIL)).toBeHidden();
    await expect(page.getByText(MISSING_PASSWORD)).toBeVisible();

    await passwordField(page).fill("x");
    await expect(page.getByRole("alert")).toHaveCount(0);
    expect(requests.count).toBe(0);
  });

  test("rejects malformed emails without contacting the server", async ({ page }) => {
    const requests = countSignInRequests(page);
    await passwordField(page).fill("some-password");

    for (const email of ["plainaddress", "user@", "@test.local", "user@localhost", "us er@test.local", "' OR 1=1 --"]) {
      await test.step(email, async () => {
        await emailField(page).fill(email);
        await submitButton(page).click();
        await expect(emailField(page)).toHaveAccessibleDescription(INVALID_EMAIL);

        await emailField(page).fill("someone@test.local");
        await expect(page.getByText(INVALID_EMAIL)).toBeHidden();
      });
    }
    expect(requests.count).toBe(0);
  });
});

test.describe("failed sign-in", () => {
  test("shows the same error for a wrong password and an unknown email", async ({ page, db }) => {
    const user = await db.createUser();

    await submitLogin(page, user.email, "wrong-password");
    await expect(page.getByRole("alert")).toHaveText(INVALID_CREDENTIALS);

    await page.reload();
    await submitLogin(page, `unknown-${user.email}`, user.password);
    await expect(page.getByRole("alert")).toHaveText(INVALID_CREDENTIALS);

    await page.goto("/");
    await expectSignedOut(page);
  });

  test("keeps the email after a failure, so the user can retry", async ({ page, db }) => {
    const user = await db.createUser();
    await submitLogin(page, user.email, "wrong-password");
    await expect(page.getByRole("alert")).toHaveText(INVALID_CREDENTIALS);
    await expect(emailField(page)).toHaveValue(user.email);

    await passwordField(page).fill(user.password);
    await submitButton(page).click();
    await expectHomePage(page, user);
  });

  test("shows a fallback message for a server error without details", async ({ page }) => {
    await page.route(SIGN_IN_URL, (route) => route.fulfill({ status: 500 }));
    await submitLogin(page, "someone@test.local", "some-password");
    await expect(page.getByRole("alert")).toHaveText("Sign in failed. Please try again.");
    await expect(submitButton(page)).toBeEnabled();
  });

  test("shows the rate limit message", async ({ page }) => {
    // Rate limiting is only on in production, so this is Better Auth's response, mocked.
    const message = "Too many requests. Please try again later.";
    await page.route(SIGN_IN_URL, (route) => route.fulfill({ status: 429, json: { message } }));
    await submitLogin(page, "someone@test.local", "some-password");
    await expect(page.getByRole("alert")).toHaveText(message);
  });

  test("reports a network failure and works once the connection is back", async ({ page, db }) => {
    const user = await db.createUser();
    await page.route(SIGN_IN_URL, (route) => route.abort("connectionrefused"));
    await submitLogin(page, user.email, user.password);
    await expect(page.getByRole("alert")).toHaveText("Could not reach the server. Please try again.");

    await page.unroute(SIGN_IN_URL);
    await submitButton(page).click();
    await expectHomePage(page, user);
  });
});

test.describe("input edge cases", () => {
  test("ignores letter case and surrounding spaces in the email", async ({ page, db }) => {
    const user = await db.createUser();
    await submitLogin(page, `  ${user.email.toUpperCase()}  `, user.password);
    await expectHomePage(page, user);
  });

  test("compares passwords exactly, including case and spaces", async ({ page, db }) => {
    const user = await db.createUser({ password: "  Pässwörd 🔐 ключ  " });

    for (const password of [user.password.toLowerCase(), user.password.trim()]) {
      await submitLogin(page, user.email, password);
      await expect(page.getByRole("alert")).toHaveText(INVALID_CREDENTIALS);
      await page.reload();
    }

    await submitLogin(page, user.email, user.password);
    await expectHomePage(page, user);
  });

  test("handles overlong input", async ({ page, db }) => {
    const user = await db.createUser();
    await submitLogin(page, user.email, "x".repeat(129)); // the limit is 128
    await expect(page.getByRole("alert")).toHaveText("Password too long");

    await page.reload();
    await submitLogin(page, `${"x".repeat(5000)}@test.local`, user.password);
    await expect(page.getByRole("alert")).toHaveText(INVALID_CREDENTIALS);
  });

  test("treats SQL in the fields as plain text", async ({ page, db }) => {
    const user = await db.createUser();
    await submitLogin(page, user.email, "' OR '1'='1' --");
    await expect(page.getByRole("alert")).toHaveText(INVALID_CREDENTIALS);

    await page.reload();
    await submitLogin(page, `'--${user.email}`, user.password); // quotes are valid in an email
    await expect(page.getByRole("alert")).toHaveText(INVALID_CREDENTIALS);
  });

  test("shows HTML in a user's name as plain text", async ({ page, db }) => {
    const user = await db.createUser({ name: `<img src="x" onerror="alert(1)">` });
    let dialogs = 0;
    page.on("dialog", async (dialog) => {
      dialogs++;
      await dialog.dismiss();
    });

    await submitLogin(page, user.email, user.password);
    await expectHomePage(page, user);
    await expect(page.getByRole("banner").getByText(user.name, { exact: true })).toBeVisible();
    expect(dialogs).toBe(0);
  });
});
