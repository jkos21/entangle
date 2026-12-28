//! Real-time 2D Time-Dependent Schrödinger Equation (TDSE) solver using
//! Visscher (1991) staggered-leapfrog symplectic FDTD in units `ħ = 1, 2m = 1`:
//!
//! `i ∂_t ψ = (-∇² + V(x, y)) ψ`
//!
//! Maintains two coupled path channels (`ψ₁`, `ψ₂`) in Double-Slit mode so a
//! continuous which-path detector coupling `η ∈ [0, 1]` evaluates the reduced
//! density matrix instantaneously:
//!
//! `ρ(x, y) = |ψ₁|² + |ψ₂|² + 2 √(1 - η²) Re(ψ₁* ψ₂)`

use std::f32::consts::PI;

pub const GRID_W: usize = 224;
pub const GRID_H: usize = 160;
const GRID_LEN: usize = GRID_W * GRID_H;
const HIST_BINS: usize = 80;

const DT: f32 = 0.13; // Strictly inside 2D leapfrog stability limit 2 / (8 + V_max) ≈ 0.192
const SOURCE_X: usize = 20;
const SLIT_BARRIER_X: usize = 64;
const SLIT_BARRIER_THICKNESS: usize = 5;
const TUNNEL_BARRIER_X: usize = 96;
const DETECTOR_X_START: usize = 178;
const DETECTOR_X_END: usize = 186;

const MODE_DOUBLE_SLIT: u8 = 0;
const MODE_SINGLE_SLIT: u8 = 1;
const MODE_TUNNELING: u8 = 2;

pub struct QuantumSimCore {
    mode: u8,
    k0: f32,
    slit_width: f32,
    slit_sep: f32,
    barrier_ratio: f32,
    barrier_thickness: usize,

    // Channel 1 (upper slit / single slit / tunneling)
    re1: Vec<f32>,
    im1: Vec<f32>,
    pot1: Vec<f32>,

    // Channel 2 (lower slit in double-slit mode)
    re2: Vec<f32>,
    im2: Vec<f32>,
    pot2: Vec<f32>,

    // Display potential (shows actual wall with both slits)
    pot_display: Vec<f32>,
    // Boundary sponge damping factor in (0, 1]
    sponge: Vec<f32>,

    // Output buffers (zero-copy views in JS)
    rgba_tex: Vec<u8>,
    detector_profile: Vec<f32>,
    histogram: Vec<u32>,

    // Evolution state
    sim_time: f32,
    pulse_active: bool,
    transmitted_prob: f32,
    reflected_prob: f32,
    rng_state: u64,
}

impl QuantumSimCore {
    pub fn new() -> Self {
        let mut sim = Self {
            mode: MODE_DOUBLE_SLIT,
            k0: 0.78,
            slit_width: 9.0,
            slit_sep: 28.0,
            barrier_ratio: 1.25,
            barrier_thickness: 8,
            re1: vec![0.0; GRID_LEN],
            im1: vec![0.0; GRID_LEN],
            pot1: vec![0.0; GRID_LEN],
            re2: vec![0.0; GRID_LEN],
            im2: vec![0.0; GRID_LEN],
            pot2: vec![0.0; GRID_LEN],
            pot_display: vec![0.0; GRID_LEN],
            sponge: vec![1.0; GRID_LEN],
            rgba_tex: vec![0; GRID_LEN * 4],
            detector_profile: vec![0.0; GRID_H],
            histogram: vec![0; HIST_BINS],
            sim_time: 0.0,
            pulse_active: false,
            transmitted_prob: 0.0,
            reflected_prob: 0.0,
            rng_state: 0x9E37_79B9_7F4A_7C15,
        };
        sim.build_sponge(true);
        sim.rebuild_potentials();
        sim.seed_initial_wave();
        sim
    }

    /// Exact lattice dispersion kinetic energy `E(k₀) = 2 (1 - cos k₀)`.
    #[inline]
    pub fn carrier_energy(&self) -> f32 {
        2.0 * (1.0 - self.k0.cos())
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
        self.mode = mode.min(MODE_TUNNELING);
        self.k0 = k0.clamp(0.42, 1.2);
        self.slit_width = slit_width.clamp(4.0, 22.0);
        self.slit_sep = slit_sep.clamp(14.0, 56.0);
        self.barrier_ratio = barrier_ratio.clamp(0.25, 2.5);
        self.barrier_thickness = barrier_thickness.clamp(3, 18);

        self.build_sponge(self.mode != MODE_TUNNELING);
        self.rebuild_potentials();
        self.clear_fields();
        self.clear_detector();
        self.seed_initial_wave();
    }

    pub fn reset(&mut self) {
        self.clear_fields();
        self.clear_detector();
        self.seed_initial_wave();
    }

    pub fn clear_detector(&mut self) {
        self.histogram.fill(0);
    }

    pub fn trigger_pulse(&mut self) {
        self.clear_fields();
        self.pulse_active = true;
        self.inject_gaussian_packet(44.0, GRID_H as f32 * 0.5, 11.5, 22.0, self.k0);
        self.update_outputs(0.0);
    }

    fn clear_fields(&mut self) {
        self.re1.fill(0.0);
        self.im1.fill(0.0);
        self.re2.fill(0.0);
        self.im2.fill(0.0);
        self.detector_profile.fill(0.0);
        self.sim_time = 0.0;
        self.transmitted_prob = 0.0;
        self.reflected_prob = 0.0;
        self.pulse_active = false;
    }

    fn build_sponge(&mut self, absorb_left: bool) {
        let margin_y = 14.0_f32;
        let margin_r = 16.0_f32;
        let margin_l = 12.0_f32;

        for y in 0..GRID_H {
            for x in 0..GRID_W {
                let mut damp = 1.0_f32;

                let dy_top = y as f32;
                let dy_bot = (GRID_H - 1 - y) as f32;
                let dy = dy_top.min(dy_bot);
                if dy < margin_y {
                    let s = 1.0 - dy / margin_y;
                    damp *= 1.0 - 0.14 * s * s;
                }

                let dx_r = (GRID_W - 1 - x) as f32;
                if dx_r < margin_r {
                    let s = 1.0 - dx_r / margin_r;
                    damp *= 1.0 - 0.16 * s * s;
                }

                if absorb_left {
                    let dx_l = x as f32;
                    if dx_l < margin_l {
                        let s = 1.0 - dx_l / margin_l;
                        damp *= 1.0 - 0.14 * s * s;
                    }
                }

                self.sponge[y * GRID_W + x] = damp;
            }
        }
    }

    fn rebuild_potentials(&mut self) {
        self.pot1.fill(0.0);
        self.pot2.fill(0.0);
        self.pot_display.fill(0.0);

        let cy = GRID_H as f32 * 0.5;
        let half_w = self.slit_width * 0.5;
        let half_sep = self.slit_sep * 0.5;

        match self.mode {
            MODE_DOUBLE_SLIT => {
                let v_wall = 2.2_f32;
                let y1 = cy - half_sep;
                let y2 = cy + half_sep;
                for y in 0..GRID_H {
                    let yf = y as f32;
                    let in_slit1 = (yf - y1).abs() <= half_w;
                    let in_slit2 = (yf - y2).abs() <= half_w;
                    for x in SLIT_BARRIER_X..(SLIT_BARRIER_X + SLIT_BARRIER_THICKNESS) {
                        let idx = y * GRID_W + x;
                        self.pot1[idx] = if in_slit1 { 0.0 } else { v_wall };
                        self.pot2[idx] = if in_slit2 { 0.0 } else { v_wall };
                        self.pot_display[idx] = if in_slit1 || in_slit2 { 0.0 } else { v_wall };
                    }
                }
            }
            MODE_SINGLE_SLIT => {
                let v_wall = 2.2_f32;
                for y in 0..GRID_H {
                    let yf = y as f32;
                    let in_slit = (yf - cy).abs() <= half_w;
                    for x in SLIT_BARRIER_X..(SLIT_BARRIER_X + SLIT_BARRIER_THICKNESS) {
                        let idx = y * GRID_W + x;
                        let val = if in_slit { 0.0 } else { v_wall };
                        self.pot1[idx] = val;
                        self.pot2[idx] = val;
                        self.pot_display[idx] = val;
                    }
                }
            }
            _ => {
                let v0 = (self.barrier_ratio * self.carrier_energy()).clamp(0.05, 2.5);
                for y in 0..GRID_H {
                    for x in TUNNEL_BARRIER_X..(TUNNEL_BARRIER_X + self.barrier_thickness) {
                        let idx = y * GRID_W + x;
                        self.pot1[idx] = v0;
                        self.pot2[idx] = v0;
                        self.pot_display[idx] = v0;
                    }
                }
            }
        }
    }

    fn seed_initial_wave(&mut self) {
        if self.mode == MODE_TUNNELING {
            self.pulse_active = true;
            self.inject_gaussian_packet(44.0, GRID_H as f32 * 0.5, 11.5, 24.0, self.k0);
            self.update_outputs(0.0);
        } else {
            self.pulse_active = false;
            // Warm up so the wavefield reaches the slits and fills the interference zone.
            self.step(920, 0.0);
        }
    }

    fn inject_gaussian_packet(&mut self, cx: f32, cy: f32, sx: f32, sy: f32, k0: f32) {
        let mut norm_sq = 0.0_f64;
        let inv_2sx2 = 0.5 / (sx * sx);
        let inv_2sy2 = 0.5 / (sy * sy);

        for y in 1..(GRID_H - 1) {
            let dy = y as f32 - cy;
            for x in 1..(GRID_W - 1) {
                let dx = x as f32 - cx;
                let env = (-dx * dx * inv_2sx2 - dy * dy * inv_2sy2).exp();
                let phase = k0 * dx;
                let r = env * phase.cos();
                let i = env * (phase - 0.5 * self.carrier_energy() * DT).sin();
                let idx = y * GRID_W + x;
                self.re1[idx] = r;
                self.im1[idx] = i;
                norm_sq += (r * r + i * i) as f64;
            }
        }

        if norm_sq > 0.0 {
            let inv_norm = (1.0 / norm_sq.sqrt()) as f32;
            for idx in 0..GRID_LEN {
                self.re1[idx] *= inv_norm;
                self.im1[idx] *= inv_norm;
            }
        }
    }

    fn drive_continuous_source(&mut self) {
        let omega = self.carrier_energy();
        let cy = GRID_H as f32 * 0.5;
        let sigma_y = if self.mode == MODE_DOUBLE_SLIT {
            (self.slit_sep * 0.85).max(24.0)
        } else {
            22.0
        };
        let inv_2s2 = 0.5 / (sigma_y * sigma_y);
        let phase_r = (-omega * self.sim_time).cos();
        let phase_i = (-omega * (self.sim_time + 0.5 * DT)).sin();

        // Two-column soft source launches predominantly right-moving wave `e^{i(k0 x - ω t)}`.
        for col in 0..2 {
            let x = SOURCE_X + col;
            let spatial = if col == 0 { 0.0 } else { self.k0 };
            let (sc, ss) = (spatial.cos(), spatial.sin());
            let sr = 0.14 * (phase_r * sc - phase_i * ss);
            let si = 0.14 * (phase_r * ss + phase_i * sc);
            let blend = if col == 0 { 0.35 } else { 0.25 };

            for y in 16..(GRID_H - 16) {
                let dy = y as f32 - cy;
                let env = (-dy * dy * inv_2s2).exp();
                let idx = y * GRID_W + x;
                self.re1[idx] = self.re1[idx] * (1.0 - blend) + sr * env;
                self.im1[idx] = self.im1[idx] * (1.0 - blend) + si * env;
                if self.mode == MODE_DOUBLE_SLIT {
                    self.re2[idx] = self.re2[idx] * (1.0 - blend) + sr * env;
                    self.im2[idx] = self.im2[idx] * (1.0 - blend) + si * env;
                }
            }
        }
    }

    #[inline]
    fn leapfrog_channel(re: &mut [f32], im: &mut [f32], pot: &[f32], sponge: &[f32]) {
        // Half-kick real part using imaginary part.
        for y in 1..(GRID_H - 1) {
            let row = y * GRID_W;
            for x in 1..(GRID_W - 1) {
                let i = row + x;
                let lap = im[i + 1] + im[i - 1] + im[i + GRID_W] + im[i - GRID_W] - 4.0 * im[i];
                re[i] += DT * (-lap + pot[i] * im[i]);
            }
        }
        // Full-kick imaginary part using updated real part.
        for y in 1..(GRID_H - 1) {
            let row = y * GRID_W;
            for x in 1..(GRID_W - 1) {
                let i = row + x;
                let lap = re[i + 1] + re[i - 1] + re[i + GRID_W] + re[i - GRID_W] - 4.0 * re[i];
                im[i] -= DT * (-lap + pot[i] * re[i]);
            }
        }
        // Absorbing boundary sponge (prevents edge reflections).
        for i in 0..GRID_LEN {
            let d = sponge[i];
            if d < 1.0 {
                re[i] *= d;
                im[i] *= d;
            }
        }
    }

    pub fn step(&mut self, substeps: usize, eta: f32) {
        let clamped_eta = eta.clamp(0.0, 1.0);
        let is_double = self.mode == MODE_DOUBLE_SLIT;

        for _ in 0..substeps {
            if !self.pulse_active && self.mode != MODE_TUNNELING {
                self.drive_continuous_source();
            }

            Self::leapfrog_channel(&mut self.re1, &mut self.im1, &self.pot1, &self.sponge);
            if is_double {
                Self::leapfrog_channel(&mut self.re2, &mut self.im2, &self.pot2, &self.sponge);
            }

            self.sim_time += DT;
        }

        // Auto-relaunch tunneling wave packet once it largely leaves or settles.
        if self.mode == MODE_TUNNELING && self.pulse_active && self.sim_time > 110.0 {
            let total = self.total_norm_channel1();
            if total < 0.08 {
                self.trigger_pulse();
                return;
            }
        }

        self.update_outputs(clamped_eta);
    }

    pub fn total_norm_channel1(&self) -> f32 {
        let mut sum = 0.0_f64;
        for i in 0..GRID_LEN {
            sum += (self.re1[i] * self.re1[i] + self.im1[i] * self.im1[i]) as f64;
        }
        sum as f32
    }

    fn update_outputs(&mut self, eta: f32) {
        let visibility = (1.0 - eta * eta).max(0.0).sqrt();
        let is_double = self.mode == MODE_DOUBLE_SLIT;
        let barrier_right = if self.mode == MODE_TUNNELING {
            TUNNEL_BARRIER_X + self.barrier_thickness
        } else {
            SLIT_BARRIER_X + SLIT_BARRIER_THICKNESS
        };

        // Compute normalization scale for crisp visual brightness.
        let mut peak_rho = 1e-6_f32;
        let mut left_norm = 0.0_f64;
        let mut right_norm = 0.0_f64;

        for y in 0..GRID_H {
            let row = y * GRID_W;
            for x in 0..GRID_W {
                let i = row + x;
                let rho = self.density_at(i, x, barrier_right, is_double, visibility);
                if rho > peak_rho {
                    peak_rho = rho;
                }
                if x < TUNNEL_BARRIER_X {
                    left_norm += rho as f64;
                } else if x > barrier_right {
                    right_norm += rho as f64;
                }
            }
        }

        let total_lr = (left_norm + right_norm).max(1e-9);
        self.reflected_prob = (left_norm / total_lr) as f32;
        self.transmitted_prob = (right_norm / total_lr) as f32;

        // Slightly boost amplitude past the barrier so interference fringes and
        // faint tunneling waves read clearly without washing out the incident beam.
        let inv_peak_sqrt = 1.0 / peak_rho.sqrt().max(1e-4);

        for y in 0..GRID_H {
            let row = y * GRID_W;
            for x in 0..GRID_W {
                let i = row + x;
                let rho = self.density_at(i, x, barrier_right, is_double, visibility);
                let boost = if self.mode == MODE_TUNNELING && x > barrier_right {
                    2.6
                } else if x > barrier_right {
                    2.1
                } else {
                    1.0
                };
                let amp = (rho.sqrt() * inv_peak_sqrt * boost).clamp(0.0, 1.0);

                // Phase angle for complex phase-hue visualization.
                let (pr, pi) = if is_double && x > barrier_right {
                    (self.re1[i] + self.re2[i], self.im1[i] + self.im2[i])
                } else {
                    (self.re1[i], self.im1[i])
                };
                let phase_norm = (pi.atan2(pr) + PI) / (2.0 * PI);
                let coh_byte = if is_double && x > barrier_right {
                    (visibility * 255.0).clamp(0.0, 255.0) as u8
                } else {
                    255
                };
                let pot_byte = ((self.pot_display[i] / 2.4).clamp(0.0, 1.0) * 255.0) as u8;

                let o = i * 4;
                self.rgba_tex[o] = (amp * 255.0).clamp(0.0, 255.0) as u8;
                self.rgba_tex[o + 1] = (phase_norm * 255.0).clamp(0.0, 255.0) as u8;
                self.rgba_tex[o + 2] = coh_byte;
                self.rgba_tex[o + 3] = pot_byte;
            }
        }

        // Update vertical detector plate probability profile.
        let mut max_det = 1e-9_f32;
        for y in 0..GRID_H {
            let mut acc = 0.0_f32;
            for x in DETECTOR_X_START..DETECTOR_X_END {
                acc += self.density_at(y * GRID_W + x, x, barrier_right, is_double, visibility);
            }
            let mean = acc / (DETECTOR_X_END - DETECTOR_X_START) as f32;
            self.detector_profile[y] = mean;
            if mean > max_det {
                max_det = mean;
            }
        }
        let inv_max = 1.0 / max_det;
        for v in &mut self.detector_profile {
            *v *= inv_max;
        }
    }

    #[inline]
    fn density_at(
        &self,
        idx: usize,
        x: usize,
        barrier_right: usize,
        is_double: bool,
        visibility: f32,
    ) -> f32 {
        if is_double && x > barrier_right {
            let p1 = self.re1[idx] * self.re1[idx] + self.im1[idx] * self.im1[idx];
            let p2 = self.re2[idx] * self.re2[idx] + self.im2[idx] * self.im2[idx];
            let cross = self.re1[idx] * self.re2[idx] + self.im1[idx] * self.im2[idx];
            (p1 + p2 + 2.0 * visibility * cross).max(0.0)
        } else {
            (self.re1[idx] * self.re1[idx] + self.im1[idx] * self.im1[idx]).max(0.0)
        }
    }

    #[inline]
    fn next_rand_f32(&mut self) -> f32 {
        let mut x = self.rng_state;
        x ^= x << 13;
        x ^= x >> 7;
        x ^= x << 17;
        self.rng_state = x;
        ((x >> 40) as f32) / ((1u64 << 24) as f32)
    }

    /// Inverse-CDF Born-rule sampling over the live detector plate profile.
    pub fn sample_detector_hits(&mut self, count: usize) -> Vec<f32> {
        let mut total = 0.0_f32;
        for &p in &self.detector_profile {
            total += p;
        }
        if total <= 1e-6 || count == 0 {
            return Vec::new();
        }

        let mut cdf = Vec::with_capacity(GRID_H);
        let mut running = 0.0_f32;
        for &p in &self.detector_profile {
            running += p / total;
            cdf.push(running);
        }

        let mut hits = Vec::with_capacity(count);
        for _ in 0..count {
            let r = self.next_rand_f32();
            let y_idx = cdf
                .partition_point(|&v| v < r)
                .min(GRID_H - 1);
            let jitter = self.next_rand_f32() - 0.5;
            let y_norm = ((y_idx as f32 + jitter) / (GRID_H as f32 - 1.0)).clamp(0.0, 1.0);
            hits.push(y_norm);

            let bin = ((y_norm * (HIST_BINS as f32 - 1.0)).round() as usize).min(HIST_BINS - 1);
            self.histogram[bin] = self.histogram[bin].saturating_add(1);
        }
        hits
    }

    pub fn texture_ptr(&self) -> *const u8 {
        self.rgba_tex.as_ptr()
    }

    pub fn texture_len(&self) -> usize {
        self.rgba_tex.len()
    }

    pub fn detector_ptr(&self) -> *const f32 {
        self.detector_profile.as_ptr()
    }

    pub fn detector_len(&self) -> usize {
        self.detector_profile.len()
    }

    pub fn histogram_ptr(&self) -> *const u32 {
        self.histogram.as_ptr()
    }

    pub fn histogram_len(&self) -> usize {
        self.histogram.len()
    }

    pub fn transmitted_prob(&self) -> f32 {
        self.transmitted_prob
    }

    pub fn reflected_prob(&self) -> f32 {
        self.reflected_prob
    }

    pub fn sim_time(&self) -> f32 {
        self.sim_time
    }
}

/// Analytical Englert–Greenberger–Yasin visibility `V = sqrt(1 - η²)`.
#[inline]
pub fn visibility_from_eta(eta: f32) -> f32 {
    let e = eta.clamp(0.0, 1.0);
    (1.0 - e * e).max(0.0).sqrt()
}

/// Analytical WKB tunneling transmission estimate `T ≈ exp(-2 κ a)`.
#[inline]
pub fn wkb_tunneling_transmission(barrier_ratio: f32, thickness: f32, k0: f32) -> f32 {
    let e = 2.0 * (1.0 - k0.clamp(0.42, 1.2).cos());
    let v0 = barrier_ratio.max(0.0) * e;
    if v0 <= e {
        return 1.0;
    }
    let kappa = (v0 - e).sqrt();
    (-2.0 * kappa * thickness.max(0.0)).exp().clamp(0.0, 1.0)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn free_wave_packet_conserves_norm() {
        let mut sim = QuantumSimCore::new();
        sim.pot1.fill(0.0);
        sim.pot2.fill(0.0);
        sim.sponge.fill(1.0);
        sim.clear_fields();
        sim.pulse_active = true;
        sim.inject_gaussian_packet(80.0, 80.0, 10.0, 10.0, 0.55);

        let n0 = sim.total_norm_channel1();
        sim.step(200, 0.0);
        let n1 = sim.total_norm_channel1();
        let drift = (n1 - n0).abs() / n0;
        assert!(drift < 0.015, "norm drift too high: {drift}");
    }

    #[test]
    fn englert_duality_identity_and_fringe_collapse() {
        for &eta in &[0.0_f32, 0.25, 0.6, 0.85, 1.0] {
            let v = visibility_from_eta(eta);
            let sum = v * v + eta * eta;
            assert!((sum - 1.0).abs() < 1e-6, "V^2 + D^2 != 1 for eta={eta}");
        }

        let mut sim = QuantumSimCore::new();
        sim.configure(MODE_DOUBLE_SLIT, 0.82, 8.0, 28.0, 1.25, 8);
        let prof_coh = sim.detector_profile.clone();

        sim.update_outputs(1.0);
        let prof_inc = sim.detector_profile.clone();

        // Measure local oscillation energy (sum of |diff| between adjacent samples).
        let osc_coh: f32 = prof_coh.windows(2).map(|w| (w[1] - w[0]).abs()).sum();
        let osc_inc: f32 = prof_inc.windows(2).map(|w| (w[1] - w[0]).abs()).sum();
        assert!(
            osc_coh > osc_inc * 1.4,
            "expected stronger fringes at eta=0 ({osc_coh}) than eta=1 ({osc_inc})"
        );
    }

    #[test]
    fn born_rule_sampler_populates_histogram() {
        let mut sim = QuantumSimCore::new();
        let hits = sim.sample_detector_hits(500);
        assert_eq!(hits.len(), 500);
        let total_hist: u32 = sim.histogram.iter().sum();
        assert_eq!(total_hist, 500);
        assert!(hits.iter().all(|&y| (0.0..=1.0).contains(&y)));
    }

    #[test]
    fn tunneling_transmission_decays_with_barrier_height_and_width() {
        let t_low = wkb_tunneling_transmission(1.15, 6.0, 0.78);
        let t_high = wkb_tunneling_transmission(1.80, 6.0, 0.78);
        let t_wide = wkb_tunneling_transmission(1.15, 14.0, 0.78);
        assert!(t_high < t_low);
        assert!(t_wide < t_low);
        assert!((wkb_tunneling_transmission(0.8, 10.0, 0.78) - 1.0).abs() < 1e-6);
    }
}
