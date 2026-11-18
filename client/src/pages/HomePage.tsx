import { useSession } from '../lib/auth-client.ts'

export default function HomePage() {
  const { data: session } = useSession()

  return (
    <div>
      <h1 className="text-2xl font-semibold text-gray-900">
        Welcome, {session?.user.name}
      </h1>
      <p className="mt-2 text-gray-600">Your tickets will show up here.</p>
    </div>
  )
}
