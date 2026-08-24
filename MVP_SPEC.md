# Product Spec: "Entangle" - Interactive Physics Sandbox

## 1. Vision & Core Philosophy
**The Concept:** An exploratory physics sandbox focused on Quantum Mechanics and General Relativity.
**The Paradigm:** "Experiment-First Learning". 

Traditional education teaches the math first, then describes the phenomenon. Entangle reverses this: users are dropped directly into a highly interactive, visually rich "Experiment" (sandbox). They play with variables, observe bizarre physical phenomena, and *then* choose to reveal the underlying mathematical formulas and physics concepts that explain what they just experienced.

## 2. Target Audience
- Curious minds, sci-fi fans, and amateur physicists.
- Visual learners who struggle with dense equations but grasp concepts intuitively through interaction.

## 3. Technology Stack (Plumbing Retained)
- **Frontend Framework:** React + Vite + TypeScript (Fast, modular UI).
- **Styling:** Tailwind CSS (Rapid, responsive design).
- **Physics Engine:** Rust + WebAssembly (WASM). Complex mathematical integrations (like wave function propagation or raymarching for gravity) require high performance; Rust handles the heavy lifting, passing render state to the browser.
- **Rendering:** HTML5 Canvas / WebGL (for performant, 60fps visualizations of fields, waves, and particles).

## 4. The User Experience (UX) Flow
1. **The Laboratory (Home Screen):** A sleek grid of available "Experiments" (e.g., "The Double Slit", "Gravity Well").
2. **The Sandbox (Active Experiment):**
   - **Main Viewport:** A large, interactive canvas.
   - **Control Panel:** Sliders and toggles to manipulate the environment (e.g., mass of a star, width of a slit, observer status).
   - **The "Reveal" Button:** A prominent toggle labeled *"What is happening?"* or *"Show Math"*.
3. **The Reveal (Learning Mode):** 
   - An overlay slides in explaining the phenomenon.
   - Live variables from the control panel are plugged directly into beautifully formatted LaTeX equations on the screen, showing exactly how the math drives the sandbox.

## 5. Proposed MVP Experiments

### Experiment 1: Gravitational Lensing (General Relativity)
- **The Sandbox:** A background of distant galaxies. The user drags a massive object (like a Black Hole) across the screen and adjusts its mass. The background light heavily distorts and bends around the object.
- **The Reveal:** Explains spacetime curvature. Shows the Schwarzschild radius formula ($r_s = 2GM/c^2$) and how the mass slider directly affects the bending angle of light.

### Experiment 2: The Double Slit (Quantum Mechanics)
- **The Sandbox:** A particle gun firing at a barrier with two slits. The user can toggle between firing classical "bullets" (yielding two bands) or quantum "electrons" (yielding an interference pattern). Crucially, they can toggle an "Observer/Detector" on the slits, which collapses the wave function and destroys the pattern.
- **The Reveal:** Explains wave-particle duality and the observer effect. Introduces the Schrödinger equation and probability amplitudes.

### Experiment 3: Spooky Action (Quantum Entanglement)
- **The Sandbox:** Two entangled particles are sent to opposite sides of the screen. The user measures the spin of one particle on various axes, instantly determining the state of the other.
- **The Reveal:** Explains Bell's Theorem, non-locality, and why this doesn't violate the speed of light.

## 6. Architecture & Data Flow
1. React manages UI state (slider values, active experiment).
2. React passes state parameters to the Rust WASM module.
3. Rust performs the intensive physics calculations (e.g., solving ray paths for gravitational lensing) and returns a typed array of render data.
4. React/Canvas parses the data and renders the frame via `requestAnimationFrame`.
