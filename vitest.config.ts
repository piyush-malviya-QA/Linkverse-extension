import { defineConfig } from 'vite'
import { resolve } from 'path'

export default defineConfig({
  resolve: {
    alias: {
      'react-native': resolve(__dirname, 'src/stubs/react-native.ts'),
    },
  },
  test: {
    globals: true,
    setupFiles: ['fake-indexeddb/auto'],
  },
})
