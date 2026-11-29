import { onMounted, onUnmounted, ref } from 'vue'
import { isNewVersion, parseVersion } from '@/utils/appVersion'

const CHECK_MS = 5 * 60 * 1000

/**
 * Polls version.json while the page is open, and again whenever the tab comes
 * back into view. `outdated` turns true once a newer build is deployed; the
 * page never reloads on its own, so nobody loses a shot or purchase halfway.
 */
export function useAppVersion() {
    const outdated = ref(false)
    let timer: ReturnType<typeof setInterval> | undefined

    async function check() {
        if (outdated.value) return
        try {
            const res = await fetch(`${import.meta.env.BASE_URL}version.json?t=${Date.now()}`, { cache: 'no-store' })
            if (!res.ok) return
            const deployed = parseVersion(await res.json().catch(() => null))
            outdated.value = isNewVersion(__APP_VERSION__, deployed)
        } catch {
            // Offline or mid-deploy: try again next time.
        }
    }

    function onVisible() {
        if (document.visibilityState === 'visible') check()
    }

    onMounted(() => {
        // Dev only: `?update-preview` shows the notice without a new deploy, to work on its design.
        if (import.meta.env.DEV && new URLSearchParams(window.location.search).has('update-preview')) outdated.value = true
        timer = setInterval(check, CHECK_MS)
        document.addEventListener('visibilitychange', onVisible)
    })
    onUnmounted(() => {
        clearInterval(timer)
        document.removeEventListener('visibilitychange', onVisible)
    })

    return { outdated, reload: () => window.location.reload() }
}
