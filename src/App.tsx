import { useCallback, useEffect, useState } from 'react';
import './index.css';
import Laboratory, { type LastSessionRecord } from './components/Laboratory';
import GravitationalLensing from './components/GravitationalLensing';
import QuantumWaveLab from './components/QuantumWaveLab';
import BellInequalityLab from './components/BellInequalityLab';
import SpecialRelativityLab from './components/SpecialRelativityLab';
import type { ExperimentId } from './types/experiments';
import { pingFeature } from './utils/featurePing';

const LAST_SESSION_KEY = 'entangle:last-session';

interface RouteState {
  exp: ExperimentId | null;
  preset: string | null;
}

function isExperimentId(value: unknown): value is ExperimentId {
  return (
    value === 'kerr-lensing' ||
    value === 'quantum-wave' ||
    value === 'bell-chsh' ||
    value === 'special-relativity'
  );
}

function readLastSession(): LastSessionRecord | null {
  try {
    const raw = window.localStorage.getItem(LAST_SESSION_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (
      typeof parsed === 'object' &&
      parsed !== null &&
      'exp' in parsed &&
      isExperimentId((parsed as { exp: unknown }).exp)
    ) {
      const presetVal = (parsed as { preset?: unknown }).preset;
      return {
        exp: (parsed as { exp: ExperimentId }).exp,
        preset: typeof presetVal === 'string' ? presetVal : null,
      };
    }
  } catch {
    // Ignore storage access errors in strict privacy contexts.
  }
  return null;
}

function writeLastSession(record: LastSessionRecord): void {
  try {
    window.localStorage.setItem(LAST_SESSION_KEY, JSON.stringify(record));
  } catch {
    // Ignore storage write errors in strict privacy contexts.
  }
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
  if (rawExp === 'bell-chsh' || rawExp === 'bells-inequality') {
    return { exp: 'bell-chsh', preset };
  }
  if (rawExp === 'special-relativity' || rawExp === 'time-dilation') {
    return { exp: 'special-relativity', preset };
  }
  return { exp: null, preset: null };
}

function App() {
  const [route, setRoute] = useState<RouteState>(() => parseRouteFromUrl());
  const [lastSession, setLastSession] = useState<LastSessionRecord | null>(() => {
    const initial = parseRouteFromUrl();
    if (initial.exp) {
      return { exp: initial.exp, preset: initial.preset };
    }
    return readLastSession();
  });

  useEffect(() => {
    const onPopState = () => {
      const next = parseRouteFromUrl();
      setRoute(next);
      if (next.exp) {
        const record: LastSessionRecord = { exp: next.exp, preset: next.preset };
        writeLastSession(record);
        setLastSession(record);
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    if (route.exp) {
      writeLastSession({ exp: route.exp, preset: route.preset });
    }
  }, [route.exp, route.preset]);

  useEffect(() => {
    if (route.exp) {
      pingFeature(route.exp);
    }
  }, [route.exp]);

  useEffect(() => {
    if (route.exp === 'kerr-lensing') {
      document.title = 'Relativistic Spacetime — Entangle';
    } else if (route.exp === 'quantum-wave') {
      document.title = 'Quantum Wave Lab — Entangle';
    } else if (route.exp === 'bell-chsh') {
      document.title = "Bell's Inequality & CHSH — Entangle";
    } else if (route.exp === 'special-relativity') {
      document.title = 'Special Relativity — Entangle';
    } else {
      document.title = 'Entangle — Interactive Relativity & Quantum Sandbox';
    }
  }, [route.exp]);

  const navigate = useCallback((exp: ExperimentId | null, preset?: string) => {
    const url = new URL(window.location.href);
    if (exp) {
      url.searchParams.set('exp', exp);
      if (preset) {
        url.searchParams.set('preset', preset);
      } else {
        url.searchParams.delete('preset');
      }
      const record: LastSessionRecord = { exp, preset: preset ?? null };
      writeLastSession(record);
      setLastSession(record);
      pingFeature(exp);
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

  if (route.exp === 'bell-chsh') {
    return (
      <main className="h-dvh w-screen overflow-hidden bg-black text-white">
        <BellInequalityLab
          onBack={() => navigate(null)}
          initialPreset={route.preset}
        />
      </main>
    );
  }

  if (route.exp === 'special-relativity') {
    return (
      <main className="h-dvh w-screen overflow-hidden bg-black text-white">
        <SpecialRelativityLab
          onBack={() => navigate(null)}
          initialPreset={route.preset}
        />
      </main>
    );
  }

  return (
    <Laboratory
      onSelectExperiment={(id, preset) => navigate(id, preset)}
      lastSession={lastSession}
    />
  );
}

export default App;
