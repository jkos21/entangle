# Gravitational Lensing: v2 Upgrade Spec

This document outlines the roadmap for supercharging the current "Gravitational Lensing" experiment to make it vastly more scientifically accurate, visually stunning, and pedagogically powerful.

## 1. Visual Upgrades & Scientific Accuracy

### A. True 3D Raymarching (Edge-On Viewing)
Currently, the simulation uses a 2D approximation. To match modern scientific models (like the Event Horizon Telescope's image of M87* or the rendering of Gargantua in *Interstellar*), we must upgrade the Rust WASM engine to a **3D Geodesic Raymarcher**. 
- **The Upgrade**: We will trace light rays backwards from a 3D camera through the curved spacetime of a Kerr (spinning) black hole using the Kerr metric geodesic equations. 
- **The Result**: This naturally generates the "halo" effect where the back of the accretion disk is visually lensed *over* and *under* the black hole. 

### B. Animations & Shaders
- **Time Evolution**: Pass a `time` delta into the WASM render loop (`requestAnimationFrame` timestamp).
- **Accretion Disk Swirl**: Animate the procedural noise in the accretion disk so the plasma physically orbits the black hole. The inner edge should orbit much faster than the outer edge (Keplerian velocity).
- **Pulsing Jets**: The polar jets should flicker and pulse using time-based noise to simulate chaotic magnetic field ejections.

### C. Astronomical Backgrounds
- Add a "Background Select" dropdown menu.
- **Options**:
  1. Procedural Grid (Best for seeing pure spacetime curvature)
  2. Milky Way Core (High-res equirectangular HDRI map)
  3. Andromeda Galaxy (High-res equirectangular HDRI map)
  4. Procedural Nebula (Current default)

## 2. New Interactive Controls

To allow users to truly experiment with the physics, we will add the following controls:

- **Observation Angle (Inclination):** A slider from 0° (top-down) to 90° (edge-on). This is the key to revealing the 3D nature of the gravitational lensing.
- **Observer Distance (z-axis):** Zooming in and out to see how the apparent size of the photon ring changes based on proximity.

## 3. The "Math Reveal" Interactivity (Formula Linking)

The Math Reveal overlay will be upgraded to be **dynamic and bidirectional**. Changing sliders will not just update the canvas, but will animate the variables inside the LaTeX equations.

### Key Interactive Formulas to Implement:

#### A. The Innermost Stable Circular Orbit (ISCO)
- **The Concept**: Matter can only orbit so close to a black hole before gravity inevitably pulls it in. This boundary is the ISCO, and it defines the *inner edge* of our visible accretion disk.
- **The Interactivity**: For a non-spinning black hole, $r_{isco} = 3 r_s$. But as the user increases the **Spin ($a$)** slider, the ISCO shrinks down towards $0.5 r_s$ (for a maximally spinning Kerr black hole). 
- **The Visual**: As the user drags the Spin slider, they will literally see the accretion disk close the gap and hug tightly against the event horizon, while the math overlay highlights the changing $r_{isco}$ formula.

#### B. The Photon Sphere
- **The Concept**: The region where gravity is so strong that light itself orbits in a circle. 
- **The Formula**: $r_{ps} = 1.5 r_s$. 
- **The Interactivity**: Changing the Mass slider will directly scale this ring in the math overlay, visually corresponding to the bright, thin ring just outside the event horizon on the canvas.

#### C. Relativistic Doppler Beaming
- **The Formula**: Flux $F \propto \nu^3 / (\nu_0)^3$ dependent on the Doppler factor $D = 1 / [\gamma (1 - \beta \cos \theta)]$.
- **The Interactivity**: As the user changes the Observation Angle to Edge-On (90°), the math will show how the plasma moving *towards* the camera is blueshifted and immensely brightened, while the receding side is redshifted and dimmed, perfectly matching the visual rendering on the canvas.
