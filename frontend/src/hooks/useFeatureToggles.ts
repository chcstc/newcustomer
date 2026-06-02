import { useEffect, useState } from 'react'
import { listFeatureToggles, type FeatureToggle } from '../api/client'

export function useFeatureToggles() {
  const [toggles, setToggles] = useState<Record<string, boolean>>({})
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    ;(async () => {
      try {
        const items = await listFeatureToggles()
        const m: Record<string, boolean> = {}
        for (const t of items) m[t.key] = t.enabled
        setToggles(m)
      } catch {
        setToggles({})
      } finally {
        setLoading(false)
      }
    })()
  }, [])

  function isEnabled(key: string) {
    return toggles[key] !== false
  }

  return { toggles, loading, isEnabled }
}

export type { FeatureToggle }
