import './chromeFake'
import { runDbTests } from './unit-db'
import { runLinkPreviewTests } from './unit-linkpreview'
import { runDnrPolicyTests } from './unit-dnr-policy'
import { runDomExtractorTests } from './unit-dom-extractor'
import { runAnalyzeTests } from './unit-analyze'
import { runLocalModeTests } from './unit-local-mode'

async function main() {
  const results: boolean[] = []
  results.push(await runDbTests())
  results.push(await runLinkPreviewTests())
  results.push(await runDnrPolicyTests())
  results.push(await runDomExtractorTests())
  results.push(await runAnalyzeTests())
  results.push(await runLocalModeTests())
  process.exit(results.every(Boolean) ? 0 : 1)
}

main().catch((e) => { console.error(e); process.exit(1) })
