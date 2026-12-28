export const quantumVertexShaderSource = `#version 300 es
precision highp float;

in vec2 a_position;
out vec2 v_uv;

void main() {
  v_uv = a_position * 0.5 + 0.5;
  gl_Position = vec4(a_position, 0.0, 1.0);
}
`;

export const quantumFragmentShaderSource = `#version 300 es
precision highp float;

in vec2 v_uv;
out vec4 fragColor;

uniform sampler2D u_field;
uniform vec2 u_resolution;
uniform vec2 u_gridSize;
uniform float u_time;
uniform int u_viewMode;
uniform int u_mode;
uniform float u_eta;
uniform float u_detectorX;
uniform float u_barrierRatio;
uniform int u_showDetector;

const float PI = 3.14159265359;
const float TWO_PI = 6.28318530718;

// Subtle anti-banding dither
float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

// Perceptually smooth phase rainbow (balanced luminance across angles)
vec3 phasePalette(float t) {
  vec3 a = vec3(0.50, 0.52, 0.56);
  vec3 b = vec3(0.46, 0.44, 0.44);
  vec3 c = vec3(1.00, 1.00, 1.00);
  vec3 d = vec3(0.00, 0.33, 0.67);
  return clamp(a + b * cos(TWO_PI * (c * t + d)), 0.0, 1.0);
}

// Scientific probability density ramp: cosmic navy -> indigo -> cyan -> white-gold
vec3 densityPalette(float x) {
  vec3 c0 = vec3(0.010, 0.020, 0.055);
  vec3 c1 = vec3(0.065, 0.115, 0.340);
  vec3 c2 = vec3(0.025, 0.470, 0.720);
  vec3 c3 = vec3(0.280, 0.870, 0.960);
  vec3 c4 = vec3(0.955, 0.975, 1.000);
  vec3 c5 = vec3(1.000, 0.925, 0.680);

  if (x < 0.22) {
    return mix(c0, c1, x / 0.22);
  } else if (x < 0.48) {
    return mix(c1, c2, (x - 0.22) / 0.26);
  } else if (x < 0.74) {
    return mix(c2, c3, (x - 0.48) / 0.26);
  } else if (x < 0.90) {
    return mix(c3, c4, (x - 0.74) / 0.16);
  }
  return mix(c4, c5, clamp((x - 0.90) / 0.10, 0.0, 1.0));
}

// Subtle optical-bench coordinate grid
float opticalGrid(vec2 uv) {
  vec2 cells = uv * vec2(14.0, 10.0);
  vec2 f = abs(fract(cells - 0.5) - 0.5) / max(fwidth(cells), vec2(0.0001));
  float minor = 1.0 - min(min(f.x, f.y), 1.0);

  vec2 majorCells = uv * vec2(7.0, 5.0);
  vec2 fm = abs(fract(majorCells - 0.5) - 0.5) / max(fwidth(majorCells), vec2(0.0001));
  float major = 1.0 - min(min(fm.x, fm.y), 1.0);

  // Subtle horizontal optical axis tick line through center
  float axisDist = abs(uv.y - 0.5) * u_resolution.y;
  float axisLine = smoothstep(1.3, 0.2, axisDist);
  float axisDash = step(0.42, fract(uv.x * 48.0));

  return minor * 0.032 + major * 0.055 + axisLine * axisDash * 0.08;
}

void main() {
  // Flip Y so grid row 0 (top) aligns with visual top of the viewport.
  vec2 uv = vec2(v_uv.x, 1.0 - v_uv.y);
  vec2 texel = 1.0 / u_gridSize;

  vec4 field = texture(u_field, uv);
  float amp = field.r;
  float phaseNorm = field.g;
  float coherence = field.b;
  float pot = field.a;

  // Lightweight 4-tap glow around luminous crests
  float ampBlur = 0.25 * (
    texture(u_field, uv + vec2(texel.x * 1.8, 0.0)).r +
    texture(u_field, uv - vec2(texel.x * 1.8, 0.0)).r +
    texture(u_field, uv + vec2(0.0, texel.y * 1.8)).r +
    texture(u_field, uv - vec2(0.0, texel.y * 1.8)).r
  );

  // Background cosmic gradient
  vec3 bg = mix(vec3(0.008, 0.016, 0.042), vec3(0.020, 0.038, 0.086), smoothstep(0.0, 1.0, 1.0 - abs(uv.y - 0.5) * 1.7));
  float grid = opticalGrid(uv);
  bg += vec3(0.14, 0.42, 0.58) * grid;

  vec3 col = bg;

  if (u_viewMode == 0) {
    // Probability density |ψ|² with gentle perceptual lift for faint fringes/tails
    float density = amp * amp;
    float lift = clamp(mix(amp * 0.68, pow(density, 0.72), 0.55), 0.0, 1.0);
    vec3 waveCol = densityPalette(lift);

    // Soft bloom halo from surrounding crests
    float glow = pow(clamp(ampBlur, 0.0, 1.0), 1.85);
    vec3 glowTint = (u_mode == 2 && uv.x > 0.43)
      ? vec3(0.95, 0.68, 0.28)
      : vec3(0.12, 0.66, 0.92);
    col = mix(bg, waveCol, smoothstep(0.015, 0.14, lift));
    col += glowTint * glow * 0.18;

    // Gentle decoherence cue in double-slit zone: high η shifts fringes slightly cooler-muted
    if (u_mode == 0 && uv.x > 0.30) {
      float lum = dot(col, vec3(0.299, 0.587, 0.114));
      col = mix(col, mix(vec3(lum), col, 0.78) + vec3(0.02, 0.0, 0.04) * u_eta, u_eta * 0.28 * smoothstep(0.05, 0.35, amp));
    }
  } else {
    // Complex phase arg(ψ) wheel weighted by amplitude and coherence visibility V
    vec3 wheel = phasePalette(phaseNorm);
    float wheelLuma = dot(wheel, vec3(0.299, 0.587, 0.114));
    // Coherence saturation fade: η → 1 visibly washes phase colors into neutral haze
    float sat = clamp(coherence, 0.0, 1.0);
    vec3 desat = mix(vec3(wheelLuma * 0.88), wheel, sat);
    float weight = clamp(pow(amp, 0.82) * 1.15, 0.0, 1.0);
    col = mix(bg, desat, smoothstep(0.025, 0.22, weight));
    col += desat * pow(clamp(ampBlur, 0.0, 1.0), 2.1) * 0.14;

    // Subtle washed-out quantum mist in decohered region when η is high
    if (u_mode == 0 && uv.x > 0.31) {
      float mist = (1.0 - sat) * weight * 0.22;
      col = mix(col, vec3(0.62, 0.66, 0.76), mist);
    }
  }

  // Subtle source emitter glow on the left in slit modes
  if (u_mode != 2) {
    float srcX = 20.5 / u_gridSize.x;
    float srcDist = abs(uv.x - srcX) * u_resolution.x;
    float srcBand = smoothstep(0.42, 0.05, abs(uv.y - 0.5));
    float srcLine = smoothstep(2.4, 0.0, srcDist) * srcBand;
    float srcPulse = 0.72 + 0.28 * sin(u_time * 3.0);
    col += vec3(0.22, 0.84, 1.0) * srcLine * 0.28 * srcPulse;
  }

  // Frosted glowing glass potential barriers where A > 0.05
  if (pot > 0.05) {
    float wallMask = smoothstep(0.05, 0.22, pot);
    float px = texture(u_field, uv + vec2(texel.x, 0.0)).a;
    float nx = texture(u_field, uv - vec2(texel.x, 0.0)).a;
    float py = texture(u_field, uv + vec2(0.0, texel.y)).a;
    float ny = texture(u_field, uv - vec2(0.0, texel.y)).a;
    float edge = clamp((abs(px - nx) + abs(py - ny)) * 3.2, 0.0, 1.0);

    // Subtle diagonal frosted glass shimmer
    float stripe = 0.5 + 0.5 * sin((uv.x * u_resolution.x + uv.y * u_resolution.y) * 0.45);
    float frost = mix(0.88, 1.08, stripe * 0.35);

    if (u_mode == 2) {
      // Tunneling mode: amber when V0/E >= 1 (sub-barrier), violet when V0/E < 1 (over-barrier)
      float subBarrier = smoothstep(0.85, 1.18, u_barrierRatio);
      vec3 glassBase = mix(vec3(0.24, 0.14, 0.42), vec3(0.44, 0.22, 0.08), subBarrier);
      vec3 rimCol = mix(vec3(0.75, 0.52, 1.0), vec3(1.0, 0.76, 0.28), subBarrier);
      float intensity = mix(0.55, 0.95, clamp(pot * 1.1, 0.0, 1.0));
      vec3 glassCol = glassBase * frost * intensity + rimCol * (edge * 0.85 + 0.12);
      col = mix(col * 0.35, glassCol, wallMask * 0.84);
      col += rimCol * edge * 0.30;
    } else {
      // Slit modes: crisp slate-blue optical mask with electric cyan jaw highlights
      vec3 glassBase = vec3(0.11, 0.18, 0.29) * frost;
      vec3 rimCol = vec3(0.36, 0.82, 0.98);
      vec3 glassCol = glassBase + rimCol * (edge * 0.72 + 0.08);
      col = mix(col * 0.18, glassCol, wallMask * 0.92);
      col += rimCol * edge * 0.24;
    }
  }

  // Subtle glowing vertical dashed detector plane line near x = 182 / 224 in slit modes
  if (u_showDetector == 1) {
    float dxPx = abs(uv.x - u_detectorX) * u_resolution.x;
    float dash = smoothstep(0.42, 0.50, fract(uv.y * 28.0 - u_time * 0.18));
    float core = smoothstep(1.4, 0.2, dxPx) * dash;
    float halo = exp(-dxPx * dxPx / 28.0) * (0.28 + 0.15 * dash);
    col += vec3(0.35, 0.92, 1.0) * (core * 0.65 + halo * 0.28);
  }

  // Gentle vignette for depth
  vec2 vig = v_uv - 0.5;
  col *= 1.0 - dot(vig, vig) * 0.28;

  // Anti-banding dither
  col += (hash21(gl_FragCoord.xy + fract(u_time)) - 0.5) * 0.006;

  fragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;
