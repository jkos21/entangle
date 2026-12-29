//! Exact Poincaré–Lorentz Special Relativity kinematics and proper-acceleration
//! Twin Round-Trip mission solver in natural units (`c = 1`).

/// Compute exact Special Relativity telemetry (12 values in fixed order):
/// `[beta, gamma, rapidity, contracted_length, coord_transit, proper_transit,
///   doppler_forward, doppler_rear, doppler_transverse, headlight_half_angle_deg,
///   survival_classical, survival_relativistic]`.
pub fn compute_sr_metrics(beta_in: f64, rest_length: f64, proper_lifetime: f64) -> [f64; 12] {
    let beta = beta_in.clamp(0.0, 0.9995);
    let l0 = rest_length.max(0.1);
    let tau0 = proper_lifetime.max(0.05);

    let one_minus_b2 = ((1.0 - beta) * (1.0 + beta)).max(1e-12);
    let gamma = 1.0 / one_minus_b2.sqrt();
    let rapidity = 0.5 * ((1.0 + beta) / (1.0 - beta)).ln();
    let contracted_length = l0 / gamma;

    let eff_beta = beta.max(1e-6);
    let coord_transit = l0 / eff_beta;
    let proper_transit = contracted_length / eff_beta;

    let doppler_forward = ((1.0 + beta) / (1.0 - beta)).sqrt();
    let doppler_rear = ((1.0 - beta) / (1.0 + beta)).sqrt();
    let doppler_transverse = 1.0 / gamma;
    let headlight_half_angle_deg = beta.acos().to_degrees();

    let (survival_classical, survival_relativistic) = if beta < 1e-5 {
        (0.0, 0.0)
    } else {
        (
            (-coord_transit / tau0).exp(),
            (-proper_transit / tau0).exp(),
        )
    };

    [
        beta,
        gamma,
        rapidity,
        contracted_length,
        coord_transit,
        proper_transit,
        doppler_forward,
        doppler_rear,
        doppler_transverse,
        headlight_half_angle_deg,
        survival_classical,
        survival_relativistic,
    ]
}

/// Evaluate a symmetric 4-quarter constant-proper-acceleration round-trip
/// mission to rest distance `target_dist_ly` reaching `peak_beta_in` at midpoint.
/// Returns 8 values in fixed order:
/// `[earth_time, ship_time, ship_pos, inst_beta, inst_gamma, earth_sim, total_earth, total_ship]`.
pub fn compute_twin_mission(progress: f64, peak_beta_in: f64, target_dist_ly: f64) -> [f64; 8] {
    let b_max = peak_beta_in.clamp(0.05, 0.995);
    let d = target_dist_ly.max(0.5);
    let prog = progress.clamp(0.0, 1.0);

    let gamma_max = 1.0 / ((1.0 - b_max) * (1.0 + b_max)).sqrt();
    let u_max = b_max * gamma_max; // u = a₀ t_leg / c
    let a0 = (2.0 * (gamma_max - 1.0) / d).max(1e-9);
    let t_q = u_max / a0;
    let tau_q = u_max.asinh() / a0;

    let total_earth = 4.0 * t_q;
    let total_ship = 4.0 * tau_q;
    let t = prog * total_earth;

    let (ship_time, ship_pos, inst_beta, inst_gamma) = if t <= t_q {
        // Quarter 1: outbound acceleration from x=0 to x=d/2
        let u = a0 * t;
        let g = (1.0 + u * u).sqrt();
        (u.asinh() / a0, (g - 1.0) / a0, u / g, g)
    } else if t <= 2.0 * t_q {
        // Quarter 2: outbound deceleration from x=d/2 to x=d (turnaround)
        let rem = (2.0 * t_q - t).max(0.0);
        let u = a0 * rem;
        let g = (1.0 + u * u).sqrt();
        (2.0 * tau_q - u.asinh() / a0, d - (g - 1.0) / a0, u / g, g)
    } else if t <= 3.0 * t_q {
        // Quarter 3: inbound acceleration from x=d to x=d/2
        let dt = (t - 2.0 * t_q).max(0.0);
        let u = a0 * dt;
        let g = (1.0 + u * u).sqrt();
        (2.0 * tau_q + u.asinh() / a0, d - (g - 1.0) / a0, -u / g, g)
    } else {
        // Quarter 4: inbound deceleration from x=d/2 to x=0
        let rem = (4.0 * t_q - t).max(0.0);
        let u = a0 * rem;
        let g = (1.0 + u * u).sqrt();
        (4.0 * tau_q - u.asinh() / a0, (g - 1.0) / a0, -u / g, g)
    };

    let earth_sim = (t - inst_beta * ship_pos).clamp(0.0, total_earth);

    [
        t,
        ship_time,
        ship_pos,
        inst_beta,
        inst_gamma,
        earth_sim,
        total_earth,
        total_ship,
    ]
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn lorentz_benchmarks_and_invariance() {
        let rest = compute_sr_metrics(0.0, 10.0, 2.2);
        assert!((rest[1] - 1.0).abs() < 1e-12);
        assert!((rest[3] - 10.0).abs() < 1e-12);
        assert!((rest[9] - 90.0).abs() < 1e-9);

        let fast = compute_sr_metrics(0.8, 12.0, 2.2);
        // gamma(0.8) = 1 / 0.6 = 5/3
        assert!((fast[1] - 5.0 / 3.0).abs() < 1e-10);
        assert!((fast[3] - 7.2).abs() < 1e-10);
        // D+ * D- == 1
        assert!((fast[6] * fast[7] - 1.0).abs() < 1e-12);
        assert!((fast[6] - 3.0).abs() < 1e-10);

        // Spacetime interval invariance: t² - L₀² == τ²
        let interval_lhs = fast[4] * fast[4] - 12.0 * 12.0;
        let interval_rhs = fast[5] * fast[5];
        assert!((interval_lhs - interval_rhs).abs() < 1e-8);

        // Muon survival dramatically boosted by time dilation
        let muon = compute_sr_metrics(0.994, 15.0, 2.2);
        assert!(muon[11] > muon[10] * 10.0);
    }

    #[test]
    fn twin_mission_continuity_and_age_gap() {
        let d = 12.0;
        let b_peak = 0.95;
        let s0 = compute_twin_mission(0.0, b_peak, d);
        let s_mid = compute_twin_mission(0.5, b_peak, d);
        let s1 = compute_twin_mission(1.0, b_peak, d);

        assert!((s0[2] - 0.0).abs() < 1e-9);
        assert!((s_mid[2] - d).abs() < 1e-9);
        assert!((s1[2] - 0.0).abs() < 1e-9);
        assert!((s0[3]).abs() < 1e-9);
        assert!((s_mid[3]).abs() < 1e-9);
        assert!((s1[3]).abs() < 1e-9);
        assert!(s1[7] < s1[6], "ship proper time must be strictly less than Earth time");

        // Verify continuity across quarter boundaries
        for q in [0.25, 0.5, 0.75] {
            let left = compute_twin_mission(q - 1e-6, b_peak, d);
            let right = compute_twin_mission(q + 1e-6, b_peak, d);
            assert!((left[1] - right[1]).abs() < 1e-3, "tau jump at {q}");
            assert!((left[2] - right[2]).abs() < 1e-3, "pos jump at {q}");
            assert!((left[3] - right[3]).abs() < 1e-3, "beta jump at {q}");
        }
    }
}
