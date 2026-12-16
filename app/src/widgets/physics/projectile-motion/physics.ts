/** Constant acceleration in SI units. Positive x is right; positive y is up. */
export interface Flight { x0: number; y0: number; vx0: number; vy0: number; ax: number; ay: number }
export function at(f: Flight, t: number) {
  const vx = f.vx0 + f.ax * t, vy = f.vy0 + f.ay * t
  return { x: f.x0 + f.vx0 * t + .5 * f.ax * t * t, y: f.y0 + f.vy0 * t + .5 * f.ay * t * t, vx, vy, speed: Math.hypot(vx, vy), direction: Math.atan2(vy, vx) * 180 / Math.PI }
}
export const near = (a: number, b: number) => Math.abs(a - b) <= 1e-7 * Math.max(1, Math.abs(a), Math.abs(b))
/** All real roots, including linear/zero-acceleration cases. [] means no isolated root. */
export function roots(a: number, b: number, c: number): number[] {
  if (Math.abs(a) < 1e-12) return Math.abs(b) < 1e-12 ? [] : [-c / b]
  let d = b * b - 4 * a * c
  if (d < -1e-10 * Math.max(1, b * b, Math.abs(4 * a * c))) return []
  d = Math.max(0, d)
  if (d === 0) return [-b / (2 * a)]
  const q = -.5 * (b + (b >= 0 ? 1 : -1) * Math.sqrt(d))
  return [q / a, c / q].sort((x, y) => x - y)
}
export function landingTime(f: Flight, ground: number): number | undefined {
  if (f.y0 < ground - 1e-8) return undefined
  if (near(f.y0, ground) && (f.vy0 < 0 || near(f.vy0, 0) && f.ay < 0)) return 0
  return roots(.5 * f.ay, f.vy0, f.y0 - ground).filter(t => t >= -1e-9 && f.vy0 + f.ay * t < -1e-9).map(t => Math.max(0, t)).sort((a, b) => a - b)[0]
}
export function pathDistance(f: Flight, t: number) {
  const a = Math.hypot(f.ax, f.ay)
  if (a < 1e-12) return Math.hypot(f.vx0, f.vy0) * t
  const p = (f.vx0 * f.ax + f.vy0 * f.ay) / a
  const q = Math.sqrt(Math.max(0, f.vx0 ** 2 + f.vy0 ** 2 - p * p))
  const primitive = (z: number) => q < 1e-8 ? .5 * z * Math.abs(z) : .5 * (z * Math.hypot(z, q) + q * q * Math.asinh(z / q))
  return (primitive(p + a * t) - primitive(p)) / a
}
export function peakHeight(f: Flight, t: number) {
  const critical = f.ay < 0 ? Math.max(0, Math.min(t, -f.vy0 / f.ay)) : 0
  return Math.max(f.y0, at(f, t).y, at(f, critical).y)
}
export type Body = 'sphere' | 'cylinder' | 'hoop'
export interface RampInput { length: number; angle: number; height: number; speed: number; gravity: number; rolling: boolean; body: Body; transition: 'tangent' | 'horizontal' }
export interface Ramp extends RampInput { inertia: number; acceleration: number; exitSpeed: number; duration: number; vx: number; vy: number; rise: number }
export function rampMotion(r: RampInput): Ramp | undefined {
  if (![r.length, r.angle, r.height, r.speed, r.gravity].every(Number.isFinite) || r.length <= 0 || r.angle < 0 || r.angle > 90 || r.height < 0 || r.speed < 0 || r.gravity <= 0) return undefined
  const inertia = r.rolling ? { sphere: .4, cylinder: .5, hoop: 1 }[r.body] : 0
  const rise = r.length * Math.sin(r.angle * Math.PI / 180)
  const acceleration = r.gravity * Math.sin(r.angle * Math.PI / 180) / (1 + inertia)
  const exitSpeed = Math.sqrt(r.speed ** 2 + 2 * acceleration * r.length)
  if (r.speed + exitSpeed === 0) return undefined
  const duration = 2 * r.length / (r.speed + exitSpeed)
  const angle = (r.transition === 'horizontal' ? 0 : -r.angle) * Math.PI / 180
  return { ...r, inertia, acceleration, exitSpeed, duration, vx: exitSpeed * Math.cos(angle), vy: exitSpeed * Math.sin(angle), rise }
}
export function onRamp(r: Ramp, time: number) {
  const t = Math.max(0, Math.min(r.duration, time)), distance = r.speed * t + .5 * r.acceleration * t * t
  const remaining = r.length - distance, theta = r.angle * Math.PI / 180
  return { x: -remaining * Math.cos(theta), y: r.height + remaining * Math.sin(theta), speed: r.speed + r.acceleration * t, vx: (r.speed + r.acceleration * t) * Math.cos(theta), vy: -(r.speed + r.acceleration * t) * Math.sin(theta) }
}
