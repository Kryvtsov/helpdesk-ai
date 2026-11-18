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

export const { useSession, signIn, signOut } = authClient
