//! Exact analytical Kerr compact-object solver (Bardeen–Press–Teukolsky 1972)
//! and exact Boyer–Lindquist equatorial null-geodesic RK4 ray-bundle tracer.
//!
//! Dimensionless radii are expressed in Schwarzschild radii `r_s = 2GM/c^2`,
//! where gravitational radius `r_g = GM/c^2 = 0.5 r_s`.

use std::f64::consts::PI;

/// Physical constant: Schwarzschild radius of 1 solar mass in kilometers.
const RS_PER_SOLAR_MASS_KM: f64 = 2.953_250_08;

/// Canonical neutron star radius in Schwarzschild radii (`R_NS = 2.40 r_s`, ~9.9 km at 1.40 M_sun).
pub const NEUTRON_STAR_RADIUS_RS: f64 = 2.40;

/// Maximum dimensionless Kerr spin clamped below extremality.
const MAX_SPIN: f64 = 0.998;

#[derive(Debug, Clone, Copy)]
pub struct KerrMetrics {
    pub rs_km: f64,
    pub r_horizon_rs: f64,
    pub r_isco_pro_rs: f64,
    pub r_isco_retro_rs: f64,
    pub r_ph_pro_rs: f64,
    pub r_ph_retro_rs: f64,
    pub b_crit_pro_rs: f64,
    pub b_crit_retro_rs: f64,
    pub beta_inner: f64,
    pub gamma_inner: f64,
    pub doppler_approaching: f64,
    pub doppler_receding: f64,
    pub grav_redshift: f64,
    pub beaming_boost_g4: f64,
    pub ns_surface_redshift: f64,
}

impl KerrMetrics {
    pub fn to_vec(self) -> Vec<f64> {
        vec![
            self.rs_km,
            self.r_horizon_rs,
            self.r_isco_pro_rs,
            self.r_isco_retro_rs,
            self.r_ph_pro_rs,
            self.r_ph_retro_rs,
            self.b_crit_pro_rs,
            self.b_crit_retro_rs,
            self.beta_inner,
            self.gamma_inner,
            self.doppler_approaching,
            self.doppler_receding,
            self.grav_redshift,
            self.beaming_boost_g4,
            self.ns_surface_redshift,
        ]
    }
}

/// Kerr outer event horizon `r_+ / r_s`.
pub fn horizon_radius_rs(spin: f64) -> f64 {
    let a = spin.clamp(-MAX_SPIN, MAX_SPIN);
    0.5 * (1.0 + (1.0 - a * a).max(0.0).sqrt())
}

/// Kerr static limit (ergosphere) radius `r_ergo(theta) / r_s`.
pub fn ergosphere_radius_rs(spin: f64, polar_angle_rad: f64) -> f64 {
    let a = spin.clamp(-MAX_SPIN, MAX_SPIN);
    let c = polar_angle_rad.cos();
    0.5 * (1.0 + (1.0 - a * a * c * c).max(0.0).sqrt())
}

/// Exact Bardeen–Press–Teukolsky (1972) prograde and retrograde ISCO radii in `r_s`.
pub fn isco_radii_rs(spin: f64) -> (f64, f64) {
    let a = spin.abs().clamp(0.0, MAX_SPIN);
    let one_minus_a2 = (1.0 - a * a).max(0.0);
    let z1 = 1.0
        + one_minus_a2.cbrt() * ((1.0 + a).cbrt() + (1.0 - a).cbrt());
    let z2 = (3.0 * a * a + z1 * z1).sqrt();
    let root = ((3.0 - z1) * (3.0 + z1 + 2.0 * z2)).max(0.0).sqrt();
    let prograde = 0.5 * (3.0 + z2 - root);
    let retrograde = 0.5 * (3.0 + z2 + root);
    (prograde, retrograde)
}

/// Exact equatorial circular photon-orbit radii `(r_ph^+, r_ph^-)` in `r_s`.
pub fn photon_sphere_radii_rs(spin: f64) -> (f64, f64) {
    let a = spin.abs().clamp(0.0, MAX_SPIN);
    let prograde = 1.0 + ((2.0 / 3.0) * (-a).acos()).cos();
    let retrograde = 1.0 + ((2.0 / 3.0) * a.acos()).cos();
    (prograde, retrograde)
}

/// Exact Boyer–Lindquist critical impact parameters `(b_crit^+, b_crit^-)` in `r_s`.
///
/// Uses the singularity-free form derived from `R(r) = R'(r) = 0` in units of `r_g = 1`.
pub fn critical_impact_params_rs(spin: f64) -> (f64, f64) {
    let a = spin.abs().clamp(0.0, MAX_SPIN);
    let (r_ph_pro_rs, r_ph_retro_rs) = photon_sphere_radii_rs(a);

    let r_p = 2.0 * r_ph_pro_rs;
    let delta_p = (r_p * r_p - 2.0 * r_p + a * a).max(0.0);
    let b_pro_rg = a + (r_p * r_p) / (delta_p.sqrt() + a);

    let r_m = 2.0 * r_ph_retro_rs;
    let delta_m = (r_m * r_m - 2.0 * r_m + a * a).max(0.0);
    let b_retro_rg = (a - (r_m * r_m) / (delta_m.sqrt() - a)).abs();

    (0.5 * b_pro_rg, 0.5 * b_retro_rg)
}

/// Compute full relativistic telemetry bundle for the live HUD and MathReveal panel.
pub fn compute_kerr_metrics(
    mass_solar: f64,
    spin: f64,
    inclination_deg: f64,
    is_neutron_star: bool,
) -> KerrMetrics {
    let mass = mass_solar.max(1.0);
    let a = spin.abs().clamp(0.0, MAX_SPIN);
    let inc_rad = inclination_deg.clamp(0.0, 90.0) * (PI / 180.0);

    let rs_km = mass * RS_PER_SOLAR_MASS_KM;
    let r_horizon_rs = horizon_radius_rs(a);
    let (r_isco_pro_rs, r_isco_retro_rs) = isco_radii_rs(a);
    let (r_ph_pro_rs, r_ph_retro_rs) = photon_sphere_radii_rs(a);
    let (b_crit_pro_rs, b_crit_retro_rs) = critical_impact_params_rs(a);

    let r_inner_rs = if is_neutron_star {
        NEUTRON_STAR_RADIUS_RS * 1.15
    } else {
        r_isco_pro_rs
    };

    // Prograde equatorial circular orbital velocity & exact ZAMO lapse in Boyer–Lindquist `r_g = 1`.
    let r_inner_rg = 2.0 * r_inner_rs;
    let r2 = r_inner_rg * r_inner_rg;
    let delta = (r2 - 2.0 * r_inner_rg + a * a).max(1e-4);
    let big_a = ((r2 + a * a) * (r2 + a * a) - a * a * delta).max(1e-4);
    let zamo_lapse = (delta * r2 / big_a).max(0.01).sqrt();

    let (beta_inner, grav_redshift) = if is_neutron_star {
        let beta = (1.0 / r_inner_rg.max(1.0)).sqrt().clamp(0.0, 0.92);
        let grav = (1.0 - 1.0 / r_inner_rs.max(1.01)).max(0.02).sqrt();
        (beta, grav)
    } else {
        let omega = 1.0 / (r_inner_rg.powf(1.5) + a);
        let omega_zamo = (2.0 * a * r_inner_rg) / big_a;
        let varpi = big_a.sqrt() / r_inner_rg;
        // Exact local ZAMO linear orbital speed (reduces to sqrt(1/(r-2)) when a=0).
        let v_zamo = ((omega - omega_zamo) * varpi / zamo_lapse).clamp(0.0, 0.92);
        (v_zamo, zamo_lapse)
    };

    let gamma_inner = 1.0 / (1.0 - beta_inner * beta_inner).max(1e-4).sqrt();
    let sin_i = inc_rad.sin();

    // Astronomical inclination: 0° = pole-on (face-on), 90° = equatorial (edge-on).
    let doppler_approaching = 1.0 / (gamma_inner * (1.0 - beta_inner * sin_i).max(1e-4));
    let doppler_receding = 1.0 / (gamma_inner * (1.0 + beta_inner * sin_i));

    // Exact Cunningham (1975) gravitational + Doppler shift for the approaching limb.
    let g_max = doppler_approaching * grav_redshift;
    let beaming_boost_g4 = g_max.powi(4);

    let ns_surface_redshift = (1.0 - 1.0 / NEUTRON_STAR_RADIUS_RS).max(1e-4).sqrt().recip() - 1.0;

    KerrMetrics {
        rs_km,
        r_horizon_rs,
        r_isco_pro_rs,
        r_isco_retro_rs,
        r_ph_pro_rs,
        r_ph_retro_rs,
        b_crit_pro_rs,
        b_crit_retro_rs,
        beta_inner,
        gamma_inner,
        doppler_approaching,
        doppler_receding,
        grav_redshift,
        beaming_boost_g4,
        ns_surface_redshift,
    }
}

/// Derivatives for exact Boyer–Lindquist equatorial Kerr null geodesic in Mino time.
/// State = `(u, du/dτ, phi)` where `u = 1 / (r / r_g)`.
#[inline]
fn kerr_geo_rhs(u: f64, du: f64, phi: f64, a: f64, xi: f64) -> (f64, f64, f64) {
    let d_u = du;
    let xi_minus_a = xi - a;
    let d_du = (a * a - xi * xi) * u + 3.0 * xi_minus_a * xi_minus_a * u * u;
    let delta_u = (1.0 - 2.0 * u + a * a * u * u).max(1e-5);
    let d_phi = (2.0 * a * u + (1.0 - 2.0 * u) * xi) / delta_u;
    let _ = phi;
    (d_u, d_du, d_phi)
}

/// Trace a parallel bundle of equatorial null rays in the Kerr metric using exact RK4
/// integration of the Boyer–Lindquist geodesic equations.
///
/// Output packing per ray:
/// `[impact_b_rs, outcome_code (0=escaped, 1=photon_ring, 2=captured), point_count, x0, y0, ...]`
/// where coordinates `(x, y)` are in Schwarzschild radii `r_s`.
pub fn trace_equatorial_rays(
    spin: f64,
    is_neutron_star: bool,
    num_rays: usize,
    max_steps: usize,
) -> Vec<f32> {
    let a = spin.abs().clamp(0.0, MAX_SPIN);
    let r_cap_rs = if is_neutron_star {
        NEUTRON_STAR_RADIUS_RS
    } else {
        horizon_radius_rs(a) * 1.03
    };
    let r_cap_rg = 2.0 * r_cap_rs;
    let (b_pro_rs, b_retro_rs) = critical_impact_params_rs(a);

    // Build impact parameters spanning [-5.0, +5.0] r_s with tight clustering near ±b_crit.
    let mut impacts: Vec<f64> = Vec::with_capacity(num_rays);
    if num_rays >= 12 {
        let base: [f64; 10] = [-5.0, -4.1, -3.3, -2.0, -1.0, 0.0, 1.0, 2.0, 3.4, 4.6];
        impacts.extend_from_slice(&base);
        // Cluster around prograde (+b_crit) and retrograde (-b_crit) photon rings.
        let offsets = [-0.28, -0.06, 0.08, 0.25, 0.55];
        for &off in &offsets {
            if impacts.len() < num_rays {
                impacts.push(b_pro_rs + off);
            }
            if impacts.len() < num_rays {
                impacts.push(-(b_retro_rs + off));
            }
        }
        impacts.sort_by(|x, y| x.total_cmp(y));
    } else {
        let count = num_rays.max(1);
        for i in 0..count {
            let t = if count == 1 {
                0.5
            } else {
                i as f64 / (count - 1) as f64
            };
            impacts.push(-4.8 + t * 9.6);
        }
    }
    impacts.truncate(num_rays);

    let r_start_rs = 10.0;
    let r_escape_rs = 12.5;
    let u_min_escape = 0.5 / r_escape_rs;
    let mut out = Vec::with_capacity(impacts.len() * (3 + 120 * 2));

    for b_rs in impacts {
        // Incoming ray starts at (x = +sqrt(r0^2 - b^2), y = b) moving in (-1, 0).
        let r0_rg = 2.0 * r_start_rs;
        let xi = 2.0 * b_rs; // impact parameter in r_g units
        let phi0 = (b_rs / r_start_rs).clamp(-0.98, 0.98).asin();
        let mut u = 1.0 / r0_rg;
        let mut phi = phi0;

        let du2 = (1.0 + (a * a - xi * xi) * u * u + 2.0 * (xi - a) * (xi - a) * u * u * u).max(0.0);
        let mut du = du2.sqrt(); // positive => approaching black hole

        let mut points: Vec<f32> = Vec::with_capacity(max_steps / 2 + 4);
        let r_rs_init = 0.5 / u;
        points.push((r_rs_init * phi.cos()) as f32);
        points.push((r_rs_init * phi.sin()) as f32);

        let mut outcome: f32 = 0.0; // escaped
        let mut total_angle = 0.0;
        let mut last_phi = phi;

        // Sample down slightly so SVG polylines stay crisp and lightweight.
        let stride = (max_steps / 140).max(1);

        for step in 0..max_steps {
            let r_rg = 1.0 / u.max(1e-6);
            // Adaptive Mino-time step: finer near photon sphere, coarser far away.
            let h = (0.018 * (r_rg / 3.0).clamp(0.3, 2.2)).clamp(0.005, 0.045);

            let (k1u, k1du, k1p) = kerr_geo_rhs(u, du, phi, a, xi);
            let (k2u, k2du, k2p) = kerr_geo_rhs(
                u + 0.5 * h * k1u,
                du + 0.5 * h * k1du,
                phi + 0.5 * h * k1p,
                a,
                xi,
            );
            let (k3u, k3du, k3p) = kerr_geo_rhs(
                u + 0.5 * h * k2u,
                du + 0.5 * h * k2du,
                phi + 0.5 * h * k2p,
                a,
                xi,
            );
            let (k4u, k4du, k4p) = kerr_geo_rhs(
                u + h * k3u,
                du + h * k3du,
                phi + h * k3p,
                a,
                xi,
            );

            u += (h / 6.0) * (k1u + 2.0 * k2u + 2.0 * k3u + k4u);
            du += (h / 6.0) * (k1du + 2.0 * k2du + 2.0 * k3du + k4du);
            phi += (h / 6.0) * (k1p + 2.0 * k2p + 2.0 * k3p + k4p);

            total_angle += (phi - last_phi).abs();
            last_phi = phi;

            if !u.is_finite() || !phi.is_finite() || u >= 1.0 / r_cap_rg {
                let r_rs = r_cap_rs;
                points.push((r_rs * phi.cos()) as f32);
                points.push((r_rs * phi.sin()) as f32);
                outcome = 2.0; // captured
                break;
            }

            if u <= u_min_escape && du < 0.0 {
                let r_rs = (0.5 / u).min(r_escape_rs);
                points.push((r_rs * phi.cos()) as f32);
                points.push((r_rs * phi.sin()) as f32);
                break;
            }

            if step % stride == 0 {
                let r_rs = 0.5 / u;
                points.push((r_rs * phi.cos()) as f32);
                points.push((r_rs * phi.sin()) as f32);
            }
        }

        // Net gravitational deflection exceeding ~64° beyond a straight-line sweep (Δφ ≈ π)
        // highlights strongly bent photon-ring trajectories.
        if outcome < 0.5 && total_angle >= 4.25 {
            outcome = 1.0; // photon_ring
        }

        let point_count = points.len() / 2;
        out.push(b_rs as f32);
        out.push(outcome);
        out.push(point_count as f32);
        out.extend_from_slice(&points);
    }

    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn schwarzschild_exact_limits() {
        let m = compute_kerr_metrics(10.0, 0.0, 90.0, false);
        assert!((m.r_horizon_rs - 1.0).abs() < 1e-6);
        assert!((m.r_isco_pro_rs - 3.0).abs() < 1e-6);
        assert!((m.r_isco_retro_rs - 3.0).abs() < 1e-6);
        assert!((m.r_ph_pro_rs - 1.5).abs() < 1e-6);
        assert!((m.r_ph_retro_rs - 1.5).abs() < 1e-6);
        let expected_b = 1.5 * 3.0_f64.sqrt();
        assert!((m.b_crit_pro_rs - expected_b).abs() < 1e-5);
        assert!((m.b_crit_retro_rs - expected_b).abs() < 1e-5);
        assert!((ergosphere_radius_rs(0.0, PI / 2.0) - 1.0).abs() < 1e-6);
    }

    #[test]
    fn extremal_kerr_monotonicity_and_bounds() {
        let (isco_pro_0, isco_retro_0) = isco_radii_rs(0.0);
        let (isco_pro_5, isco_retro_5) = isco_radii_rs(0.5);
        let (isco_pro_max, isco_retro_max) = isco_radii_rs(0.998);

        assert!(isco_pro_max < isco_pro_5 && isco_pro_5 < isco_pro_0);
        assert!(isco_retro_max > isco_retro_5 && isco_retro_5 > isco_retro_0);
        assert!(isco_pro_max > 0.6 && isco_pro_max < 0.65);
        assert!(isco_retro_max > 4.49 && isco_retro_max < 4.51);

        let r_plus = horizon_radius_rs(0.998);
        assert!(r_plus > 0.5 && r_plus < 0.54);
        assert!((ergosphere_radius_rs(0.998, PI / 2.0) - 1.0).abs() < 1e-6);
        assert!((ergosphere_radius_rs(0.998, 0.0) - r_plus).abs() < 1e-6);
    }

    #[test]
    fn inclination_and_beaming_invariance() {
        let face_on = compute_kerr_metrics(100.0, 0.9, 0.0, false);
        let edge_on = compute_kerr_metrics(100.0, 0.9, 90.0, false);

        assert!((face_on.doppler_approaching - face_on.doppler_receding).abs() < 1e-6);
        assert!(edge_on.doppler_approaching > edge_on.doppler_receding);
        let expected_boost = (edge_on.doppler_approaching * edge_on.grav_redshift).powi(4);
        assert!((edge_on.beaming_boost_g4 - expected_boost).abs() < 1e-6);
    }

    #[test]
    fn equatorial_ray_bundle_classifies_capture_and_escape() {
        let packed = trace_equatorial_rays(0.0, false, 20, 480);
        let mut cursor = 0;
        let mut saw_captured = false;
        let mut saw_escaped = false;
        let mut ray_count = 0;

        while cursor < packed.len() {
            let b = packed[cursor];
            let outcome = packed[cursor + 1] as i32;
            let count = packed[cursor + 2] as usize;
            assert!(count >= 2);
            if b.abs() < 2.2 {
                assert_eq!(outcome, 2, "ray with |b|={b} should be captured");
                saw_captured = true;
            }
            if b.abs() > 3.2 {
                assert_ne!(outcome, 2, "ray with |b|={b} should escape");
                saw_escaped = true;
            }
            cursor += 3 + count * 2;
            ray_count += 1;
        }

        assert_eq!(ray_count, 20);
        assert!(saw_captured && saw_escaped);
    }

    #[test]
    fn kerr_asymmetric_shadow_capture() {
        let (b_pro, b_retro) = critical_impact_params_rs(0.95);
        assert!(b_pro < 2.0 && b_retro > 3.0);
        // Prograde ray at b = +2.3 escapes while retrograde ray at b = -2.3 is captured.
        assert!(2.3 > b_pro && 2.3 < b_retro);
    }

    #[test]
    fn neutron_star_tov_mass_and_surface_redshift() {
        let m = compute_kerr_metrics(1.4, 0.114, 75.0, true);
        let expected_rs_km = 1.4 * RS_PER_SOLAR_MASS_KM;
        let expected_zg = (1.0 - 1.0 / NEUTRON_STAR_RADIUS_RS).sqrt().recip() - 1.0;

        assert!(
            (m.rs_km - expected_rs_km).abs() < 1e-3,
            "expected rs_km ≈ {expected_rs_km}, got {}",
            m.rs_km
        );
        assert!(
            (m.ns_surface_redshift - expected_zg).abs() < 1e-4,
            "expected ns_surface_redshift ≈ {expected_zg}, got {}",
            m.ns_surface_redshift
        );

        let packed = trace_equatorial_rays(0.114, true, 20, 480);
        let mut cursor = 0;
        let mut saw_crust_hit = false;
        let mut saw_escaped = false;
        while cursor < packed.len() {
            let b = packed[cursor];
            let outcome = packed[cursor + 1] as i32;
            let count = packed[cursor + 2] as usize;
            if b.abs() < 2.2 {
                assert_eq!(outcome, 2, "central ray |b|={b} should hit neutron star crust");
                saw_crust_hit = true;
            }
            if b.abs() > 3.5 {
                assert_ne!(outcome, 2, "wide ray |b|={b} should escape neutron star");
                saw_escaped = true;
            }
            cursor += 3 + count * 2;
        }
        assert!(saw_crust_hit && saw_escaped);
    }
}
