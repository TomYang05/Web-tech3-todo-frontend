import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import LoadingState from '../LoadingState.vue'

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
})

describe('LoadingState', () => {
  it('shows only the label at first', () => {
    const wrapper = mount(LoadingState, { props: { label: 'Lade Lernpfad …' } })

    expect(wrapper.text()).toContain('Lade Lernpfad …')
    expect(wrapper.find('.slow-hint').exists()).toBe(false)
  })

  it('explains the waiting time when loading takes long', async () => {
    const wrapper = mount(LoadingState, { props: { label: 'Lade Lernpfad …' } })

    await vi.advanceTimersByTimeAsync(4000)

    expect(wrapper.get('.slow-hint').text()).toContain('Das Backend wacht gerade auf')
  })
})
