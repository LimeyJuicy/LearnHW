import { useEffect, useId, useRef, useState, type PointerEvent } from 'react'
import { at, onRamp } from './physics'
import type { Run } from './model'
import type { PlaybackClock } from './Playback'
export type View = 'scene' | 'position' | 'velocity' | 'acceleration'
export interface SceneEdit { x0?: number; y0?: number; v0?: number; angle?: number; length?: number; rampAngle?: number; rampHeight?: number }
export function MotionPlot({ run, view, clock, vectors, edit, onEdit, format }: { run: Run; view: View; clock: PlaybackClock; vectors: boolean; edit: boolean; onEdit: (e: SceneEdit) => void; format: (n: number) => string }) {
  const id = useId().replace(/:/g, ''), scene = view === 'scene', rampTime = run.ramp?.duration ?? 0
  const [dragBounds, setDragBounds] = useState<{ loX: number; hiX: number; loY: number; hiY: number }>()
  const time = clock.time
  const ball = useRef<SVGCircleElement>(null), cursor = useRef<SVGLineElement>(null), description = useRef<SVGDescElement>(null)
  const ft = Math.max(0, Math.min(run.duration, time - rampTime)), current = time < rampTime && run.ramp ? onRamp(run.ramp, time) : at(run.flight, ft)
  const samples = (r: Run) => Array.from({ length: 181 }, (_, i) => ({ t: r.duration * i / 180, ...at(r.flight, r.duration * i / 180) }))
  const all = samples(run), endTime = Math.max(run.duration, .1)
  const yValues = scene || view === 'position' ? all.flatMap(p => scene ? [p.y] : [p.x, p.y]) : view === 'velocity' ? all.flatMap(p => [p.vx, p.vy]) : [run.flight.ax, run.flight.ay]
  const rampStart = run.ramp ? onRamp(run.ramp, 0) : undefined
  if (scene) yValues.push(run.flight.y0, rampStart?.y ?? 0)
  const minY = Math.min(0, ...yValues), maxY = Math.max(1, ...yValues), spreadY = Math.max(1, maxY - minY)
  const rawLoY = scene ? Math.floor(Math.min(-2, minY - spreadY * .1) / 5) * 5 : minY - spreadY * .14
  const rawHiY = scene ? Math.ceil(Math.max(25, maxY * 1.2) / 10) * 10 : maxY + spreadY * .3
  const minX = scene ? Math.min(0, ...all.map(p => p.x), rampStart?.x ?? 0) : 0
  const maxX = scene ? Math.max(1, ...all.map(p => p.x)) : endTime
  const spreadX = Math.max(1, maxX - minX)
  // Fixed minimum spans and stepped expansion let slider edits visibly change the path.
  const rawLoX = scene ? Math.floor(Math.min(-2, minX - spreadX * .05) / 10) * 10 : 0
  const rawHiX = scene ? Math.ceil(Math.max(50, maxX * 1.1) / 25) * 25 : endTime * 1.05
  const { loX, hiX, loY, hiY } = dragBounds ?? { loX: rawLoX, hiX: rawHiX, loY: rawLoY, hiY: rawHiY }
  const X = (n: number) => 66 + (n - loX) / (hiX - loX) * 658, Y = (n: number) => 402 - (n - loY) / (hiY - loY) * 340
  const path = (r: Run, component: 'x' | 'y') => samples(r).map((p, i) => {
    const value = scene || view === 'position' ? p[component] : view === 'velocity' ? component === 'x' ? p.vx : p.vy : component === 'x' ? r.flight.ax : r.flight.ay
    return `${i ? 'L' : 'M'}${X(scene ? p.x : p.t)},${Y(value)}`
  }).join(' ')
  // Keep the scene and sampled paths mounted; move only the playhead elements.
  useEffect(() => clock.subscribeFrame(time => {
    const flightTime = Math.max(0, Math.min(run.duration, time - rampTime))
    const point = time < rampTime && run.ramp ? onRamp(run.ramp, time) : at(run.flight, flightTime)
    const x = 66 + ((scene ? point.x : flightTime) - loX) / (hiX - loX) * 658
    const value = scene || view === 'position' ? point.y : view === 'velocity' ? point.vy : run.flight.ay
    const y = 402 - (value - loY) / (hiY - loY) * 340
    ball.current?.setAttribute('transform', `translate(${x} ${y})`)
    cursor.current?.setAttribute('transform', `translate(${x} 0)`)
    if (description.current) description.current.textContent = `Initial position (${format(run.flight.x0)}, ${format(run.flight.y0)}) m. Duration ${format(run.duration)} s. Current position (${format(point.x)}, ${format(point.y)}) m. Use the numeric inputs as keyboard alternatives to scene handles.`
  }), [clock, run, rampTime, scene, view, loX, hiX, loY, hiY, format])
  const drag = (e: PointerEvent<SVGCircleElement>, handle: 'height' | 'velocity' | 'ramp') => {
    if (!edit || !scene) return
    e.currentTarget.setPointerCapture(e.pointerId)
    const svg = e.currentTarget.ownerSVGElement!
    const point = svg.createSVGPoint(); point.x = e.clientX; point.y = e.clientY
    const local = point.matrixTransform(svg.getScreenCTM()!.inverse())
    const x = loX + (local.x - 66) / 658 * (hiX - loX), y = loY + (402 - local.y) / 340 * (hiY - loY)
    if (handle === 'height') onEdit(run.ramp ? { rampHeight: Math.max(0, y) } : { y0: Math.max(0, y) })
    if (handle === 'velocity') {
      const scale = Math.max(.15, run.duration * .2), vx = (x - run.flight.x0) / scale, vy = (y - run.flight.y0) / scale
      onEdit({ v0: Math.min(200, Math.hypot(vx, vy)), angle: Math.atan2(vy, vx) * 180 / Math.PI })
    }
    if (handle === 'ramp' && run.ramp) {
      const rise = Math.max(0, y - run.ramp.height), horizontal = Math.max(0, -x)
      onEdit({ length: Math.max(.1, Math.min(100, Math.hypot(rise, horizontal))), rampAngle: Math.atan2(rise, horizontal) * 180 / Math.PI })
    }
  }
  const velocityScale = Math.max(.15, run.duration * .2), velocityEnd = { x: run.flight.x0 + run.flight.vx0 * velocityScale, y: run.flight.y0 + run.flight.vy0 * velocityScale }
  const handleProps = (handle: 'height' | 'velocity' | 'ramp') => ({ onPointerDown: (e: PointerEvent<SVGCircleElement>) => { setDragBounds({ loX, hiX, loY, hiY }); drag(e, handle) }, onPointerUp: () => setDragBounds(undefined), onPointerCancel: () => setDragBounds(undefined), onPointerMove: (e: PointerEvent<SVGCircleElement>) => { if (e.buttons === 1 && e.currentTarget.hasPointerCapture(e.pointerId)) drag(e, handle) } })
  return <div className="pm-plot"><svg viewBox="0 0 780 460" role="img" aria-labelledby={`${id}-title ${id}-desc`}>
    <title id={`${id}-title`}>{view === 'scene' ? 'Projectile trajectory' : `${view} versus flight time`}</title>
    <desc ref={description} id={`${id}-desc`}>Initial position ({format(run.flight.x0)}, {format(run.flight.y0)}) m. Duration {format(run.duration)} s. Current position ({format(current.x)}, {format(current.y)}) m. Use the numeric inputs as keyboard alternatives to scene handles.</desc>
    <defs><marker id={`${id}-arrow`} viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0 0L10 5L0 10Z" fill="currentColor" /></marker></defs>
    {Array.from({ length: 6 }, (_, i) => { const xx = loX + (hiX - loX) * i / 5, yy = loY + (hiY - loY) * i / 5; return <g key={i}><line className="pm-grid" x1={66} x2={724} y1={Y(yy)} y2={Y(yy)} /><line className="pm-grid" x1={X(xx)} x2={X(xx)} y1={62} y2={402} /><text x={54} y={Y(yy) + 4} textAnchor="end">{Number(yy.toPrecision(2))}</text><text x={X(xx)} y={424} textAnchor="middle">{Number(xx.toPrecision(2))}</text></g> })}
    <line className="pm-axis" x1={66} x2={724} y1={Y(0)} y2={Y(0)} /><line className="pm-axis" x1={X(0)} x2={X(0)} y1={62} y2={402} />
    <text x={66} y={28}>{scene || view === 'position' ? 'Position (m)' : view === 'velocity' ? 'Velocity (m/s)' : 'Acceleration (m/s²)'}</text><text x={724} y={450} textAnchor="end">{scene ? 'x (m)' : 'Flight time (s)'}</text>
    {scene && <><line className="pm-ground" x1={66} x2={724} y1={Y(run.landing !== undefined ? at(run.flight, run.landing).y : 0)} y2={Y(run.landing !== undefined ? at(run.flight, run.landing).y : 0)} />{run.ramp && rampStart && <path className="pm-ramp" d={`M${X(rampStart.x)},${Y(rampStart.y)}L${X(0)},${Y(run.ramp.height)}${run.ramp.transition === 'horizontal' ? `h${Math.max(10, (X(1) - X(0)) * .5)}` : ''}`} />}</>}
    <path className="pm-path" d={path(run, 'y')} />{!scene && <path className="pm-x-path" d={path(run, 'x')} />}
    {scene ? <>
      {run.flight.ay < 0 && -run.flight.vy0 / run.flight.ay >= 0 && -run.flight.vy0 / run.flight.ay <= run.duration && (() => { const peak = at(run.flight, -run.flight.vy0 / run.flight.ay); return <g><line className="pm-grid" x1={X(peak.x)} x2={X(peak.x)} y1={Y(peak.y)} y2={Y(0)} /><text className="pm-annotation" x={X(peak.x)} y={Y(peak.y) - 14} textAnchor="middle">Peak {format(peak.y)} m</text></g> })()}
      {(vectors || edit) && <line className="pm-vector" x1={X(run.flight.x0)} y1={Y(run.flight.y0)} x2={X(velocityEnd.x)} y2={Y(velocityEnd.y)} markerEnd={`url(#${id}-arrow)`} />}
      {edit && !run.ramp && <><circle className="pm-handle" cx={X(run.flight.x0)} cy={Y(run.flight.y0)} r="10" {...handleProps('height')} /><circle className="pm-handle" cx={X(velocityEnd.x)} cy={Y(velocityEnd.y)} r="10" {...handleProps('velocity')} /></>}
      {edit && rampStart && <><circle className="pm-handle" cx={X(rampStart.x)} cy={Y(rampStart.y)} r="10" {...handleProps('ramp')} /><circle className="pm-handle" cx={X(0)} cy={Y(run.flight.y0)} r="10" {...handleProps('height')} /></>}
      <circle ref={ball} className="pm-ball" transform={`translate(${X(current.x)} ${Y(current.y)})`} r="7" />
    </> : <><line ref={cursor} className="pm-cursor" transform={`translate(${X(ft)} 0)`} x1={0} x2={0} y1={62} y2={402} /><circle ref={ball} className="pm-ball" transform={`translate(${X(ft)} ${Y(view === 'position' ? current.y : view === 'velocity' ? current.vy : run.flight.ay)})`} r="5" /></>}
  </svg></div>
}
