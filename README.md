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

## Security & Cross-Origin Isolation

Production builds include zero inline scripts, zero external CDN dependencies (fonts and WebAssembly modules are self-hosted), and strict Content Security Policy + COOP/COEP isolation headers (`script-src 'self' 'wasm-unsafe-eval'`).
