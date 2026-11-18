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
    <header className="border-b border-gray-200 bg-white">
      <nav className="mx-auto flex h-14 max-w-6xl items-center justify-between px-4">
        <Link to="/" className="font-semibold text-gray-900">
          Helpdesk AI
        </Link>
        <div className="flex items-center gap-4">
          <span className="text-sm text-gray-700" title={user.email}>
            {user.name}
          </span>
          <button
            type="button"
            onClick={handleSignOut}
            disabled={signingOut}
            className="rounded-md border border-gray-300 px-3 py-1.5 text-sm font-medium text-gray-700 hover:bg-gray-100 disabled:opacity-50"
          >
            {signingOut ? 'Signing out…' : 'Sign out'}
          </button>
        </div>
      </nav>
    </header>
  )
}
