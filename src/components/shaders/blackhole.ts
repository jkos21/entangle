export const vertexShaderSource = `#version 300 es
in vec2 a_position;
out vec2 v_uv;

void main() {
  v_uv = a_position * 0.5 + 0.5;
  gl_Position = vec4(a_position, 0.0, 1.0);
}
`;

export const fragmentShaderSource = `#version 300 es
precision highp float;

in vec2 v_uv;
out vec4 outColor;

uniform vec2 u_resolution;
uniform float u_time;
uniform float u_spin;
uniform float u_rHorizon;
uniform float u_rIsco;
uniform float u_massScale;
uniform float u_diskBrightness;
uniform float u_diskTemp;
uniform float u_jetIntensity;
uniform float u_jetSpread;
uniform float u_pulsarSpeed;
uniform int u_objectType;
uniform int u_bgMode;
uniform vec3 u_cameraPos;
uniform vec3 u_cameraTarget;

const float PI = 3.14159265359;
const float TWO_PI = 6.28318530718;

float hash31(vec3 p) {
  vec3 q = fract(p * vec3(123.34, 456.21, 876.54));
  return fract(sin(dot(q, vec3(12.9898, 78.233, 54.53))) * 43758.5453);
}

vec3 hash33(vec3 p) {
  vec3 q = fract(p * vec3(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yxz + 33.33);
  return fract((q.xxy + q.yxx) * q.zyx);
}

float noise3D(vec3 x) {
  vec3 p = floor(x);
  vec3 f = fract(x);
  vec3 s = f * f * (3.0 - 2.0 * f);

  float n000 = hash31(p + vec3(0.0, 0.0, 0.0));
  float n100 = hash31(p + vec3(1.0, 0.0, 0.0));
  float n010 = hash31(p + vec3(0.0, 1.0, 0.0));
  float n110 = hash31(p + vec3(1.0, 1.0, 0.0));
  float n001 = hash31(p + vec3(0.0, 0.0, 1.0));
  float n101 = hash31(p + vec3(1.0, 0.0, 1.0));
  float n011 = hash31(p + vec3(0.0, 1.0, 1.0));
  float n111 = hash31(p + vec3(1.0, 1.0, 1.0));

  float nx00 = mix(n000, n100, s.x);
  float nx10 = mix(n010, n110, s.x);
  float nx01 = mix(n001, n101, s.x);
  float nx11 = mix(n011, n111, s.x);

  float nxy0 = mix(nx00, nx10, s.y);
  float nxy1 = mix(nx01, nx11, s.y);
  return mix(nxy0, nxy1, s.z);
}

float fbm(vec3 p) {
  float value = 0.0;
  float amp = 0.5;
  for (int i = 0; i < 4; i++) {
    value += amp * noise3D(p);
    p = p * 2.04 + vec3(1.7, 9.2, 3.4);
    amp *= 0.5;
  }
  return value;
}

// Smooth, singularity-free Kerr null-geodesic effective-potential acceleration.
// Exact Schwarzschild term (-1.5 * rs * L^2 / r^5 * r_vec) plus bounded Kerr spin-orbit
// coupling that shifts prograde/retrograde critical impact parameters to produce the
// authentic D-shaped Kerr shadow without singular 1/r^3 or 1/r^7 vortex artifacts.
vec3 getAccel(vec3 posVal, vec3 vVal, float rsVal, float aParam, vec3 spinAxis) {
  float r2 = dot(posVal, posVal);
  float r = sqrt(max(r2, 0.04));
  float r3 = r2 * r;
  float r5 = max(r3 * r2, 0.08);
  vec3 Lvec = cross(posVal, vVal);
  float L2 = dot(Lvec, Lvec);

  float spinShift = 0.0;
  if (aParam > 0.001) {
    // Backwards-traced ray has photon L_z = -dot(r x dir, spinAxis).
    float LzPhoton = -dot(Lvec, spinAxis);
    float sin2Theta = clamp(1.0 - (posVal.y * posVal.y) / max(r2, 0.04), 0.0, 1.0);
    // Smoothly shifts effective angular momentum: prograde rays hug closer, retrograde deflect wider.
    spinShift = clamp(-1.35 * aParam * LzPhoton * sin2Theta, -0.45 * L2, 0.65 * L2);
  }

  float L2Eff = max(0.0, L2 + spinShift);
  float radialAccel = -1.5 * rsVal * L2Eff / r5;
  vec3 accel = radialAccel * posVal;

  if (aParam > 0.001) {
    // Subtle Lense-Thirring frame-dragging proportional to velocity cross spin (vanishes for static rays).
    vec3 drag = (2.0 * aParam * rsVal / max(r3, 0.65)) * cross(spinAxis, vVal);
    // Keep dragging strictly transverse to ray speed.
    accel += (drag - vVal * dot(drag, vVal)) * 0.12;
  }

  return accel;
}

// Smooth blackbody color ramp (Kelvin -> linear RGB)
vec3 blackbodyColor(float kelvin) {
  float t = clamp((kelvin - 1400.0) / 10600.0, 0.0, 1.0);
  vec3 deepRed = vec3(0.85, 0.14, 0.02);
  vec3 amber = vec3(1.00, 0.44, 0.08);
  vec3 gold = vec3(1.00, 0.80, 0.42);
  vec3 whiteHot = vec3(0.96, 0.96, 1.00);
  vec3 blueWhite = vec3(0.60, 0.82, 1.00);

  vec3 col = mix(deepRed, amber, smoothstep(0.0, 0.25, t));
  col = mix(col, gold, smoothstep(0.22, 0.50, t));
  col = mix(col, whiteHot, smoothstep(0.48, 0.78, t));
  col = mix(col, blueWhite, smoothstep(0.75, 1.0, t));
  return col;
}

vec3 sampleStars(vec3 dir, float density, float scale, float brightness) {
  vec3 g = dir * scale;
  vec3 cell = floor(g);
  vec3 local = fract(g) - 0.5;
  vec3 rnd = hash33(cell);

  vec3 color = vec3(0.0);
  if (rnd.x > density) {
    vec3 offset = (rnd - 0.5) * 0.45;
    float d = length(local - offset);
    float core = smoothstep(0.16, 0.0, d);
    float halo = exp(-d * 14.0) * 0.55;
    float intensity = (core + halo) * (1.2 + 3.2 * rnd.z);

    vec3 spectral;
    if (rnd.y > 0.82) {
      spectral = vec3(0.55, 0.80, 1.00); // O/B blue giant
    } else if (rnd.y > 0.56) {
      spectral = vec3(0.92, 0.95, 1.00); // A/F white star
    } else if (rnd.y > 0.28) {
      spectral = vec3(1.00, 0.88, 0.54); // G/K golden star
    } else {
      spectral = vec3(1.00, 0.44, 0.20); // M red dwarf
    }

    color = spectral * intensity * brightness;
  }
  return color;
}

vec3 sampleBackground(vec3 dir, float time) {
  vec3 col = vec3(0.008, 0.010, 0.020);

  if (u_bgMode == 0) {
    // OBAFGKM Deep Starfield
    col += sampleStars(dir, 0.935, 68.0, 2.0);
    col += sampleStars(dir, 0.945, 165.0, 1.2);
    float faintDust = exp(-abs(dir.y) * 4.5) * (0.04 + 0.05 * fbm(dir * 6.0));
    col += vec3(0.10, 0.14, 0.26) * faintDust;
  } else if (u_bgMode == 1) {
    // Spherical Celestial Grid (right ascension alpha, declination delta) — zero cube seams
    float ra = atan(dir.z, dir.x); // [-pi, pi]
    float dec = asin(clamp(dir.y, -1.0, 1.0)); // [-pi/2, pi/2]

    float raFreq = 12.0 / PI;  // 24 meridians around sky
    float decFreq = 6.0 / PI;  // 12 parallels pole-to-pole

    float dRa = abs(fract(ra * raFreq * 0.5 + 0.5) - 0.5);
    float dDec = abs(fract(dec * decFreq + 0.5) - 0.5);

    float cosDec = max(cos(dec), 0.12);
    float dirFw = length(fwidth(dir));
    float fwRa = clamp(dirFw * raFreq * 0.5 / cosDec, 0.010, 0.22);
    float fwDec = clamp(dirFw * decFreq, 0.010, 0.22);

    float lineRa = 1.0 - smoothstep(0.0, fwRa, dRa);
    float lineDec = 1.0 - smoothstep(0.0, fwDec, dDec);

    float eqLine = 1.0 - smoothstep(0.0, 0.022, abs(dec));
    float pmLine = 1.0 - smoothstep(0.0, 0.022 / cosDec, min(abs(ra), abs(PI - abs(ra))));

    // Fade meridians softly near exact zenith/nadir poles to avoid pinching clutter
    float poleFade = smoothstep(0.02, 0.20, cos(dec));
    float grid = max(lineRa * poleFade, lineDec);

    col = vec3(0.010, 0.018, 0.036);
    col += vec3(0.14, 0.42, 0.72) * grid * 0.85;
    col += vec3(0.32, 0.82, 1.00) * eqLine * 0.75;
    col += vec3(0.68, 0.42, 1.00) * pmLine * 0.55;
    col += sampleStars(dir, 0.955, 85.0, 0.95);
  } else if (u_bgMode == 2) {
    // Galactic Core Bulge (tilted Milky Way plane + dark dust lanes)
    float tilt = 0.38;
    float cs = cos(tilt);
    float sn = sin(tilt);
    vec3 gDir = vec3(dir.x, cs * dir.y - sn * dir.z, sn * dir.y + cs * dir.z);

    float galLat = abs(gDir.y);
    float band = exp(-galLat * 4.2);
    float coreDist = length(vec2(gDir.x * 1.0, gDir.y * 2.6));
    float coreAlign = smoothstep(-0.2, 0.9, -gDir.z);
    float bulge = exp(-coreDist * 3.0) * coreAlign;

    float clouds = fbm(gDir * 7.0 + vec3(0.0, 0.0, 1.4));
    float dust = smoothstep(0.42, 0.76, fbm(gDir * 11.0 + vec3(3.1, 0.7, 2.2)));

    vec3 bandCol = mix(vec3(0.06, 0.08, 0.20), vec3(0.36, 0.24, 0.14), clouds);
    vec3 bulgeCol = vec3(0.42, 0.29, 0.18) * bulge * 0.95;
    col += bandCol * band * (0.25 + 0.65 * clouds) * (1.0 - 0.72 * dust);
    col += bulgeCol * (1.0 - 0.50 * dust);
    col += sampleStars(dir, 0.935, 76.0, 1.35);
    col += sampleStars(dir, 0.952, 180.0, 0.85);
  } else {
    // Emission Nebula
    float n1 = fbm(dir * 3.8 + vec3(time * 0.008, 0.0, 0.0));
    float n2 = fbm(dir * 6.5 - vec3(0.0, time * 0.006, 1.3));
    float ridge = pow(max(0.0001, 1.0 - abs(n1 * 2.0 - 1.0)), 2.2);

    vec3 teal = vec3(0.06, 0.42, 0.58) * smoothstep(0.32, 0.85, n2);
    vec3 magenta = vec3(0.56, 0.14, 0.46) * smoothstep(0.38, 0.88, n1);
    vec3 violet = vec3(0.24, 0.12, 0.52) * ridge * 0.9;

    col += (teal + magenta + violet) * 0.95;
    col += sampleStars(dir, 0.930, 74.0, 1.8);
    col += sampleStars(dir, 0.948, 170.0, 1.0);
  }

  return col;
}

void main() {
  float aspect = u_resolution.x / max(u_resolution.y, 1.0);
  vec2 ndc = v_uv * 2.0 - 1.0;
  if (aspect >= 1.0) {
    ndc.x *= aspect;
  } else {
    ndc.y /= aspect;
  }

  vec3 cw = normalize(u_cameraTarget - u_cameraPos);
  vec3 worldUp = abs(cw.y) > 0.985 ? vec3(0.0, 0.0, 1.0) : vec3(0.0, 1.0, 0.0);
  vec3 cu = normalize(cross(cw, worldUp));
  vec3 cv = normalize(cross(cu, cw));

  float fovScale = 0.62;
  vec3 rayDir = normalize(cw + (cu * ndc.x + cv * ndc.y) * fovScale);

  // Keep rs = 1.0 in shader coordinates so camera distance cleanly frames the compact object.
  // Subtle mass-dependent lensing scale gives tactile feedback across 10..1000 M_sun.
  float rs = 1.0;
  float lensingRs = clamp(u_massScale, 0.88, 1.18);
  float spinClamped = clamp(u_spin, 0.0, 0.99);
  float aParam = spinClamped * 0.5 * lensingRs;

  bool isNeutronStar = u_objectType == 1;
  float rHorizon = max(0.51, u_rHorizon);
  float rNeutronStar = 1.45 * rs;
  float innerDiskRadius = isNeutronStar
    ? rNeutronStar * 1.28
    : max(rHorizon * 1.08, u_rIsco);
  float outerDiskRadius = 8.2 * rs;

  vec3 spinAxis = vec3(0.0, 1.0, 0.0);
  float pulsarTilt = 0.45; // ~26 deg magnetic obliquity
  float pulsarRotAngle = u_time * u_pulsarSpeed * TWO_PI;
  vec3 magAxis = normalize(vec3(
    sin(pulsarTilt) * cos(pulsarRotAngle),
    cos(pulsarTilt),
    sin(pulsarTilt) * sin(pulsarRotAngle)
  ));

  float camDist = length(u_cameraPos);
  float escapeOutward = max(18.0, camDist + 4.0);
  float escapeMax = max(32.0, camDist + 12.0);

  vec3 pos = u_cameraPos;
  vec3 dir = rayDir;
  vec3 accumulatedColor = vec3(0.0);
  float transmittance = 1.0;
  float totalDeflection = 0.0;

  const float dtBase = 0.05;
  const int MAX_STEPS = 185;

  for (int i = 0; i < MAX_STEPS; i++) {
    float r2 = dot(pos, pos);
    float r = sqrt(r2);

    if (isNeutronStar) {
      if (r <= rNeutronStar) {
        vec3 normal = pos / max(r, 1e-5);
        float magDot = abs(dot(normal, magAxis));
        float hotspot = pow(max(magDot, 0.0001), 11.0) * 4.2;

        float crustU = atan(normal.z, normal.x) + pulsarRotAngle;
        float crustV = acos(clamp(normal.y, -1.0, 1.0));
        float gridLine = max(
          smoothstep(0.92, 0.99, abs(sin(crustU * 6.0))),
          smoothstep(0.92, 0.99, abs(sin(crustV * 6.0)))
        );
        float crustBands = 0.72 + 0.28 * sin(crustV * 10.0) * sin(crustU * 5.0);
        vec3 crustGlow = vec3(0.22, 0.56, 1.00) * crustBands + vec3(0.45, 0.85, 1.00) * gridLine * 0.9;
        vec3 poleGlow = vec3(1.00, 0.93, 0.80) * 3.8;
        vec3 surfaceColor = mix(crustGlow, poleGlow, clamp(hotspot, 0.0, 1.0));

        // Limb brightening + surface gravitational redshift sqrt(1 - rs / R_NS)
        float limb = pow(max(clamp(dot(normal, -dir), 0.0, 1.0), 0.0001), 0.55);
        float gRedshift = sqrt(max(0.05, 1.0 - rs / rNeutronStar));
        accumulatedColor += surfaceColor * (0.45 + 0.85 * limb) * gRedshift * transmittance;
        transmittance = 0.0;
        break;
      }
    } else if (r <= rHorizon) {
      transmittance = 0.0;
      break;
    }

    float outwardDot = dot(pos, dir);
    if ((r > escapeOutward && outwardDot > 0.0) || r > escapeMax) {
      break;
    }

    float dt = dtBase * clamp(r * 0.42, 0.26, 3.0);
    float r3 = r2 * r;

    // 4th-order Runge-Kutta geodesic step
    vec3 k1v = getAccel(pos, dir, lensingRs, aParam, spinAxis);
    vec3 k1p = dir;

    vec3 p2 = pos + k1p * (dt * 0.5);
    vec3 v2 = dir + k1v * (dt * 0.5);
    vec3 k2v = getAccel(p2, v2, lensingRs, aParam, spinAxis);
    vec3 k2p = v2;

    vec3 p3 = pos + k2p * (dt * 0.5);
    vec3 v3 = dir + k2v * (dt * 0.5);
    vec3 k3v = getAccel(p3, v3, lensingRs, aParam, spinAxis);
    vec3 k3p = v3;

    vec3 p4 = pos + k3p * dt;
    vec3 v4 = dir + k3v * dt;
    vec3 k4v = getAccel(p4, v4, lensingRs, aParam, spinAxis);
    vec3 k4p = v4;

    vec3 oldDir = dir;
    dir = normalize(dir + (k1v + 2.0 * k2v + 2.0 * k3v + k4v) * (dt / 6.0));
    vec3 nextPos = pos + (k1p + 2.0 * k2p + 2.0 * k3p + k4p) * (dt / 6.0);

    totalDeflection += acos(clamp(dot(oldDir, dir), -1.0, 1.0));

    // Volumetric flared accretion disk
    if (u_diskBrightness > 0.001) {
      float diskHeight = 0.072 * r;
      float distToEq = abs(pos.y);

      if (distToEq < diskHeight * 2.3 && r >= innerDiskRadius && r <= outerDiskRadius) {
        float radialNorm = (r - innerDiskRadius) / max(0.01, outerDiskRadius - innerDiskRadius);
        float radialDensity = smoothstep(0.0, 0.08, radialNorm)
          * pow(max(0.0001, 1.0 - smoothstep(0.24, 1.0, radialNorm)), 1.65);
        float verticalDensity = exp(-0.5 * (distToEq * distToEq) / max(0.0001, diskHeight * diskHeight));

        float omega = sqrt(rs / max(0.02, r3));
        float diskPhi = atan(pos.z, pos.x) - u_time * 0.85 * omega;
        float spiral = 0.68 + 0.32 * sin(diskPhi * 3.0 + r * 2.3);
        float turb = 0.65 + 0.70 * noise3D(vec3(cos(diskPhi) * r * 1.4, pos.y * 8.0, sin(diskPhi) * r * 1.4));

        float stepDensity = radialDensity * verticalDensity * spiral * turb * dt * 3.2 * u_diskBrightness;

        if (stepDensity > 0.001) {
          float vKepler = sqrt(rs / max(0.02, 2.0 * r)) * (1.0 + 0.16 * spinClamped);
          vec3 tangent = normalize(cross(spinAxis, pos));
          float beta = min(0.84, vKepler);
          float gamma = 1.0 / sqrt(max(0.02, 1.0 - beta * beta));
          float cosTheta = dot(tangent, -dir);
          float doppler = 1.0 / (gamma * max(0.18, 1.0 - beta * cosTheta));
          float gravRedshift = sqrt(max(0.18, 1.0 - rHorizon / max(r, rHorizon * 1.08)));
          float totalShift = doppler * gravRedshift;

          float tempLocal = (u_diskTemp * pow(max(0.05, innerDiskRadius / r), 0.72)) * clamp(totalShift, 0.42, 1.75);
          vec3 emitColor = blackbodyColor(tempLocal);

          // Liouville invariant I_obs / I_emit = g^4 (gentle roll-off preserves rich disk texture)
          float beamingBoost = pow(clamp(totalShift, 0.30, 1.95), 3.6);
          vec3 diskEmission = emitColor * beamingBoost * stepDensity * 1.15;

          accumulatedColor += diskEmission * transmittance;
          transmittance *= exp(-stepDensity * 0.62);

          if (transmittance < 0.01) {
            break;
          }
        }
      }
    }

    // Relativistic polar jets & pulsar lighthouse beams
    if (u_jetIntensity > 0.001) {
      vec3 jetAxis = isNeutronStar ? magAxis : spinAxis;
      float axisProj = dot(pos, jetAxis);
      float projDist = abs(axisProj);
      vec3 perpVec = pos - jetAxis * axisProj;
      float perpDist = length(perpVec);
      float baseMin = isNeutronStar ? rNeutronStar * 0.92 : max(0.75, rHorizon * 1.05);
      float beamRadius = max(0.11, (projDist - baseMin * 0.5) * u_jetSpread + 0.16);

      if (projDist > baseMin && projDist < 22.0 && perpDist < beamRadius) {
        float coreFactor = smoothstep(beamRadius, beamRadius * 0.18, perpDist);
        float distDecay = 1.0 / (1.0 + projDist * 0.16);

        float helixAngle = atan(perpVec.z, perpVec.x) + projDist * 1.15 - u_time * 3.8;
        float helical = 0.72 + 0.35 * sin(helixAngle * 2.0);

        vec3 knotPos = pos * 2.6 - jetAxis * sign(axisProj) * u_time * 5.2;
        float knot = noise3D(knotPos);
        float knotBoost = 0.55 + pow(max(knot, 0.0001), 2.5) * 2.8;

        float pulseMod = 1.0;
        if (isNeutronStar) {
          float align = max(0.0001, dot(-dir, jetAxis * sign(axisProj)));
          pulseMod = 0.65 + 2.4 * pow(align, 4.0);
        }

        float jetDensity = coreFactor * distDecay * helical * knotBoost * pulseMod * dt * u_jetIntensity * 1.9;
        if (jetDensity > 0.001) {
          vec3 jetBase = isNeutronStar
            ? vec3(0.68, 0.38, 1.00)
            : vec3(0.22, 0.68, 1.00);
          vec3 jetCol = mix(jetBase, vec3(0.92, 0.97, 1.00), coreFactor * 0.72);
          accumulatedColor += jetCol * jetDensity * transmittance * 1.8;
          transmittance *= exp(-jetDensity * 0.58);

          if (transmittance < 0.01) {
            break;
          }
        }
      }
    }

    pos = nextPos;
  }

  if (transmittance > 0.005) {
    vec3 bg = sampleBackground(dir, u_time);

    // Relativistic n=1, n=2 photon-ring deflection glow
    float n1Ring = smoothstep(2.6, 3.8, totalDeflection) * (1.0 - smoothstep(3.9, 6.2, totalDeflection));
    float n2Ring = smoothstep(5.8, 8.2, totalDeflection);
    float ringScale = isNeutronStar ? 0.25 : (u_diskBrightness > 0.01 ? 1.0 : 0.45);
    vec3 photonRingColor = isNeutronStar
      ? vec3(0.55, 0.78, 1.00)
      : vec3(1.00, 0.86, 0.62);
    vec3 photonRingGlow = photonRingColor * (n1Ring * 0.38 + n2Ring * 0.95) * ringScale;

    accumulatedColor += (bg + photonRingGlow) * transmittance;
  }

  // ACES filmic tone mapping
  const float aC = 2.51;
  const float bC = 0.03;
  const float cC = 2.43;
  const float dC = 0.59;
  const float eC = 0.14;
  vec3 mapped = (accumulatedColor * (aC * accumulatedColor + bC))
    / (accumulatedColor * (cC * accumulatedColor + dC) + eC);
  mapped = pow(max(clamp(mapped, vec3(0.0), vec3(1.0)), vec3(0.00001)), vec3(1.0 / 2.2));

  outColor = vec4(mapped, 1.0);
}
`;
