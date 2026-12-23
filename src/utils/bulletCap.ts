/** "2/3 bullets" while a cap is on, "2 bullets" without one. */
export function bulletCount(n: number, cap: number | null | undefined): string {
    return cap ? `${n}/${cap} bullets` : `${n} ${n === 1 ? 'bullet' : 'bullets'}`
}

/** Whether the next `earned` bullets wouldn't all fit under the cap. */
export function wouldLose(n: number, cap: number | null | undefined, earned = 1): boolean {
    return !!cap && n + earned > cap
}
