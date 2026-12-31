import { useState } from 'react'
import { Link, NavLink, useNavigate } from 'react-router'
import { signOut } from '../lib/auth-client.ts'

type NavBarProps = {
  user: { name: string; email: string; role?: string | null }
}

export default function NavBar({ user }: NavBarProps) {
  const navigate = useNavigate()
  const [signingOut, setSigningOut] = useState(false)
  const [signOutError, setSignOutError] = useState(false)

  async function handleSignOut() {
    setSigningOut(true)
    setSignOutError(false)
    try {
      const { error } = await signOut()
      if (!error) {
        navigate('/login', { replace: true })
        return
      }
    } catch {
      // Network failure: handled below, like a server error.
    }
    // The session is still active, so stay here and let the user retry.
    setSignOutError(true)
    setSigningOut(false)
  }

  return (
    <header className="border-b bg-white">
      <nav className="flex h-14 items-center justify-between px-6">
        <div className="flex items-center gap-6">
          <Link to="/" className="font-bold text-foreground">
            Helpdesk
          </Link>
          {user.role === 'admin' && (
            <NavLink
              to="/users"
              className="text-sm font-medium text-muted-foreground hover:text-foreground aria-[current=page]:text-foreground"
            >
              Users
            </NavLink>
          )}
        </div>
        <div className="flex items-center gap-4">
          {signOutError && (
            <span role="alert" className="text-sm text-destructive">
              Sign out failed. Please try again.
            </span>
          )}
          <span className="text-sm text-muted-foreground" title={user.email}>
            {user.name}
          </span>
          <button
            type="button"
            onClick={handleSignOut}
            disabled={signingOut}
            className="rounded-md border px-3 py-1.5 text-sm font-medium text-foreground hover:bg-muted disabled:opacity-50"
          >
            {signingOut ? 'Signing out…' : 'Sign out'}
          </button>
        </div>
      </nav>
    </header>
  )
}
