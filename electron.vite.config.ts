import { resolve } from 'node:path'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'electron-vite'

export default defineConfig({
  main: {
    build: {
      sourcemap: false,
      minify: true
    }
  },
  preload: {
    build: {
      sourcemap: false
    }
  },
  renderer: {
    resolve: {
      alias: { '@shared': resolve('src/shared') }
    },
    plugins: [react()],
    build: {
      sourcemap: false,
      // electron-vite não minifica por padrão; o renderer cai de ~600 KB para ~200 KB
      minify: true,
      target: 'chrome140',
      cssCodeSplit: false,
      assetsInlineLimit: 0
    }
  }
})
