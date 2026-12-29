mod bell;
mod kerr;
mod quantum;
mod relativity;

use wasm_bindgen::prelude::*;

/// Compute exact Kerr relativistic telemetry (15 values in documented fixed order).
#[wasm_bindgen]
pub fn compute_kerr_telemetry(
    mass_solar: f64,
    spin: f64,
    inclination_deg: f64,
    is_neutron_star: bool,
) -> Vec<f64> {
    kerr::compute_kerr_metrics(mass_solar, spin, inclination_deg, is_neutron_star).to_vec()
}

/// Trace an equatorial bundle of Kerr null geodesics using exact Boyer–Lindquist RK4.
#[wasm_bindgen]
pub fn trace_equatorial_rays(
    spin: f64,
    is_neutron_star: bool,
    num_rays: usize,
    max_steps: usize,
) -> Vec<f32> {
    kerr::trace_equatorial_rays(spin, is_neutron_star, num_rays, max_steps)
}

/// Kerr static limit (ergosphere) radius `r_ergo(theta) / r_s`.
#[wasm_bindgen]
pub fn kerr_ergosphere_rs(spin: f64, polar_angle_rad: f64) -> f64 {
    kerr::ergosphere_radius_rs(spin, polar_angle_rad)
}

/// Englert–Greenberger–Yasin fringe visibility `V = sqrt(1 - η²)`.
#[wasm_bindgen]
pub fn quantum_visibility(eta: f32) -> f32 {
    quantum::visibility_from_eta(eta)
}

/// WKB tunneling transmission estimate `T ≈ exp(-2 κ a)`.
#[wasm_bindgen]
pub fn quantum_wkb_transmission(barrier_ratio: f32, thickness: f32, k0: f32) -> f32 {
    quantum::wkb_tunneling_transmission(barrier_ratio, thickness, k0)
}

/// WebAssembly wrapper around the real-time 2D TDSE wave-packet solver.
#[wasm_bindgen]
pub struct QuantumWaveSim {
    core: quantum::QuantumSimCore,
}

#[wasm_bindgen]
impl QuantumWaveSim {
    #[wasm_bindgen(constructor)]
    pub fn new() -> QuantumWaveSim {
        QuantumWaveSim {
            core: quantum::QuantumSimCore::new(),
        }
    }

    pub fn grid_width(&self) -> usize {
        quantum::GRID_W
    }

    pub fn grid_height(&self) -> usize {
        quantum::GRID_H
    }

    pub fn configure(
        &mut self,
        mode: u8,
        k0: f32,
        slit_width: f32,
        slit_sep: f32,
        barrier_ratio: f32,
        barrier_thickness: usize,
    ) {
        self.core
            .configure(mode, k0, slit_width, slit_sep, barrier_ratio, barrier_thickness);
    }

    pub fn reset(&mut self) {
        self.core.reset();
    }

    pub fn clear_detector(&mut self) {
        self.core.clear_detector();
    }

    pub fn trigger_pulse(&mut self) {
        self.core.trigger_pulse();
    }

    pub fn step(&mut self, substeps: usize, eta: f32) {
        self.core.step(substeps, eta);
    }

    pub fn sample_detector_hits(&mut self, count: usize) -> Vec<f32> {
        self.core.sample_detector_hits(count)
    }

    pub fn texture_ptr(&self) -> *const u8 {
        self.core.texture_ptr()
    }

    pub fn texture_len(&self) -> usize {
        self.core.texture_len()
    }

    pub fn detector_ptr(&self) -> *const f32 {
        self.core.detector_ptr()
    }

    pub fn detector_len(&self) -> usize {
        self.core.detector_len()
    }

    pub fn histogram_ptr(&self) -> *const u32 {
        self.core.histogram_ptr()
    }

    pub fn histogram_len(&self) -> usize {
        self.core.histogram_len()
    }

    pub fn visibility(&self, eta: f32) -> f32 {
        quantum::visibility_from_eta(eta)
    }

    pub fn distinguishability(&self, eta: f32) -> f32 {
        eta.clamp(0.0, 1.0)
    }

    pub fn transmitted_prob(&self) -> f32 {
        self.core.transmitted_prob()
    }

    pub fn reflected_prob(&self) -> f32 {
        self.core.reflected_prob()
    }

    pub fn carrier_energy(&self) -> f32 {
        self.core.carrier_energy()
    }

    pub fn sim_time(&self) -> f32 {
        self.core.sim_time()
    }
}

impl Default for QuantumWaveSim {
    fn default() -> Self {
        Self::new()
    }
}

/// Compute exact Bell/CHSH analytical telemetry (10 values in fixed order).
#[wasm_bindgen]
pub fn compute_bell_telemetry(
    mode: u8,
    a_deg: f64,
    a_prime_deg: f64,
    b_deg: f64,
    b_prime_deg: f64,
    purity: f64,
) -> Vec<f64> {
    bell::compute_bell_metrics(mode, a_deg, a_prime_deg, b_deg, b_prime_deg, purity).to_vec()
}

/// WebAssembly wrapper around the two-qubit Bell/CHSH Monte Carlo simulator.
#[wasm_bindgen]
pub struct BellChshSim {
    core: bell::BellSimCore,
}

#[wasm_bindgen]
impl BellChshSim {
    #[wasm_bindgen(constructor)]
    pub fn new() -> BellChshSim {
        BellChshSim {
            core: bell::BellSimCore::new(),
        }
    }

    pub fn configure(
        &mut self,
        mode: u8,
        a_deg: f64,
        a_prime_deg: f64,
        b_deg: f64,
        b_prime_deg: f64,
        purity: f64,
    ) {
        self.core
            .configure(mode, a_deg, a_prime_deg, b_deg, b_prime_deg, purity);
    }

    pub fn clear(&mut self) {
        self.core.clear();
    }

    pub fn sample_trials(&mut self, count: usize, chsh_round_robin: bool) -> Vec<f32> {
        self.core.sample_trials(count, chsh_round_robin)
    }

    pub fn counts_ptr(&self) -> *const u32 {
        self.core.counts_ptr()
    }

    pub fn counts_len(&self) -> usize {
        self.core.counts_len()
    }

    pub fn empirical_stats(&self) -> Vec<f64> {
        self.core.empirical_stats().to_vec()
    }
}

impl Default for BellChshSim {
    fn default() -> Self {
        Self::new()
    }
}

/// Compute exact Special Relativity telemetry (12 values in fixed order).
#[wasm_bindgen]
pub fn compute_sr_telemetry(beta: f64, rest_length: f64, proper_lifetime: f64) -> Vec<f64> {
    relativity::compute_sr_metrics(beta, rest_length, proper_lifetime).to_vec()
}

/// Evaluate exact 4-quarter constant-proper-acceleration Twin Round-Trip state (8 values).
#[wasm_bindgen]
pub fn compute_twin_mission_state(
    progress: f64,
    peak_beta: f64,
    target_dist_ly: f64,
) -> Vec<f64> {
    relativity::compute_twin_mission(progress, peak_beta, target_dist_ly).to_vec()
}
