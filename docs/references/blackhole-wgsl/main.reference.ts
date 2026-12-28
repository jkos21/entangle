import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import WebGPURenderer from 'three/src/renderers/webgpu/WebGPURenderer.js';
import MeshBasicNodeMaterial from 'three/src/materials/nodes/MeshBasicNodeMaterial.js';
import { wgslFn, uniform, time, uv } from 'three/src/nodes/TSL.js';
import GUI from 'lil-gui';

import blackholeShader from './shaders/blackhole.wgsl?raw';

async function init() {
  const container = document.getElementById('canvas-container')!;

  // 1. Prevent default zooming on Mac Trackpad (Pinch-to-zoom)
  document.addEventListener('wheel', (e) => {
    if (e.ctrlKey) {
      e.preventDefault();
    }
  }, { passive: false });

  document.addEventListener('gesturestart', (e) => e.preventDefault());
  document.addEventListener('gesturechange', (e) => e.preventDefault());
  document.addEventListener('gestureend', (e) => e.preventDefault());

  // 2. Setup WebGPU Renderer (Default 1.0 Pixel Ratio for silky smooth 60fps & low thermal load)
  const renderer = new WebGPURenderer({ antialias: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(1.0);
  renderer.setSize(window.innerWidth, window.innerHeight);
  container.appendChild(renderer.domElement);

  // 3. Setup Camera & Controls (No inertia/endless spinning on release)
  const camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 100);
  camera.position.set(0, 2.0, 7.0);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = false; // Immediately stops when you release mouse/trackpad!
  controls.enablePan = false;
  controls.minDistance = 2.2;
  controls.maxDistance = 35.0;
  controls.rotateSpeed = 0.8;

  // 4. Uniforms & Shader Parameters
  const params = {
    objectType: 'Black Hole',
    spin: 0.92,
    mass: 3.0,
    diskBrightness: 1.2,
    diskTemp: 6500.0,
    jetIntensity: 1.4,
    jetSpread: 0.14,
    pulsarSpeed: 2.5,
    exactKerr: true,
    cameraPreset: 'Equatorial 3D',
    resolutionScale: 1.0,
    cameraInertia: false
  };

  const camPos = new THREE.Vector3();
  const camDir = new THREE.Vector3();
  const camUp = new THREE.Vector3();
  const camRight = new THREE.Vector3();

  const uCameraPos = uniform(camPos);
  const uCameraDir = uniform(camDir);
  const uCameraUp = uniform(camUp);
  const uCameraRight = uniform(camRight);
  const uTime = time;

  const uObjectType = uniform(0.0);
  const uSpin = uniform(params.spin);
  const uMass = uniform(params.mass);
  const uDiskBrightness = uniform(params.diskBrightness);
  const uDiskTemp = uniform(params.diskTemp);
  const uJetIntensity = uniform(params.jetIntensity);
  const uJetSpread = uniform(params.jetSpread);
  const uPulsarSpeed = uniform(params.pulsarSpeed);
  const uExactKerr = uniform(params.exactKerr ? 1.0 : 0.0);

  // 5. Fullscreen Quad Shader
  const geometry = new THREE.PlaneGeometry(2, 2);
  const getBlackHoleColor = wgslFn(blackholeShader);

  const material = new MeshBasicNodeMaterial();
  // @ts-ignore
  material.colorNode = getBlackHoleColor({
    uv: uv(),
    cameraPos: uCameraPos,
    cameraDir: uCameraDir,
    cameraUp: uCameraUp,
    cameraRight: uCameraRight,
    time: uTime,
    objectType: uObjectType,
    spin: uSpin,
    mass: uMass,
    diskBrightness: uDiskBrightness,
    diskTemp: uDiskTemp,
    jetIntensity: uJetIntensity,
    jetSpread: uJetSpread,
    pulsarSpeed: uPulsarSpeed,
    exactKerr: uExactKerr
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;

  const orthoCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const orthoScene = new THREE.Scene();
  orthoScene.add(mesh);

  // 6. Interactive GUI Setup
  const gui = new GUI({ title: '⚡ Astrophysical Relativistic Engine' });
  gui.domElement.style.position = 'absolute';
  gui.domElement.style.top = '16px';
  gui.domElement.style.right = '16px';

  gui.add(params, 'objectType', ['Black Hole', 'Neutron Star / Pulsar']).name('Compact Object').onChange((val: string) => {
    uObjectType.value = val === 'Black Hole' ? 0.0 : 1.0;
  });

  const fRelativity = gui.addFolder('General Relativity');
  fRelativity.add(params, 'mass', 3.0, 50.0, 0.5).name('Mass (M☉)').onChange((v: number) => { uMass.value = v; });
  fRelativity.add(params, 'spin', 0.0, 0.99, 0.01).name('Kerr Spin (a*)').onChange((v: number) => { uSpin.value = v; });
  fRelativity.add(params, 'exactKerr').name('Exact Kerr Metric (Intensive)').onChange((v: boolean) => { uExactKerr.value = v ? 1.0 : 0.0; });

  const fDisk = gui.addFolder('Accretion Disk');
  fDisk.add(params, 'diskBrightness', 0.0, 3.0, 0.05).name('Brightness').onChange((v: number) => { uDiskBrightness.value = v; });
  fDisk.add(params, 'diskTemp', 2000.0, 12000.0, 100.0).name('Core Temp (K)').onChange((v: number) => { uDiskTemp.value = v; });

  const fJets = gui.addFolder('Polar Beams & Pulsar');
  fJets.add(params, 'jetIntensity', 0.0, 3.0, 0.05).name('Beam Intensity').onChange((v: number) => { uJetIntensity.value = v; });
  fJets.add(params, 'jetSpread', 0.04, 0.35, 0.01).name('Collimation Angle').onChange((v: number) => { uJetSpread.value = v; });
  fJets.add(params, 'pulsarSpeed', 0.2, 10.0, 0.1).name('Rotation Freq (Hz)').onChange((v: number) => { uPulsarSpeed.value = v; });

  const fPerf = gui.addFolder('Performance & Camera');
  fPerf.add(params, 'resolutionScale', { 'Fast (0.75x)': 0.75, 'Standard (1.0x)': 1.0, 'Retina (1.5x)': 1.5 }).name('Resolution').onChange((scale: number) => {
    renderer.setPixelRatio(scale);
    renderer.setSize(window.innerWidth, window.innerHeight);
  });
  fPerf.add(params, 'cameraInertia').name('Smooth Damping').onChange((inertia: boolean) => {
    controls.enableDamping = inertia;
    controls.dampingFactor = 0.1;
  });

  const fCamera = gui.addFolder('Camera Presets');
  fCamera.add(params, 'cameraPreset', ['Equatorial 3D', 'Polar View', 'Event Horizon Close-Up', 'High Inclination']).name('View').onChange((val: string) => {
    if (val === 'Equatorial 3D') {
      camera.position.set(0, 1.8, 7.5);
    } else if (val === 'Polar View') {
      camera.position.set(0, 8.5, 0.5);
    } else if (val === 'Event Horizon Close-Up') {
      camera.position.set(0, 0.4, 3.2);
    } else if (val === 'High Inclination') {
      camera.position.set(5.5, 4.0, 5.5);
    }
    controls.target.set(0, 0, 0);
  });

  // 7. Handle Resize
  window.addEventListener('resize', () => {
    const width = window.innerWidth;
    const height = window.innerHeight;

    camera.aspect = width / height;
    camera.updateProjectionMatrix();

    renderer.setSize(width, height);
  });

  // 8. Animation Loop
  renderer.setAnimationLoop(() => {
    if (controls.enableDamping) {
      controls.update();
    }

    camera.getWorldPosition(camPos);
    camera.getWorldDirection(camDir);
    camUp.set(0, 1, 0).applyQuaternion(camera.quaternion);
    camRight.crossVectors(camDir, camUp).normalize();

    uCameraPos.value.copy(camPos);
    uCameraDir.value.copy(camDir);
    uCameraUp.value.copy(camUp);
    uCameraRight.value.copy(camRight);

    renderer.render(orthoScene, orthoCamera);
  });
}

init().catch(console.error);
