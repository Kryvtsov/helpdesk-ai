import { Navigate, Outlet } from 'react-router'
import { useSession } from '../lib/auth-client.ts'

// Layout route for admin-only pages: redirects everyone else to the home page.
// Must be nested inside ProtectedLayout, which handles loading and signed-out states.
// This is UX only; the server must enforce the role on admin data.
export default function AdminRoute() {
  const { data: session } = useSession()

  if (session?.user.role !== 'admin') {
    return <Navigate to="/" replace />
  }

  return <Outlet />
}
