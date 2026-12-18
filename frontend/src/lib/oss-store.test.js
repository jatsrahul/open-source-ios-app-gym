import { describe, it, expect } from 'vitest'
import { latestFromFeed, updateLinks } from './oss-store.js'

const feed = {
  apps: [
    { bundleIdentifier: 'other.app', versions: [{ version: '9.9.9', downloadURL: 'https://x/other.ipa' }] },
    {
      bundleIdentifier: 'io.github.jatsrahul.oss.gym',
      versions: [
        { version: '1.4.8', downloadURL: 'https://github.com/x/releases/download/gym-v1.4.8/gym.ipa', localizedDescription: 'New' },
        { version: '1.4.7', downloadURL: 'https://x/old.ipa' }
      ]
    }
  ]
}

describe('oss-store', () => {
  it('picks the newest version of this app from the feed', () => {
    expect(latestFromFeed(feed, 'io.github.jatsrahul.oss.gym')).toEqual({
      version: '1.4.8', notes: 'New', ipa: 'https://github.com/x/releases/download/gym-v1.4.8/gym.ipa'
    })
  })
  it('returns null for an app that is not listed, or a broken feed', () => {
    expect(latestFromFeed(feed, 'missing')).toBe(null)
    expect(latestFromFeed(null, 'missing')).toBe(null)
    expect(latestFromFeed({ apps: 'nope' }, 'missing')).toBe(null)
  })
  it('reads the legacy flat source format too', () => {
    expect(latestFromFeed({ apps: [{ bundleIdentifier: 'a', version: '2.0.0', downloadURL: 'https://x/a.ipa' }] }, 'a'))
      .toEqual({ version: '2.0.0', notes: '', ipa: 'https://x/a.ipa' })
  })
  it('builds the SideStore and LiveContainer links', () => {
    const l = updateLinks('https://x/a b.ipa', 'https://store')
    expect(l.sidestore).toBe('sidestore://')
    expect(l.livecontainer).toBe('livecontainer://install?url=' + encodeURIComponent('https://x/a b.ipa'))
    expect(l.page).toBe('https://store')
    expect(updateLinks(null, '').livecontainer).toBe(null)
  })
})
