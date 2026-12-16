import { useSyncExternalStore } from 'react'
import { MetricsDisplay } from '../../../components/widget'
import { at, onRamp } from './physics'
import type { Run } from './model'

type Snapshot = { time: number; total: number; playing: boolean; rate: number }

// Animation subscribers run every display frame. React readings update at 10 Hz.
// The solver, controls, equations, and static SVG never subscribe to the playhead.
export class PlaybackClock {
  private state: Snapshot = { time: 0, total: 0, playing: false, rate: 1 }
  private snapshot = this.state
  private listeners = new Set<() => void>()
  private frames = new Set<(time: number) => void>()
  private request = 0
  private previous = 0
  private lastReading = 0
  get time() { return this.state.time }
  getSnapshot = () => this.snapshot
  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener) } }
  subscribeFrame = (listener: (time: number) => void) => {
    this.frames.add(listener)
    listener(this.state.time)
    return () => { this.frames.delete(listener) }
  }
  private publish() {
    this.snapshot = { ...this.state }
    this.listeners.forEach(listener => listener())
  }
  private paint() { this.frames.forEach(listener => listener(this.state.time)) }
  configure(total: number) {
    this.pause()
    this.state = { ...this.state, total, time: Math.min(this.state.time, total) }
    this.paint(); this.publish()
  }
  seek(time: number) {
    this.state = { ...this.state, time: Math.max(0, Math.min(this.state.total, time)) }
    this.paint(); this.publish()
  }
  reset() { this.pause(); this.seek(0) }
  pause() {
    cancelAnimationFrame(this.request)
    if (this.state.playing) { this.state = { ...this.state, playing: false }; this.publish() }
  }
  setRate(rate: number) { this.state = { ...this.state, rate }; this.publish() }
  play() {
    if (this.state.playing || this.state.total <= 0) return
    if (this.state.time >= this.state.total) this.seek(0)
    this.state = { ...this.state, playing: true }
    this.previous = performance.now(); this.lastReading = this.previous
    this.publish()
    this.request = requestAnimationFrame(this.tick)
  }
  private tick = (now: number) => {
    this.state = { ...this.state, time: Math.min(this.state.total, this.state.time + Math.max(0, now - this.previous) / 1000 * this.state.rate) }
    this.previous = now
    this.paint()
    if (this.state.time >= this.state.total) { this.pause(); return }
    if (now - this.lastReading >= 100) { this.lastReading = now; this.publish() }
    this.request = requestAnimationFrame(this.tick)
  }
}

const usePlayback = (clock: PlaybackClock) => useSyncExternalStore(clock.subscribe, clock.getSnapshot, clock.getSnapshot)

export function PlaybackStatus({ clock }: { clock: PlaybackClock }) {
  const { time, total, playing } = usePlayback(clock)
  return <>{playing ? 'Playing' : time >= total && total > 0 ? 'At endpoint' : 'Paused'}</>
}

export function PlaybackPanel({ clock, run, isRamp, format }: { clock: PlaybackClock; run?: Run; isRamp: boolean; format: (n: number) => string }) {
  const { time, total, playing, rate } = usePlayback(clock)
  return <div className="pm-playback"><div className="pm-playback-row"><div className="pm-button-row"><button className="btn" disabled={!run || total <= 0} onClick={() => playing ? clock.pause() : clock.play()}>{playing ? 'Pause' : 'Play'}</button><button className="btn btn--outline" disabled={!run} onClick={() => clock.reset()}>Restart</button><button className="btn btn--outline" disabled={!run} onClick={() => { clock.pause(); clock.seek(clock.time + 1 / 60) }}>Step</button></div><label className="pm-rate">Speed<select aria-label="Playback speed" value={rate} onChange={e => clock.setRate(+e.target.value)}>{[.25, .5, 1, 2, 4].map(n => <option key={n} value={n}>{n}×</option>)}</select></label></div><label htmlFor="pm-scrub">Elapsed {isRamp ? 'ramp + flight' : 'flight'} time: {format(time)} / {format(total)} s</label><input id="pm-scrub" type="range" className="range" min="0" max={total || 1} step="any" disabled={!run} value={time} onInput={e => { clock.pause(); clock.seek(+e.currentTarget.value) }} /><div className="pm-timeline-labels"><span>{isRamp ? 'Ramp start' : 'Launch'}</span><span>{run?.landed ? 'Landing' : 'View endpoint'}</span></div></div>
}

export function PlayheadReadings({ clock, run, format }: { clock: PlaybackClock; run?: Run; format: (n: number) => string }) {
  const { time } = usePlayback(clock), rampTime = run?.ramp?.duration ?? 0
  const flightTime = Math.max(0, time - rampTime)
  const current = run ? time < rampTime && run.ramp ? onRamp(run.ramp, time) : at(run.flight, flightTime) : undefined
  return <div className="panel"><div className="pm-readings-label">Current playhead — {time < rampTime ? 'on ramp' : 'in flight'}</div><MetricsDisplay metrics={[{ label: 'Position x', value: current ? format(current.x) : '—', note: 'm' }, { label: 'Position y', value: current ? format(current.y) : '—', note: 'm' }, { label: 'Speed |v|', value: current ? format(current.speed) : '—', note: 'm/s' }, { label: 'Velocity vₓ', value: current ? format(current.vx) : '—', note: 'm/s' }, { label: 'Velocity vᵧ', value: current ? format(current.vy) : '—', note: 'm/s' }, { label: 'Flight time', value: format(flightTime), note: 's after takeoff' }]} /></div>
}
