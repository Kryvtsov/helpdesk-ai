import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { signOut } from '../lib/auth-client.ts'

type NavBarProps = {
  user: { name: string; email: string }
}

export default function NavBar({ user }: NavBarProps) {
  const navigate = useNavigate()
  const [signingOut, setSigningOut] = useState(false)

  async function handleSignOut() {
    setSigningOut(true)
    await signOut()
    navigate('/login', { replace: true })
  }

  return (
    <header className="bg-linear-to-r from-blue-700 to-blue-600 shadow-sm">
      <nav className="flex h-14 items-center justify-between px-6">
        <Link to="/" className="font-bold text-white">
          Helpdesk
        </Link>
        <div className="flex items-center gap-4">
          <span className="text-sm text-blue-50" title={user.email}>
            {user.name}
          </span>
          <button
            type="button"
            onClick={handleSignOut}
            disabled={signingOut}
            className="rounded-md border border-white/40 px-3 py-1.5 text-sm font-medium text-white hover:bg-white/15 disabled:opacity-50"
          >
            {signingOut ? 'Signing out…' : 'Sign out'}
          </button>
        </div>
      </nav>
    </header>
  )
}
