import { useEffect, useState } from 'react'
import './App.css'

type HealthStatus = { status: string }

function App() {
  const [health, setHealth] = useState<HealthStatus | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    fetch('/api/health')
      .then((res) => {
        if (!res.ok) throw new Error(`Server responded ${res.status}`)
        return res.json() as Promise<HealthStatus>
      })
      .then(setHealth)
      .catch((err: Error) => setError(err.message))
  }, [])

  return (
    <main>
      <h1>Helpdesk AI</h1>
      <p>
        API status:{' '}
        {error ? `error (${error})` : health ? health.status : 'checking…'}
      </p>
    </main>
  )
}

export default App