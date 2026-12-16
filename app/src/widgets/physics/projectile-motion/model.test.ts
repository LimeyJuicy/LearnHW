import { describe, expect, it } from 'vitest'
import { buildModel, defaults, defaultSettings, defaultRamp } from './model'
import { solve } from './solver'
describe('scenario and solver integration', () => {
  it('starts at the first descending landing instead of the t=0 root', () => {
    const m = buildModel(defaults, defaultSettings)
    expect(m.solution.status).toBe('determined')
    expect(m.runs).toHaveLength(1)
    expect(m.runs[0]!.duration).toBeCloseTo(2.883208)
    expect(m.runs[0]!.landed).toBe(true)
  })
  it('does not silently turn derived results into givens', () => {
    const givens = { ...defaults }
    const before = { ...givens }
    const a = buildModel(givens, defaultSettings)
    const b = buildModel({ ...givens, v0: 30 }, defaultSettings)
    expect(givens).toEqual(before)
    expect(b.runs[0]!.endpoint.x / a.runs[0]!.endpoint.x).toBeCloseTo(2.25)
    expect(givens).not.toHaveProperty('t')
  })
  it('keeps incomplete problems partial and inconsistent givens explicit', () => {
    expect(buildModel({}, { ...defaultSettings, advanced: true, endpoint: 'time' }).solution.status).toBe('partial')
    expect(buildModel({ ...defaults, vx0: 1 }, defaultSettings).solution.status).toBe('inconsistent')
    expect(buildModel({ ...defaults, yf: 1 }, defaultSettings).solution.status).toBe('inconsistent')
    expect(buildModel({ ...defaults, ax: 0, ay: 1 }, { ...defaultSettings, advanced: true }).notes.join()).toContain('No descending landing')
  })
  it('uses a labeled observation window for no landing without inventing endpoint time', () => {
    const m = buildModel({ ...defaults, ax: 0, ay: 2 }, { ...defaultSettings, advanced: true, window: 7 })
    expect(m.runs[0]!.duration).toBe(7)
    expect(m.runs[0]!.landing).toBeUndefined()
    expect(m.runs[0]!.landed).toBe(false)
    expect(m.solution.branches[0].values.t).toBeUndefined()
    expect(m.solution.branches[0].values.yf).toBeUndefined()
  })
  it('uses specified time and retains no landing flags on a pre-landing endpoint', () => {
    const m = buildModel({ ...defaults, t: 1 }, { ...defaultSettings, endpoint: 'time' })
    expect(m.runs[0]!.duration).toBe(1)
    expect(m.runs[0]!.landed).toBe(false)
    expect(m.runs[0]!.landing).toBeGreaterThan(1)
  })
  it('carries ramp velocity into flight and exposes conflicting givens', () => {
    const m = buildModel({}, defaultSettings, defaultRamp)
    expect(m.solution.status).toBe('determined')
    expect(m.runs[0]!.flight.vx0).toBeCloseTo(m.ramp!.vx)
    expect(m.runs[0]!.flight.vy0).toBeCloseTo(m.ramp!.vy)
    expect(buildModel({ vx0: 100 }, defaultSettings, defaultRamp).solution.status).toBe('inconsistent')
    expect(buildModel({}, defaultSettings, { ...defaultRamp, length: -1 }).solution.status).toBe('inconsistent')
  })
  it('supports inverse launch with direction and displacement but no initial speed or time', () => {
    const s = solve({ x0: 0, y0: 0, dx: 40, dy: 0, ax: 0, ay: -9.81, angle: 45 })
    expect(s.status).toBe('determined')
    expect(s.branches[0].values.v0).toBeCloseTo(Math.sqrt(40 * 9.81))
    expect(s.branches[0].values.t).toBeGreaterThan(2)
  })
  it('supports speed/displacement launch problems with both valid flight arcs', () => {
    const s = solve({ x0: 0, y0: 0, dx: 30, dy: 0, ax: 0, ay: -9.81, v0: 20 })
    expect(s.status).toBe('determined')
    expect(s.branches).toHaveLength(2)
    for (const b of s.branches) expect(b.values.v0).toBeCloseTo(20)
    expect(s.branches.map(b => b.values.angle).sort((a, b) => a! - b!)[0]).toBeLessThan(45)
  })
  it('retains zero-time solutions even when direction remains undetermined', () => {
    const s = solve({ x0: 0, y0: 0, dx: 0, dy: 0, ax: 0, ay: -9.81, v0: 20 })
    expect(s.branches.some(b => b.values.t === 0 && b.values.angle === undefined)).toBe(true)
    expect(s.branches.some(b => b.values.t! > 4 && Math.abs(b.values.angle! - 90) < 1e-6)).toBe(true)
  })

})
