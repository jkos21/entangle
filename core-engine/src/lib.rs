use wasm_bindgen::prelude::*;

#[wasm_bindgen]
pub struct GravitationalLensingSim {
    width: usize,
    height: usize,
    background: Vec<u32>,
    output: Vec<u8>,
}

fn lerp(a: f64, b: f64, t: f64) -> f64 {
    a + (b - a) * t.clamp(0.0, 1.0)
}

#[wasm_bindgen]
impl GravitationalLensingSim {
    #[wasm_bindgen(constructor)]
    pub fn new(width: usize, height: usize) -> GravitationalLensingSim {
        let size = width * height;
        let mut background = vec![0; size];
        let output = vec![0; size * 4];

        // Generate procedural Nebula and Starfield
        for y in 0..height {
            for x in 0..width {
                let fx = x as f64 / width as f64;
                let fy = y as f64 / height as f64;

                // Simple pseudo-noise using sines for nebula clouds
                let noise = (fx * 10.0 + (fy * 15.0).sin()).sin() 
                          * (fy * 12.0 + (fx * 8.0).cos()).cos()
                          * ((fx + fy) * 20.0).sin();
                
                // Base space color (deep dark blue)
                let mut r = 5.0;
                let mut g = 5.0;
                let mut b = 15.0;

                // Add Nebula color bands
                if noise > 0.2 {
                    // Magenta/Pink nebula
                    let intensity = (noise - 0.2) * 50.0;
                    r += intensity * 1.2;
                    b += intensity * 1.5;
                } else if noise < -0.2 {
                    // Cyan/Blue nebula
                    let intensity = (-noise - 0.2) * 50.0;
                    g += intensity * 1.0;
                    b += intensity * 2.0;
                }

                // Add grid for structural warping observation
                if x % 60 == 0 || y % 60 == 0 {
                    r = r.max(30.0);
                    g = g.max(40.0);
                    b = b.max(60.0);
                }

                // Convert to u8
                let mut r8 = r.clamp(0.0, 255.0) as u32;
                let mut g8 = g.clamp(0.0, 255.0) as u32;
                let mut b8 = b.clamp(0.0, 255.0) as u32;

                background[y * width + x] = r8 | (g8 << 8) | (b8 << 16) | (255 << 24);
            }
        }

        // Add distinct stars
        let mut seed: u32 = 12345;
        for _ in 0..(size / 80) {
            seed = seed.wrapping_mul(1664525).wrapping_add(1013904223);
            let x = (seed as usize) % width;
            seed = seed.wrapping_mul(1664525).wrapping_add(1013904223);
            let y = (seed as usize) % height;
            
            // Random brightness and temperature (color)
            seed = seed.wrapping_mul(1664525).wrapping_add(1013904223);
            let brightness = 150 + ((seed % 105) as u32);
            
            seed = seed.wrapping_mul(1664525).wrapping_add(1013904223);
            let temp = seed % 3; // 0: White, 1: Blue, 2: Orange/Red

            let (sr, sg, sb) = match temp {
                0 => (brightness, brightness, brightness),
                1 => (brightness / 2, brightness / 2, brightness),
                _ => (brightness, brightness / 2, brightness / 3),
            };

            // Blend star with background
            let bg = background[y * width + x];
            let nr = ((bg & 0xFF) + sr).clamp(0, 255);
            let ng = (((bg >> 8) & 0xFF) + sg).clamp(0, 255);
            let nb = (((bg >> 16) & 0xFF) + sb).clamp(0, 255);

            background[y * width + x] = nr | (ng << 8) | (nb << 16) | (255 << 24);
        }

        GravitationalLensingSim {
            width,
            height,
            background,
            output,
        }
    }

    pub fn render(&mut self, bh_x: f64, bh_y: f64, mass: f64, spin: f64, show_disk: bool, show_jets: bool) -> *const u8 {
        let rs = mass.max(1.0); 

        for y in 0..self.height {
            for x in 0..self.width {
                let dx = x as f64 - bh_x;
                let dy = y as f64 - bh_y;
                let r = (dx * dx + dy * dy).sqrt();

                let idx = (y * self.width + x) * 4;

                // Event Horizon
                if r <= rs * 0.4 {
                    self.output[idx] = 0;
                    self.output[idx + 1] = 0;
                    self.output[idx + 2] = 0;
                    self.output[idx + 3] = 255;
                    continue;
                }

                // Lensing amount
                let pull = (rs * rs * 1.5) / r;

                // Frame Dragging (Kerr Metric approximation)
                let swirl = if spin > 0.0 {
                    (spin * rs * rs * rs) / (r * r)
                } else {
                    0.0
                };

                let nx = x as f64 + (dx / r * pull) - (dy / r * swirl);
                let ny = y as f64 + (dy / r * pull) + (dx / r * swirl);

                // Wrap coordinates
                let wx = (nx as isize).rem_euclid(self.width as isize) as usize;
                let wy = (ny as isize).rem_euclid(self.height as isize) as usize;

                let src_idx = wy * self.width + wx;
                let col = self.background[src_idx];
                
                let mut rr = (col & 0xFF) as f64;
                let mut gg = ((col >> 8) & 0xFF) as f64;
                let mut bb = ((col >> 16) & 0xFF) as f64;

                // Accretion Disk / Photon Ring Effect
                if show_disk {
                    let horizon_dist = r - (rs * 0.4);
                    if horizon_dist > 0.0 {
                        let normalized_dist = horizon_dist / (rs * 2.0);
                        if normalized_dist < 1.0 {
                            let glow_intensity = (1.0 - normalized_dist).powf(3.0) * 255.0 * 1.5;
                            let disk_r = glow_intensity;
                            let disk_g = glow_intensity * 0.4;
                            let disk_b = glow_intensity * 0.1;

                            rr += disk_r;
                            gg += disk_g;
                            bb += disk_b;
                        }
                    }
                }

                // Relativistic Polar Jets
                if show_jets {
                    // Jets fire along the Y-axis (up and down) from the black hole.
                    if dx.abs() < (r * 0.1) && r > rs * 0.3 {
                        let jet_dist = r / (rs * 8.0);
                        if jet_dist < 1.0 {
                            let beam_focus = 1.0 - (dx.abs() / (r * 0.1)).powf(2.0);
                            let jet_intensity = (1.0 - jet_dist).powf(3.0) * 255.0 * 2.5 * beam_focus;
                            
                            rr += jet_intensity * 0.3; // white-blue core
                            gg += jet_intensity * 0.7;
                            bb += jet_intensity; // bright blue
                        }
                    }
                }

                self.output[idx] = rr.clamp(0.0, 255.0) as u8;
                self.output[idx + 1] = gg.clamp(0.0, 255.0) as u8;
                self.output[idx + 2] = bb.clamp(0.0, 255.0) as u8;
                self.output[idx + 3] = 255;
            }
        }

        self.output.as_ptr()
    }
}
