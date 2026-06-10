import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { crx } from '@crxjs/vite-plugin'
import { resolve } from 'path'
import manifest from './manifest.config'

export default defineConfig({
  plugins: [
    react(),
    crx({ manifest }),
  ],
  resolve: {
    alias: {
      // Stub out React Native — the SW/popup run in a browser context
      'react-native': resolve(__dirname, 'src/stubs/react-native.ts'),
    },
  },
})
