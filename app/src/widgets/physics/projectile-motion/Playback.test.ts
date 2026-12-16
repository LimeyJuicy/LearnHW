import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PlaybackClock } from './Playback'

describe('playback clock', () => {
  let now: number, nextId: number, frames: Map<number, FrameRequestCallback>
  const advance = (milliseconds: number) => {
    now += milliseconds
    const scheduled = [...frames.values()]
    frames.clear()
    scheduled.forEach(frame => frame(now))
  }
  beforeEach(() => {
    now = 0; nextId = 0; frames = new Map()
    vi.spyOn(performance, 'now').mockImplementation(() => now)
    vi.stubGlobal('requestAnimationFrame', (frame: FrameRequestCallback) => { frames.set(++nextId, frame); return nextId })
    vi.stubGlobal('cancelAnimationFrame', (id: number) => frames.delete(id))
  })
  afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals() })

  it('paints every frame while publishing readings at most ten times a second', () => {
    const clock = new PlaybackClock(); clock.configure(5)
    const paint = vi.fn(), reading = vi.fn()
    clock.subscribeFrame(paint); clock.subscribe(reading); clock.play()
    paint.mockClear(); reading.mockClear()
    for (let i = 0; i < 10; i++) advance(10)
    expect(clock.time).toBeCloseTo(.1)
    expect(paint).toHaveBeenCalledTimes(10)
    expect(reading).toHaveBeenCalledTimes(1)
  })

  it('pauses at the exact position and resumes without including paused time', () => {
    const clock = new PlaybackClock(); clock.configure(5); clock.play()
    advance(250); clock.pause(); advance(2000)
    expect(clock.time).toBe(.25)
    expect(frames.size).toBe(0)
    clock.play(); advance(250)
    expect(clock.time).toBe(.5)
  })

  it('uses the selected rate and stops exactly at the endpoint, then replays', () => {
    const clock = new PlaybackClock(); clock.configure(1); clock.setRate(2); clock.play()
    advance(200); expect(clock.time).toBe(.4)
    advance(500)
    expect(clock.getSnapshot()).toMatchObject({ time: 1, playing: false })
    expect(frames.size).toBe(0)
    clock.play(); expect(clock.time).toBe(0)
    advance(100); expect(clock.time).toBe(.2)
  })

  it('seeks immediately, clamps to the run, and removes frame subscriptions', () => {
    const clock = new PlaybackClock(); clock.configure(5)
    const paint = vi.fn(); const unsubscribe = clock.subscribeFrame(paint)
    clock.seek(3); expect(paint).toHaveBeenLastCalledWith(3)
    clock.seek(8); expect(clock.time).toBe(5)
    unsubscribe(); paint.mockClear(); clock.reset()
    expect(paint).not.toHaveBeenCalled()
    expect(clock.getSnapshot()).toMatchObject({ time: 0, playing: false })
  })

  it('cancels playback and clamps the playhead when the run changes', () => {
    const clock = new PlaybackClock(); clock.configure(5); clock.seek(4); clock.play()
    clock.configure(2)
    expect(clock.getSnapshot()).toMatchObject({ total: 2, time: 2, playing: false })
    expect(frames.size).toBe(0)
  })
})
