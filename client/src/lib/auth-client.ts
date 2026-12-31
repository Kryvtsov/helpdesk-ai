import { createAuthClient } from 'better-auth/react'
import { inferAdditionalFields } from 'better-auth/client/plugins'

// No baseURL: requests go to same-origin /api/auth, which Vite proxies to the server.
export const authClient = createAuthClient({
  plugins: [
    inferAdditionalFields({
      user: {
        role: { type: ['admin', 'agent'], input: false },
      },
    }),
  ],
})

export const { useSession, signIn } = authClient

export async function signOut() {
  const result = await authClient.signOut()
  if (!result.error) {
    // Better Auth keeps the old session until its next get-session request succeeds.
    // Clear it now, or LoginPage would redirect back to the signed-in home page.
    const { session } = authClient.$store.atoms
    session.set({ ...session.get(), data: null, error: null, isPending: false })
  }
  return result
}
