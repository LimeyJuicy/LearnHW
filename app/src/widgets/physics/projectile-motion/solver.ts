import { near, roots } from './physics'
export const fields = {
  x0: ['Initial x', 'm'], xf: ['Final x', 'm'], dx: ['Displacement Δx', 'm'],
  y0: ['Initial height y₀', 'm'], yf: ['Final height', 'm'], dy: ['Displacement Δy', 'm'],
  vx0: ['Initial v₀ₓ', 'm/s'], vxf: ['Final vₓ', 'm/s'], vy0: ['Initial v₀ᵧ', 'm/s'], vyf: ['Final vᵧ', 'm/s'],
  v0: ['Initial speed', 'm/s'], angle: ['Launch angle', '°'], vf: ['Final speed', 'm/s'], direction: ['Final direction', '°'],
  ax: ['Acceleration aₓ', 'm/s²'], ay: ['Acceleration aᵧ', 'm/s²'], t: ['Elapsed flight time', 's'],
  dvx: ['Velocity change Δvₓ', 'm/s'], dvy: ['Velocity change Δvᵧ', 'm/s'],
} as const
export type Key = keyof typeof fields
export type Values = Partial<Record<Key, number>>
export interface Derivation { target: Key; equation: string; why: string; rearranged: string; inputs: Values; value: number }
export interface Branch { values: Values; steps: Derivation[] }
export interface Solution { status: 'determined' | 'partial' | 'inconsistent' | 'unsupported'; branches: Branch[]; issues: string[] }
interface Equation { keys: Key[]; tex: string; terms: (v: Values) => number[] }
const equations: Equation[] = []
for (const axis of ['x', 'y'] as const) {
  const p0: Key = axis === 'x' ? 'x0' : 'y0', pf: Key = axis === 'x' ? 'xf' : 'yf', d: Key = axis === 'x' ? 'dx' : 'dy'
  const u: Key = axis === 'x' ? 'vx0' : 'vy0', v: Key = axis === 'x' ? 'vxf' : 'vyf', a: Key = axis === 'x' ? 'ax' : 'ay', dv: Key = axis === 'x' ? 'dvx' : 'dvy'
  equations.push(
    { keys: [pf, p0, d], tex: `${axis}_f=${axis}_0+\\Delta ${axis}`, terms: s => [s[pf]!, -s[p0]!, -s[d]!] },
    { keys: [v, u, a, 't'], tex: `v_{f${axis}}=v_{0${axis}}+a_${axis}t`, terms: s => [s[v]!, -s[u]!, -s[a]! * s.t!] },
    { keys: [d, u, a, 't'], tex: `\\Delta ${axis}=v_{0${axis}}t+\\tfrac12 a_${axis}t^2`, terms: s => [s[d]!, -s[u]! * s.t!, -.5 * s[a]! * s.t! ** 2] },
    { keys: [v, u, a, d], tex: `v_{f${axis}}^2-v_{0${axis}}^2=2a_${axis}\\Delta ${axis}`, terms: s => [s[v]! ** 2, -(s[u]! ** 2), -2 * s[a]! * s[d]!] },
    { keys: [d, u, v, 't'], tex: `\\Delta ${axis}=\\tfrac12(v_{0${axis}}+v_{f${axis}})t`, terms: s => [s[d]!, -.5 * (s[u]! + s[v]!) * s.t!] },
    { keys: [d, v, a, 't'], tex: `\\Delta ${axis}=v_{f${axis}}t-\\tfrac12 a_${axis}t^2`, terms: s => [s[d]!, -s[v]! * s.t!, .5 * s[a]! * s.t! ** 2] },
    { keys: [dv, v, u], tex: `\\Delta v_${axis}=v_{f${axis}}-v_{0${axis}}`, terms: s => [s[dv]!, -s[v]!, s[u]!] },
    { keys: [dv, a, 't'], tex: `\\Delta v_${axis}=a_${axis}t`, terms: s => [s[dv]!, -s[a]! * s.t!] },
  )
}
for (const [speed, angle, x, y] of [['v0', 'angle', 'vx0', 'vy0'], ['vf', 'direction', 'vxf', 'vyf']] as const) {
  const speedTex = speed === 'v0' ? 'v_0' : '|\\mathbf v_f|'
  const xTex = speed === 'v0' ? 'v_{0x}' : 'v_{fx}', yTex = speed === 'v0' ? 'v_{0y}' : 'v_{fy}'
  const angleTex = angle === 'angle' ? '\\theta_0' : '\\theta_f'
  equations.push(
    { keys: [speed, x, y], tex: `${speedTex}^2=${xTex}^2+${yTex}^2`, terms: s => [s[speed]! ** 2, -(s[x]! ** 2), -(s[y]! ** 2)] },
    { keys: [x, speed, angle], tex: `${xTex}=${speedTex}\\cos(${angleTex})`, terms: s => [s[x]!, -s[speed]! * Math.cos(s[angle]! * Math.PI / 180)] },
    { keys: [y, speed, angle], tex: `${yTex}=${speedTex}\\sin(${angleTex})`, terms: s => [s[y]!, -s[speed]! * Math.sin(s[angle]! * Math.PI / 180)] },
  )
}
// Eliminate launch speed when direction and displacements are known but time is not.
equations.push({ keys: ['dx', 'dy', 'ax', 'ay', 'angle', 't'], tex: '\\Delta x\\sin\\theta-\\Delta y\\cos\\theta=\\tfrac12(a_x\\sin\\theta-a_y\\cos\\theta)t^2', terms: s => {
  const theta = s.angle! * Math.PI / 180
  return [s.dx! * Math.sin(theta), -s.dy! * Math.cos(theta), -.5 * (s.ax! * Math.sin(theta) - s.ay! * Math.cos(theta)) * s.t! ** 2]
} })
const total = (terms: number[]) => terms.reduce((sum, n) => sum + n, 0)
const known = (v: Values, k: Key) => v[k] !== undefined
const allowed = (key: Key, n: number) => Number.isFinite(n) && (!['t', 'v0', 'vf'].includes(key) || n >= -1e-9)
export const equationsForTesting = equations
/** Constraint propagation with explicit real branches. A single shared t couples both axes. */
export function solve(givens: Values): Solution {
  const invalid = (Object.entries(givens) as [Key, number][]).filter(([k, v]) => !allowed(k, v))
  if (invalid.length) return { status: 'inconsistent', branches: [], issues: invalid.map(([k]) => `${fields[k][0]} must be finite${['t', 'v0', 'vf'].includes(k) ? ' and nonnegative' : ''}.`) }
  const conflicts = new Set<string>(), results: Branch[] = []
  let visits = 0, capped = false
  function search(branch: Branch) {
    if (++visits > 256) { capped = true; return }
    const { values: s, steps } = branch
    let ambiguous: { key: Key; roots: number[]; equation: string; inputs: Values; polynomial?: number[] } | undefined
    for (let pass = 0; pass < 60; pass++) {
      let changed = false
      for (const eq of equations) {
        const unknown = eq.keys.filter(k => !known(s, k))
        if (!unknown.length) {
          const terms = eq.terms(s)
          if (Math.abs(total(terms)) > 1e-7 * Math.max(1, ...terms.map(Math.abs))) { conflicts.add(eq.tex); return }
        } else if (unknown.length === 1) {
          const key = unknown[0]
          if (key === 'angle' || key === 'direction') continue
          const residual = (n: number) => total(eq.terms({ ...s, [key]: n }))
          const c = residual(0), plus = residual(1), minus = residual(-1), a = (plus + minus) / 2 - c, b = (plus - minus) / 2
          if (Math.abs(a) < 1e-12 && Math.abs(b) < 1e-12) {
            if (Math.abs(c) > 1e-7) { conflicts.add(eq.tex); return }
            continue
          }
          const choices = roots(a, b, c).filter(n => allowed(key, n)).map(n => Math.abs(n) < 1e-10 ? 0 : n).filter((n, i, all) => all.findIndex(v => near(n, v)) === i)
          if (!choices.length) { conflicts.add(eq.tex); return }
          const inputs = Object.fromEntries(eq.keys.filter(k => known(s, k)).map(k => [k, s[k]])) as Values
          if (choices.length === 1) {
            s[key] = choices[0]; steps.push(record(key, choices[0], eq.tex, inputs, [a, b, c])); changed = true
          } else if (!ambiguous) ambiguous = { key, roots: choices, equation: eq.tex, inputs, polynomial: [a, b, c] }
        }
      }
      for (const [speed, angle, x, y] of [['v0', 'angle', 'vx0', 'vy0'], ['vf', 'direction', 'vxf', 'vyf']] as const) {
        if (known(s, x) && known(s, y) && !known(s, angle) && Math.hypot(s[x]!, s[y]!) > 1e-10) {
          s[angle] = Math.atan2(s[y]!, s[x]!) * 180 / Math.PI
          steps.push(record(angle, s[angle]!, '\\theta=\\operatorname{atan2}(v_y,v_x)', { [x]: s[x], [y]: s[y] })); changed = true
        } else if (!known(s, angle) && known(s, speed) && s[speed]! > 0) {
          const cosine = known(s, x), comp = cosine ? s[x] : s[y]
          if (comp !== undefined) {
            const ratio = comp / s[speed]!
            if (Math.abs(ratio) > 1 + 1e-7) { conflicts.add('Velocity component exceeds speed.'); return }
            const a = (cosine ? Math.acos(Math.max(-1, Math.min(1, ratio))) : Math.asin(Math.max(-1, Math.min(1, ratio)))) * 180 / Math.PI
            if (!ambiguous) ambiguous = { key: angle, roots: cosine ? [a, -a] : [a, a >= 0 ? 180 - a : -180 - a], equation: cosine ? '\\theta=\\pm\\arccos(v_x/v)' : '\\theta=\\arcsin(v_y/v)\\text{ (both branches)}', inputs: { [speed]: s[speed], [cosine ? x : y]: comp } }
          }
        }
      }
      // Known speed and displacement give a quadratic in z=t², without an angle.
      if (!known(s, 't') && ['dx', 'dy', 'ax', 'ay'].every(k => known(s, k as Key))) {
        for (const speed of ['v0', 'vf'] as const) if (known(s, speed)) {
          const sign = speed === 'v0' ? -1 : 1
          const A = .25 * (s.ax! ** 2 + s.ay! ** 2), B = sign * (s.dx! * s.ax! + s.dy! * s.ay!) - s[speed]! ** 2, C = s.dx! ** 2 + s.dy! ** 2
          const choices = roots(A, B, C).filter(z => z >= -1e-12).map(z => Math.sqrt(Math.max(0, z)))
          const equation = '(\\Delta x\\mp\\tfrac12a_xt^2)^2+(\\Delta y\\mp\\tfrac12a_yt^2)^2=v^2t^2'
          const inputs: Values = { dx: s.dx, dy: s.dy, ax: s.ax, ay: s.ay, [speed]: s[speed] }
          if (choices.length === 1) { s.t = choices[0]; const step = record('t', choices[0], equation, inputs); step.rearranged = `Let z=t². Solve ${A}z² + (${B})z + (${C}) = 0 in SI units, retain z≥0, then t=√z.`; steps.push(step); changed = true; break }
          if (choices.length > 1 && !ambiguous) ambiguous = { key: 't', roots: choices, equation, inputs }
        }
      }
      if (!changed) break
      // Reconsider ambiguous equations after every deterministic propagation pass.
      ambiguous = undefined
    }
    if (ambiguous && !known(s, ambiguous.key)) {
      for (const n of [...new Set(ambiguous.roots)]) search({ values: { ...s, [ambiguous.key]: n }, steps: [...steps, record(ambiguous.key, n, ambiguous.equation, ambiguous.inputs, ambiguous.polynomial)] })
    } else if (!results.some(b => (Object.keys(fields) as Key[]).every(k => b.values[k] === undefined && s[k] === undefined || b.values[k] !== undefined && s[k] !== undefined && near(b.values[k]!, s[k]!)))) results.push(branch)
  }
  search({ values: { ...givens }, steps: [] })
  if (!results.length) return { status: capped ? 'unsupported' : 'inconsistent', branches: [], issues: capped ? ['This combination exceeds the supported branch search. Reduce the givens or solve one stage at a time.'] : [...conflicts].map(eq => `No shared physical solution satisfies ${eq}.`) }
  const complete = results.every(b => ['x0', 'y0', 'vx0', 'vy0', 'ax', 'ay', 't'].every(k => known(b.values, k as Key)))
  return { status: capped ? 'unsupported' : complete ? 'determined' : 'partial', branches: results, issues: capped ? ['Some branches exceeded the supported search limit.'] : complete ? [] : ['Partial solution: enter more independent givens to determine the remaining quantities. Blank fields stay unknown.'] }
}
function record(target: Key, value: number, equation: string, inputs: Values, polynomial?: number[]): Derivation {
  const label = fields[target][0]
  const rearranged = polynomial ? (Math.abs(polynomial[0]) < 1e-12 ? `${label} = −C/B` : `${label} = (−B ± √(B² − 4AC))/(2A)`) : `${label} from the component relationship`
  return { target, value, equation, inputs, why: `Use this relationship because ${Object.keys(inputs).map(k => fields[k as Key][0]).join(', ')} are known; solve for ${label}.`, rearranged: polynomial ? `${rearranged}; A = ${polynomial[0]}, B = ${polynomial[1]}, C = ${polynomial[2]} (SI coefficients)` : rearranged }
}
