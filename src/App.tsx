import { useCallback, useEffect, useState } from 'react';
import './index.css';
import Laboratory from './components/Laboratory';
import GravitationalLensing from './components/GravitationalLensing';
import QuantumWaveLab from './components/QuantumWaveLab';
import type { ExperimentId } from './types/experiments';

interface RouteState {
  exp: ExperimentId | null;
  preset: string | null;
}

function parseRouteFromUrl(): RouteState {
  const params = new URLSearchParams(window.location.search);
  const rawExp = params.get('exp');
  const preset = params.get('preset');

  if (rawExp === 'kerr-lensing' || rawExp === 'gravitational-lensing') {
    return { exp: 'kerr-lensing', preset };
  }
  if (rawExp === 'quantum-wave' || rawExp === 'double-slit') {
    return { exp: 'quantum-wave', preset };
  }
  return { exp: null, preset: null };
}

function App() {
  const [route, setRoute] = useState<RouteState>(() => parseRouteFromUrl());

  useEffect(() => {
    const onPopState = () => setRoute(parseRouteFromUrl());
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigate = useCallback((exp: ExperimentId | null, preset?: string) => {
    const url = new URL(window.location.href);
    if (exp) {
      url.searchParams.set('exp', exp);
      if (preset) {
        url.searchParams.set('preset', preset);
      } else {
        url.searchParams.delete('preset');
      }
    } else {
      url.searchParams.delete('exp');
      url.searchParams.delete('preset');
    }
    window.history.pushState({}, '', `${url.pathname}${url.search}${url.hash}`);
    setRoute({ exp, preset: preset ?? null });
  }, []);

  if (route.exp === 'kerr-lensing') {
    return (
      <main className="h-dvh w-screen overflow-hidden bg-black text-white">
        <GravitationalLensing
          onBack={() => navigate(null)}
          initialPreset={route.preset}
        />
      </main>
    );
  }

  if (route.exp === 'quantum-wave') {
    return (
      <main className="h-dvh w-screen overflow-hidden bg-black text-white">
        <QuantumWaveLab
          onBack={() => navigate(null)}
          initialPreset={route.preset}
        />
      </main>
    );
  }

  return (
    <div className="min-h-dvh bg-[#03050a] text-white font-sans flex flex-col items-center px-5 sm:px-8 pt-12 pb-16 relative overflow-x-hidden">
      <div className="fixed inset-0 z-0 pointer-events-none" aria-hidden="true">
        <div className="absolute top-[-12%] left-[-8%] w-[48%] h-[48%] bg-indigo-900/20 rounded-full blur-[130px] mix-blend-screen" />
        <div className="absolute bottom-[-12%] right-[-8%] w-[52%] h-[52%] bg-cyan-900/15 rounded-full blur-[150px] mix-blend-screen" />
      </div>

      <header className="relative z-10 text-center max-w-3xl mb-10 sm:mb-14">
        <h1 className="text-5xl sm:text-6xl font-extrabold mb-4 bg-gradient-to-br from-cyan-300 via-indigo-300 to-fuchsia-400 bg-clip-text text-transparent tracking-tight">
          Entangle
        </h1>
        <p className="text-neutral-300 text-base sm:text-lg leading-relaxed">
          An interactive physics sandbox for General Relativity and Quantum Mechanics. Manipulate
          live simulations first, then open the equations driven by your exact parameters.
        </p>
      </header>

      <main className="w-full flex justify-center relative z-10">
        <Laboratory onSelectExperiment={(id, preset) => navigate(id, preset)} />
      </main>

      <footer className="relative z-10 mt-14 text-center text-xs text-neutral-500">
        100% client-side · Rust/WebAssembly + WebGL2 · MIT Licensed
      </footer>
    </div>
  );
}

export default App;
