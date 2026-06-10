import assert from 'assert'

let _passed = 0
let _failed = 0

export function test(name: string, fn: () => void | Promise<void>): Promise<void> {
  return Promise.resolve()
    .then(() => fn())
    .then(() => {
      _passed++
      console.log(`  ✓ ${name}`)
    })
    .catch((err: unknown) => {
      _failed++
      console.error(`  ✗ ${name}`)
      console.error('   ', err instanceof Error ? err.message : err)
    })
}

export function summary(suiteName: string): boolean {
  const ok = _failed === 0
  console.log(`\n${suiteName}: ${_passed} passed, ${_failed} failed`)
  _passed = 0
  _failed = 0
  return ok
}

export { assert }
