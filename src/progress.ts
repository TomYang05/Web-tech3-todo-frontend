import { computed, reactive, ref } from 'vue'
import { deleteProgress, fetchProgress, saveProgress } from '@/api'

/**
 * Lernfortschritt pro Lektion. Seit M4 liegt er in der Datenbank des Backends,
 * hier steht eine Kopie, damit die Oberfläche sofort reagiert.
 */
export interface LessonResult {
  xp: number
  accuracy: number
}

export type LessonState = 'completed' | 'current' | 'locked'

interface PathLesson {
  id: number
  milestone: number
  position: number
}

/** Ab so viel Prozent richtiger Antworten gilt eine Lektion als bestanden (prüft auch das Backend). */
export const PASS_ACCURACY = 50

// Hier lag der Fortschritt vor M4. Beim ersten Start wird er einmal ins Backend übernommen.
const LEGACY_STORAGE_KEY = 'project-reksai-progress'

const completed = reactive<Record<number, LessonResult>>({})

/** Fehlermeldung, wenn der Fortschritt nicht geladen oder gespeichert werden konnte. */
export const syncError = ref<string | null>(null)

let loading: Promise<void> | null = null

function keepBest(lessonId: number, xp: number, accuracy: number) {
  const previous = completed[lessonId]
  completed[lessonId] = {
    xp: Math.max(previous?.xp ?? 0, xp),
    accuracy: Math.max(previous?.accuracy ?? 0, accuracy),
  }
}

async function migrateLegacyProgress() {
  let legacy: Record<string, LessonResult> = {}
  try {
    legacy = JSON.parse(localStorage.getItem(LEGACY_STORAGE_KEY) ?? '{}')
  } catch {
    return
  }
  const entries = Object.entries(legacy)
  if (entries.length === 0) return

  const results = await Promise.allSettled(
    entries.map(([lessonId, result]) =>
      saveProgress({ lessonId: Number(lessonId), xp: result.xp, accuracy: result.accuracy }),
    ),
  )
  // Nur löschen, wenn alles angekommen ist. Sonst klappt es beim nächsten Start.
  if (results.every((r) => r.status === 'fulfilled')) {
    localStorage.removeItem(LEGACY_STORAGE_KEY)
  }
}

async function load() {
  try {
    await migrateLegacyProgress()
    for (const entry of await fetchProgress()) {
      keepBest(entry.lessonId, entry.xp, entry.accuracy)
    }
    syncError.value = null
  } catch {
    syncError.value = 'Dein Fortschritt konnte nicht geladen werden. Läuft das Backend?'
    // Beim nächsten Seitenwechsel erneut versuchen
    loading = null
  }
}

/** Lädt den Fortschritt einmal vom Backend. Alle Seiten warten auf dasselbe Laden. */
export function ensureProgressLoaded(): Promise<void> {
  loading ??= load()
  return loading
}

export const totalXp = computed(() =>
  Object.values(completed).reduce((sum, result) => sum + result.xp, 0),
)

/** Ein Level pro 100 XP, wie es Lektion 5.7 für das Backend beschreibt. */
export const XP_PER_LEVEL = 100
export const level = computed(() => Math.floor(totalXp.value / XP_PER_LEVEL) + 1)
export const levelProgress = computed(() => (totalXp.value % XP_PER_LEVEL) / XP_PER_LEVEL)

export function resultFor(lessonId: number): LessonResult | undefined {
  return completed[lessonId]
}

/**
 * Speichert das beste Ergebnis. Die Oberfläche wird sofort aktualisiert, das Backend im
 * Hintergrund. Gibt zurück, ob die Lektion bestanden ist.
 */
export function recordResult(lessonId: number, xp: number, accuracy: number): boolean {
  if (accuracy < PASS_ACCURACY) {
    return false
  }
  keepBest(lessonId, xp, accuracy)
  saveProgress({ lessonId, xp, accuracy })
    .then(() => {
      syncError.value = null
    })
    .catch(() => {
      syncError.value = 'Dein Fortschritt konnte nicht gespeichert werden. Läuft das Backend?'
    })
  return true
}

export async function resetProgress() {
  for (const id of Object.keys(completed)) {
    delete completed[Number(id)]
  }
  try {
    await deleteProgress()
    syncError.value = null
  } catch {
    syncError.value = 'Dein Fortschritt konnte nicht zurückgesetzt werden. Läuft das Backend?'
  }
}

// Der Lernpfad ist eine Linie: Meilenstein für Meilenstein, Lektion für Lektion
function learningPath<T extends PathLesson>(lessons: T[]): T[] {
  return [...lessons].sort((a, b) => a.milestone - b.milestone || a.position - b.position)
}

export function previousLesson<T extends PathLesson>(
  lesson: PathLesson,
  lessons: T[],
): T | undefined {
  const path = learningPath(lessons)
  return path[path.findIndex((other) => other.id === lesson.id) - 1]
}

export function nextLesson<T extends PathLesson>(lesson: PathLesson, lessons: T[]): T | undefined {
  const path = learningPath(lessons)
  const index = path.findIndex((other) => other.id === lesson.id)
  return index === -1 ? undefined : path[index + 1]
}

/** Eine Lektion ist offen, wenn sie die allererste ist oder die vorige bestanden wurde. */
export function lessonState(lesson: PathLesson, lessons: PathLesson[]): LessonState {
  if (completed[lesson.id]) {
    return 'completed'
  }
  const previous = previousLesson(lesson, lessons)
  return !previous || completed[previous.id] ? 'current' : 'locked'
}
