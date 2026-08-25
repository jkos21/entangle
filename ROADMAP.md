# Entangle Roadmap: Future Experiments

This roadmap details upcoming experiments designed to fulfill the core vision of "Entangle": illustrating the deepest concepts in General Relativity (GR) and Quantum Field Theory (QFT) through highly interactive, visually stunning WebAssembly sandboxes.

## 1. Special Relativity: Time Dilation & Length Contraction
- **The Sandbox**: A high-speed spacecraft traveling past a stationary planet network, rendered in 3D.
- **Controls**: A single slider for Velocity ($v$) as a fraction of the speed of light ($c$).
- **The Visuals**: As the user pushes velocity towards $0.99c$, the entire starfield warps (relativistic aberration), the ship compresses along its axis of motion (Lorentz Contraction), and the ship's onboard clock visually ticks much slower compared to the planetary clocks. Colors shift blue forward and red backward (Relativistic Doppler Shift).
- **The Math**: The Lorentz factor $\gamma = \frac{1}{\sqrt{1 - v^2/c^2}}$. The math overlay shows $\gamma$ skyrocket as $v \to c$, driving the math behind time dilation $t' = t \gamma$ and length contraction $L = L_0 / \gamma$.

## 2. Quantum Mechanics: Quantum Tunneling
- **The Sandbox**: A 2D wave packet (representing a particle like an electron) traveling towards a potential energy barrier.
- **Controls**: 
  - Particle Energy ($E$)
  - Barrier Height ($V$)
  - Barrier Width ($a$)
- **The Visuals**: In classical physics, if $E < V$, the particle simply bounces off. But here, the user sees the wave function partially reflect, but a faint, distinct wave "bleeds" through the barrier and continues on the other side.
- **The Math**: Transmission probability $T \approx e^{-2\kappa a}$ where $\kappa = \frac{\sqrt{2m(V-E)}}{\hbar}$. The overlay dynamically updates the exponentially decaying transmission chance as the user widens the barrier.

## 3. Quantum Field Theory (QFT): The Casimir Effect (Vacuum Fluctuations)
- **The Sandbox**: A close-up microscopic view of the quantum vacuum, rendered as a chaotic, bubbling foam of virtual particles popping in and out of existence (zero-point energy). Two parallel metal plates are suspended in the foam.
- **Controls**: Plate Separation Distance ($d$).
- **The Visuals**: The user can see that outside the plates, quantum fluctuations of all wavelengths exist. Between the plates, longer wavelengths are mathematically excluded. This creates an imbalance in radiation pressure, forcing the plates together.
- **The Math**: The Casimir force $F = -\frac{\pi^2 \hbar c}{240 d^4} A$. The overlay shows how the force increases immensely with the inverse fourth power of the distance, demonstrating how "empty space" exerts real physical pressure.

## 4. General Relativity: Gravitational Waves
- **The Sandbox**: A binary system of two supermassive black holes or neutron stars inspiraling towards each other, sitting on a 3D grid representing spacetime.
- **Controls**: Mass of Object 1, Mass of Object 2, Orbital Distance.
- **The Visuals**: As the objects orbit, they drag spacetime with them, causing ripples (gravitational waves) to radiate outwards across the grid at the speed of light. As they spiral closer (the "chirp"), the frequency and amplitude of the ripples increase violently until they merge into a single, ringing black hole.
- **The Math**: The Quadrupole formula for gravitational wave strain $h$. The overlay charts the real-time strain amplitude, exactly mimicking the famous LIGO detection chirp signals.
