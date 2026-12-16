# Projectile motion

Route: `/physics/projectile-motion`. Subject index: `/physics`.

UI reference: `https://learn.hw.com/admin`, implemented by the app's shared HW tokens,
`WidgetShell`, `MetricsDisplay`, and `Tex`. No runtime dependencies were added.

- `physics.ts`: analytical constant-acceleration flight, first descending landing,
  exact path-length integral, and sliding/rolling ramp contact motion.
- `solver.ts`: axis equations plus polar/component constraints. Propagates determined
  values, enumerates real quadratic branches, rejects negative time/speed and
  incompatible shared times, and records the equations and substitutions it uses.
  Direction/displacement elimination and a quadratic in `t²` support common
  simultaneous inverse problems. This is a bounded equation solver, not a general
  symbolic algebra system; the branch-search limit returns an explicit unsupported state.
- `model.ts`: separates entered givens, default assumptions, ramp-derived launch
  conditions, and calculation endpoints. An observation window never becomes a
  solved elapsed time. Future landing quantities are labeled separately when a
  specified-time endpoint is selected.
- `Plot.tsx`: SVG scenes/graphs, flight-time cursors and
  pointer-captured scene handles; numeric inputs provide keyboard alternatives.
- `Playback.tsx`: a display-frame clock moves the persistent SVG ball/cursor
  directly; only playback controls and readings subscribe to 10 Hz React updates.
  Pausing, scrubbing, rate changes, and endpoint replay share the same clock.
- `index.tsx`: the workspace, with tabbed variable groups and Summary, Table, and
  Calculations result views. Valid physical edits update the solver and path on
  every slider input, pause playback, and return the playhead to the start.

Positive x is right, positive y is up. SI units, degrees. Default gravity is a
positive downward magnitude; advanced signed accelerations replace that flight
assumption. Ramp gravity remains a downward magnitude. Ideal horizontal ramp
transitions preserve speed while redirecting velocity. No air resistance or
energy loss is modeled. A resting body on the landing surface lands at time zero.

Only column widths persist in local storage. Every visit starts paused with fresh
physical inputs.

Validation:

```sh
npm test
npx eslint src/widgets/physics/projectile-motion src/App.tsx
npm run build
```

The repository-wide lint command also runs against older lesson/history modules
that currently have existing errors. Targeted lint for this widget and its route
passes. Browser review covers live sliders, scenes/graphs, playback,
ramps, inverse/partial/no-landing states, editable handles, persisted keyboard
column resizing, and page overflow at widths from 320px through 1440px.

Deploy from the inner `LearnHW` directory after building `app`:

```sh
firebase deploy --only hosting --project learnhw-796fd
```

The user's chosen deployment destination is `https://learnhw-796fd.web.app`, with
SPA rewrites for `/physics` and `/physics/**` in `LearnHW/firebase.json`.
