// @vitest-environment happy-dom
// oss/tools.json is what the Open Source App Store's training pipeline downloads (from this
// repository's main branch) to teach the model Gym's tools: it must be the tool list the app ships.
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { toolsForExport, parseAnswer, buildSystemPrompt } from './oss-ai-core.js'
import { GYM_TOOL_DEFS } from './oss-ai-tool-defs.js'
import { GYM_TOOLS } from './oss-ai-tools.js'

describe('oss/tools.json', () => {
  const committed = JSON.parse(readFileSync(resolve(process.cwd(), '../oss/tools.json'), 'utf8'))
  it('is exactly the tools the app ships (run `npm run export:ai-tools` after changing them)', () => {
    expect(committed).toEqual(toolsForExport(GYM_TOOL_DEFS))
    expect(committed.map(t => t.name)).toEqual(GYM_TOOLS.map(t => t.name))
  })
  it('has no functions and every tool has a handler, a say() and a short description', () => {
    for (const t of GYM_TOOLS) {
      expect(typeof t.run).toBe('function')
      expect(typeof t.say).toBe('function')
      expect(t.description.length).toBeLessThanOrEqual(80)
    }
    expect(JSON.stringify(committed)).not.toMatch(/function|=>/)
  })
  it('fits the system text a 270M model reads on every message', () => {
    const system = buildSystemPrompt({ app: 'Gym', tools: committed, context: 'Home, no workout running, weights in kg' })
    expect(system.length).toBeLessThan(2400)
  })
  it('a typical model answer parses against it', () => {
    const a = parseAnswer('{"reply":"ok","actions":[{"name":"show_progress","args":{"exercise":"bench press","metric":"e1rm","days":"90"}}]}', committed)
    expect(a.actions).toEqual([{ name: 'show_progress', args: { exercise: 'bench press', metric: 'e1rm', days: 90 } }])
  })
})
