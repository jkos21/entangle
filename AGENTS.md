# Entangle — Repository Guidelines

## 1. Core Pedagogy ("Experiment-First")
- Drop users directly into an interactive physics sandbox rather than a wall of equations.
- Reveal equations on demand via the non-blocking `MathReveal` split-stage panel, substituting live simulation values and exact Rust/WASM telemetry directly into KaTeX formulas.
- Pair qualitative controls with curated 1-click discovery presets so remarkable regimes (photon rings, pulsar beaming, quantum decoherence, sub-barrier tunneling) are immediately reachable.

## 2. Hybrid Architecture: Rust/WASM + WebGL2 (`#version 300 es`)
- **Rust / WebAssembly (`core-engine/`):**
  - `src/kerr.rs`: Exact analytical Kerr black hole & neutron star solver (horizon $r_+$, ergosphere $r_{\text{ergo}}$, Bardeen–Press–Teukolsky prograde/retrograde $r_{\text{ISCO}}^\pm$, photon sphere $r_{\text{ph}}^\pm$, critical impact parameters $b_{\text{crit}}^\pm$, Doppler/gravitational shift telemetry) plus a 2D equatorial RK4 null-geodesic ray-bundle tracer for pedagogical trajectory overlays.
  - `src/quantum.rs`: Real-time 2D Time-Dependent Schrödinger Equation (TDSE) solver using Visscher (1991) staggered-leapfrog symplectic FDTD on a two-channel density-matrix grid (`Double Slit`, `Single Slit`, `Quantum Tunneling`), continuous which-path decoherence $\eta \in [0, 1]$, and Born-rule inverse-CDF single-particle detector sampling.
- **WebGL2 (`#version 300 es`, zero Three.js dependency):**
  - Fullscreen shaders compile **once** on mount. Live slider and camera state flow through `useRef` uniforms (`0` shader recompiles during interaction), with complete resource cleanup (`deleteProgram`, `deleteBuffer`, `deleteTexture`, `free()` on WASM instances) on unmount.
  - Always reconstruct WASM typed-array views (`new Uint8Array(memory.buffer, ptr, len)`) inside the frame loop in case WebAssembly linear memory grows.
- **TypeScript Rules:**
  - `tsconfig.app.json` enforces `"erasableSyntaxOnly": true` and `"verbatimModuleSyntax": true`. Never use `enum` or constructor parameter properties; always use `import type { ... }` for type-only imports.

## 3. Security, CSP & Cross-Origin Isolation
- Static CDN hosting enforces strict `wasm-isolation` headers:
  - `Cross-Origin-Opener-Policy: same-origin`
  - `Cross-Origin-Embedder-Policy: require-corp`
  - `Content-Security-Policy: default-src 'self'; connect-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self' blob:;`
- **Zero inline `<script>` tags** in `index.html`, zero external CDN font/script references (KaTeX `.woff2` fonts and `.wasm` binaries are self-hosted via Vite bundling).
- Never commit cloud account IDs, role ARNs, bucket names, distribution IDs, DNS zone IDs, or personal/local filesystem paths.

## 4. Verification
- Single authoritative check:
  ```bash
  npm run verify
  ```
  Runs `cargo test`, `wasm-pack build`, `tsc -b`, `oxlint`, `vite build`, and Node WASM/hygiene tests (`node --test tests/*.test.ts`).
