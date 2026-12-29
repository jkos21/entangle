export const relativityVertexShaderSource = `#version 300 es
precision highp float;

in vec2 a_position;
out vec2 v_uv;

void main() {
  v_uv = a_position * 0.5 + 0.5;
  gl_Position = vec4(a_position, 0.0, 1.0);
}
`;

export const relativityFragmentShaderSource = `#version 300 es
precision highp float;

in vec2 v_uv;
out vec4 fragColor;

uniform vec2 u_resolution;
uniform float u_time;
uniform float u_coordTime;
uniform float u_properTime;
uniform float u_beta;
uniform float u_gamma;
uniform float u_restLength;
uniform int u_viewMode;
uniform float u_shipPos;
uniform float u_targetDist;

const float PI = 3.14159265359;
const float TWO_PI = 6.28318530718;

float hash21(vec2 p) {
  p = fract(p * vec2(127.1, 311.7));
  p += dot(p, p + 34.53);
  return fract(p.x * p.y);
}

vec3 hash33(vec3 p3) {
  p3 = fract(p3 * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yxz + 33.33);
  return fract((p3.xxy + p3.yxx) * p3.zyx);
}

float sdSegment(vec2 p, vec2 a, vec2 b) {
  vec2 pa = p - a;
  vec2 ba = b - a;
  float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-6), 0.0, 1.0);
  return length(pa - ba * h);
}

float sdRoundedBox(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - b + r;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}

// Smooth Kelvin -> RGB blackbody approximation (1300 K .. 34000 K)
vec3 blackbody(float kelvin) {
  float t = clamp(kelvin, 1200.0, 35000.0) / 100.0;
  float r;
  float g;
  float b;

  if (t <= 66.0) {
    r = 1.0;
    g = clamp((99.470802 * log(max(t, 1.0)) - 161.119568) / 255.0, 0.0, 1.0);
  } else {
    r = clamp((329.698727 * pow(t - 60.0, -0.13320476)) / 255.0, 0.0, 1.0);
    g = clamp((288.122170 * pow(t - 60.0, -0.07551485)) / 255.0, 0.0, 1.0);
  }

  if (t >= 66.0) {
    b = 1.0;
  } else if (t <= 19.0) {
    b = 0.0;
  } else {
    b = clamp((138.517731 * log(t - 10.0) - 305.044793) / 255.0, 0.0, 1.0);
  }

  return vec3(r, g, b);
}

// Multi-layer spherical starfield in the rest frame direction rdRest
vec3 sampleStarfield(vec3 rdRest, float doppler, float betaMag) {
  vec3 col = vec3(0.0);

  // Subtle inclined galactic dust band
  float galLat = dot(rdRest, normalize(vec3(0.32, 0.88, -0.35)));
  float band = exp(-galLat * galLat * 11.0);
  float dust = 0.6 + 0.4 * sin(rdRest.x * 7.0 + rdRest.z * 5.0) * cos(rdRest.y * 6.0 - rdRest.x * 4.0);
  vec3 bandCol = blackbody(clamp(5400.0 * doppler, 1400.0, 28000.0));
  col += bandCol * band * dust * 0.08 * clamp(pow(doppler, 1.2), 0.12, 3.2);

  // Spherical cell projection (2 layers of stars)
  float phi = atan(rdRest.x, rdRest.z);
  float theta = acos(clamp(rdRest.y, -1.0, 1.0));
  vec2 skyUv = vec2(phi / TWO_PI + 0.5, theta / PI);

  for (int layer = 0; layer < 2; layer++) {
    float scale = (layer == 0) ? 34.0 : 62.0;
    vec2 grid = skyUv * vec2(scale * 2.0, scale);
    vec2 id = floor(grid);
    vec2 gv = fract(grid) - 0.5;
    vec3 h = hash33(vec3(id, float(layer) * 19.3 + 7.1));

    float keepThresh = (layer == 0) ? 0.68 : 0.78;
    if (h.z > keepThresh) {
      vec2 jitter = (h.xy - 0.5) * 0.68;
      // Correct horizontal compression near celestial poles
      float sinT = max(sin(theta), 0.18);
      vec2 diff = (gv - jitter) * vec2(sinT, 1.0);
      float d = length(diff);
      float size = (layer == 0) ? 0.055 : 0.036;
      float star = exp(-d * d / (size * size * 0.45));
      float baseTemp = mix(3200.0, 9600.0, h.x);
      // Doppler shift starlight temperature (blueshift ahead, redshift astern)
      float obsTemp = clamp(baseTemp * doppler, 1300.0, 34000.0);
      // Subtle headlight beaming brightness (clamped for visual comfort)
      float beam = clamp(pow(doppler, 1.65), 0.18, 4.2);
      float mag = mix(0.45, 1.15, (h.z - keepThresh) / (1.0 - keepThresh));
      col += blackbody(obsTemp) * star * beam * mag * (0.85 + 0.3 * betaMag);
    }
  }

  return col;
}

vec3 renderPilotOptical(vec2 uv, vec2 res) {
  vec2 ndc = (uv - 0.5) * 2.0;
  float aspect = res.x / max(res.y, 1.0);
  ndc.x *= aspect;

  // Wide-angle cockpit perspective looking forward along +z
  float focal = 1.12;
  vec3 rd = normalize(vec3(ndc, focal));

  // Signed velocity supports reverse direction on inbound Twin leg
  float beta = clamp(u_beta, -0.996, 0.996);
  float absBeta = abs(beta);
  float gamma = max(u_gamma, 1.0);

  // Exact inverse relativistic aberration: rest-frame emission direction
  float denom = max(1e-4, 1.0 - beta * rd.z);
  vec3 rdRest = normalize(vec3(
    rd.x / (gamma * denom),
    rd.y / (gamma * denom),
    (rd.z - beta) / denom
  ));

  // Per-pixel Doppler shift factor D = f_obs / f_emit
  float doppler = clamp(1.0 / max(1e-3, gamma * denom), 0.05, 22.0);

  vec3 col = vec3(0.008, 0.012, 0.026);
  col += sampleStarfield(rdRest, doppler, absBeta);

  // Rest-frame celestial latitude rings (30, 60, 90, 120, 150 deg around +z)
  // As β → 1, the 90° rest-frame equator ring collapses inward to arccos(β)
  float restTheta = acos(clamp(rdRest.z, -1.0, 1.0));
  float eqDist = abs(restTheta - 0.5 * PI);
  float eqRing = smoothstep(0.022, 0.002, eqDist);
  float eqHalo = exp(-eqDist * eqDist / 0.0018);
  vec3 eqCol = blackbody(clamp(5600.0 * doppler, 1500.0, 26000.0));
  col += mix(vec3(0.98, 0.72, 0.24), eqCol, 0.45) * (eqRing * 0.72 + eqHalo * 0.20);

  for (int k = 1; k <= 5; k++) {
    if (k == 3) continue; // 90 deg already rendered prominently
    float target = float(k) * (PI / 6.0);
    float latDist = abs(restTheta - target);
    float latLine = smoothstep(0.012, 0.0015, latDist);
    vec3 latCol = blackbody(clamp(6200.0 * doppler, 1500.0, 26000.0));
    col += latCol * latLine * 0.22;
  }

  // Meridian spokes in rest frame
  float restPhi = atan(rdRest.y, rdRest.x);
  float spokePhase = abs(fract((restPhi / TWO_PI) * 12.0 + 0.5) - 0.5);
  float spokeLine = smoothstep(0.014, 0.002, spokePhase) * smoothstep(0.08, 0.22, restTheta) * smoothstep(PI - 0.08, PI - 0.22, restTheta);
  col += vec3(0.35, 0.58, 0.75) * spokeLine * 0.14;

  // Periodic Lorentz-contracted corridor ring gates sweeping past
  float perpLen = max(length(rd.xy), 0.035);
  float ringRadius = 1.65;
  float gateSpacing = max(u_restLength * 0.55, 2.2) / gamma;
  float travel = u_shipPos * 3.5;

  for (int g = 0; g < 6; g++) {
    float zBase = float(g) * gateSpacing - mod(travel, gateSpacing);
    float z = zBase + 0.65;
    if (z <= 0.18) continue;
    float tHit = z / max(rd.z, 0.05);
    float hitR = length(rd.xy * tHit);
    float dRing = abs(hitR - ringRadius);
    float fadeZ = exp(-z * 0.11) * smoothstep(0.18, 0.65, z);
    // Doppler color shift of gate beacons
    float gateCos = rd.z;
    float gateD = clamp(1.0 / max(1e-3, gamma * (1.0 - beta * gateCos)), 0.08, 12.0);
    vec3 gateCol = blackbody(clamp(4800.0 * gateD, 1500.0, 28000.0));
    float ringCore = smoothstep(0.085, 0.01, dRing) * fadeZ;
    float ringGlow = exp(-dRing * dRing / 0.025) * fadeZ * 0.42;
    col += gateCol * (ringCore * 0.85 + ringGlow) * smoothstep(0.04, 0.18, perpLen);

    // 4 beacon pips around each gate ring
    float ang = atan(rd.y, rd.x);
    float pip = smoothstep(0.16, 0.02, abs(fract((ang / TWO_PI) * 4.0 + 0.5) - 0.5));
    col += mix(gateCol, vec3(1.0), 0.5) * pip * smoothstep(0.16, 0.02, dRing) * fadeZ * 0.65;
  }

  // Forward velocity crosshair reticle
  float rHud = length(ndc);
  float crossGap = 0.035;
  float crossLen = 0.095;
  float horiz = smoothstep(0.008, 0.001, abs(ndc.y)) * step(crossGap, abs(ndc.x)) * step(abs(ndc.x), crossLen);
  float vert = smoothstep(0.008, 0.001, abs(ndc.x)) * step(crossGap, abs(ndc.y)) * step(abs(ndc.y), crossLen);
  float centerDot = smoothstep(0.014, 0.004, rHud);
  col += vec3(0.98, 0.78, 0.34) * (horiz + vert + centerDot) * 0.55;

  // Soft headlight glow bloom at center when |β| is high
  float forwardGlow = exp(-dot(ndc, ndc) * mix(1.4, 3.8, absBeta)) * pow(absBeta, 2.2) * 0.36;
  col += blackbody(clamp(6500.0 * (1.0 + absBeta * 2.5), 5500.0, 32000.0)) * forwardGlow;

  return col;
}

// Draw stylized relativistic spacecraft with embedded transverse photon light-clock
vec3 drawShipAndClock(
  vec2 p,
  vec2 center,
  float halfLen,
  float halfH,
  float gammaFactor,
  float clockPhase,
  float isContractedFrame,
  vec3 tint,
  float px
) {
  vec3 col = vec3(0.0);
  vec2 local = p - center;
  float effHalfLen = max(halfLen / gammaFactor, px * 6.0);

  // Outer sleek hull silhouette
  float hull = sdRoundedBox(local, vec2(effHalfLen, halfH), min(halfH * 0.65, effHalfLen * 0.45));
  float fill = smoothstep(px * 1.5, -px * 1.5, hull);
  float edge = smoothstep(px * 2.2, 0.0, abs(hull));
  col += tint * fill * 0.16 + tint * edge * 0.90;

  // Nose cone accent chevron pointing right
  vec2 noseTip = vec2(effHalfLen * 0.95, 0.0);
  float dNose = length(local - noseTip);
  col += vec3(0.98, 0.88, 0.55) * smoothstep(px * 6.0, px * 0.8, dNose) * 0.90;

  // Transverse photon light-clock cavity mirrors (top & bottom)
  float mirrorHalfW = max(effHalfLen * 0.42, px * 5.0);
  float mirrorY = halfH * 0.62;
  float mTop = sdSegment(local, vec2(-mirrorHalfW, mirrorY), vec2(mirrorHalfW, mirrorY));
  float mBot = sdSegment(local, vec2(-mirrorHalfW, -mirrorY), vec2(mirrorHalfW, -mirrorY));
  col += vec3(0.85, 0.95, 1.0) * (smoothstep(px * 2.2, 0.0, mTop) + smoothstep(px * 2.2, 0.0, mBot)) * 0.95;

  // Bouncing photon pulse (vertical in S', stretched diagonal zig-zag trail in S)
  float tri = abs(fract(clockPhase) * 2.0 - 1.0); // 0 -> 1 -> 0
  float photonY = mix(-mirrorY, mirrorY, tri);
  vec2 photonPos = vec2(0.0, photonY);
  float dPhoton = length(local - photonPos);
  vec3 photonCol = vec3(0.32, 0.96, 1.0);
  col += photonCol * exp(-dPhoton * dPhoton / (px * px * 90.0)) * 1.15;
  col += vec3(1.0) * smoothstep(px * 3.8, 0.0, dPhoton) * 0.95;

  // Show zig-zag path hint in Network frame S (where clock ticks slower by 1/γ)
  if (isContractedFrame > 0.5 && abs(u_beta) > 0.04) {
    float spanX = clamp(abs(u_beta) * 0.16, 0.02, 0.22);
    vec2 a = vec2(-spanX, -mirrorY);
    vec2 b = vec2(0.0, mirrorY);
    vec2 c = vec2(spanX, -mirrorY);
    float dZig = min(sdSegment(local, a, b), sdSegment(local, b, c));
    col += vec3(0.24, 0.85, 1.0) * smoothstep(px * 1.6, 0.0, dZig) * 0.35;
  }

  return col;
}

vec3 renderDualFrameSplit(vec2 uv, vec2 res) {
  float minDim = min(res.x, res.y);
  float px = 1.0 / minDim;
  float beta = clamp(u_beta, -0.996, 0.996);
  float gamma = max(u_gamma, 1.0);
  float aspect = res.x / max(res.y, 1.0);

  bool isTop = uv.y >= 0.5;
  // Sub-panel local coords: y spans [-0.25, +0.25] centered at panel midline
  vec2 p = vec2((uv.x - 0.5) * aspect, (isTop ? (uv.y - 0.75) : (uv.y - 0.25)));
  float halfW = 0.5 * aspect;

  vec3 col = isTop ? vec3(0.012, 0.020, 0.038) : vec3(0.018, 0.016, 0.030);

  // Subtle background grid
  vec2 g = abs(fract((p + 0.5) * 10.0) - 0.5) / 10.0;
  col += (isTop ? vec3(0.14, 0.42, 0.58) : vec3(0.55, 0.38, 0.14))
    * smoothstep(px * 1.2, 0.0, min(g.x, g.y)) * 0.06;

  // Horizontal track axis
  col += vec3(0.55, 0.65, 0.78) * smoothstep(px * 1.5, 0.0, abs(p.y + 0.09)) * 0.28;

  // Rest pylon spacing in screen units
  float baseSpacing = clamp(0.18 + u_restLength * 0.008, 0.18, 0.36);

  if (isTop) {
    // Frame S (Beacon Network Rest Frame): pylons stationary & spaced L₀, ship contracted by 1/γ
    float pylonStart = -halfW - baseSpacing;
    for (int i = 0; i < 12; i++) {
      float x = pylonStart + float(i) * baseSpacing;
      if (x > halfW + baseSpacing) break;
      float dPole = sdSegment(p, vec2(x, -0.13), vec2(x, 0.10));
      col += vec3(0.26, 0.78, 0.96) * smoothstep(px * 2.4, 0.0, dPole) * 0.48;
      col += vec3(0.75, 0.96, 1.0) * smoothstep(px * 4.5, 0.0, length(p - vec2(x, 0.10))) * 0.70;
    }

    // Ship sweeps horizontally across the frame
    float shipX = mod(u_coordTime * beta * 0.36 + halfW + 0.25, 2.0 * halfW + 0.50) - (halfW + 0.25);
    col += drawShipAndClock(
      p,
      vec2(shipX, -0.015),
      0.135,
      0.048,
      gamma,
      u_properTime * 0.85,
      1.0,
      vec3(0.98, 0.74, 0.26),
      px
    );
  } else {
    // Frame S' (Ship Proper Frame): ship full length at center, pylons contracted L₀/γ rushing past
    float contractedSpacing = max(baseSpacing / gamma, px * 16.0);
    float scroll = mod(u_properTime * beta * 0.36, contractedSpacing);
    float startX = -mod(halfW, contractedSpacing) - contractedSpacing - scroll;
    for (int i = 0; i < 36; i++) {
      float x = startX + float(i) * contractedSpacing;
      if (x > halfW + contractedSpacing) break;
      float dPole = sdSegment(p, vec2(x, -0.13), vec2(x, 0.10));
      col += vec3(0.96, 0.68, 0.24) * smoothstep(px * 2.0, 0.0, dPole) * 0.42;
      col += vec3(1.0, 0.90, 0.65) * smoothstep(px * 4.0, 0.0, length(p - vec2(x, 0.10))) * 0.62;
    }

    // Stationary full-length ship at center
    col += drawShipAndClock(
      p,
      vec2(0.0, -0.015),
      0.135,
      0.048,
      1.0,
      u_properTime * 0.85,
      0.0,
      vec3(0.98, 0.78, 0.32),
      px
    );
  }

  // Crisp divider bar between frames S and S'
  float divider = smoothstep(px * 2.2, 0.0, abs(uv.y - 0.5));
  col = mix(col, vec3(0.95, 0.74, 0.34), divider * 0.65);

  return col;
}

void main() {
  vec2 res = max(u_resolution, vec2(1.0));
  vec3 col;

  if (u_viewMode == 1) {
    col = renderDualFrameSplit(v_uv, res);
  } else {
    col = renderPilotOptical(v_uv, res);
  }

  // Subtle vignette & anti-banding dither
  vec2 vig = v_uv - 0.5;
  col *= 1.0 - dot(vig, vig) * 0.24;
  col += (hash21(gl_FragCoord.xy + fract(u_time)) - 0.5) * 0.005;

  fragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;
