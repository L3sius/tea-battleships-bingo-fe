import { beforeEach, describe, expect, it, vi } from 'vitest'

// useTour keeps one tour for the page in module state, so each test loads a fresh copy.
async function freshTour() {
    vi.resetModules()
    const { useTour } = await import('@/composables/useTour')
    return useTour()
}

beforeEach(() => {
    const store = new Map<string, string>()
    vi.stubGlobal('localStorage', {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => void store.set(k, v),
        removeItem: (k: string) => void store.delete(k),
    })
})

describe('the first visit', () => {
    it('offers the tour instead of opening it, so the click on Start lets him be heard', async () => {
        const tour = await freshTour()
        tour.startIfNew()
        expect(tour.invited.value).toBe(true)
        expect(tour.open.value).toBe(false)
        expect(tour.busy.value).toBe(true)
    })

    it('counts the tour as seen once it starts, so a reload mid-tour does not offer it again', async () => {
        let tour = await freshTour()
        tour.startIfNew()
        tour.start()
        expect(tour.invited.value).toBe(false)
        expect(tour.open.value).toBe(true)
        expect(tour.busy.value).toBe(true)

        tour = await freshTour()
        tour.startIfNew()
        expect(tour.busy.value).toBe(false)
    })

    it('remembers "Not now"', async () => {
        let tour = await freshTour()
        tour.startIfNew()
        tour.decline()
        expect(tour.busy.value).toBe(false)

        tour = await freshTour()
        tour.startIfNew()
        expect(tour.invited.value).toBe(false)
    })

    it('asks again after a reload that left the offer unanswered', async () => {
        ;(await freshTour()).startIfNew()
        const tour = await freshTour()
        tour.startIfNew()
        expect(tour.invited.value).toBe(true)
    })
})
