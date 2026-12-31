import { betterAuth } from "better-auth";
import { prismaAdapter } from "@better-auth/prisma-adapter";
import { Role } from "./generated/prisma/client.ts";
import { prisma } from "./db.ts";
import { BETTER_AUTH_SECRET, CLIENT_ORIGIN, isProduction } from "./env.ts";

export const CLIENT_IP_HEADER = "x-client-ip";

export const auth = betterAuth({
  secret: BETTER_AUTH_SECRET,
  database: prismaAdapter(prisma, { provider: "postgresql" }),
  emailAndPassword: {
    enabled: true,
    disableSignUp: true,
  },
  user: {
    additionalFields: {
      role: {
        type: [Role.admin, Role.agent],
        required: true,
        defaultValue: Role.agent,
        input: false,
      },
    },
  },
  // Off in development and tests, where repeated sign-ins are normal.
  rateLimit: { enabled: isProduction },
  // Set by index.ts from the connection, so clients can't spoof it.
  advanced: { ipAddress: { ipAddressHeaders: [CLIENT_IP_HEADER] } },
  trustedOrigins: [CLIENT_ORIGIN],
});
