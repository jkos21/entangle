fn getBlackHoleColor(
  uv: vec2<f32>,
  cameraPos: vec3<f32>,
  cameraDir: vec3<f32>,
  cameraUp: vec3<f32>,
  cameraRight: vec3<f32>,
  time: f32,
  objectType: f32,
  spin: f32,
  mass: f32,
  diskBrightness: f32,
  diskTemp: f32,
  jetIntensity: f32,
  jetSpread: f32,
  pulsarSpeed: f32,
  exactKerr: f32
) -> vec4<f32> {
  let ndc = uv * 2.0 - 1.0;
  let fovScale = 0.9;
  let rayDir = normalize(cameraDir + cameraRight * ndc.x * fovScale + cameraUp * ndc.y * fovScale);

  let normalizedMass = mass / 3.0;
  let rs = 1.0 * normalizedMass;
  let a_param = clamp(spin, 0.0, 0.99) * normalizedMass;
  let r_horizon = normalizedMass + sqrt(max(0.001, normalizedMass * normalizedMass - a_param * a_param));
  let r_neutron_star = 1.45 * rs;
  
  let isNeutronStar = objectType > 0.5;
  let innerDiskRadius = select(max(r_horizon * 1.08, 2.4 * rs * (1.0 - 0.45 * spin)), r_neutron_star * 1.15, isNeutronStar);
  let outerDiskRadius = 8.5 * rs;
  
  var pos = cameraPos;
  var dir = rayDir;
  
  var accumulatedColor = vec3<f32>(0.0);
  var transmittance = 1.0;
  var hitSurface = false;
  var totalDeflection = 0.0;
  
  // Highly optimized adaptive stepping
  let dt_base = 0.045;
  let maxSteps = 180; // Optimized from 450 to 180 for silky smooth 60fps & cool GPU
  
  let spinAxis = vec3<f32>(0.0, 1.0, 0.0);
  
  // Pulsar magnetic axis tilted relative to spin axis
  let pulsarTilt = 0.45; // ~26 degrees
  let pulsarRotAngle = time * pulsarSpeed * 6.28318;
  let magAxis = normalize(vec3<f32>(
    sin(pulsarTilt) * cos(pulsarRotAngle),
    cos(pulsarTilt),
    sin(pulsarTilt) * sin(pulsarRotAngle)
  ));
  
  for (var i = 0; i < maxSteps; i++) {
    let r2 = dot(pos, pos);
    let r = sqrt(r2);
    
    // Check collision with central object
    if (isNeutronStar) {
      if (r <= r_neutron_star) {
        hitSurface = true;
        let normal = normalize(pos);
        let magDot = abs(dot(normal, magAxis));
        let hotspot = pow(magDot, 10.0) * 3.5;
        
        let crustU = atan2(normal.z, normal.x) + time * pulsarSpeed * 0.5;
        let crustV = acos(clamp(normal.y, -1.0, 1.0));
        let crustGrid = abs(sin(crustU * 8.0) * sin(crustV * 8.0));
        let crustGlow = vec3<f32>(0.25, 0.55, 1.0) * (0.8 + 0.5 * crustGrid);
        
        let surfaceColor = mix(crustGlow, vec3<f32>(1.0, 0.95, 0.8) * 4.0, clamp(hotspot, 0.0, 1.0));
        let gRedshift = sqrt(max(0.01, 1.0 - rs / r_neutron_star));
        
        accumulatedColor += surfaceColor * gRedshift * transmittance;
        transmittance = 0.0;
        break;
      }
    } else {
      if (r <= r_horizon) {
        hitSurface = true;
        transmittance = 0.0;
        break;
      }
    }
    
    // Smart early escape condition: if ray is far and pointing away from origin
    let outwardDot = dot(pos, dir);
    if (r > 16.0 && outwardDot > 0.0) {
      break;
    }
    if (r > 28.0) {
      break;
    }
    
    // Adaptive step size: take larger steps when far from black hole
    let dt = dt_base * clamp(r * 0.45, 0.35, 3.2);
    
    // Calculate r3 for accretion disk and frame dragging
    let r3 = r2 * r;
    
    // -------------------------------------------------------------
    // General Relativistic Light Bending (RK4 Integrator)
    // -------------------------------------------------------------
    
    let k1_v = get_accel(pos, dir, rs, a_param, spinAxis, exactKerr);
    let k1_p = dir;
    
    let k2_v = get_accel(pos + k1_p * (dt * 0.5), dir + k1_v * (dt * 0.5), rs, a_param, spinAxis, exactKerr);
    let k2_p = dir + k1_v * (dt * 0.5);
    
    let k3_v = get_accel(pos + k2_p * (dt * 0.5), dir + k2_v * (dt * 0.5), rs, a_param, spinAxis, exactKerr);
    let k3_p = dir + k2_v * (dt * 0.5);
    
    let k4_v = get_accel(pos + k3_p * dt, dir + k3_v * dt, rs, a_param, spinAxis, exactKerr);
    let k4_p = dir + k3_v * dt;
    
    let oldDir = dir;
    dir = normalize(dir + (k1_v + 2.0 * k2_v + 2.0 * k3_v + k4_v) * (dt / 6.0));
    let nextPos = pos + (k1_p + 2.0 * k2_p + 2.0 * k3_p + k4_p) * (dt / 6.0);
    
    totalDeflection += acos(clamp(dot(oldDir, dir), -1.0, 1.0));
    
    // -------------------------------------------------------------
    // Volumetric Accretion Disk Sampling
    // -------------------------------------------------------------
    if (diskBrightness > 0.001) {
      let diskHeightScale = 0.075 * r;
      let distToEquator = abs(pos.y);
      
      if (distToEquator < diskHeightScale * 2.2 && r >= innerDiskRadius && r <= outerDiskRadius) {
        let radialNorm = (r - innerDiskRadius) / (outerDiskRadius - innerDiskRadius);
        let radialDensity = smoothstep(0.0, 0.12, radialNorm) * pow(1.0 - smoothstep(0.3, 1.0, radialNorm), 1.8);
        let verticalDensity = exp(-0.5 * (distToEquator * distToEquator) / max(0.0001, diskHeightScale * diskHeightScale));
        
        let diskPhi = atan2(pos.z, pos.x) - time * 0.8 * sqrt(rs / max(0.01, r3));
        let spiralArms = 0.8 + 0.3 * sin(diskPhi * 3.0 + r * 2.2);
        
        let stepDensity = radialDensity * verticalDensity * spiralArms * dt * 3.8 * diskBrightness;
        
        if (stepDensity > 0.001) {
          let v_kepler = sqrt(rs / max(0.01, 2.0 * r)) * (1.0 + 0.2 * spin);
          let v_disk = normalize(cross(spinAxis, pos)) * min(0.92, v_kepler);
          
          let beta = length(v_disk);
          let gamma = 1.0 / sqrt(max(0.01, 1.0 - beta * beta));
          let cosTheta = dot(normalize(v_disk), -dir);
          let dopplerFactor = 1.0 / (gamma * (1.0 - beta * cosTheta));
          
          let gravRedshift = sqrt(max(0.01, 1.0 - rs / r));
          let totalShift = dopplerFactor * gravRedshift;
          
          let tempLocal = (diskTemp * pow(innerDiskRadius / r, 0.75)) * totalShift;
          
          var emitColor = vec3<f32>(1.0, 0.5, 0.15);
          if (tempLocal > 9000.0) {
            emitColor = mix(vec3<f32>(0.7, 0.85, 1.0), vec3<f32>(0.9, 0.95, 1.0), 0.7);
          } else if (tempLocal > 6000.0) {
            emitColor = mix(vec3<f32>(1.0, 0.8, 0.4), vec3<f32>(0.8, 0.9, 1.0), (tempLocal - 6000.0) / 3000.0);
          } else if (tempLocal > 3500.0) {
            emitColor = mix(vec3<f32>(1.0, 0.4, 0.05), vec3<f32>(1.0, 0.8, 0.4), (tempLocal - 3500.0) / 2500.0);
          } else {
            emitColor = vec3<f32>(0.8, 0.15, 0.02);
          }
          
          let beamingBoost = pow(clamp(totalShift, 0.15, 4.0), 4.0); // Exact Doppler boosting invariant I ~ δ^4
          let diskEmission = emitColor * beamingBoost * stepDensity * 2.2;
          
          accumulatedColor += diskEmission * transmittance;
          transmittance *= exp(-stepDensity * 0.45); // Lower opacity allows photon ring to shine through
          
          if (transmittance < 0.01) { break; }
        }
      }
    }
    
    // -------------------------------------------------------------
    // Relativistic Polar Jets & Pulsar Beams
    // -------------------------------------------------------------
    if (jetIntensity > 0.001) {
      let jetAxis = select(spinAxis, magAxis, isNeutronStar);
      
      let projDist = abs(dot(pos, jetAxis));
      let perpVec = pos - jetAxis * dot(pos, jetAxis);
      let perpDist = length(perpVec);
      let beamRadius = max(0.12, projDist * jetSpread + 0.15);
      
      if (projDist > 0.8 && projDist < 22.0 && perpDist < beamRadius) {
        // Strict conical cutoff instead of Gaussian
        let coreFactor = smoothstep(beamRadius, beamRadius * 0.6, perpDist);
        let distDecay = 1.0 / (1.0 + projDist * 0.15);
        
        let helixAngle = atan2(perpVec.z, perpVec.x) + projDist * 1.2 - time * 4.0;
        let helicalWaves = 0.8 + 0.4 * sin(helixAngle * 2.0);
        
        // 3D Noise for discrete knots
        let noisePos = pos * 3.0 + jetAxis * time * 8.0;
        let jetKnot = noise3D(noisePos);
        let knotIntensifier = pow(jetKnot, 3.0) * 4.0 + 0.5;
        
        var pulseModulation = 1.0;
        if (isNeutronStar) {
          let beamAlignment = max(0.0, dot(dir, -jetAxis * sign(dot(pos, jetAxis))));
          pulseModulation = 0.5 + 2.5 * pow(beamAlignment, 4.0);
        }
        
        let jetDensity = coreFactor * distDecay * helicalWaves * knotIntensifier * pulseModulation * dt * jetIntensity * 2.5;
        
        if (jetDensity > 0.001) {
          let jetBaseColor = select(
            vec3<f32>(0.2, 0.7, 1.0),
            vec3<f32>(0.6, 0.3, 1.0),
            isNeutronStar
          );
          
          let jetCoreGlow = mix(jetBaseColor, vec3<f32>(0.9, 0.95, 1.0), coreFactor * 0.8);
          accumulatedColor += jetCoreGlow * jetDensity * transmittance * 2.5;
          transmittance *= exp(-jetDensity * 0.8);
          
          if (transmittance < 0.01) { break; }
        }
      }
    }
    
    pos = nextPos;
  }
  
  // -------------------------------------------------------------
  // Background Deep Space & Large Vibrant Multi-Spectral Stars
  // -------------------------------------------------------------
  if (transmittance > 0.005) {
    let celestialDir = dir;
    
    // Layer 1: Prominent Large Bright Foreground Stars
    let grid1 = celestialDir * 75.0; // Lower frequency = larger, distinct stars
    let cell1 = floor(grid1);
    let local1 = fract(grid1) - 0.5;
    
    let h1 = fract(sin(dot(cell1, vec3<f32>(127.1, 311.7, 74.7))) * 43758.5453123);
    let h2 = fract(sin(dot(cell1, vec3<f32>(269.5, 183.3, 246.1))) * 43758.5453123);
    let h3 = fract(sin(dot(cell1, vec3<f32>(419.2, 371.9, 159.4))) * 43758.5453123);
    
    var starFieldColor = vec3<f32>(0.0);
    
    if (h1 > 0.93) { // ~7% of cells have prominent stars
      let starDist = length(local1);
      
      // Core star disk + soft outer glow halo
      let core = smoothstep(0.18, 0.0, starDist);
      let halo = exp(-starDist * 14.0) * 0.7;
      let starIntensity = (core + halo) * (1.5 + 4.0 * h3);
      
      // Vibrant Spectral Colors (OBAFGKM)
      var spectralColor = vec3<f32>(1.0, 1.0, 1.0);
      if (h2 > 0.82) {
        spectralColor = vec3<f32>(0.55, 0.8, 1.0);  // Brilliant Blue O/B Giant
      } else if (h2 > 0.55) {
        spectralColor = vec3<f32>(0.9, 0.95, 1.0);  // Crisp White A/F Star
      } else if (h2 > 0.28) {
        spectralColor = vec3<f32>(1.0, 0.9, 0.55); // Golden Yellow G Star
      } else {
        spectralColor = vec3<f32>(1.0, 0.45, 0.2);  // Rich Red M Dwarf
      }
      
      starFieldColor += spectralColor * starIntensity * 2.2;
    }
    
    // Layer 2: Medium Density Secondary Stars
    let grid2 = celestialDir * 180.0;
    let cell2 = floor(grid2);
    let local2 = fract(grid2) - 0.5;
    let h4 = fract(sin(dot(cell2, vec3<f32>(83.1, 237.7, 119.3))) * 38291.827);
    let h5 = fract(sin(dot(cell2, vec3<f32>(319.4, 67.2, 189.9))) * 29183.174);
    
    if (h4 > 0.95) {
      let d2 = length(local2);
      let medCore = smoothstep(0.15, 0.0, d2);
      let medHalo = exp(-d2 * 18.0) * 0.4;
      
      var medColor = vec3<f32>(1.0);
      if (h5 > 0.5) {
        medColor = vec3<f32>(0.7, 0.85, 1.0);
      } else {
        medColor = vec3<f32>(1.0, 0.8, 0.5);
      }
      
      starFieldColor += medColor * (medCore + medHalo) * 1.5;
    }
    
    // Layer 3: Galactic Plane / Milky Way Nebula Band
    let galLatitude = abs(celestialDir.y);
    let galBand = exp(-galLatitude * 3.5) * (0.12 + 0.06 * sin(celestialDir.x * 5.0 + celestialDir.z * 3.5));
    let nebulaColor = vec3<f32>(0.16, 0.1, 0.25) * galBand * 2.8;
    
    // Photon Ring Highlighting (n=1, n=2 sub-rings)
    let n1_ring = smoothstep(2.8, 4.0, totalDeflection) * (1.0 - smoothstep(4.0, 6.2, totalDeflection));
    let n2_ring = smoothstep(6.0, 8.5, totalDeflection);
    let photonRingGlow = vec3<f32>(1.0, 0.9, 0.7) * (n1_ring * 0.45 + n2_ring * 0.9);
    
    accumulatedColor += (starFieldColor + nebulaColor + photonRingGlow) * transmittance;
  }
  
  // -------------------------------------------------------------
  // Tone Mapping & Color Grading (High Dynamic Range ACES Filmic)
  // -------------------------------------------------------------
  let a_c = 2.51;
  let b_c = 0.03;
  let c_c = 2.43;
  let d_c = 0.59;
  let e_c = 0.14;
  var mappedColor = (accumulatedColor * (a_c * accumulatedColor + b_c)) / (accumulatedColor * (c_c * accumulatedColor + d_c) + e_c);
  
  mappedColor = pow(clamp(mappedColor, vec3<f32>(0.0), vec3<f32>(1.0)), vec3<f32>(1.0 / 2.2));
  
  return vec4<f32>(mappedColor, 1.0);
}

fn hash(pos_val: vec3<f32>) -> f32 {
    let q = fract(pos_val * vec3<f32>(123.34, 456.21, 876.54));
    return fract(sin(dot(q, vec3<f32>(12.9898, 78.233, 54.53))) * 43758.5453);
}

fn noise3D(x: vec3<f32>) -> f32 {
    let p = floor(x);
    let f = fract(x);
    let f_smooth = f * f * (3.0 - 2.0 * f);
    
    let n000 = hash(p + vec3<f32>(0.0, 0.0, 0.0));
    let n100 = hash(p + vec3<f32>(1.0, 0.0, 0.0));
    let n010 = hash(p + vec3<f32>(0.0, 1.0, 0.0));
    let n110 = hash(p + vec3<f32>(1.0, 1.0, 0.0));
    let n001 = hash(p + vec3<f32>(0.0, 0.0, 1.0));
    let n101 = hash(p + vec3<f32>(1.0, 0.0, 1.0));
    let n011 = hash(p + vec3<f32>(0.0, 1.0, 1.0));
    let n111 = hash(p + vec3<f32>(1.0, 1.0, 1.0));
    
    let nx00 = mix(n000, n100, f_smooth.x);
    let nx10 = mix(n010, n110, f_smooth.x);
    let nx01 = mix(n001, n101, f_smooth.x);
    let nx11 = mix(n011, n111, f_smooth.x);
    
    let nxy0 = mix(nx00, nx10, f_smooth.y);
    let nxy1 = mix(nx01, nx11, f_smooth.y);
    
    return mix(nxy0, nxy1, f_smooth.z);
}

fn get_accel(pos_val: vec3<f32>, v_val: vec3<f32>, rs_val: f32, a_param_val: f32, spinAxis_val: vec3<f32>, exact_val: f32) -> vec3<f32> {
   let r2 = dot(pos_val, pos_val);
   let r = sqrt(r2);
   let r3 = r2 * r;
   let r5 = r3 * r2;
   let L_vec = cross(pos_val, v_val);
   let L2 = dot(L_vec, L_vec);
   
   var radialAccel = -1.5 * rs_val * L2 / max(0.01, r5);
   var a = radialAccel * pos_val;
   
   if (a_param_val > 0.001) {
       let S = spinAxis_val * a_param_val;
       if (exact_val > 0.5) {
           let Lz = dot(L_vec, spinAxis_val);
           let L2_adj = L2 - a_param_val * a_param_val * (1.0 - pos_val.y * pos_val.y / r2) * (v_val.y * v_val.y) - 2.0 * a_param_val * Lz;
           radialAccel = -1.5 * rs_val * L2_adj / max(0.01, r5);
           let quadrupole = 1.5 * rs_val * a_param_val * a_param_val / max(0.01, r5 * r2) * (5.0 * pos_val.y * pos_val.y / r2 - 1.0);
           a = (radialAccel + quadrupole) * pos_val;
           
           let frameDrag = (2.0 * cross(S, pos_val) - 3.0 * dot(S, pos_val) * cross(pos_val, v_val) / max(0.01, r2)) / max(0.01, r3);
           a += frameDrag * 1.5; 
       } else {
           let frameDrag = (2.0 * cross(S, pos_val) - 3.0 * dot(S, pos_val) * cross(pos_val, v_val) / max(0.01, r2)) / max(0.01, r3);
           a += frameDrag * 0.8;
       }
   }
   return a;
}

