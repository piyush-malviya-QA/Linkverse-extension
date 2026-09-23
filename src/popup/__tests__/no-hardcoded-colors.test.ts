import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync, statSync } from 'fs'
import { join } from 'path'

// Every colour in the UI must come from the theme tokens in globals.css so
// light and dark both work. Hex/rgba literals in popup code are how the old
// light mode broke (modals hardcoded #1C1729).
const ROOT = join(__dirname, '..')
const ALLOW = new Set<string>([])

function files(dir: string): string[] {
  return readdirSync(dir).flatMap(name => {
    const p = join(dir, name)
    if (name === '__tests__' || name === 'assets') return []
    return statSync(p).isDirectory() ? files(p) : /\.(tsx?|html)$/.test(name) ? [p] : []
  })
}

describe('popup theming', () => {
  it('uses no hex or rgb()/rgba() colour literals outside the token files', () => {
    const offenders: string[] = []
    for (const f of files(ROOT)) {
      if (ALLOW.has(f)) continue
      readFileSync(f, 'utf8').split('\n').forEach((line, i) => {
        const hit = line.match(/#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3}\b(?![\w-])|rgba?\(\s*\d/)
        if (hit && !/^\s*(\/\/|\*)/.test(line)) offenders.push(`${f.replace(ROOT, 'popup')}:${i + 1}  ${hit[0]}`)
      })
    }
    expect(offenders).toEqual([])
  })
})
