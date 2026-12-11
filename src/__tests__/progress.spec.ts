import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest'

// progress.ts hält den Fortschritt im Modul. Jeder Test lädt es frisch.
async function freshProgress() {
  vi.resetModules()
  return import('@/progress')
}

type Call = { url: string; method: string; body?: unknown; learner?: string }

function stubBackend(stored: unknown[] = []) {
  const calls: Call[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn<typeof fetch>((input, init) => {
      const headers = (init?.headers ?? {}) as Record<string, string>
      calls.push({
        url: String(input),
        method: init?.method ?? 'GET',
        body: init?.body ? JSON.parse(String(init.body)) : undefined,
        learner: headers['X-Learner-Id'],
      })
      const body = init?.method === 'POST' ? JSON.parse(String(init.body)) : stored
      return Promise.resolve({ ok: true, json: () => Promise.resolve(body) } as Response)
    }),
  )
  return calls
}

// Absichtlich unsortiert: Die Reihenfolge ergibt sich aus Meilenstein und Position
const m1l2 = { id: 102, milestone: 1, position: 2 }
const m1l1 = { id: 101, milestone: 1, position: 1 }
const m2l1 = { id: 201, milestone: 2, position: 1 }
const m2l2 = { id: 202, milestone: 2, position: 2 }
const lessons = [m2l1, m1l2, m2l2, m1l1]

beforeEach(() => {
  localStorage.clear()
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('progress', () => {
  it('opens only the very first lesson at the start', async () => {
    stubBackend()
    const { lessonState } = await freshProgress()

    expect(lessonState(m1l1, lessons)).toBe('current')
    expect(lessonState(m1l2, lessons)).toBe('locked')
    expect(lessonState(m2l1, lessons)).toBe('locked')
  })

  it('loads the saved progress from the backend', async () => {
    const calls = stubBackend([{ lessonId: 101, xp: 45, accuracy: 100 }])
    const { ensureProgressLoaded, lessonState, totalXp } = await freshProgress()

    await ensureProgressLoaded()

    expect(calls[0]).toMatchObject({
      method: 'GET',
      url: expect.stringMatching(/\/api\/progress$/),
    })
    expect(calls[0]!.learner).toMatch(/^[0-9a-f-]{36}$/)
    expect(lessonState(m1l2, lessons)).toBe('current')
    expect(totalXp.value).toBe(45)
  })

  it('saves a passed lesson and unlocks the next one', async () => {
    const calls = stubBackend()
    const { recordResult, lessonState } = await freshProgress()

    expect(recordResult(101, 45, 75)).toBe(true)

    expect(lessonState(m1l1, lessons)).toBe('completed')
    expect(lessonState(m1l2, lessons)).toBe('current')
    expect(calls).toContainEqual(
      expect.objectContaining({ method: 'POST', body: { lessonId: 101, xp: 45, accuracy: 75 } }),
    )
  })

  it('unlocks the next milestone after its last lesson', async () => {
    stubBackend()
    const { recordResult, lessonState } = await freshProgress()

    recordResult(101, 45, 100)
    recordResult(102, 50, 100)

    expect(lessonState(m2l1, lessons)).toBe('current')
    expect(lessonState(m2l2, lessons)).toBe('locked')
  })

  it('does not save a lesson below the pass mark', async () => {
    const calls = stubBackend()
    const { recordResult, lessonState } = await freshProgress()

    expect(recordResult(101, 10, 25)).toBe(false)
    expect(lessonState(m1l2, lessons)).toBe('locked')
    expect(calls).toHaveLength(0)
  })

  it('keeps the best result and sums xp', async () => {
    stubBackend()
    const { recordResult, resultFor, totalXp } = await freshProgress()

    recordResult(101, 45, 100)
    recordResult(101, 20, 50)
    recordResult(102, 30, 100)

    expect(resultFor(101)).toEqual({ xp: 45, accuracy: 100 })
    expect(totalXp.value).toBe(75)
  })

  it('moves progress from before M4 out of localStorage into the backend', async () => {
    localStorage.setItem(
      'project-reksai-progress',
      JSON.stringify({ 101: { xp: 45, accuracy: 100 } }),
    )
    const calls = stubBackend([{ lessonId: 101, xp: 45, accuracy: 100 }])
    const { ensureProgressLoaded } = await freshProgress()

    await ensureProgressLoaded()

    expect(calls[0]).toMatchObject({
      method: 'POST',
      body: { lessonId: 101, xp: 45, accuracy: 100 },
    })
    expect(localStorage.getItem('project-reksai-progress')).toBeNull()
  })

  it('reports when the backend is unreachable', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>().mockRejectedValue(new TypeError('Failed to fetch')),
    )
    const { ensureProgressLoaded, syncError } = await freshProgress()

    await ensureProgressLoaded()

    expect(syncError.value).toContain('Läuft das Backend?')
  })

  it('resets the progress in the backend', async () => {
    const calls = stubBackend()
    const { recordResult, resetProgress, totalXp } = await freshProgress()

    recordResult(101, 45, 100)
    await resetProgress()

    expect(totalXp.value).toBe(0)
    expect(calls[calls.length - 1]).toMatchObject({ method: 'DELETE' })
  })

  it('finds the next lesson across milestones', async () => {
    stubBackend()
    const { nextLesson } = await freshProgress()

    expect(nextLesson(m1l1, lessons)?.id).toBe(102)
    expect(nextLesson(m1l2, lessons)?.id).toBe(201)
    expect(nextLesson(m2l2, lessons)).toBeUndefined()
  })
})
