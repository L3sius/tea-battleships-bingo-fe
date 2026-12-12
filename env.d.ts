/// <reference types="vite/client" />

interface ImportMetaEnv {
    readonly VITE_API_BASE_URL?: string
    readonly VITE_DINK_CONFIG_URL?: string
    readonly VITE_FIRE_API_KEY?: string
}

interface ImportMeta {
    readonly env: ImportMetaEnv
}

/** The build's version, also written to version.json. Set in vite.config.ts. */
declare const __APP_VERSION__: string
