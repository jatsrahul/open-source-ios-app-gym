#!/usr/bin/env node
// Writes oss/tools.json: Gym's AI tools as plain JSON (oss-ai-core toolsForExport: name,
// description, params; no functions). The Open Source App Store's training pipeline downloads it
// from this repository's main branch to build the fine-tuning data, so it is committed.
//
//   node scripts/export-ai-tools.mjs           # write ../oss/tools.json
//   node scripts/export-ai-tools.mjs --check   # exit 1 when the committed file is out of date
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { toolsForExport } from '../src/lib/oss-ai-core.js'
import { GYM_TOOL_DEFS } from '../src/lib/oss-ai-tool-defs.js'

const out = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'oss', 'tools.json')
const json = JSON.stringify(toolsForExport(GYM_TOOL_DEFS), null, 2) + '\n'
if (process.argv.includes('--check')) {
  let have = ''
  try { have = readFileSync(out, 'utf8') } catch { /* missing */ }
  if (have !== json) { console.error('oss/tools.json is out of date: run `npm run export:ai-tools` in frontend/'); process.exit(1) }
  console.log('oss/tools.json is up to date.')
} else {
  writeFileSync(out, json)
  console.log(`Wrote ${out} (${GYM_TOOL_DEFS.length} tools).`)
}
