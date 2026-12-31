import { hashPassword } from "better-auth/crypto";
import { Role } from "../generated/prisma/client.ts";
import { prisma } from "../db.ts";

const email = process.env.ADMIN_EMAIL?.trim().toLowerCase(); // sign-in looks up lowercase emails
const password = process.env.ADMIN_PASSWORD;
const name = process.env.ADMIN_NAME ?? "Admin";

if (!email || !password) {
  console.error("ADMIN_EMAIL and ADMIN_PASSWORD env vars are required.");
  process.exit(1);
}

if (password.length < 12 || password.length > 128) {
  console.error("ADMIN_PASSWORD must be 12-128 characters.");
  process.exit(1);
}

const existing = await prisma.user.findUnique({ where: { email } });
if (existing) {
  console.error(`A user with email ${email} already exists.`);
  process.exit(1);
}

const user = await prisma.user.create({
  data: { id: crypto.randomUUID(), email, name, emailVerified: true, role: Role.admin },
});

await prisma.account.create({
  data: {
    id: crypto.randomUUID(),
    userId: user.id,
    accountId: user.id,
    providerId: "credential",
    password: await hashPassword(password),
  },
});

console.log(`Created admin user ${email}`);
