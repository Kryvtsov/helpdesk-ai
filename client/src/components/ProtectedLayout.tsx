import { Navigate, Outlet, useLocation } from 'react-router'
import { useSession } from '../lib/auth-client.ts'
import NavBar from './NavBar.tsx'

// Layout route for authenticated pages: redirects to /login without a session,
// otherwise renders the nav bar above the matched child route.
export default function ProtectedLayout() {
  const { data: session, isPending } = useSession()
  const location = useLocation()

  if (isPending) {
    return (
      <div className="flex min-h-svh items-center justify-center text-sm text-gray-500">
        Loading…
      </div>
    )
  }

  if (!session) {
    return <Navigate to="/login" replace state={{ from: location }} />
  }

  return (
    <div className="min-h-svh bg-gray-50">
      <NavBar user={session.user} />
      <main className="mx-auto max-w-6xl px-4 py-8">
        <Outlet />
      </main>
    </div>
  )
}
