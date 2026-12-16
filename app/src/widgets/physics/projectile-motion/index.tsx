import { useEffect, useMemo, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react'
import { Link } from 'react-router-dom'
import { WidgetShell } from '../../../components/widget'
import { Tex } from '../../../components/tex'
import { at, type RampInput } from './physics'
import { buildModel, defaultRamp, defaultSettings, defaults, type Settings } from './model'
import { fields, type Key, type Values } from './solver'
import { MotionPlot, type SceneEdit, type View } from './Plot'
import { PlaybackClock, PlaybackPanel, PlaybackStatus, PlayheadReadings } from './Playback'
import './projectile.css'

type Inputs = Partial<Record<Key, string>>
type Pane = 'variables' | 'view' | 'results'
const toInputs = (v: Values): Inputs => Object.fromEntries(Object.entries(v).map(([k, n]) => [k, String(n)]))
const defaultInputs = toInputs(defaults)
const labels: Record<View, string> = { scene: 'Scene', position: 'Position', velocity: 'Velocity', acceleration: 'Acceleration' }
const groups: [string, Key[]][] = [
  ['Launch speed & direction', ['v0', 'angle']], ['Initial & final positions', ['x0', 'y0', 'xf', 'yf', 'dx', 'dy']],
  ['Velocity components', ['vx0', 'vy0', 'vxf', 'vyf', 'vf', 'direction']], ['Time & velocity change', ['t', 'dvx', 'dvy']],
]
function readLayout(): [number, number] {
  try { const value: unknown = JSON.parse(localStorage.getItem('learnhw-projectile-layout') ?? 'null'); if (Array.isArray(value) && value.length === 2 && value.every(n => typeof n === 'number' && n >= 18 && n <= 36)) return value as [number, number] } catch { /* Storage can be unavailable in embeds. */ }
  return [25, 25]
}
function tabKeys(e: KeyboardEvent<HTMLElement>) {
  const tabs = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>('[role=tab]'))
  const index = tabs.indexOf(document.activeElement as HTMLButtonElement)
  const next = e.key === 'ArrowRight' ? (index + 1) % tabs.length : e.key === 'ArrowLeft' ? (index + tabs.length - 1) % tabs.length : e.key === 'Home' ? 0 : e.key === 'End' ? tabs.length - 1 : -1
  if (next >= 0) { e.preventDefault(); tabs[next].click(); tabs[next].focus() }
}
function NumberSetting({ id, label, value, onChange, min, max, step = .1, unit }: { id: string; label: string; value: number; onChange: (n: number) => void; min?: number; max?: number; step?: number; unit: string }) {
  return <div className="pm-field"><label htmlFor={id}>{label} <span className="pm-unit">({unit})</span></label><input id={id} className="input" type="number" value={Number.isFinite(value) ? value : ''} min={min} max={max} step={step} onChange={e => onChange(e.currentTarget.value === '' ? NaN : Number(e.currentTarget.value))} /></div>
}
export default function ProjectileMotion() {
  const [inputs, setInputs] = useState<Inputs>(defaultInputs)
  const [settings, setSettings] = useState<Settings>(defaultSettings)
  const [ramp, setRamp] = useState<RampInput>(defaultRamp)
  const [scenario, setScenario] = useState('angled')
  const [pane, setPane] = useState<Pane>('view'), [view, setView] = useState<View>('scene')
  const [widths, setWidths] = useState<[number, number]>(readLayout)
  const [precision, setPrecision] = useState(3), [target, setTarget] = useState('range'), [branch, setBranch] = useState(0)
  const [clock] = useState(() => new PlaybackClock())
  const [variableTab, setVariableTab] = useState('launch')
  const [resultTab, setResultTab] = useState('summary')
  const [vectors, setVectors] = useState(true), [edit, setEdit] = useState(false)
  const isRamp = scenario === 'sliding' || scenario === 'rolling'
  const givens = useMemo(() => Object.fromEntries(Object.entries(inputs).filter(([, v]) => v !== undefined && v.trim() !== '').map(([k, v]) => [k, Number(v)])) as Values, [inputs])
  const model = useMemo(() => buildModel(givens, settings, isRamp ? ramp : undefined), [givens, settings, isRamp, ramp])
  const selected = model.solution.branches[Math.min(branch, model.solution.branches.length - 1)]
  const run = model.runs[Math.min(branch, model.runs.length - 1)]
  const rampTime = run?.ramp?.duration ?? 0, total = run ? rampTime + run.duration : 0
  const fmt = (n: number) => !Number.isFinite(n) ? '—' : n.toLocaleString('en-US', { minimumSignificantDigits: precision, maximumSignificantDigits: precision, useGrouping: false })
  const stop = () => clock.reset()
  const changeInput = (k: Key, v: string) => { stop(); setBranch(0); setInputs(old => ({ ...old, [k]: v })) }
  const changeSettings = (values: Partial<Settings>) => { stop(); setBranch(0); setSettings(s => ({ ...s, ...values })) }
  const changeRamp = (values: Partial<RampInput>) => { stop(); setBranch(0); setRamp(r => ({ ...r, ...values })) }
  useEffect(() => { try { localStorage.setItem('learnhw-projectile-layout', JSON.stringify(widths)) } catch { /* Keep working without storage. */ } }, [widths])
  useEffect(() => { clock.configure(total); return () => clock.pause() }, [clock, total, run])
  useEffect(() => {
    const pause = () => { if (document.hidden) clock.pause() }
    document.addEventListener('visibilitychange', pause)
    return () => { document.removeEventListener('visibilitychange', pause); clock.pause() }
  }, [clock])
  function preset(value: string) {
    stop(); setBranch(0); setScenario(value); setSettings(defaultSettings)
    setVariableTab(value === 'sliding' || value === 'rolling' ? 'setup' : 'launch')
    if (value === 'sliding' || value === 'rolling') { setInputs({}); setRamp({ ...defaultRamp, rolling: value === 'rolling' }) }
    else if (value === 'problem') { setInputs({}); setSettings({ ...defaultSettings, advanced: true, endpoint: 'time' }) }
    else setInputs(toInputs({ ...defaults, angle: value === 'horizontal' ? 0 : value === 'vertical' ? 90 : 45, y0: value === 'horizontal' ? 10 : 0 }))
  }
  function editScene(e: SceneEdit) {
    stop(); setBranch(0)
    if (e.length !== undefined || e.rampAngle !== undefined || e.rampHeight !== undefined) setRamp(r => ({ ...r, length: e.length ?? r.length, angle: e.rampAngle ?? r.angle, height: e.rampHeight ?? r.height }))
    else setInputs(old => ({ ...old, ...(e.y0 !== undefined ? { y0: String(e.y0) } : {}), ...(e.v0 !== undefined ? { v0: String(e.v0), angle: String(e.angle) } : {}) }))
  }
  function resize(e: PointerEvent<HTMLDivElement>, side: 0 | 1) {
    if (e.type === 'pointermove' && !e.currentTarget.hasPointerCapture(e.pointerId)) return
    if (e.type === 'pointerdown') e.currentTarget.setPointerCapture(e.pointerId)
    const bounds = e.currentTarget.parentElement!.getBoundingClientRect()
    const fraction = (e.clientX - bounds.left) / bounds.width * 100
    setWidths(w => { const next: [number, number] = [...w]; next[side] = Math.max(18, Math.min(36, side === 0 ? fraction : 100 - fraction)); return next })
  }
  function resizeKey(e: KeyboardEvent<HTMLDivElement>, side: 0 | 1) {
    if (!['ArrowLeft', 'ArrowRight', 'Home'].includes(e.key)) return
    e.preventDefault(); setWidths(w => { const next: [number, number] = [...w]; next[side] = e.key === 'Home' ? 25 : Math.max(18, Math.min(36, w[side] + (e.key === 'ArrowRight' ? 1 : -1) * (side === 0 ? 1 : -1))); return next })
  }
  function inputField(k: Key) {
    const entered = inputs[k] ?? '', derived = selected?.values[k]
    const slider = k === 'v0' ? [0, 100, .1] : k === 'angle' ? [-180, 180, .5] : k === 'y0' ? [0, 50, .1] : undefined
    return <div className="pm-field" key={k}><label htmlFor={`pm-${k}`}>{fields[k][0]} <span className="pm-unit">({fields[k][1]})</span></label><input className="input" id={`pm-${k}`} type="number" step="any" value={entered} placeholder="Unknown" min={['v0', 'vf', 't'].includes(k) ? 0 : undefined} onChange={e => changeInput(k, e.currentTarget.value)} aria-describedby={`pm-hint-${k}`} /><div id={`pm-hint-${k}`} className="pm-field-hint">{entered !== '' ? 'Given' : derived !== undefined ? `Derived: ${fmt(derived)} ${fields[k][1]}` : 'Unknown — leave blank to solve'}</div>{slider && entered !== '' && Number.isFinite(+entered) && <input className="range" type="range" aria-label={`${fields[k][0]} slider`} min={Math.min(slider[0], +entered)} max={Math.max(slider[1], +entered)} step={slider[2]} value={entered} onInput={e => changeInput(k, e.currentTarget.value)} />}</div>
  }
  const controls = <section id="pm-variables" aria-label="Variables">
    <div className="pm-section-title"><h2>Variables</h2><span className="badge badge--neutral">SI units</span></div>
    <div className="panel"><label htmlFor="pm-preset">Scenario</label><select id="pm-preset" className="select" value={scenario} onChange={e => preset(e.target.value)}><option value="angled">Angled launch</option><option value="horizontal">Horizontal launch</option><option value="vertical">Vertical launch</option><option value="sliding">Sliding ramp</option><option value="rolling">Rolling ramp</option><option value="problem">Blank inverse problem</option></select><p className="pm-small">Blank fields are unknown. Zero is a valid given.</p></div>
    <div className="tabs pm-panel-tabs" role="tablist" aria-label="Variable groups" onKeyDown={tabKeys}>{[['launch', 'Launch'], ['position', 'Position'], ['motion', 'Motion'], ['setup', 'Setup']].map(([key, label]) => <button key={key} id={`pm-variable-tab-${key}`} role="tab" aria-selected={variableTab === key} aria-controls={`pm-variable-panel-${key}`} tabIndex={variableTab === key ? 0 : -1} className={`tab${variableTab === key ? ' active' : ''}`} onClick={() => setVariableTab(key)}>{label}</button>)}</div>
    {groups.map(([title, keys], i) => i < 2 && <div key={title} role="tabpanel" id={`pm-variable-panel-${i === 0 ? 'launch' : 'position'}`} aria-labelledby={`pm-variable-tab-${i === 0 ? 'launch' : 'position'}`} hidden={variableTab !== (i === 0 ? 'launch' : 'position')}><div className="panel"><h3 className="pm-panel-heading">{title}</h3><div className="pm-input-grid">{keys.map(inputField)}</div></div></div>)}
    <div role="tabpanel" id="pm-variable-panel-motion" aria-labelledby="pm-variable-tab-motion" hidden={variableTab !== 'motion'}>{groups.slice(2).map(([title, keys]) => <div className="panel" key={title}><h3 className="pm-panel-heading">{title}</h3><div className="pm-input-grid">{keys.map(inputField)}</div></div>)}</div>
    <div role="tabpanel" id="pm-variable-panel-setup" aria-labelledby="pm-variable-tab-setup" hidden={variableTab !== 'setup'}>
    {isRamp && <details className="panel" open><summary>Ramp setup</summary><NumberSetting id="pm-ramp-length" label="Length" value={ramp.length} min={.1} unit="m" onChange={length => changeRamp({ length })} /><input type="range" className="range" aria-label="Ramp length slider" min=".1" max="20" step=".1" value={ramp.length} onInput={e => changeRamp({ length: +e.currentTarget.value })} /><NumberSetting id="pm-ramp-angle" label="Downward angle" value={ramp.angle} min={0} max={90} unit="°" onChange={angle => changeRamp({ angle })} /><input className="range" type="range" min="0" max="90" step=".5" aria-label="Ramp angle slider" value={ramp.angle} onInput={e => changeRamp({ angle: +e.currentTarget.value })} /><NumberSetting id="pm-ramp-height" label="Exit height" value={ramp.height} min={0} unit="m" onChange={height => changeRamp({ height })} /><NumberSetting id="pm-ramp-speed" label="Starting speed" value={ramp.speed} min={0} unit="m/s" onChange={speed => changeRamp({ speed })} /><label className="pm-check"><input type="checkbox" checked={ramp.rolling} onChange={e => changeRamp({ rolling: e.target.checked })} />Rolling without slipping</label><details><summary>Advanced ramp settings</summary><label htmlFor="pm-body">Body shape</label><select id="pm-body" value={ramp.body} onChange={e => changeRamp({ body: e.target.value as RampInput['body'] })}><option value="sphere">Solid sphere · I/mr² = 2/5</option><option value="cylinder">Solid cylinder · I/mr² = 1/2</option><option value="hoop">Hoop · I/mr² = 1</option></select><label htmlFor="pm-transition">Exit transition</label><select id="pm-transition" value={ramp.transition} onChange={e => changeRamp({ transition: e.target.value as RampInput['transition'] })}><option value="tangent">Direct tangent takeoff</option><option value="horizontal">Ideal lossless horizontal transition</option></select></details><p className="pm-small">Frictionless sliding, or rolling without slipping. No energy loss at the ideal transition. Flight acceleration applies after takeoff.</p></details>}
    <details className="panel" open><summary>Environment & endpoint</summary><NumberSetting id="pm-gravity" label="Gravity (downward magnitude)" value={settings.gravity} unit="m/s²" min={.01} onChange={gravity => changeSettings({ gravity })} /><label className="pm-check"><input type="checkbox" checked={settings.advanced} onChange={e => { const advanced = e.target.checked; changeSettings({ advanced }); setInputs(old => { const next = { ...old }; if (advanced) { next.ax = String(givens.ax ?? 0); next.ay = String(givens.ay ?? -settings.gravity) } else { delete next.ax; delete next.ay } return next }) }} />Use signed custom acceleration</label>{settings.advanced && <div className="pm-input-grid">{inputField('ax')}{inputField('ay')}</div>}<label htmlFor="pm-endpoint">Calculation endpoint</label><select id="pm-endpoint" value={settings.endpoint} onChange={e => changeSettings({ endpoint: e.target.value as Settings['endpoint'] })}><option value="landing">First descending landing crossing</option><option value="time">Given elapsed time</option></select><NumberSetting id="pm-ground" label="Landing surface height" unit="m" value={settings.ground} onChange={ground => changeSettings({ ground })} /><NumberSetting id="pm-window" label="Observation window (if time/landing unavailable)" unit="s" min={.1} value={settings.window} onChange={window => changeSettings({ window })} /><p className="pm-small">Assumptions: +x right, +y up, no air resistance, constant acceleration in each phase. {settings.advanced ? 'Only entered signed accelerations are givens.' : `aₓ = 0; aᵧ = −${settings.gravity} m/s² (default gravity).`} {settings.endpoint === 'landing' ? `Landing y = ${settings.ground} m is a scenario constraint.` : 'A blank elapsed time stays unknown.'}</p></details>
    </div>
    <button className="btn btn--outline pm-block" onClick={() => preset('angled')}>Reset example</button><button className="btn btn--ghost pm-block" onClick={() => preset('problem')}>Clear all givens</button>
  </section>
  const extraResults: [string, number | undefined, string][] = run ? [
    ['range', run.landing !== undefined ? Math.abs(at(run.flight, run.landing).x - run.flight.x0) : undefined, 'm'], ['landingTime', run.landing, 's'], ['peakHeight', run.peak, 'm'], ['pathDistance', run.distance, 'm'], ['rampTime', run.ramp?.duration, 's'], ['rampSpeed', run.ramp?.exitSpeed, 'm/s'], ['totalTime', run.ramp ? run.duration + run.ramp.duration : undefined, 's'],
  ] : []
  const resultLabels: Record<string, string> = { range: 'Landing range |Δx|', landingTime: 'Flight time to landing', peakHeight: 'Peak height above datum (view interval)', pathDistance: 'Path distance (ramp + viewed flight)', rampTime: 'Ramp travel time', rampSpeed: 'Ramp exit speed', totalTime: 'Total ramp + viewed flight time' }
  const info = <section id="pm-results" aria-label="Results">
    <div className="pm-section-title"><h2>Results</h2><span className="badge badge--neutral">{model.solution.status}</span></div>
    {model.solution.issues.map(issue => <div className={`callout ${model.solution.status === 'inconsistent' ? 'callout--error' : ''}`} key={issue}>{issue}</div>)}
    {model.notes.map(note => <div className="callout" key={note}>{note}</div>)}
    {model.solution.branches.length > 1 && <div className="panel"><label htmlFor="pm-branch">Physically valid solutions</label><select id="pm-branch" value={branch} onChange={e => { stop(); setBranch(+e.target.value) }}>{model.solution.branches.map((b, i) => <option value={i} key={i}>Branch {i + 1}{b.values.t !== undefined ? ` · t = ${fmt(b.values.t)} s` : ''}</option>)}</select><p className="pm-small">Squared velocities and quadratic time equations can have multiple valid answers.</p></div>}
    <div className="tabs pm-panel-tabs" role="tablist" aria-label="Result sections" onKeyDown={tabKeys}>{[['summary', 'Summary'], ['table', 'Table'], ['calculations', 'Calculations']].map(([key, label]) => <button key={key} id={`pm-result-tab-${key}`} role="tab" aria-selected={resultTab === key} aria-controls={`pm-result-panel-${key}`} tabIndex={resultTab === key ? 0 : -1} className={`tab${resultTab === key ? ' active' : ''}`} onClick={() => setResultTab(key)}>{label}</button>)}</div>
    <div role="tabpanel" id="pm-result-panel-summary" aria-labelledby="pm-result-tab-summary" hidden={resultTab !== 'summary'}><div className="panel"><h3 className="pm-panel-heading">At a glance</h3><p className="pm-small">Calculated outcomes for this run. Use Table for all quantities or Calculations for the working.</p>{run ? <dl className="pm-outcomes">{extraResults.filter(([key, value]) => value !== undefined && ['range', 'landingTime', 'peakHeight', 'rampTime', 'rampSpeed'].includes(key)).map(([key, value, unit]) => <div key={key}><dt>{resultLabels[key]}</dt><dd>{fmt(value!)} <span className="pm-unit">{unit}</span></dd></div>)}</dl> : <p className="pm-small">Complete the givens to see a motion summary. Any partial answers are available in Table.</p>}</div></div>
    <div role="tabpanel" id="pm-result-panel-table" aria-labelledby="pm-result-tab-table" hidden={resultTab !== 'table'}>
    <div className="panel"><div className="pm-result-tools"><label htmlFor="pm-precision">Significant figures</label><select id="pm-precision" value={precision} onChange={e => setPrecision(+e.target.value)}>{[2, 3, 4, 5, 6].map(n => <option key={n}>{n}</option>)}</select></div><label htmlFor="pm-target">Highlight a target</label><select id="pm-target" value={target} onChange={e => setTarget(e.target.value)}><option value="range">Landing range</option>{(Object.keys(fields) as Key[]).map(k => <option value={k} key={k}>{fields[k][0]}</option>)}</select><div className="pm-table-scroll"><table className="table table--sm pm-results-table"><caption>Calculation endpoint — separate from the playhead</caption><thead><tr><th>Quantity</th><th>Value / SI</th><th>Source</th></tr></thead><tbody>{(Object.keys(fields) as Key[]).map(k => <tr key={k} className={target === k ? 'pm-target' : ''}><th scope="row">{fields[k][0]}</th><td>{selected?.values[k] !== undefined ? `${fmt(selected.values[k]!)} ${fields[k][1]}` : 'Unknown'}</td><td>{givens[k] !== undefined ? 'Given' : model.assumptions[k] !== undefined ? 'Assumed' : model.ramp && ['x0', 'y0', 'vx0', 'vy0'].includes(k) ? 'Ramp' : selected?.values[k] !== undefined ? 'Derived' : '—'}</td></tr>)}{extraResults.map(([k, n, unit]) => <tr className={target === k ? 'pm-target' : ''} key={k}><th scope="row">{resultLabels[k]}</th><td>{n === undefined ? 'Unavailable' : `${fmt(n)} ${unit}`}</td><td>Derived</td></tr>)}</tbody></table></div></div>
    </div>
    <div role="tabpanel" id="pm-result-panel-calculations" aria-labelledby="pm-result-tab-calculations" hidden={resultTab !== 'calculations'}>
    <div className="panel"><label htmlFor="pm-calculation-target">Find a calculation</label><select id="pm-calculation-target" value={target} onChange={e => setTarget(e.target.value)}><option value="range">Landing range</option>{(Object.keys(fields) as Key[]).map(k => <option value={k} key={k}>{fields[k][0]}</option>)}</select></div>
    <div className="pm-section-title"><h2>Worked calculations</h2></div>
    {model.ramp && <details className="panel pm-derivation" open><summary>Ramp energy & timing</summary><p>Gravity supplies translational{model.ramp.rolling ? ' and rotational' : ''} kinetic energy over the vertical drop.</p><Tex tex={String.raw`v_e^2=v_s^2+\frac{2gL\sin\alpha}{1+k}`} display /><p>Substitute: vₛ = {fmt(model.ramp.speed)} m/s, g = {fmt(settings.gravity)} m/s², L = {fmt(model.ramp.length)} m, α = {fmt(model.ramp.angle)}°, k = {model.ramp.inertia}.</p><p>vₑ = {fmt(model.ramp.exitSpeed)} m/s; a = {fmt(model.ramp.acceleration)} m/s²; tᵣ = 2L/(vₛ + vₑ) = {fmt(model.ramp.duration)} s.</p><p>Exit components: v₀ₓ = {fmt(model.ramp.vx)} m/s, v₀ᵧ = {fmt(model.ramp.vy)} m/s. {model.ramp.transition === 'horizontal' ? 'The ideal lossless transition redirects the velocity horizontally.' : 'Velocity is tangent to the ramp at takeoff.'}</p></details>}
    {selected?.steps.map((step, i) => <details key={`${i}-${step.target}`} className={`panel pm-derivation ${target === step.target ? 'pm-target' : ''}`} open={target === step.target}><summary>{String(i + 1).padStart(2, '0')} / {fields[step.target][0]}</summary><p>{step.why}</p><Tex tex={step.equation} display /><p>{step.rearranged}</p><p>Substitute: {Object.entries(step.inputs).map(([k, n]) => `${fields[k as Key][0]} = ${fmt(n!)} ${fields[k as Key][1]}`).join('; ')}.</p><p><strong>{fields[step.target][0]} = {fmt(step.value)} {fields[step.target][1]}</strong></p></details>)}
    {run?.landing !== undefined && <details className={`panel pm-derivation ${target === 'range' ? 'pm-target' : ''}`} open={target === 'range'}><summary>Landing range</summary><p>Evaluate horizontal displacement at the first descending landing time, separately from any specified elapsed-time endpoint.</p><Tex tex={String.raw`R=|v_{0x}t_L+\tfrac12a_xt_L^2|`} display /><p>Substitute v₀ₓ = {fmt(run.flight.vx0)} m/s, aₓ = {fmt(run.flight.ax)} m/s², tₗ = {fmt(run.landing)} s. R = {fmt(Math.abs(at(run.flight, run.landing).x - run.flight.x0))} m.</p></details>}
    {run && <details className="panel pm-derivation"><summary>Path distance & peak height</summary><Tex tex={String.raw`s=\int_0^T\sqrt{(v_{0x}+a_xt)^2+(v_{0y}+a_yt)^2}\,dt`} display /><p>Using v₀ₓ = {fmt(run.flight.vx0)} m/s, v₀ᵧ = {fmt(run.flight.vy0)} m/s, aₓ = {fmt(run.flight.ax)} m/s², and aᵧ = {fmt(run.flight.ay)} m/s² for T = {fmt(run.duration)} s, flight path length = {fmt(run.distance - (run.ramp?.length ?? 0))} m{run.ramp ? `; add ramp length ${fmt(run.ramp.length)} m` : ''}. Evaluate y at the interval endpoints and at vᵧ = 0 (if inside the interval) to find peak height {fmt(run.peak)} m{run.ramp ? ', including the ramp starting height' : ''}.</p></details>}
    </div>
  </section>
  return <main className="page pm-page" style={{ '--pm-left': `${widths[0]}%`, '--pm-right': `${widths[1]}%` } as CSSProperties}>
    <div className="container container--wide pm-container"><header className="pm-header"><div><div className="eyebrow red">Physics / two-dimensional kinematics</div><h1 className="h2 red">Projectile motion</h1><p className="lead">Change the givens. Follow the flight. Connect the equations.</p></div><Link className="btn btn--outline btn--sm" to="/physics">Physics tools</Link></header>
      <div className="pm-mobile-tabs tabs" role="tablist" aria-label="Workspace" onKeyDown={tabKeys}>{(['variables', 'view', 'results'] as Pane[]).map(p => <button key={p} id={`pm-pane-tab-${p}`} className={`tab${pane === p ? ' active' : ''}`} role="tab" aria-selected={pane === p} aria-controls={`pm-${p}`} tabIndex={pane === p ? 0 : -1} onClick={() => setPane(p)}>{p[0].toUpperCase() + p.slice(1)}</button>)}</div>
      <div className="pm-shell-wrapper" data-pane={pane}>
        <WidgetShell className="pm-workspace" controls={controls} info={info}>
          <section className="pm-view" id="pm-view" aria-label="Motion visualization"><div className="pm-section-title"><h2>Explore the motion</h2><span className="badge badge--neutral"><PlaybackStatus clock={clock} /></span></div>
            <div className="panel pm-canvas-panel"><div className="tabs" role="tablist" aria-label="Visualization" onKeyDown={tabKeys}>{(Object.keys(labels) as View[]).map(v => <button key={v} role="tab" aria-selected={view === v} aria-controls="pm-plot-panel" id={`pm-tab-${v}`} tabIndex={view === v ? 0 : -1} className={`tab${view === v ? ' active' : ''}`} onClick={() => setView(v)}>{labels[v]}</button>)}</div>
              <div className="pm-view-options"><label className="pm-check"><input type="checkbox" checked={vectors} onChange={e => setVectors(e.target.checked)} />Launch vector</label><label className="pm-check"><input type="checkbox" checked={edit} onChange={e => { clock.pause(); setEdit(e.target.checked) }} />Edit scene</label></div>
              {edit && <p className="pm-small">Drag outlined handles to edit {isRamp ? 'ramp length and angle' : 'launch height or velocity'}. Numeric fields provide the same controls by keyboard. Conflicting givens stay visible.</p>}
              <div className="pm-plot-panel" id="pm-plot-panel" role="tabpanel" aria-labelledby={`pm-tab-${view}`}>{run ? <MotionPlot run={run} view={view} clock={clock} vectors={vectors} edit={edit} onEdit={editScene} format={fmt} /> : <div className="empty-state"><p className="empty-state__title">{model.solution.status === 'inconsistent' ? 'Check the givens' : 'Motion is not yet determined'}</p><p>Enter initial positions, velocity, and acceleration, or use an inverse combination that determines them. Partial answers are available in Results.</p></div>}</div>
              <div className="legend-key pm-legend"><span className="legend-key__item"><i className="pm-line-key" />{view === 'scene' ? 'Current trajectory' : 'y component (solid)'}</span>{view !== 'scene' && <span className="legend-key__item"><i className="pm-line-key pm-line-x" />x component (dashed)</span>}</div>
              <PlaybackPanel clock={clock} run={run} isRamp={isRamp} format={fmt} />
            </div>
            <PlayheadReadings clock={clock} run={run} format={fmt} />
            <div className="callout"><div className="callout__title">Try changing one variable</div>Drag the speed or angle slider while paused. The predicted path, graphs, and results update immediately.</div>
          </section>
        </WidgetShell>
        {([0, 1] as const).map(side => <div key={side} className={`pm-resize pm-resize-${side}`} role="separator" aria-label={`Resize ${side === 0 ? 'variables' : 'results'} column`} aria-orientation="vertical" aria-valuenow={widths[side]} aria-valuemin={18} aria-valuemax={36} tabIndex={0} onPointerDown={e => resize(e, side)} onPointerMove={e => resize(e, side)} onKeyDown={e => resizeKey(e, side)} />)}
      </div>
    </div>
  </main>
}
