import { describe, expect, it, vi } from 'vitest'
import type { TaskView } from '@/api/types'
import { createTaskCache } from '@/utils/taskCache'

const row = (id: string, completedBy: string | null = null) => ({ id, completedBy }) as unknown as TaskView
const list = (...ids: string[]) => ids.map((id) => row(id))

function deferred<T>() {
    let resolve!: (v: T) => void
    let reject!: (e: unknown) => void
    const promise = new Promise<T>((res, rej) => ((resolve = res), (reject = rej)))
    return { promise, resolve, reject }
}

describe('createTaskCache', () => {
    it('is empty until a list loads, then keeps it', async () => {
        const cache = createTaskCache(async () => list('a'))
        expect(cache.get(0)).toEqual([])
        await cache.load(0)
        expect(cache.get(0)).toEqual(list('a'))
    })

    it('asks once per version, and again once the team is invalidated', async () => {
        const fetch = vi.fn(async () => list('a'))
        const cache = createTaskCache(fetch)
        await Promise.all([cache.load(0), cache.load(0)])
        await cache.load(0)
        expect(fetch).toHaveBeenCalledTimes(1)
        cache.invalidate(0)
        expect(cache.version(0)).toBe(1)
        await cache.load(0)
        await cache.load(1)
        expect(fetch).toHaveBeenCalledTimes(3)
    })

    it('invalidates every known team with null', async () => {
        const cache = createTaskCache(async () => list('a'))
        await cache.load(0)
        await cache.load(1)
        cache.invalidate(null)
        expect([cache.version(0), cache.version(1)]).toEqual([1, 1])
    })

    it('patches changed rows in place without fetching', async () => {
        const fetch = vi.fn(async () => list('a', 'b'))
        const cache = createTaskCache(fetch)
        await cache.load(0)
        cache.patch(0, [row('b', 'Alice')])
        expect(cache.get(0)).toEqual([row('a'), row('b', 'Alice')])
        expect(cache.version(0)).toBe(0)
        expect(fetch).toHaveBeenCalledTimes(1)
    })

    it('reloads instead when a patched row is new to the list', async () => {
        const cache = createTaskCache(async () => list('a'))
        await cache.load(0)
        cache.patch(0, [row('z', 'Alice')])
        expect(cache.get(0)).toEqual(list('a'))
        expect(cache.version(0)).toBe(1)
    })

    it('ignores rows for a team nobody has loaded', () => {
        const cache = createTaskCache(async () => list('a'))
        cache.patch(3, [row('a', 'Alice')])
        expect(cache.get(3)).toEqual([])
        expect(cache.version(3)).toBe(0)
    })

    it('reloads when rows arrive while a fetch is under way', async () => {
        const slow = deferred<TaskView[]>()
        const fetch = vi.fn().mockReturnValueOnce(slow.promise).mockResolvedValueOnce(list('a', 'b'))
        const cache = createTaskCache(fetch)
        const first = cache.load(0)
        cache.patch(0, [row('a', 'Alice')])
        slow.resolve(list('a'))
        await first
        expect(cache.version(0)).toBe(1)
        await cache.load(0)
        expect(cache.get(0)).toEqual(list('a', 'b'))
    })

    it('keeps the old list while a new one loads', async () => {
        const next = deferred<TaskView[]>()
        const fetch = vi.fn().mockResolvedValueOnce(list('old')).mockReturnValueOnce(next.promise)
        const cache = createTaskCache(fetch)
        await cache.load(0)
        cache.invalidate(0)
        const loading = cache.load(0)
        expect(cache.get(0)).toEqual(list('old'))
        next.resolve(list('new'))
        await loading
        expect(cache.get(0)).toEqual(list('new'))
    })

    it('never fetches twice at once: changes during a slow fetch queue one more', async () => {
        const slow = deferred<TaskView[]>()
        const fetch = vi.fn().mockReturnValueOnce(slow.promise).mockResolvedValueOnce(list('newer'))
        const cache = createTaskCache(fetch)
        const first = cache.load(0)
        // A busy stream on a stalled connection: every change used to start another fetch.
        for (let i = 0; i < 50; i++) {
            cache.patch(0, [row('a', 'Alice')])
            void cache.load(0)
        }
        expect(fetch).toHaveBeenCalledTimes(1)
        slow.resolve(list('older'))
        await first
        expect(fetch).toHaveBeenCalledTimes(2)
        expect(cache.get(0)).toEqual(list('newer'))
        // Up to date now: nothing more to fetch.
        await cache.load(0)
        expect(fetch).toHaveBeenCalledTimes(2)
    })

    it('fetches teams side by side', async () => {
        const slow = deferred<TaskView[]>()
        const fetch = vi.fn().mockReturnValueOnce(slow.promise).mockResolvedValueOnce(list('b'))
        const cache = createTaskCache(fetch)
        const first = cache.load(0)
        await cache.load(1)
        expect(cache.get(1)).toEqual(list('b'))
        slow.resolve(list('a'))
        await first
        expect(cache.get(0)).toEqual(list('a'))
    })

    it('runs the queued fetch even when the one under way fails', async () => {
        const slow = deferred<TaskView[]>()
        const fetch = vi.fn().mockReturnValueOnce(slow.promise).mockResolvedValueOnce(list('b'))
        const cache = createTaskCache(fetch)
        const first = cache.load(0)
        cache.invalidate(0)
        void cache.load(0)
        slow.reject(new Error('down'))
        await first
        expect(cache.get(0)).toEqual(list('b'))
    })

    it('keeps the last list on a failure and tries again at the same version', async () => {
        const fetch = vi.fn().mockResolvedValueOnce(list('a')).mockRejectedValueOnce(new Error('down'))
            .mockResolvedValueOnce(list('b'))
        const cache = createTaskCache(fetch)
        await cache.load(0)
        cache.invalidate(0)
        await cache.load(0)
        expect(cache.get(0)).toEqual(list('a'))
        await cache.load(0)
        expect(cache.get(0)).toEqual(list('b'))
    })
})
