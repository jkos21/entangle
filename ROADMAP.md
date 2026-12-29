# Entangle Roadmap: Incubation, Launch & Future Experiments

> **Target Domain:** `https://entangle.kosterman.com` (static CDN hosting with cross-origin isolation headers for WebAssembly).
> **Companion Specs:** [`MVP_SPEC.md`](./MVP_SPEC.md) (Product Vision, Gravitational Lensing & Double-Slit MVPs) and [`EXPERIMENT_UPGRADES_SPEC.md`](./EXPERIMENT_UPGRADES_SPEC.md) (3D Kerr Raymarching & Upgrade Specs).

This roadmap tracks both the stabilization of **Entangle** for public release and upcoming physics sandboxes illustrating General Relativity (GR), Special Relativity (SR), Quantum Mechanics (QM), and Quantum Field Theory (QFT) via Rust/WebAssembly and WebGL2.

---

## Phase 0: Consolidation, Hygiene & Rust/WASM Pipeline

- [x] **0.1 Package Identity, CSP Hygiene & Architecture Contract**
  - Removed inline `<script>` error overlay from `index.html`, renamed package to `entangle`, added MIT `LICENSE`, updated `README.md`, and replaced legacy CPU pixel-warping rules with root `AGENTS.md`.
- [x] **0.2 Harvested WGSL Shader Integration**
  - Ported relativistic geodesic, accretion-disk, polar-jet, and magnetized neutron-star/pulsar math from [`docs/references/blackhole-wgsl/`](./docs/references/blackhole-wgsl/README.md) into zero-dependency WebGL2 GLSL (`#version 300 es`).
- [x] **0.3 Deterministic Rust/WASM + TypeScript CI**
  - Unified `npm run verify` (`cargo test` + `wasm-pack build` + `tsc -b` + `oxlint` + `vite build` + `node --test`) and wired `.github/workflows/ci.yml` + `.github/dependabot.yml` (npm + Cargo).

---

## Phase 1: Flagship MVP Sandboxes

- [x] **1.1 Relativistic Spacetime & Compact Objects (`?exp=kerr-lensing`)**
  - Exact Rust/WASM Kerr horizon $r_+$, Bardeen–Press–Teukolsky $r_{\text{ISCO}}^\pm$, photon sphere $r_{\text{ph}}^\pm$, critical impact parameters $b_{\text{crit}}^\pm$, and 2D equatorial RK4 photon ray-bundle tracer overlay.
  - WebGL2 `#version 300 es` volumetric accretion disk ($T_{\text{obs}} = g T_{\text{emit}}$, $I \propto g^4$), helical polar jets, Kerr Black Hole vs. Millisecond Pulsar switcher, spherical $(\alpha, \delta)$ grid background, PointerEvent orbit/pinch zoom, and live-substituted `MathReveal` panel.
- [x] **1.2 Quantum Wave-Packet, Double-Slit & Tunneling (`?exp=quantum-wave`)**
  - Real-time 2D Time-Dependent Schrödinger Equation (Visscher staggered-leapfrog FDTD in Rust/WASM) with two-channel density-matrix coupling for continuous which-path decoherence $\eta \in [0, 1]$ ($\mathcal{V}^2 + \mathcal{D}^2 = 1$).
  - Modes for Double-Slit, Single-Slit Diffraction, and Quantum Tunneling ($E < V_0$), probability density $|\psi|^2$ vs. complex phase $\arg\psi$ views, and Born-rule single-quantum detector screen + histogram.

---

## Phase 2: Deployment, Verification & Public Launch

- [x] **2.1 Static CDN Deployment & Cross-Origin Isolation**
  - Deploy static bundle with `Cross-Origin-Opener-Policy: same-origin`, `Cross-Origin-Embedder-Policy: require-corp`, strict CSP (`script-src 'self' 'wasm-unsafe-eval'`), and `application/wasm` MIME type + Brotli compression.
  - Run thin keyless CI/CD deploy workflow (`.github/workflows/deploy.yml`) reading deploy targets solely from GitHub Actions secrets.
- [x] **2.2 Public Readiness Audit**
  - Complete full-history secret & hygiene scan, verify CI green, confirm live HTTPS + CSP compliance, and publish repository.

---

## Phase 3: Upcoming Physics Sandboxes

### 1. Entangled Spins & Bell's Inequality (CHSH Game)
- [x] **Shipped (`?exp=bell-chsh`):** Two spin-$\frac{1}{2}$ particles emitted in the Werner singlet state $|\Psi^-\rangle$ (or classical LHV $\lambda$ source) toward Alice and Bob's draggable Stern–Gerlach analyzers, live CHSH $|S| \pm \sigma_S$ gauge vs. $2\sqrt{2} > 2$, Werner threshold $p = 1/\sqrt{2}$, and no-signaling 50/50 marginal readout.

### 2. Special Relativity: Time Dilation & Length Contraction
- [x] **Shipped (`?exp=special-relativity`):** Relativistic starflight optical view with per-pixel aberration, Doppler shift, and headlight beaming up to $0.995c$, Dual-Frame Split ($S$ / $S'$) with transverse photon light-clocks, muon survival comparison, and a 4-quarter Twin Paradox round-trip with live Minkowski $(x, ct)$ diagram.

### 3. Quantum Field Theory (QFT): The Casimir Effect
- **The Sandbox:** Parallel conducting plates suspended in a quantized vacuum fluctuation field with variable separation $d$.
- **The Math:** Attractive radiation-pressure imbalance $F = -\frac{\pi^2 \hbar c}{240 d^4} A$.

### 4. General Relativity: Gravitational Waves
- **The Sandbox:** Inspiraling binary compact objects warping a live 3D spacetime lattice toward merger and ringdown.
- **The Math:** Quadrupole strain amplitude $h$ and live LIGO-style chirp waveform.
