import { describe, expect, it } from 'vitest'
import { at, landingTime, onRamp, pathDistance, peakHeight, rampMotion, roots, type Flight } from './physics'
import { equationsForTesting, solve, type Key, type Values } from './solver'
const flight: Flight = { x0: 0, y0: 0, vx0: Math.sqrt(200), vy0: Math.sqrt(200), ax: 0, ay: -9.81 }
describe('analytical motion', () => {
  it('lands at the first descending crossing, including horizontal and vertical launches', () => {
    const t = landingTime(flight, 0)!
    expect(t).toBeCloseTo(2.883208)
    expect(at(flight, t).x).toBeCloseTo(40.77472)
    expect(peakHeight(flight, t)).toBeCloseTo(10.19368)
    expect(landingTime({ ...flight, y0: 10, vy0: 0 }, 0)).toBeCloseTo(Math.sqrt(20 / 9.81))
    expect(at({ ...flight, vx0: 0 }, t).x).toBe(0)
    expect(landingTime({ ...flight, vy0: 10, ay: 0 }, 0)).toBeUndefined()
    expect(landingTime({ ...flight, y0: 10, vy0: -2, ay: 0 }, 0)).toBe(5)
    expect(landingTime({ ...flight, ay: 2 }, 0)).toBeUndefined()
    expect(landingTime({ ...flight, vx0: 0, vy0: 0 }, 0)).toBe(0)
  })
  it('handles nonzero horizontal acceleration and actual path distance', () => {
    expect(at({ ...flight, ax: 3 }, 2).x).toBeCloseTo(2 * flight.vx0 + 6)
    const t = landingTime(flight, 0)!
    const n = 20000, step = t / n
    let length = 0
    for (let i = 0; i < n; i++) length += at(flight, (i + .5) * step).speed * step
    expect(pathDistance(flight, t)).toBeCloseTo(length, 5)
    expect(pathDistance({ ...flight, ax: 0, ay: 0 }, 3)).toBeCloseTo(60)
    expect(pathDistance({ ...flight, vx0: 0, vy0: 10, ay: -10 }, 2)).toBeCloseTo(10)
    expect(roots(0, 2, -8)).toEqual([4])
    expect(roots(1, 0, 0)).toEqual([-0])
  })
  it.each(['sphere', 'cylinder', 'hoop'] as const)('conserves energy and timing for a rolling %s', body => {
    const ramp = rampMotion({ length: 5, angle: 30, height: 2, speed: 1, gravity: 9.81, rolling: true, body, transition: 'tangent' })!
    expect(.5 * (1 + ramp.inertia) * (ramp.exitSpeed ** 2 - 1)).toBeCloseTo(9.81 * 2.5)
    expect(onRamp(ramp, ramp.duration).x).toBeCloseTo(0)
    expect(onRamp(ramp, ramp.duration).y).toBeCloseTo(2)
    expect(onRamp(ramp, ramp.duration).vx).toBeCloseTo(ramp.vx)
    expect(onRamp(ramp, ramp.duration).vy).toBeCloseTo(ramp.vy)
  })
  it('supports sliding and ideal horizontal transitions', () => {
    const r = rampMotion({ length: 5, angle: 30, height: 2, speed: 0, gravity: 9.81, rolling: false, body: 'sphere', transition: 'horizontal' })!
    expect(r.exitSpeed).toBeCloseTo(Math.sqrt(49.05))
    expect(r.vy).toBe(0)
    expect(r.vx).toBe(r.exitSpeed)
    expect(rampMotion({ ...r, angle: 0 })).toBeUndefined()
  })
})
describe('kinematic constraint solver', () => {
  const full: Values = { x0: 2, y0: 3, vx0: 4, vy0: 6, ax: 2, ay: -3, t: 2, xf: 14, yf: 9, dx: 12, dy: 6, vxf: 8, vyf: 0, dvx: 4, dvy: -6 }
  it('validates every axis equation and solves each polynomial variable in isolation', () => {
    for (const eq of equationsForTesting.filter(e => !e.keys.some(k => ['v0', 'vf', 'angle', 'direction'].includes(k)))) {
      expect(eq.terms(full).reduce((a, b) => a + b, 0)).toBeCloseTo(0)
      for (const target of eq.keys) {
        const givens = Object.fromEntries(eq.keys.filter(k => k !== target).map(k => [k, full[k]])) as Values
        const result = solve(givens)
        expect(result.status, `${eq.tex} target ${target}`).not.toBe('inconsistent')
        // Degenerate identities need not determine the missing quantity.
        if (result.branches.some(b => b.values[target] !== undefined)) expect(result.branches.some(b => Math.abs(b.values[target]! - full[target]!) < 1e-6), `${eq.tex} target ${target}`).toBe(true)
      }
    }
  })
  it('derives displacement without requiring time and retains both signs', () => {
    const r = solve({ vx0: 3, vxf: 5, ax: 2 })
    expect(r.branches[0].values.dx).toBeCloseTo(4)
    expect(r.branches[0].steps.find(s => s.target === 'dx')?.equation).toContain('^2')
    const branches = solve({ vx0: 0, ax: 2, dx: 9 }).branches
    expect(branches.some(b => b.values.vxf === 6)).toBe(true)
    // Negative elapsed-time branches are rejected after propagation.
    expect(branches.every(b => b.values.t === undefined || b.values.t >= 0)).toBe(true)
    expect(solve({ vxf: 5, ax: 0, vx0: 3 }).status).toBe('inconsistent')
  })
  it('does not invent initial velocity when only acceleration and time are given', () => {
    const b = solve({ ax: 3, ay: -9.81, t: 2 }).branches[0]
    expect(b.values.dvx).toBe(6)
    expect(b.values.dvy).toBeCloseTo(-19.62)
    expect(b.values.vx0).toBeUndefined()
    expect(b.values.dx).toBeUndefined()
  })
  it('checks shared time and redundant polar/component givens', () => {
    expect(solve({ vx0: 1, vxf: 3, ax: 1, vy0: 0, vyf: 6, ay: 2 }).status).toBe('inconsistent')
    expect(solve({ v0: 20, angle: 45, vx0: 2 }).status).toBe('inconsistent')
    const b = solve({ v0: 20, angle: 45, ax: 0, ay: -9.81, x0: 0, y0: 0, yf: 0 }).branches
    expect(b.some(s => s.values.t! > 2.8)).toBe(true)
  })
  it('retains quadratic time branches and unknowns with zero acceleration', () => {
    const b = solve({ vy0: 10, ay: -10, dy: 4 }).branches
    expect(b.map(b => b.values.t).sort()).toHaveLength(2)
    expect(solve({ ax: 0, dx: 0, vx0: 0 }).branches[0].values.t).toBeUndefined()
    expect(solve({ t: -1 }).status).toBe('inconsistent')
    expect(solve({ dx: 10 }).status).toBe('partial')
  })
  it('solves angles and nonnegative speeds with signed components', () => {
    const b = solve({ vx0: -3, vy0: 4 }).branches[0]
    expect(b.values.v0).toBeCloseTo(5)
    expect(b.values.angle).toBeCloseTo(126.869898)
    expect(solve({ v0: 5, vy0: 3 }).branches).toHaveLength(2)
    expect(solve({ v0: 0, vx0: 0, vy0: 0 }).branches[0].values.angle).toBeUndefined()
  })
  it('does not mutate givens, and derivations reference actual calculations', () => {
    const given: Values = { vx0: 3, vxf: 5, ax: 2 }, saved = { ...given }
    const b = solve(given).branches[0]
    expect(given).toEqual(saved)
    for (const d of b.steps) { expect(d.value).toBe(b.values[d.target as Key]); expect(d.inputs).not.toHaveProperty(d.target) }
  })
})
