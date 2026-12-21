import { describe, expect, it } from 'vitest'
import type { SaveSource, SaveSummary, SavesOverview } from '../../../shared/ipc'
import { isOlder, newerSaveSource, offerKey, saveTime } from './saves'

const H = 3_600_000
const summary = (savedAt: number | null, modifiedAt: number | null = savedAt): SaveSummary => ({
  files: 3,
  size: 1024,
  modifiedAt,
  point: savedAt === null ? null : { title: 'Mission', auto: false, savedAt, progress: null }
})
const port = (portId: string, savedAt: number | null, modifiedAt: number | null = savedAt): SaveSource => ({
  portId,
  portName: portId,
  tag: 'v1',
  ...summary(savedAt, modifiedAt)
})
const overview = (current: SaveSummary | null, others: SaveSource[]): SavesOverview => ({ path: 'data/saves', current, others, copies: [] })

describe('saves comparison', () => {
  it('uses the game header date, then the files date', () => {
    expect(saveTime(summary(10 * H, 20 * H))).toBe(10 * H)
    expect(saveTime({ ...summary(null, 20 * H) })).toBe(20 * H)
  })

  it('offers the most recent other port when it is newer than this one', () => {
    const ov = overview(summary(10 * H), [port('clancy', 12 * H), port('vodka', 14 * H), port('larp', 9 * H)])
    expect(newerSaveSource(ov)?.portId).toBe('vodka')
  })

  it('offers any port with saves when this port has none yet', () => {
    expect(newerSaveSource(overview(null, [port('clancy', 5 * H)]))?.portId).toBe('clancy')
  })

  it('stays quiet when this port is the most recent or holds the same save', () => {
    expect(newerSaveSource(overview(summary(15 * H), [port('clancy', 12 * H)]))).toBeNull()
    // the same save brought from another port: a few seconds apart is not newer
    expect(newerSaveSource(overview(summary(10 * H), [port('clancy', 10 * H + 30_000)]))).toBeNull()
    expect(newerSaveSource(overview(summary(10 * H), []))).toBeNull()
    expect(newerSaveSource(overview(summary(10 * H), [port('clancy', null, null)]))).toBeNull()
  })

  it('keeps the older-save check for the Import buttons', () => {
    expect(isOlder(summary(8 * H), summary(10 * H))).toBe(true)
    expect(isOlder(summary(10 * H - 30_000), summary(10 * H))).toBe(false)
    expect(isOlder(summary(8 * H), null)).toBe(false)
  })

  it('asks again only for a different save, here or there', () => {
    const here = summary(10 * H)
    expect(offerKey('larp', port('clancy', 12 * H), here)).toBe(offerKey('larp', port('clancy', 12 * H), summary(10 * H)))
    expect(offerKey('larp', port('clancy', 12 * H), here)).not.toBe(offerKey('larp', port('clancy', 13 * H), here))
    expect(offerKey('larp', port('clancy', 12 * H), here)).not.toBe(offerKey('larp', port('clancy', 12 * H), summary(11 * H)))
    expect(offerKey('larp', port('clancy', 12 * H), null)).not.toBe(offerKey('larp', port('clancy', 12 * H), here))
  })
})
