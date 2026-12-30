import { defineConfig } from 'vite'

// Keep the cascade stable across navigation and offline lazy imports.
export default defineConfig({ build: { cssCodeSplit: false } })
