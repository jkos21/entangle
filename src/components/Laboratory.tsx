import React from 'react';
import { Beaker, Sparkles } from 'lucide-react';

interface LaboratoryProps {
  onSelectExperiment: (id: string) => void;
}

const Laboratory: React.FC<LaboratoryProps> = ({ onSelectExperiment }) => {
  const experiments = [
    {
      id: 'gravitational-lensing',
      title: 'Gravitational Lensing',
      description: 'Observe spacetime curvature as a massive object bends light from distant stars and colorful cosmic nebulas.',
      icon: <Sparkles className="w-8 h-8 text-cyan-400" />
    }
  ];

  return (
    <div className="w-full max-w-5xl mt-6 relative z-10">
      <div className="flex items-center gap-3 mb-10 border-b border-white/10 pb-4">
        <Beaker className="w-8 h-8 text-indigo-400" />
        <h2 className="text-3xl font-bold tracking-tight text-white">
          Active Experiments
        </h2>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
        {experiments.map(exp => (
          <button
            key={exp.id}
            onClick={() => onSelectExperiment(exp.id)}
            className="flex flex-col items-start p-8 bg-white/5 backdrop-blur-xl border border-white/10 rounded-3xl hover:bg-white/10 hover:border-cyan-500/50 transition-all duration-300 text-left group shadow-[0_0_30px_rgba(0,0,0,0.5)] hover:shadow-[0_0_40px_rgba(34,211,238,0.15)] relative overflow-hidden"
          >
            <div className="absolute top-0 right-0 w-32 h-32 bg-cyan-500/10 blur-3xl rounded-full group-hover:bg-cyan-500/20 transition-colors"></div>
            <div className="mb-6 p-4 bg-black/40 rounded-2xl group-hover:scale-110 transition-transform duration-300 ring-1 ring-white/10">
              {exp.icon}
            </div>
            <h3 className="text-2xl font-semibold text-white mb-3 group-hover:text-cyan-300 transition-colors">{exp.title}</h3>
            <p className="text-neutral-400 leading-relaxed">{exp.description}</p>
          </button>
        ))}
      </div>
    </div>
  );
};

export default Laboratory;
