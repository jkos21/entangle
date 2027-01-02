# Entangle — Interactive Relativity & Quantum Sandbox

An **experiment-first** interactive physics laboratory exploring General Relativity and Quantum Mechanics in the browser. Play directly with live simulations driven by a **Rust/WebAssembly** physics kernel and **WebGL2 (`#version 300 es`)** shaders, then open **Reveal Math** to inspect equations updated in real time with your live parameter values.

- **Live App:** `https://entangle.kosterman.com`
- **License:** [MIT](./LICENSE)

## Flagship Experiments

### 1. Relativistic Spacetime & Compact Objects (`?exp=kerr-lensing`)
- **Exact Kerr Solver (Rust/WASM):** Computes event horizon $r_+(a_*)$, equatorial ergosphere, Bardeen–Press–Teukolsky prograde/retrograde $r_{\text{ISCO}}^\pm$, photon-sphere radii $r_{\text{ph}}^\pm$, critical impact parameters $b_{\text{crit}}^\pm$, gravitational redshift, and relativistic Doppler beaming factor ($I_{\text{obs}} / I_{\text{emit}} = g^4$).
- **WebGL2 RK4 Raymarcher:** Adaptive-step fourth-order Runge–Kutta null-geodesic integration with Kerr spin-orbit/quadrupole/frame-dragging terms, volumetric flared accretion disk with blackbody color-temperature shift, helical polar jets, $n=1,2$ photon-ring glow, and ACES filmic tonemapping.
- **Compact Object Switcher:** Compare a **Kerr Black Hole** against a **Millisecond Pulsar / Magnetized Neutron Star** ($R_{\text{NS}} = 2.40 r_s$, $1.10\text{–}2.25\,M_\odot$) with glowing crust grid, tilted magnetic dipole hotspots, Beloborodov light bending, gravitational surface redshift $z_g$, and an explicit slow-motion clock capped below `2.20 pulses/s` so millisecond sweeps remain observable.
- **Equatorial Photon Paths Overlay:** Trace a live WASM ray bundle around the critical impact parameter showing deflected rays, $n=1$ photon-sphere U-turns, and horizon capture.
- **1-Click Presets:** *EHT / Gargantua*, *Pure Einstein Ring*, *Quasar Jets*, and *Millisecond Pulsar*.

### 2. Quantum Wave-Packet, Double-Slit & Tunneling (`?exp=quantum-wave`)
- **2D TDSE Solver (Rust/WASM):** Real-time Visscher staggered-leapfrog symplectic solver for the 2D Time-Dependent Schrödinger Equation on a `224×160` grid with absorbing sponge boundaries and zero-copy texture streaming to WebGL2.
- **Continuous Which-Path Decoherence:** Two-channel density-matrix evolution lets you slide measurement coupling $\eta \in [0, 1]$ continuously and watch interference fringes smoothly vanish per Englert–Greenberger–Yasin complementarity ($\mathcal{V}^2 + \mathcal{D}^2 = 1$).
- **Single-Quantum Detector Plate:** Sample discrete Born-rule particle impacts (`2/s`, `40/s`, `Flood`) accumulating into a live 80-bin histogram overlaid against the instantaneous $|\psi(x_{\text{det}}, y)|^2$ envelope.
- **Three Barrier Modes:** *Double Slit*, *Single Slit Diffraction*, and *Quantum Tunneling* ($E < V_0$) with live transmitted/reflected probability readouts.
- **View Modes:** Toggle between Probability Density ($|\psi|^2$) and Complex Phase ($\arg\psi$).

### 3. Entangled Spins & Bell's Inequality (`?exp=bell-chsh`)
- **2-Qubit Werner & LHV Kernel (Rust/WASM):** Exact analytical correlations and stateful Monte Carlo CHSH sampling comparing a quantum singlet Werner state ($\rho(p)$, $E = -p\cos\Delta\theta$, $|S| \le 2\sqrt{2}$) against a classical shared-axis hidden-variable source ($|S| \le 2$).
- **Interactive Optical Bench (WebGL2):** Drag Alice and Bob's Stern–Gerlach analyzer rings directly on the canvas, sweep entanglement purity across the Werner threshold $p = 1/\sqrt{2} \approx 0.707$, and watch live $|S| \pm \sigma_S$ statistics alongside no-signaling 50/50 marginals.

### 4. Special Relativity: Time Dilation & Aberration (`?exp=special-relativity`)
- **Poincaré–Lorentz & Twin Mission Kernel (Rust/WASM):** Exact $\gamma$, rapidity, contracted corridor length $L = L_0/\gamma$, Doppler factors $D_\pm$, aberration headlight cone $\theta_{1/2} = \arccos(\beta)$, muon survival boost, and a 4-quarter constant-proper-acceleration Twin Round-Trip integrator.
- **Dual-Mode WebGL2 Viewport:** Switch between a first-person *Pilot Optical View* (per-pixel inverse aberration + blackbody Doppler shift + $90^\circ$ rest-equator cone ring) and a *Dual-Frame Split ($S$ / $S'$)* with transverse photon light-clocks, plus a toggleable Minkowski $(x, ct)$ spacetime diagram.

## Tech Stack

| Layer | Technology |
| :--- | :--- |
| Physics Kernel | Rust (`core-engine/`) compiled to WebAssembly via `wasm-pack` |
| GPU Rendering | Zero-dependency WebGL2 (`#version 300 es`) GLSL shaders |
| UI & Math | React 19, TypeScript 6, Tailwind CSS 4, Framer Motion, self-hosted KaTeX |
| Verification | `cargo test`, `tsc -b`, `oxlint`, Vite production build, Node WASM & CSP hygiene tests |

## Local Development

### Prerequisites
- Node.js `>= 22` and npm
- Rust toolchain with `wasm32-unknown-unknown` target
- `wasm-pack` (`cargo install wasm-pack` or prebuilt binary)

### Commands
```bash
# Install JavaScript dependencies
npm ci

# Build WASM kernel and start dev server (with COOP/COEP headers)
npm run dev

# Run full verification suite (Rust tests, WASM build, typecheck, lint, Vite build, Node tests)
npm run verify

# Preview production build locally (with COOP/COEP + production CSP headers)
npm run preview
```

## Agentic Development & Verification Note

**Entangle** is built through **human-directed agentic software engineering**:

- **Planner/Executor Orchestration:** Frontier planning models pair with fast execution agents under human product direction, interactive review, and repository-level specs ([`AGENTS.md`](./AGENTS.md) and [`ROADMAP.md`](./ROADMAP.md)).
- **Spec- & Contract-First Isolation:** Rust/WebAssembly FFI memory layouts, single-compile WebGL2 (`#version 300 es`) uniform contracts, and cross-origin isolation rules are locked upfront so parallel tracks can land safely across isolated Git worktrees without cross-module drift.
- **Automated Verification & Hygiene Gates:** Every change is gated by `npm run verify` (`cargo test`, `wasm-pack build`, `tsc -b`, `oxlint`, Vite production build, and Node WASM/CSP/physics hygiene tests), headless browser verification, and strict zero-cookie / static-CSP / secret-scanning checks.

> **Domain Expertise & Verification Note:** I am not an expert in either mathematics or physics, and the relativistic and quantum formulas, RK4/Visscher numerical solvers, and Monte Carlo/kinematic algorithms shown in **Reveal Math** or used in the simulation kernel have not been independently verified by domain experts. Treat these simulations and equations as interactive educational explorations rather than authoritative scientific or engineering references, provided without warranty of any kind.

See [Architecture & Engineering Notes](https://kosterman.com/architecture.html) for the portfolio-wide cloud, security, and agentic engineering blueprint.

## Security & Cross-Origin Isolation

Production builds include zero inline scripts, zero external CDN dependencies (fonts and WebAssembly modules are self-hosted), and strict Content Security Policy + COOP/COEP isolation headers (`script-src 'self' 'wasm-unsafe-eval'`).
