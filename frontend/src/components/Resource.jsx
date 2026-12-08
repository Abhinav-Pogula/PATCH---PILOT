import { useEffect, useState } from 'react'
import { readRepository } from '../api.js'

export default function Resource({ repo, path = '', children }) {
  const [result, setResult] = useState(null)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    let current = true
    readRepository(repo, path).then(
      data => current && setResult({ repo, path, attempt, data }),
      error => current && setResult({ repo, path, attempt, error }),
    )
    return () => { current = false }
  }, [repo, path, attempt])
  if (result?.repo !== repo || result.path !== path || result.attempt !== attempt) return <p role="status">Loading from GitHub…</p>
  if (result.error) return <div role="status"><p>{result.error.message}</p><button onClick={() => setAttempt(n => n + 1)}>Retry</button></div>
  return children(result.data)
}
