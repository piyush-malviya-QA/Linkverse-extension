/**
 * React Native stub for the browser extension build.
 * The extension runs in a browser context; any utility that imports react-native
 * should never be reached at runtime, but Vite still bundles their static imports.
 * This stub satisfies those imports without pulling in the real React Native package.
 */

export const Platform = {
  OS: 'web' as const,
  select: <T>(obj: Record<string, T>): T => obj['web'] ?? obj['default'],
}

export default { Platform }
