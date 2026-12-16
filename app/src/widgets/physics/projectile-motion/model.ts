import { at, landingTime, near, pathDistance, peakHeight, rampMotion, type Flight, type Ramp, type RampInput } from './physics'
import { solve, type Branch, type Key, type Solution, type Values } from './solver'
export interface Settings { gravity: number; advanced: boolean; endpoint: 'landing' | 'time'; ground: number; window: number }
export interface Run { flight: Flight; duration: number; ramp?: Ramp; landed: boolean; landing?: number; endpoint: ReturnType<typeof at>; distance: number; peak: number }
export interface Model { solution: Solution; assumptions: Values; ramp?: Ramp; runs: (Run | undefined)[]; notes: string[] }
export const defaults: Values = { v0: 20, angle: 45, x0: 0, y0: 0 }
export const defaultSettings: Settings = { gravity: 9.81, advanced: false, endpoint: 'landing', ground: 0, window: 5 }
export const defaultRamp: RampInput = { length: 5, angle: 30, height: 2, speed: 0, gravity: 9.81, rolling: false, body: 'sphere', transition: 'tangent' }
export function flightFrom(s: Values): Flight | undefined {
  return (['x0', 'y0', 'vx0', 'vy0', 'ax', 'ay'] as Key[]).every(k => s[k] !== undefined) ? { x0: s.x0!, y0: s.y0!, vx0: s.vx0!, vy0: s.vy0!, ax: s.ax!, ay: s.ay! } : undefined
}
export function buildModel(givens: Values, settings: Settings, rampInput?: RampInput): Model {
  const assumptions: Values = settings.advanced ? {} : { ax: 0, ay: -settings.gravity }
  const notes: string[] = [], ramp = rampInput ? rampMotion({ ...rampInput, gravity: settings.gravity }) : undefined
  const fail = (issue: string): Model => ({ solution: { status: 'inconsistent', branches: [], issues: [issue] }, assumptions, runs: [], notes, ramp })
  if (!Number.isFinite(settings.gravity) || settings.gravity <= 0 || !Number.isFinite(settings.ground) || !Number.isFinite(settings.window) || settings.window <= 0) return fail('Gravity and observation window must be positive; landing height must be finite.')
  if (rampInput && !ramp) return fail('Ramp needs a positive length, gravity, and a speed or downward slope that produces motion.')
  const seeds = { ...assumptions, ...givens }
  if (ramp) {
    for (const [k, n] of Object.entries({ x0: 0, y0: ramp.height, vx0: ramp.vx, vy0: ramp.vy }) as [Key, number][]) {
      if (seeds[k] !== undefined && !near(seeds[k]!, n)) return fail(`The entered ${k} conflicts with the ramp exit value (${n} SI). Clear it or change the ramp.`)
      seeds[k] = n
    }
  }
  let solution: Solution
  if (settings.endpoint === 'landing') {
    if (givens.yf !== undefined && !near(givens.yf, settings.ground)) return fail('The entered final height conflicts with the landing-surface height.')
    assumptions.yf = settings.ground
    solution = solve({ ...seeds, yf: settings.ground })
    const branches = solution.branches.filter(b => {
      const f = flightFrom(b.values)
      if (!f || b.values.t === undefined) return true
      const first = landingTime(f, settings.ground)
      return first !== undefined && near(first, b.values.t)
    })
    if (branches.length) solution = { ...solution, branches }
    else {
      const base = solve(seeds)
      const determined = base.branches.length > 0 && base.branches.every(b => flightFrom(b.values))
      const noLanding = determined && base.branches.every(b => landingTime(flightFrom(b.values)!, settings.ground) === undefined)
      if (noLanding && givens.yf === undefined) {
        delete assumptions.yf
        // The observation window is a view endpoint, never a given in the problem solver.
        solution = base
        notes.push('No descending landing crossing. Showing the observation window; landing range and landing time are unavailable.')
      } else if (!branches.length && solution.branches.length) solution = { status: 'inconsistent', branches: [], issues: ['No solution reaches the first descending landing crossing. Check the endpoint givens.'] }
    }
  } else solution = solve(seeds)
  const runs = solution.branches.map((b: Branch): Run | undefined => {
    const flight = flightFrom(b.values)
    if (!flight) return undefined
    const landing = landingTime(flight, settings.ground)
    const duration = b.values.t ?? (settings.endpoint === 'landing' && landing !== undefined ? landing : settings.window)
    if (!Number.isFinite(duration) || duration < 0) return undefined
    return { flight, duration, ramp, landed: landing !== undefined && near(landing, duration), landing, endpoint: at(flight, duration), distance: pathDistance(flight, duration) + (ramp?.length ?? 0), peak: Math.max(peakHeight(flight, duration), ramp ? ramp.height + ramp.rise : -Infinity) }
  })
  if (settings.endpoint === 'time' && givens.t === undefined && runs.some(Boolean)) notes.push('Elapsed time is unknown. The animation uses the observation window; this is not a solved flight time.')
  return { solution, assumptions, ramp, runs, notes }
}
