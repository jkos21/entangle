import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Maximize2 } from 'lucide-react';
import init, { GravitationalLensingSim } from '../../core-engine/pkg/core_engine';
import MathReveal from './MathReveal';

interface GravitationalLensingProps {
  onBack: () => void;
}

const GravitationalLensing: React.FC<GravitationalLensingProps> = ({ onBack }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [isMathOpen, setIsMathOpen] = useState(false);
  const [mass, setMassState] = useState(100);
  const massRef = useRef(100);
  
  const setMass = (newMass: number) => {
    setMassState(newMass);
    massRef.current = newMass;
  };

  const bhPosRef = useRef({ x: 400, y: 300 });
  const isDragging = useRef(false);

  useEffect(() => {
    let sim: GravitationalLensingSim;
    let wasmMemory: WebAssembly.Memory;
    let animationId: number;

    const setup = async () => {
      if (!canvasRef.current || !containerRef.current) return;
      
      const canvas = canvasRef.current;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const width = containerRef.current.clientWidth;
      const height = containerRef.current.clientHeight;
      
      canvas.width = width;
      canvas.height = height;
      
      // Initialize center
      bhPosRef.current = { x: width / 2, y: height / 2 };

      try {
        const wasm = await init();
        wasmMemory = wasm.memory;
        sim = new GravitationalLensingSim(width, height);

        const renderLoop = () => {
          const currentMass = massRef.current;
          const currentPos = bhPosRef.current;

          // Pass current state to WASM
          const ptr = sim.render(currentPos.x, currentPos.y, currentMass);
          
          // Read pixel buffer from WASM memory
          const pixels = new Uint8ClampedArray(wasmMemory.buffer, ptr, width * height * 4);
          const imageData = new ImageData(pixels, width, height);
          
          ctx.putImageData(imageData, 0, 0);
          
          // Draw photon ring approximation
          // (Removed - now handled by Rust engine's Accretion Disk calculation)
          
          animationId = requestAnimationFrame(renderLoop);
        };
        
        renderLoop();
      } catch (err) {
        console.error("Failed to initialize WASM:", err);
      }
    };

    setup();

    return () => {
      if (animationId) cancelAnimationFrame(animationId);
      if (sim) sim.free();
    };
  }, []); // Re-run if we want to handle resize, but for MVP static is fine

  // We need to use refs for the render loop to see the latest state without recreating the loop
  // Or better, let's just make the render loop read from a mutable ref if we don't want to re-init
  // Actually, the useEffect closure captures the initial state. Let's fix that.
  
  return (
    <div className="flex flex-col w-full h-[85vh] rounded-3xl overflow-hidden border border-white/10 relative shadow-[0_0_50px_rgba(0,0,0,0.5)] ring-1 ring-white/5 bg-gradient-to-br from-indigo-950/20 via-black to-fuchsia-950/20">
      {/* Top Bar */}
      <div className="absolute top-0 left-0 right-0 z-10 flex justify-between items-center p-6 bg-gradient-to-b from-black to-transparent">
        <button 
          onClick={onBack}
          className="flex items-center gap-2 text-neutral-400 hover:text-white transition-all bg-white/5 hover:bg-white/10 px-5 py-2.5 rounded-xl border border-white/10 hover:border-white/20 backdrop-blur-md"
        >
          <ArrowLeft className="w-4 h-4" /> Back to Lab
        </button>
        
        <button
          onClick={() => setIsMathOpen(true)}
          className="flex items-center gap-2 text-cyan-300 hover:text-white transition-all bg-cyan-900/30 px-6 py-2.5 rounded-xl border border-cyan-700/50 hover:border-cyan-400 backdrop-blur-md font-medium shadow-[0_0_20px_rgba(34,211,238,0.15)] hover:shadow-[0_0_30px_rgba(34,211,238,0.3)]"
        >
          <Maximize2 className="w-4 h-4" /> Reveal Math
        </button>
      </div>

      {/* Control Panel */}
      <div className="absolute bottom-8 left-1/2 -translate-x-1/2 z-10 bg-black/40 backdrop-blur-xl border border-white/10 rounded-2xl p-6 flex items-center gap-6 shadow-[0_10px_40px_rgba(0,0,0,0.8)]">
        <div className="flex flex-col w-80">
          <div className="flex justify-between items-center mb-3">
            <label className="text-sm font-semibold tracking-wider text-neutral-300 uppercase">
              Stellar Mass
            </label>
            <span className="text-cyan-400 font-mono text-lg font-bold drop-shadow-[0_0_8px_rgba(34,211,238,0.8)]">
              {mass.toFixed(0)} M☉
            </span>
          </div>
          <input 
            type="range" 
            min="10" 
            max="300" 
            value={mass} 
            onChange={(e) => setMass(Number(e.target.value))}
            className="w-full h-2 bg-neutral-800 rounded-lg appearance-none cursor-pointer accent-cyan-400 shadow-[0_0_15px_rgba(34,211,238,0.3)] hover:shadow-[0_0_25px_rgba(34,211,238,0.5)] transition-shadow"
          />
        </div>
      </div>

      {/* Canvas Container */}
      <div ref={containerRef} className="flex-grow w-full h-full cursor-crosshair">
        <canvas 
          ref={canvasRef}
          onMouseDown={() => isDragging.current = true}
          onMouseUp={() => isDragging.current = false}
          onMouseLeave={() => isDragging.current = false}
          onMouseMove={(e) => {
            if (isDragging.current && canvasRef.current) {
              const rect = canvasRef.current.getBoundingClientRect();
              bhPosRef.current = {
                x: e.clientX - rect.left,
                y: e.clientY - rect.top
              };
            }
          }}
          className="w-full h-full block"
        />
      </div>

      <MathReveal 
        isOpen={isMathOpen} 
        onClose={() => setIsMathOpen(false)} 
        mass={mass} 
      />
    </div>
  );
};

export default GravitationalLensing;
