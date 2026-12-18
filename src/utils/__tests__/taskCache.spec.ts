import { describe, expect, it, vi } from 'vitest'
import type { TaskView } from '@/api/types'
import { createTaskCache } from '@/utils/taskCache'

const list = (name: string) => [{ id: name } as TaskView]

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
        await cache.load(0, 1)
        expect(cache.get(0)).toEqual(list('a'))
    })

    it('asks once per seq, and again when the game moves', async () => {
        const fetch = vi.fn(async () => list('a'))
        const cache = createTaskCache(fetch)
        await Promise.all([cache.load(0, 1), cache.load(0, 1)])
        await cache.load(0, 1)
        expect(fetch).toHaveBeenCalledTimes(1)
        await cache.load(0, 2)
        await cache.load(1, 2)
        expect(fetch).toHaveBeenCalledTimes(3)
    })

    it('keeps the old list while a new one loads', async () => {
        const next = deferred<TaskView[]>()
        const fetch = vi.fn().mockResolvedValueOnce(list('old')).mockReturnValueOnce(next.promise)
        const cache = createTaskCache(fetch)
        await cache.load(0, 1)
        const loading = cache.load(0, 2)
        expect(cache.get(0)).toEqual(list('old'))
        next.resolve(list('new'))
        await loading
        expect(cache.get(0)).toEqual(list('new'))
    })

    it('ignores a response that lands after a newer one', async () => {
        const slow = deferred<TaskView[]>()
        const fetch = vi.fn().mockReturnValueOnce(slow.promise).mockResolvedValueOnce(list('newer'))
        const cache = createTaskCache(fetch)
        const first = cache.load(0, 1)
        await cache.load(0, 2)
        slow.resolve(list('older'))
        await first
        expect(cache.get(0)).toEqual(list('newer'))
    })

    it('keeps the last list on a failure and tries again at the same seq', async () => {
        const fetch = vi.fn().mockResolvedValueOnce(list('a')).mockRejectedValueOnce(new Error('down'))
            .mockResolvedValueOnce(list('b'))
        const cache = createTaskCache(fetch)
        await cache.load(0, 1)
        await cache.load(0, 2)
        expect(cache.get(0)).toEqual(list('a'))
        await cache.load(0, 2)
        expect(cache.get(0)).toEqual(list('b'))
    })
})
