# Harvested WGSL Kerr Black Hole & Pulsar Raymarching Reference

Harvested from retired `jkos21/black-hole-simulator` (`src/shaders/blackhole.wgsl` and `src/main.ts`) on 2026-12-23 prior to repository archival, for integration into `entangle`'s Kerr Gravitational Lensing sandbox (`EXPERIMENT_UPGRADES_SPEC.md`).

## Contents

- `blackhole.wgsl`: Fullscreen WGSL relativistic raymarching function (`wgslFn` compatible) supporting exact Kerr vs. approximate Schwarzschild/Kerr metric toggling, accretion disk blackbody temperature/Doppler beaming, relativistic polar jets, and neutron star / pulsar magnetosphere rendering.
- `main.reference.ts`: Reference Three.js `WebGPURenderer` + TSL (`wgslFn`, `MeshBasicNodeMaterial`) setup showing camera basis construction (`cameraPos`, `cameraDir`, `cameraUp`, `cameraRight`) and uniform parameter ranges (`spin`, `mass`, `diskBrightness`, `diskTemp`, `jetIntensity`, `jetSpread`, `pulsarSpeed`, `exactKerr`).
