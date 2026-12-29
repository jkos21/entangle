import React, { useMemo } from 'react';
import { X } from 'lucide-react';
import { NEUTRON_STAR_RADIUS_RS } from '../physics/wasmEngine';
import type { EquatorialRay, KerrTelemetryData } from '../types/experiments';

interface GeodesicOverlayProps {
  rays: EquatorialRay[];
  spin: number;
  isNeutronStar: boolean;
  telemetry: KerrTelemetryData;
  isPlaying?: boolean;
  onClose: () => void;
}

function toSvgPath(points: Float32Array): string {
  if (points.length < 4) return '';
  let d = `M ${points[0].toFixed(2)} ${points[1].toFixed(2)}`;
  for (let i = 2; i < points.length; i += 2) {
    d += ` L ${points[i].toFixed(2)} ${points[i + 1].toFixed(2)}`;
  }
  return d;
}

const GeodesicOverlay: React.FC<GeodesicOverlayProps> = ({
  rays,
  spin,
  isNeutronStar,
  telemetry,
  isPlaying = true,
  onClose,
}) => {
  const { escapedCount, ringCount, capturedCount, paths } = useMemo(() => {
    let escaped = 0;
    let ring = 0;
    let captured = 0;
    const mapped: { id: string; outcome: EquatorialRay['outcome']; d: string }[] = [];
    for (let idx = 0; idx < rays.length; idx += 1) {
      const ray = rays[idx];
      if (ray.outcome === 'captured') captured += 1;
      else if (ray.outcome === 'photon-ring') ring += 1;
      else escaped += 1;
      mapped.push({
        id: `${idx}-${ray.impactB.toFixed(2)}`,
        outcome: ray.outcome,
        d: toSvgPath(ray.points),
      });
    }
    return {
      escapedCount: escaped,
      ringCount: ring,
      capturedCount: captured,
      paths: mapped,
    };
  }, [rays]);

  const centralRadius = isNeutronStar ? NEUTRON_STAR_RADIUS_RS : telemetry.rHorizonRs;

  return (
    <aside
      aria-label="Equatorial null geodesic photon paths"
      className="absolute top-2.5 left-2.5 sm:top-3 sm:left-3 z-20 w-[216px] sm:w-[292px] max-w-[calc(100vw-1.25rem)] rounded-2xl bg-neutral-950/88 backdrop-blur-xl border border-white/15 shadow-[0_12px_36px_rgba(0,0,0,0.7)] overflow-hidden"
    >
      <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 sm:px-3 sm:py-2 border-b border-white/10">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <h2 className="text-[11px] font-semibold uppercase tracking-wider text-white truncate">
              Photon Paths
            </h2>
            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-cyan-500/15 text-cyan-300 border border-cyan-500/25 shrink-0">
              a*={spin.toFixed(2)}
            </span>
          </div>
          <p className="text-[10px] text-neutral-400 truncate">
            Boyer–Lindquist RK4 · units of rₛ
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close photon paths overlay"
          className="min-w-11 min-h-11 -my-1.5 -mr-1.5 flex items-center justify-center rounded-lg text-neutral-400 hover:text-white hover:bg-white/10 transition-colors shrink-0 cursor-pointer"
        >
          <X className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>

      <div className="relative bg-black/75 px-2 pt-2 pb-1">
        <svg
          viewBox="-9.5 -6.0 19.5 12.0"
          className="w-full h-auto block"
          role="img"
          aria-label="2D equatorial Kerr null geodesic trajectories"
        >
          <g transform="scale(1, -1)">
            {/* Subtle polar coordinate guides */}
            <line x1="-9.5" y1="0" x2="10" y2="0" stroke="rgba(255,255,255,0.10)" strokeWidth="1" vectorEffect="non-scaling-stroke" />
            <line x1="0" y1="-6" x2="0" y2="6" stroke="rgba(255,255,255,0.08)" strokeWidth="1" vectorEffect="non-scaling-stroke" />
            <circle cx="0" cy="0" r="3" fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="1" vectorEffect="non-scaling-stroke" />
            <circle cx="0" cy="0" r="6" fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth="1" vectorEffect="non-scaling-stroke" />

            {/* Prograde ISCO radius (black hole mode) */}
            {!isNeutronStar && (
              <circle
                cx="0"
                cy="0"
                r={telemetry.rIscoProRs}
                fill="none"
                stroke="#34d399"
                strokeWidth="1"
                strokeDasharray="3 3"
                opacity="0.7"
                vectorEffect="non-scaling-stroke"
              />
            )}

            {/* Prograde photon sphere (lies inside the neutron star crust at R_NS = 2.40 r_s) */}
            {!isNeutronStar && (
              <circle
                cx="0"
                cy="0"
                r={telemetry.rPhProRs}
                fill="none"
                stroke="#fbbf24"
                strokeWidth="1"
                strokeDasharray="2.5 2.5"
                opacity="0.85"
                vectorEffect="non-scaling-stroke"
              />
            )}

            {/* Ray bundle */}
            {paths.map((ray) => {
              const stroke =
                ray.outcome === 'captured'
                  ? '#fb7185'
                  : ray.outcome === 'photon-ring'
                    ? '#fbbf24'
                    : '#22d3ee';
              const opacity = ray.outcome === 'photon-ring' ? 0.96 : ray.outcome === 'captured' ? 0.82 : 0.72;
              const width = ray.outcome === 'photon-ring' ? 1.55 : 1.05;
              const flowDuration = ray.outcome === 'photon-ring' ? '3.4s' : ray.outcome === 'captured' ? '2.6s' : '2.2s';
              return (
                <g key={ray.id}>
                  <path
                    d={ray.d}
                    fill="none"
                    stroke={stroke}
                    strokeWidth={width}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    opacity={opacity * 0.65}
                    vectorEffect="non-scaling-stroke"
                  />
                  <path
                    d={ray.d}
                    pathLength={100}
                    fill="none"
                    stroke="#f8fafc"
                    strokeWidth={width * 1.15}
                    strokeLinecap="round"
                    strokeDasharray="6 24"
                    opacity={opacity}
                    className="entangle-photon-flow"
                    style={{
                      animationDuration: flowDuration,
                      animationPlayState: isPlaying ? 'running' : 'paused',
                    }}
                    vectorEffect="non-scaling-stroke"
                  />
                </g>
              );
            })}

            {/* Central horizon or neutron star crust */}
            <circle
              cx="0"
              cy="0"
              r={centralRadius}
              fill={isNeutronStar ? '#1e3a8a' : '#020617'}
              stroke={isNeutronStar ? '#93c5fd' : '#e2e8f0'}
              strokeWidth="1.4"
              vectorEffect="non-scaling-stroke"
            />
          </g>
        </svg>

        {rays.length === 0 && (
          <div className="absolute inset-0 flex items-center justify-center text-[11px] text-neutral-400">
            Initializing WASM solver…
          </div>
        )}
      </div>

      <div className="px-3 py-2 border-t border-white/10 space-y-1.5 text-[10px]">
        <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-neutral-300">
          <span className="inline-flex items-center gap-1">
            <span className="w-2 h-2 rounded-full bg-cyan-400" aria-hidden="true" />
            Escaped ({escapedCount})
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2 h-2 rounded-full bg-amber-400" aria-hidden="true" />
            Ring ({ringCount})
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2 h-2 rounded-full bg-rose-400" aria-hidden="true" />
            {isNeutronStar ? `Crust Hit (${capturedCount})` : `Captured (${capturedCount})`}
          </span>
        </div>

        <div className="flex items-center justify-between gap-2 text-neutral-400 font-mono">
          <span className="truncate">
            {isNeutronStar
              ? `R_NS ${NEUTRON_STAR_RADIUS_RS.toFixed(2)}rₛ · z_g ${telemetry.nsSurfaceRedshift.toFixed(2)}`
              : `r_ph⁺ ${telemetry.rPhProRs.toFixed(2)}rₛ · ISCO ${telemetry.rIscoProRs.toFixed(2)}`}
          </span>
          <span className="shrink-0 text-amber-300/90">
            b⁺ {telemetry.bCritProRs.toFixed(2)} / b⁻ {telemetry.bCritRetroRs.toFixed(2)}
          </span>
        </div>
      </div>
    </aside>
  );
};

export default GeodesicOverlay;
