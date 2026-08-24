import { useState } from 'react'
import './index.css'
import Laboratory from './components/Laboratory'
import GravitationalLensing from './components/GravitationalLensing'

function App() {
  const [currentView, setCurrentView] = useState<string>('lab')

  return (
    <div className="min-h-screen bg-black text-white font-sans flex flex-col items-center pt-12 px-6 pb-12 relative overflow-hidden">
      {/* Animated Background Elements */}
      <div className="fixed inset-0 z-0 pointer-events-none">
        <div className="absolute top-[-10%] left-[-10%] w-[40%] h-[40%] bg-indigo-900/20 rounded-full blur-[120px] mix-blend-screen animate-pulse"></div>
        <div className="absolute bottom-[-10%] right-[-10%] w-[50%] h-[50%] bg-fuchsia-900/10 rounded-full blur-[150px] mix-blend-screen"></div>
      </div>

      {currentView === 'lab' && (
        <div className="relative z-10 text-center mb-12">
          <h1 className="text-6xl font-extrabold mb-4 bg-gradient-to-br from-cyan-400 via-indigo-400 to-fuchsia-500 bg-clip-text text-transparent drop-shadow-lg tracking-tight">
            Entangle
          </h1>
          <p className="text-neutral-400 max-w-2xl text-lg font-medium mx-auto">
            An interactive physics sandbox. Play with variables, observe bizarre physical phenomena, and reveal the underlying mathematical formulas.
          </p>
        </div>
      )}
      
      <div className="w-full max-w-6xl flex justify-center relative z-10">
        {currentView === 'lab' && <Laboratory onSelectExperiment={(id) => setCurrentView(id)} />}
        {currentView === 'gravitational-lensing' && <GravitationalLensing onBack={() => setCurrentView('lab')} />}
      </div>
    </div>
  )
}

export default App
