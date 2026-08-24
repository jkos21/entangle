import React from 'react';
import { X, ExternalLink } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';

interface MathRevealProps {
  isOpen: boolean;
  onClose: () => void;
  mass: number;
}

const MathReveal: React.FC<MathRevealProps> = ({ isOpen, onClose, mass }) => {
  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ x: '100%' }}
          animate={{ x: 0 }}
          exit={{ x: '100%' }}
          transition={{ type: 'spring', damping: 25, stiffness: 200 }}
          className="fixed top-0 right-0 h-full w-96 bg-neutral-900 border-l border-neutral-800 shadow-2xl p-6 overflow-y-auto z-50 flex flex-col"
        >
          <div className="flex justify-between items-center mb-8">
            <h2 className="text-2xl font-bold text-white">The Physics</h2>
            <button
              onClick={onClose}
              className="p-2 hover:bg-neutral-800 rounded-full transition-colors text-neutral-400 hover:text-white"
            >
              <X className="w-6 h-6" />
            </button>
          </div>

          <div className="space-y-8 flex-grow">
            <section>
              <h3 className="text-lg font-semibold text-blue-400 mb-3">Spacetime Curvature</h3>
              <p className="text-neutral-300 leading-relaxed text-sm">
                According to General Relativity, massive objects warp the fabric of spacetime around them. Light from distant stars travels in a straight line, but if the space it travels through is curved, the path of the light appears bent to an outside observer. This is called <strong>Gravitational Lensing</strong>.
              </p>
            </section>

            <section>
              <h3 className="text-lg font-semibold text-purple-400 mb-3">The Schwarzschild Radius</h3>
              <p className="text-neutral-300 leading-relaxed text-sm mb-4">
                The radius of the Event Horizon (the point of no return) for a non-rotating black hole is calculated using the Schwarzschild equation:
              </p>
              
              <div className="bg-black/50 p-4 rounded-xl font-mono text-center mb-4 border border-neutral-800">
                <span className="text-white text-lg">r<sub className="text-xs">s</sub> = </span>
                <span className="text-green-400 text-lg">2GM</span>
                <span className="text-white text-lg"> / </span>
                <span className="text-blue-400 text-lg">c²</span>
              </div>
              
              <div className="text-sm text-neutral-400 space-y-2">
                <p><span className="text-white font-mono">r<sub className="text-xs">s</sub></span> = Schwarzschild radius</p>
                <p><span className="text-white font-mono">G</span> = Gravitational constant</p>
                <p><span className="text-green-400 font-mono">M</span> = Mass ({mass.toFixed(1)} units in our sandbox)</p>
                <p><span className="text-blue-400 font-mono">c</span> = Speed of light</p>
              </div>
            </section>

            <section className="bg-blue-900/20 border border-blue-500/30 p-4 rounded-xl">
              <h4 className="text-blue-300 font-medium mb-2 flex items-center gap-2">
                <ExternalLink className="w-4 h-4" /> Live Calculation
              </h4>
              <p className="text-sm text-neutral-300">
                As you increase the mass slider to {mass.toFixed(1)}, the <span className="font-mono">M</span> term in the numerator grows. Since <span className="font-mono">G</span> and <span className="font-mono">c</span> are constants, the event horizon radius <span className="font-mono">r<sub className="text-xs">s</sub></span> grows linearly with mass, significantly increasing the area of spacetime it distorts.
              </p>
            </section>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

export default MathReveal;
