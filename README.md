# SPH Fluid Simulation with Hand Tracking

A real-time 3D fluid particle simulation using **Smoothed Particle Hydrodynamics (SPH)** with webcam-based hand tracking interaction.

![SPH Fluid Simulation](https://img.shields.io/badge/WebGL-GPU%20Accelerated-blue) ![License](https://img.shields.io/badge/License-MIT-green)

## Features

- **GPU-Accelerated SPH Physics** — Density, pressure, viscosity, and gravity computed entirely on the GPU via GPGPU shaders
- **Hand Tracking Interaction** — Wave your hands in front of the webcam to push and interact with the fluid in real-time using MediaPipe
- **Instanced Particle Rendering** — Thousands of glossy, refractive liquid droplets rendered with Three.js physical materials
- **Desktop Application** — Runs as a standalone macOS app with automatic camera permissions
- **Adjustable Physics** — Real-time GUI controls for density, pressure, viscosity, and gravity

## Tech Stack

| Component | Technology |
|---|---|
| 3D Rendering | Three.js (WebGL) |
| GPU Compute | GPUComputationRenderer (GPGPU) |
| Hand Tracking | MediaPipe Hands |
| Desktop Shell | PyQt6 WebEngine |
| UI Controls | lil-gui |

## Getting Started

### Run as Desktop App (Recommended)
```bash
python3 app.py
```

### Run in Browser
```bash
python3 -m http.server 8001
# Then open http://localhost:8001
```

### Build Standalone .app (macOS)
```bash
pip install pyinstaller PyQt6 PyQt6-WebEngine
python3 -m PyInstaller --windowed --noconfirm --name "SPH Fluid Sim" \
  --add-data "main.js:." --add-data "densityPressure.glsl.js:." \
  --add-data "velocity.glsl.js:." --add-data "position.glsl.js:." \
  --add-data "index.html:." --add-data "style.css:." \
  --add-data "vendor:vendor" app.py
```

## Project Structure

```
sph-fluid-sim/
├── app.py                      # PyQt6 desktop app wrapper
├── index.html                  # Main HTML entry point
├── main.js                     # Three.js scene, GPGPU setup, simulation loop
├── style.css                   # Application styles
├── densityPressure.glsl.js     # GPGPU shader: density & pressure calculation
├── velocity.glsl.js            # GPGPU shader: forces & velocity integration
├── position.glsl.js            # GPGPU shader: position update & collisions
└── vendor/                     # All dependencies (self-contained)
    ├── three/                  # Three.js r160
    ├── lil-gui/                # lil-gui v0.19.1
    └── mediapipe/              # MediaPipe Hands, Camera, Drawing utils
```

## How It Works

1. **SPH Engine**: Each frame, three GPU compute shaders run in sequence:
   - `densityPressure` — Calculates local fluid density and derives pressure using the SPH kernel
   - `velocity` — Computes pressure gradient, viscosity, gravity, and hand repulsion forces
   - `position` — Integrates velocity to update positions with boundary collision handling

2. **Hand Tracking**: MediaPipe detects hand landmarks from the webcam feed. Index fingertip and wrist positions are mapped into 3D world coordinates and passed as uniforms to the velocity shader, creating repulsive force fields that push fluid particles away.

## License

MIT License — Free to use, modify, and distribute.

## Author

Built by **caffinelove**
