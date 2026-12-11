/**
 * Zufällige Lerner-ID pro Browser. Bis zum Login (M5) unterscheidet das Backend
 * damit, wessen Fortschritt es speichert.
 */
const STORAGE_KEY = 'project-reksai-learner'

let cached: string | null = null

export function learnerId(): string {
  if (cached) return cached
  try {
    cached = localStorage.getItem(STORAGE_KEY)
    if (!cached) {
      cached = crypto.randomUUID()
      localStorage.setItem(STORAGE_KEY, cached)
    }
  } catch {
    // Ohne localStorage (privater Modus) gilt die ID nur für diese Sitzung
    cached ??= crypto.randomUUID()
  }
  return cached
}
