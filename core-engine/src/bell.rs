//! Two-qubit Bell/CHSH entanglement and Local Hidden-Variable (LHV) simulator.
//!
//! Supports two source models:
//! - Mode `0`: Quantum singlet Werner state
//!   `ρ(p) = p |Ψ⁻⟩⟨Ψ⁻| + ((1 - p) / 4) I₄`, with `E(a, b) = -p cos(a - b)`.
//! - Mode `1`: Classical shared-axis Local Hidden-Variable source
//!   `λ ~ Uniform[0, 2π)` with `α = sgn(cos(a - λ))`, `β = -sgn(cos(b - λ))`,
//!   yielding `E_LHV(a, b) = p (-1 + 2 |Δθ| / π)` and strictly obeying `|S| ≤ 2`.

use std::f64::consts::{FRAC_1_SQRT_2, PI};

pub const MODE_QUANTUM_WERNER: u8 = 0;
pub const MODE_LHV_CLASSICAL: u8 = 1;
pub const COUNTS_LEN: usize = 16; // 4 CHSH pairs × 4 outcomes [++, +-, -+, --]
const MAX_RECENT_EVENTS: usize = 24;

#[inline]
fn wrap_abs_delta(theta_a: f64, theta_b: f64) -> f64 {
    let delta = (theta_a - theta_b).rem_euclid(2.0 * PI);
    if delta > PI {
        2.0 * PI - delta
    } else {
        delta
    }
}

#[inline]
pub fn correlation(mode: u8, theta_a: f64, theta_b: f64, purity: f64) -> f64 {
    let p = purity.clamp(0.0, 1.0);
    if mode == MODE_LHV_CLASSICAL {
        let abs_delta = wrap_abs_delta(theta_a, theta_b);
        p * (-1.0 + 2.0 * abs_delta / PI)
    } else {
        -p * (theta_a - theta_b).cos()
    }
}

/// Compute exact analytical Bell/CHSH telemetry (10 values in fixed order):
/// `[e00, e01, e10, e11, s_signed, s_abs, p_same_ab, p_opp_ab, werner_threshold, violates]`.
pub fn compute_bell_metrics(
    mode: u8,
    a_deg: f64,
    a_prime_deg: f64,
    b_deg: f64,
    b_prime_deg: f64,
    purity: f64,
) -> [f64; 10] {
    let p = purity.clamp(0.0, 1.0);
    let a = a_deg.to_radians();
    let a_p = a_prime_deg.to_radians();
    let b = b_deg.to_radians();
    let b_p = b_prime_deg.to_radians();

    let e00 = correlation(mode, a, b, p);
    let e01 = correlation(mode, a, b_p, p);
    let e10 = correlation(mode, a_p, b, p);
    let e11 = correlation(mode, a_p, b_p, p);

    let s_signed = e00 - e01 + e10 + e11;
    let s_abs = s_signed.abs();
    let p_same_ab = 0.5 * (1.0 + e00);
    let p_opp_ab = 0.5 * (1.0 - e00);
    let werner_threshold = FRAC_1_SQRT_2;
    let violates = if s_abs > 2.0 + 1e-9 { 1.0 } else { 0.0 };

    [
        e00,
        e01,
        e10,
        e11,
        s_signed,
        s_abs,
        p_same_ab,
        p_opp_ab,
        werner_threshold,
        violates,
    ]
}

pub struct BellSimCore {
    mode: u8,
    angles_rad: [f64; 4], // [a, a', b, b']
    purity: f64,
    counts: [u32; COUNTS_LEN],
    round_robin_idx: usize,
    rng_state: u64,
}

impl BellSimCore {
    pub fn new() -> Self {
        Self {
            mode: MODE_QUANTUM_WERNER,
            angles_rad: [
                0.0_f64.to_radians(),
                90.0_f64.to_radians(),
                45.0_f64.to_radians(),
                135.0_f64.to_radians(),
            ],
            purity: 1.0,
            counts: [0; COUNTS_LEN],
            round_robin_idx: 0,
            rng_state: 0x9E37_79B9_7F4A_7C15,
        }
    }

    #[inline]
    fn next_u64(&mut self) -> u64 {
        // XorShift64* PRNG (deterministic, fast, no external crates)
        let mut x = self.rng_state;
        x ^= x >> 12;
        x ^= x << 25;
        x ^= x >> 27;
        self.rng_state = x;
        x.wrapping_mul(0x2545_F491_4F6C_DD1D)
    }

    #[inline]
    fn next_f64(&mut self) -> f64 {
        ((self.next_u64() >> 11) as f64) * (1.0 / ((1u64 << 53) as f64))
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
        let clamped_mode = if mode == MODE_LHV_CLASSICAL {
            MODE_LHV_CLASSICAL
        } else {
            MODE_QUANTUM_WERNER
        };
        let clamped_purity = purity.clamp(0.0, 1.0);
        let next_angles = [
            a_deg.to_radians(),
            a_prime_deg.to_radians(),
            b_deg.to_radians(),
            b_prime_deg.to_radians(),
        ];

        let changed = self.mode != clamped_mode
            || (self.purity - clamped_purity).abs() > 1e-6
            || self
                .angles_rad
                .iter()
                .zip(next_angles.iter())
                .any(|(old, new)| (old - new).abs() > 1e-6);

        if changed {
            self.mode = clamped_mode;
            self.angles_rad = next_angles;
            self.purity = clamped_purity;
            self.clear();
        }
    }

    pub fn clear(&mut self) {
        self.counts = [0; COUNTS_LEN];
        self.round_robin_idx = 0;
    }

    #[inline]
    fn pair_angles(&self, setting: usize) -> (f64, f64) {
        match setting {
            0 => (self.angles_rad[0], self.angles_rad[2]), // (a, b)
            1 => (self.angles_rad[0], self.angles_rad[3]), // (a, b')
            2 => (self.angles_rad[1], self.angles_rad[2]), // (a', b)
            _ => (self.angles_rad[1], self.angles_rad[3]), // (a', b')
        }
    }

    #[inline]
    fn sample_pair(&mut self, theta_a: f64, theta_b: f64) -> (i8, i8) {
        if self.mode == MODE_LHV_CLASSICAL {
            if self.next_f64() < self.purity {
                let lambda = self.next_f64() * 2.0 * PI;
                let alpha = if (theta_a - lambda).cos() >= 0.0 {
                    1
                } else {
                    -1
                };
                let beta = if (theta_b - lambda).cos() >= 0.0 {
                    -1
                } else {
                    1
                };
                (alpha, beta)
            } else {
                let alpha = if self.next_f64() < 0.5 { 1 } else { -1 };
                let beta = if self.next_f64() < 0.5 { 1 } else { -1 };
                (alpha, beta)
            }
        } else {
            let cos_diff = (theta_a - theta_b).cos();
            let p_pp = 0.25 * (1.0 - self.purity * cos_diff);
            let p_pm = 0.25 * (1.0 + self.purity * cos_diff);
            let u = self.next_f64();
            if u < p_pp {
                (1, 1)
            } else if u < p_pp + p_pm {
                (1, -1)
            } else if u < p_pp + 2.0 * p_pm {
                (-1, 1)
            } else {
                (-1, -1)
            }
        }
    }

    /// Emit `count` entangled/hidden-variable pairs, accumulating into the 4×4
    /// coincidence tally buffer. Returns up to 24 recent triples
    /// `[setting, alpha, beta]`.
    pub fn sample_trials(&mut self, count: usize, chsh_round_robin: bool) -> Vec<f32> {
        let emit_start = count.saturating_sub(MAX_RECENT_EVENTS);
        let mut recent = Vec::with_capacity(count.min(MAX_RECENT_EVENTS) * 3);

        for i in 0..count {
            let setting = if chsh_round_robin {
                let s = self.round_robin_idx;
                self.round_robin_idx = (self.round_robin_idx + 1) & 3;
                s
            } else {
                0
            };

            let (theta_a, theta_b) = self.pair_angles(setting);
            let (alpha, beta) = self.sample_pair(theta_a, theta_b);

            let bucket = match (alpha, beta) {
                (1, 1) => 0,
                (1, -1) => 1,
                (-1, 1) => 2,
                _ => 3,
            };
            self.counts[setting * 4 + bucket] =
                self.counts[setting * 4 + bucket].saturating_add(1);

            if i >= emit_start {
                recent.push(setting as f32);
                recent.push(alpha as f32);
                recent.push(beta as f32);
            }
        }

        recent
    }

    pub fn counts_ptr(&self) -> *const u32 {
        self.counts.as_ptr()
    }

    pub fn counts_len(&self) -> usize {
        COUNTS_LEN
    }

    /// Empirical statistics across the 4 CHSH settings (10 values in fixed order):
    /// `[e0_hat, e1_hat, e2_hat, e3_hat, s_signed_hat, s_abs_hat, sigma_s, total_trials, alice_up_frac, bob_up_frac]`.
    pub fn empirical_stats(&self) -> [f64; 10] {
        let mut e_hat = [0.0_f64; 4];
        let mut var_sum = 0.0_f64;
        let mut total = 0u64;
        let mut alice_up = 0u64;
        let mut bob_up = 0u64;

        for k in 0..4 {
            let base = k * 4;
            let n_pp = self.counts[base] as u64;
            let n_pm = self.counts[base + 1] as u64;
            let n_mp = self.counts[base + 2] as u64;
            let n_mm = self.counts[base + 3] as u64;
            let n_k = n_pp + n_pm + n_mp + n_mm;
            total += n_k;
            alice_up += n_pp + n_pm;
            bob_up += n_pp + n_mp;

            if n_k > 0 {
                let sum = (n_pp + n_mm) as f64 - (n_pm + n_mp) as f64;
                let ek = sum / (n_k as f64);
                e_hat[k] = ek;
                var_sum += (1.0 - ek * ek).max(0.0) / (n_k as f64);
            }
        }

        let s_signed_hat = e_hat[0] - e_hat[1] + e_hat[2] + e_hat[3];
        let s_abs_hat = s_signed_hat.abs();
        let sigma_s = var_sum.sqrt();
        let (alice_up_frac, bob_up_frac) = if total > 0 {
            let denom = total as f64;
            (alice_up as f64 / denom, bob_up as f64 / denom)
        } else {
            (0.5, 0.5)
        };

        [
            e_hat[0],
            e_hat[1],
            e_hat[2],
            e_hat[3],
            s_signed_hat,
            s_abs_hat,
            sigma_s,
            total as f64,
            alice_up_frac,
            bob_up_frac,
        ]
    }
}

impl Default for BellSimCore {
    fn default() -> Self {
        Self::new()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn quantum_tsirelson_bound_and_werner_threshold() {
        let m = compute_bell_metrics(MODE_QUANTUM_WERNER, 0.0, 90.0, 45.0, 135.0, 1.0);
        let tsirelson = 2.0 * 2.0_f64.sqrt();
        assert!((m[5] - tsirelson).abs() < 1e-10, "expected |S|=2√2, got {}", m[5]);
        assert_eq!(m[9], 1.0);

        let threshold = FRAC_1_SQRT_2;
        let at_thresh = compute_bell_metrics(MODE_QUANTUM_WERNER, 0.0, 90.0, 45.0, 135.0, threshold);
        assert!((at_thresh[5] - 2.0).abs() < 1e-10);
        assert_eq!(at_thresh[9], 0.0);

        let below = compute_bell_metrics(MODE_QUANTUM_WERNER, 0.0, 90.0, 45.0, 135.0, 0.65);
        assert!(below[5] < 2.0);
        assert_eq!(below[9], 0.0);
    }

    #[test]
    fn lhv_strictly_obeys_bell_bound_across_angles() {
        let angles = [0.0, 22.5, 45.0, 67.5, 90.0, 135.0, 180.0];
        for &a in &angles {
            for &ap in &angles {
                for &b in &angles {
                    for &bp in &angles {
                        let m = compute_bell_metrics(MODE_LHV_CLASSICAL, a, ap, b, bp, 1.0);
                        assert!(
                            m[5] <= 2.0 + 1e-9,
                            "LHV violated Bell bound |S|={} at ({a},{ap},{b},{bp})",
                            m[5]
                        );
                    }
                }
            }
        }

        // At Tsirelson angles LHV saturates exact ceiling |S| = 2.0
        let ceiling = compute_bell_metrics(MODE_LHV_CLASSICAL, 0.0, 90.0, 45.0, 135.0, 1.0);
        assert!((ceiling[5] - 2.0).abs() < 1e-10);
    }

    #[test]
    fn monte_carlo_converges_and_preserves_no_signaling_marginals() {
        let mut sim = BellSimCore::new();
        sim.configure(MODE_QUANTUM_WERNER, 0.0, 90.0, 45.0, 135.0, 1.0);
        let recent = sim.sample_trials(40_000, true);
        assert_eq!(recent.len(), MAX_RECENT_EVENTS * 3);

        let s = sim.empirical_stats();
        let tsirelson = 2.0 * 2.0_f64.sqrt();
        assert_eq!(s[7], 40_000.0);
        assert!((s[5] - tsirelson).abs() < 0.06, "QM |S_hat|={} far from 2√2", s[5]);
        assert!((s[8] - 0.5).abs() < 0.02, "Alice marginal {} drifted from 0.5", s[8]);
        assert!((s[9] - 0.5).abs() < 0.02, "Bob marginal {} drifted from 0.5", s[9]);

        // Switch to LHV and verify tallies reset cleanly and converge near 2.0
        sim.configure(MODE_LHV_CLASSICAL, 0.0, 90.0, 45.0, 135.0, 1.0);
        assert_eq!(sim.empirical_stats()[7], 0.0);
        sim.sample_trials(40_000, true);
        let lhv = sim.empirical_stats();
        assert!((lhv[5] - 2.0).abs() < 0.06, "LHV |S_hat|={} far from 2.0", lhv[5]);
    }
}
