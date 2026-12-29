export const bellVertexShaderSource = `#version 300 es
precision highp float;

in vec2 a_position;
out vec2 v_uv;

void main() {
  v_uv = a_position * 0.5 + 0.5;
  gl_Position = vec4(a_position, 0.0, 1.0);
}
`;

export const bellFragmentShaderSource = `#version 300 es
precision highp float;

in vec2 v_uv;
out vec4 fragColor;

uniform vec2 u_resolution;
uniform float u_time;
uniform float u_angleA;
uniform float u_angleAPrime;
uniform float u_angleB;
uniform float u_angleBPrime;
uniform float u_purity;
uniform int u_mode;
uniform float u_corrAB;
uniform float u_flashOutcomeA;
uniform float u_flashOutcomeB;
uniform float u_flashDecay;
uniform float u_streamSpeed;

const float PI = 3.14159265359;
const float TWO_PI = 6.28318530718;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float sdSegment(vec2 p, vec2 a, vec2 b) {
  vec2 pa = p - a;
  vec2 ba = b - a;
  float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-6), 0.0, 1.0);
  return length(pa - ba * h);
}

float ringLine(vec2 p, vec2 center, float radius, float thickness) {
  float d = abs(length(p - center) - radius);
  return smoothstep(thickness, 0.0, d);
}

// Analyzer dial + magnetic-gradient ring
vec3 renderAnalyzer(
  vec2 p,
  vec2 center,
  float rOuter,
  float primaryAngle,
  float secondaryAngle,
  float flashOutcome,
  float flashDecay,
  vec3 accentColor,
  float px
) {
  vec3 col = vec3(0.0);
  vec2 rel = p - center;
  float dist = length(rel);

  // Soft interior well
  float inside = smoothstep(rOuter, rOuter - px * 2.5, dist);
  col += accentColor * inside * 0.07;

  // Outer bezel ring
  col += accentColor * ringLine(p, center, rOuter, px * 2.0) * 0.72;
  col += accentColor * exp(-pow((dist - rOuter) / (px * 9.0), 2.0)) * 0.22;

  // Inner reference ring
  col += vec3(0.65, 0.75, 0.85) * ringLine(p, center, rOuter * 0.76, px * 1.1) * 0.22;

  // Degree tick marks (every 15 deg, bolder at 45 deg)
  if (dist < rOuter * 1.02 && dist > rOuter * 0.80) {
    float ang = atan(rel.y, rel.x);
    float tickPhase = abs(fract((ang / TWO_PI) * 24.0 + 0.5) - 0.5);
    float tick = smoothstep(0.045, 0.01, tickPhase);
    float majorPhase = abs(fract((ang / TWO_PI) * 8.0 + 0.5) - 0.5);
    float major = smoothstep(0.035, 0.008, majorPhase);
    float innerMask = smoothstep(rOuter * 0.87, rOuter * 0.90, dist);
    float outerMask = smoothstep(rOuter * 0.98, rOuter * 0.95, dist);
    col += vec3(0.55, 0.72, 0.78) * tick * innerMask * outerMask * 0.35;
    col += vec3(0.85, 0.94, 0.98) * major * smoothstep(rOuter * 0.82, rOuter * 0.85, dist) * outerMask * 0.50;
  }

  // Secondary CHSH angle marker (a' or b') as subtle dashed amber line
  vec2 dirSec = vec2(sin(secondaryAngle), cos(secondaryAngle));
  float dSec = sdSegment(rel, -dirSec * rOuter * 0.72, dirSec * rOuter * 0.72);
  float projSec = dot(rel, dirSec);
  float dashSec = step(0.45, fract(projSec * 36.0));
  col += vec3(0.96, 0.72, 0.28) * smoothstep(px * 1.8, 0.0, dSec) * dashSec * 0.45;
  // Secondary tip dot
  col += vec3(0.96, 0.76, 0.32) * smoothstep(px * 6.0, px * 1.0, length(rel - dirSec * rOuter * 0.78)) * 0.75;

  // Primary polarizer / Stern-Gerlach axis needle (a or b)
  vec2 dirPri = vec2(sin(primaryAngle), cos(primaryAngle));
  float dPri = sdSegment(rel, -dirPri * rOuter * 0.86, dirPri * rOuter * 0.86);
  col += accentColor * smoothstep(px * 3.0, 0.0, dPri) * 0.95;
  col += vec3(0.94, 0.99, 1.0) * smoothstep(px * 1.4, 0.0, dPri) * 0.90;
  // North/Up arrow tip on primary needle
  col += vec3(0.28, 0.95, 0.68) * smoothstep(px * 8.5, px * 1.2, length(rel - dirPri * rOuter * 0.86)) * 0.95;
  col += vec3(0.98, 0.44, 0.52) * smoothstep(px * 6.5, px * 1.2, length(rel + dirPri * rOuter * 0.86)) * 0.80;

  // Subtle magnetic field pulse glow on detection
  float upFlash = flashDecay * step(0.0, flashOutcome);
  float dnFlash = flashDecay * step(flashOutcome, 0.0) * step(0.1, abs(flashOutcome));
  vec3 upCol = vec3(0.20, 0.92, 0.64);
  vec3 dnCol = vec3(0.98, 0.42, 0.52);
  col += upCol * exp(-pow((dist - rOuter * 1.06) / (px * 10.0), 2.0)) * upFlash * 0.65;
  col += dnCol * exp(-pow((dist - rOuter * 1.06) / (px * 10.0), 2.0)) * dnFlash * 0.65;

  // Center pivot hub
  col += vec3(0.92, 0.97, 1.0) * smoothstep(px * 4.2, px * 1.2, dist) * 0.85;

  return col;
}

void main() {
  vec2 res = max(u_resolution, vec2(1.0));
  float minDim = min(res.x, res.y);
  float px = 1.0 / minDim;

  // Aspect-corrected coordinates centered at (0, 0), height spans [-0.5, +0.5]
  vec2 p = (v_uv - 0.5) * vec2(res.x / minDim, 1.0);
  float halfW = 0.5 * res.x / minDim;

  // Shift optical bench center slightly above bottom control bar
  float benchY = 0.03;
  vec2 sourcePos = vec2(0.0, benchY);
  float stationOffset = clamp(halfW * 0.54, 0.24, 0.56);
  vec2 alicePos = vec2(-stationOffset, benchY);
  vec2 bobPos = vec2(stationOffset, benchY);
  float analyzerR = clamp(stationOffset * 0.34, 0.115, 0.175);

  // Dark field optical bench background
  vec3 bg = mix(
    vec3(0.008, 0.015, 0.032),
    vec3(0.014, 0.032, 0.044),
    smoothstep(0.95, 0.0, length(p - sourcePos))
  );

  // Anti-aliased pixel-space optical grid (zero fwidth)
  vec2 gCell = abs(fract((p + 0.5) * 8.0) - 0.5) / 8.0;
  float gridMinor = smoothstep(px * 1.2, 0.0, min(gCell.x, gCell.y));
  vec2 gMajor = abs(fract((p + 0.5) * 2.0) - 0.5) / 2.0;
  float gridMajorLine = smoothstep(px * 1.4, 0.0, min(gMajor.x, gMajor.y));
  bg += vec3(0.10, 0.36, 0.34) * (gridMinor * 0.045 + gridMajorLine * 0.065);

  vec3 col = bg;

  // Primary theme tint shifts cleanly between Quantum (emerald/cyan) and LHV (amber)
  vec3 sourceTint = (u_mode == 0)
    ? mix(vec3(0.45, 0.52, 0.60), vec3(0.18, 0.88, 0.72), u_purity)
    : mix(vec3(0.48, 0.44, 0.38), vec3(0.96, 0.66, 0.22), u_purity);

  // Beamline guide rail from Alice to Bob
  float dRail = sdSegment(p, alicePos, bobPos);
  col += sourceTint * smoothstep(px * 2.4, 0.0, dRail) * 0.22;
  col += sourceTint * exp(-dRail / (px * 14.0)) * 0.08;

  // Deflection channel arms (+1 up emerald, -1 down rose)
  float hornLen = clamp(halfW * 0.20, 0.09, 0.20);
  float hornY = analyzerR * 0.88;
  vec2 aStart = alicePos - vec2(analyzerR * 0.92, 0.0);
  vec2 aUpEnd = alicePos + vec2(-analyzerR * 0.92 - hornLen, hornY);
  vec2 aDnEnd = alicePos + vec2(-analyzerR * 0.92 - hornLen, -hornY);
  vec2 bStart = bobPos + vec2(analyzerR * 0.92, 0.0);
  vec2 bUpEnd = bobPos + vec2(analyzerR * 0.92 + hornLen, hornY);
  vec2 bDnEnd = bobPos + vec2(analyzerR * 0.92 + hornLen, -hornY);

  float aUpGlow = 0.22 + u_flashDecay * step(0.5, u_flashOutcomeA) * 0.95;
  float aDnGlow = 0.22 + u_flashDecay * step(u_flashOutcomeA, -0.5) * 0.95;
  float bUpGlow = 0.22 + u_flashDecay * step(0.5, u_flashOutcomeB) * 0.95;
  float bDnGlow = 0.22 + u_flashDecay * step(u_flashOutcomeB, -0.5) * 0.95;

  vec3 upCol = vec3(0.20, 0.92, 0.64);
  vec3 dnCol = vec3(0.98, 0.42, 0.52);

  col += upCol * (smoothstep(px * 2.5, 0.0, sdSegment(p, aStart, aUpEnd)) * aUpGlow + exp(-sdSegment(p, aStart, aUpEnd) / (px * 10.0)) * aUpGlow * 0.24);
  col += dnCol * (smoothstep(px * 2.5, 0.0, sdSegment(p, aStart, aDnEnd)) * aDnGlow + exp(-sdSegment(p, aStart, aDnEnd) / (px * 10.0)) * aDnGlow * 0.24);
  col += upCol * (smoothstep(px * 2.5, 0.0, sdSegment(p, bStart, bUpEnd)) * bUpGlow + exp(-sdSegment(p, bStart, bUpEnd) / (px * 10.0)) * bUpGlow * 0.24);
  col += dnCol * (smoothstep(px * 2.5, 0.0, sdSegment(p, bStart, bDnEnd)) * bDnGlow + exp(-sdSegment(p, bStart, bDnEnd) / (px * 10.0)) * bDnGlow * 0.24);

  // Detector plate glow caps at horn ends
  col += upCol * smoothstep(px * 9.0, px * 1.5, length(p - aUpEnd)) * (0.45 + u_flashDecay * step(0.5, u_flashOutcomeA) * 0.9);
  col += dnCol * smoothstep(px * 9.0, px * 1.5, length(p - aDnEnd)) * (0.45 + u_flashDecay * step(u_flashOutcomeA, -0.5) * 0.9);
  col += upCol * smoothstep(px * 9.0, px * 1.5, length(p - bUpEnd)) * (0.45 + u_flashDecay * step(0.5, u_flashOutcomeB) * 0.9);
  col += dnCol * smoothstep(px * 9.0, px * 1.5, length(p - bDnEnd)) * (0.45 + u_flashDecay * step(u_flashOutcomeB, -0.5) * 0.9);

  // Non-local correlation arc bridging Alice & Bob on detection flash
  if (u_flashDecay > 0.01) {
    float archX = clamp(p.x / stationOffset, -1.0, 1.0);
    float insideSpan = step(abs(p.x), stationOffset);
    float archHeight = 0.20 + 0.06 * (1.0 - abs(u_corrAB));
    float archY = benchY + archHeight * (1.0 - archX * archX);
    float dArch = abs(p.y - archY);
    float sameSign = u_flashOutcomeA * u_flashOutcomeB;
    vec3 arcCol = (sameSign > 0.0)
      ? vec3(0.24, 0.94, 0.72)
      : vec3(0.45, 0.76, 1.0);
    if (u_mode == 1) {
      arcCol = vec3(0.96, 0.68, 0.24);
    }
    float pulseWave = 0.65 + 0.35 * cos(p.x * 26.0 - u_time * 12.0);
    col += arcCol * insideSpan * exp(-dArch / (px * 5.0)) * u_flashDecay * 0.75 * pulseWave;
    col += vec3(0.95, 1.0, 1.0) * insideSpan * smoothstep(px * 1.8, 0.0, dArch) * u_flashDecay * 0.55;
  }

  // Counter-propagating emitted particle wavepackets (left & right from source)
  float travelSpan = max(stationOffset - analyzerR * 0.85, 0.05);
  float rate = max(u_streamSpeed, 0.0);
  for (int i = 0; i < 4; i++) {
    float phase = fract(u_time * rate * 0.65 + float(i) * 0.25);
    float xOff = phase * travelSpan;
    float fade = smoothstep(0.0, 0.08, phase) * smoothstep(1.0, 0.88, phase);
    vec2 pLeft = sourcePos - vec2(xOff, 0.0);
    vec2 pRight = sourcePos + vec2(xOff, 0.0);
    float dL = length(p - pLeft);
    float dR = length(p - pRight);

    float envL = exp(-dL * dL / (px * px * 260.0));
    float envR = exp(-dR * dR / (px * px * 260.0));
    float rippleL = 0.75 + 0.25 * cos(dL * 140.0 - u_time * 9.0);
    float rippleR = 0.75 + 0.25 * cos(dR * 140.0 - u_time * 9.0);

    vec3 pktCol = (u_mode == 0)
      ? mix(vec3(0.60, 0.68, 0.76), vec3(0.24, 0.94, 0.86), u_purity)
      : vec3(0.98, 0.74, 0.28);

    col += pktCol * (envL * rippleL + envR * rippleR) * fade * 0.95;
    col += vec3(0.96, 1.0, 1.0) * (smoothstep(px * 4.5, 0.0, dL) + smoothstep(px * 4.5, 0.0, dR)) * fade * 0.65;
  }

  // Central EPR / BBO crystal emitter
  vec2 sRel = p - sourcePos;
  float sDist = length(sRel);
  float sAng = atan(sRel.y, sRel.x);
  float sR = 0.055;
  col += sourceTint * exp(-sDist / 0.055) * (0.45 + 0.15 * sin(u_time * 3.5));
  col += sourceTint * ringLine(p, sourcePos, sR, px * 1.8) * 0.85;
  if (u_mode == 0) {
    // Singlet coherent breathing interference ring
    float rWave = sR + 0.024 + 0.014 * sin(u_time * 2.8);
    col += sourceTint * ringLine(p, sourcePos, rWave, px * 1.2) * (0.20 + 0.45 * u_purity);
  } else {
    // LHV shared-axis sectors representing hidden variable λ
    float sector = 0.5 + 0.5 * cos(2.0 * (sAng - u_time * 0.9));
    float band = smoothstep(sR + 0.012, sR + 0.018, sDist) * smoothstep(sR + 0.036, sR + 0.030, sDist);
    col += vec3(0.96, 0.68, 0.22) * sector * band * 0.58;
  }
  // Diamond crystal core
  float diamond = abs(sRel.x) + abs(sRel.y);
  col += mix(sourceTint, vec3(1.0), 0.55) * smoothstep(0.026, 0.018, diamond) * 0.90;

  // Alice and Bob Stern-Gerlach analyzer rings
  vec3 aliceAccent = vec3(0.22, 0.88, 0.96);
  vec3 bobAccent = (u_mode == 0) ? vec3(0.24, 0.92, 0.68) : vec3(0.96, 0.68, 0.24);
  col += renderAnalyzer(
    p,
    alicePos,
    analyzerR,
    u_angleA,
    u_angleAPrime,
    u_flashOutcomeA,
    u_flashDecay,
    aliceAccent,
    px
  );
  col += renderAnalyzer(
    p,
    bobPos,
    analyzerR,
    u_angleB,
    u_angleBPrime,
    u_flashOutcomeB,
    u_flashDecay,
    bobAccent,
    px
  );

  // Subtle vignette & anti-banding dither
  vec2 vig = v_uv - 0.5;
  col *= 1.0 - dot(vig, vig) * 0.30;
  col += (hash21(gl_FragCoord.xy + fract(u_time)) - 0.5) * 0.005;

  fragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;
