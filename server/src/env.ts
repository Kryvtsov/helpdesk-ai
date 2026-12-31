// Validated settings, checked once at startup so a misconfigured server never starts.
export const isProduction = process.env.NODE_ENV === "production";

const secret = process.env.BETTER_AUTH_SECRET;
if (!secret || secret.length < 32) {
  // Without this, Better Auth falls back to a publicly known secret outside production.
  throw new Error("BETTER_AUTH_SECRET must be at least 32 characters. Generate one with: openssl rand -base64 32");
}

const clientOrigin = process.env.CLIENT_ORIGIN;
if (isProduction && !clientOrigin) {
  throw new Error("CLIENT_ORIGIN must be set in production.");
}

// Better Auth only marks session cookies as Secure when this URL is https.
if (isProduction && !process.env.BETTER_AUTH_URL?.startsWith("https://")) {
  throw new Error("BETTER_AUTH_URL must be the public https:// URL in production.");
}

export const BETTER_AUTH_SECRET = secret;
export const CLIENT_ORIGIN = clientOrigin || "http://localhost:5173";
