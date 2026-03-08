import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import GUI from 'lil-gui';

import { GPUComputationRenderer } from 'three/addons/misc/GPUComputationRenderer.js';
import { densityPressureShader } from './densityPressure.glsl.js';
import { velocityShader } from './velocity.glsl.js';
import { positionShader } from './position.glsl.js';

// Global Variables
let scene, camera, renderer, controls;
let containerMesh;

// Simulation Config
const WIDTH = 32; // Particles resolution: 32x32 = 1024 particles
const PARTICLES = WIDTH * WIDTH;
const BOUNDS_SIZE = 10;

// GPGPU
let gpuCompute;
let posVariable, velVariable, densityVariable;
let posUniforms, velUniforms, densityUniforms;

// Instanced Rendering
let particleMesh;
let particleGeometry, particleMaterial;

// Hand Tracking
let hands, cameraInput;
let handPositions = [
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, 0, 0)
];

// Clock
const clock = new THREE.Clock();

init();
animate();

function init() {
    // 1. Scene Setup
    const container = document.getElementById('container');
    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x111111);

    // 2. Camera Setup
    camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 1000);
    camera.position.set(0, 15, 30);

    // 3. Renderer Setup
    renderer = new THREE.WebGLRenderer({ antialias: true, failIfMajorPerformanceCaveat: false });
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.setPixelRatio(window.devicePixelRatio);
    renderer.shadowMap.enabled = true;
    container.appendChild(renderer.domElement);

    // 4. Controls
    controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.05;

    // 5. Lighting
    const ambientLight = new THREE.AmbientLight(0x404040, 2);
    scene.add(ambientLight);

    const dirLight = new THREE.DirectionalLight(0xffffff, 2);
    dirLight.position.set(10, 20, 10);
    dirLight.castShadow = true;
    dirLight.shadow.camera.top = 20;
    dirLight.shadow.camera.bottom = -20;
    dirLight.shadow.camera.left = -20;
    dirLight.shadow.camera.right = 20;
    dirLight.shadow.camera.near = 0.1;
    dirLight.shadow.camera.far = 100;
    dirLight.shadow.mapSize.width = 2048;
    dirLight.shadow.mapSize.height = 2048;
    scene.add(dirLight);

    // 6. Environment Map (basic floor and container)
    // Floor
    const floorGeometry = new THREE.PlaneGeometry(100, 100);
    const floorMaterial = new THREE.MeshStandardMaterial({ color: 0x222222, roughness: 0.8, metalness: 0.2 });
    const floor = new THREE.Mesh(floorGeometry, floorMaterial);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -BOUNDS_SIZE / 2;
    floor.receiveShadow = true;
    scene.add(floor);

    // Container (glass-like box)
    const containerGeometry = new THREE.BoxGeometry(BOUNDS_SIZE, BOUNDS_SIZE, BOUNDS_SIZE);

    // Create an edge-only view for the container
    const edgesGeometry = new THREE.EdgesGeometry(containerGeometry);
    const edgesMaterial = new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.3 });
    const containerEdges = new THREE.LineSegments(edgesGeometry, edgesMaterial);
    scene.add(containerEdges);

    // Transparent faint background for container
    const containerMaterial = new THREE.MeshPhysicalMaterial({
        color: 0x88bbff,
        metalness: 0.1,
        roughness: 0.1,
        transparent: true,
        opacity: 0.1,
        side: THREE.BackSide,
        depthWrite: false
    });
    containerMesh = new THREE.Mesh(containerGeometry, containerMaterial);
    scene.add(containerMesh);

    // 7. GPGPU Setup
    initComputeRenderer();

    // 8. Particle Mesh Setup
    initParticles();

    // 9. GUI Setup
    setupGUI();

    // 10. Hand Tracking Initialization
    initHandTracking();

    // 11. Event Listeners
    window.addEventListener('resize', onWindowResize);
}

function initComputeRenderer() {
    gpuCompute = new GPUComputationRenderer(WIDTH, WIDTH, renderer);

    if (renderer.capabilities.isWebGL2 === false) {
        gpuCompute.setDataType(THREE.HalfFloatType);
    }

    const dtPosition = gpuCompute.createTexture();
    const dtVelocity = gpuCompute.createTexture();
    const dtDensity = gpuCompute.createTexture();

    fillPositionTexture(dtPosition);
    fillVelocityTexture(dtVelocity);

    densityVariable = gpuCompute.addVariable("tDensity", densityPressureShader, dtDensity);
    velVariable = gpuCompute.addVariable("tVelocity", velocityShader, dtVelocity);
    posVariable = gpuCompute.addVariable("tPosition", positionShader, dtPosition);

    gpuCompute.setVariableDependencies(densityVariable, [posVariable]);
    gpuCompute.setVariableDependencies(velVariable, [posVariable, velVariable, densityVariable]);
    gpuCompute.setVariableDependencies(posVariable, [posVariable, velVariable]);

    densityUniforms = densityVariable.material.uniforms;
    velUniforms = velVariable.material.uniforms;
    posUniforms = posVariable.material.uniforms;

    const commonUniforms = {
        uParticleMass: { value: 65.0 },
        uSmoothingRadius: { value: 1.0 },
        uBoundsSize: { value: BOUNDS_SIZE }
    };

    densityUniforms.uParticleMass = commonUniforms.uParticleMass;
    densityUniforms.uSmoothingRadius = commonUniforms.uSmoothingRadius;
    densityUniforms.uBoundsSize = commonUniforms.uBoundsSize;
    densityUniforms.uTargetDensity = { value: 82.0 };
    densityUniforms.uPressureMultiplier = { value: 250.0 };

    velUniforms.uParticleMass = commonUniforms.uParticleMass;
    velUniforms.uSmoothingRadius = commonUniforms.uSmoothingRadius;
    velUniforms.uBoundsSize = commonUniforms.uBoundsSize;
    velUniforms.uViscosity = { value: 0.1 };
    velUniforms.uGravity = { value: new THREE.Vector3(0, -9.8, 0) };
    velUniforms.uDeltaTime = { value: 0.016 };
    velUniforms.uDamping = { value: 0.5 };

    velUniforms.uHandPositions = { value: handPositions };
    velUniforms.uHandRadius = { value: 3.0 };
    velUniforms.uHandForce = { value: 200.0 };

    posUniforms.uDeltaTime = { value: 0.016 };
    posUniforms.uBoundsSize = commonUniforms.uBoundsSize;
    posUniforms.uDamping = { value: 0.5 };

    const error = gpuCompute.init();
    if (error !== null) {
        console.error(error);
    }
}

function fillPositionTexture(texture) {
    const data = texture.image.data;
    let index = 0;
    const spacing = 0.5;
    const offset = (WIDTH * spacing) / 2;

    for (let x = 0; x < WIDTH; x++) {
        for (let y = 0; y < WIDTH; y++) {
            data[index++] = (x * spacing) - offset;
            data[index++] = (y * spacing) - (BOUNDS_SIZE / 2) + 2.0; // Start slightly above floor
            data[index++] = (Math.random() - 0.5) * spacing; // Slight z jitter
            data[index++] = 1.0;
        }
    }
}

function fillVelocityTexture(texture) {
    const data = texture.image.data;
    let index = 0;
    for (let i = 0; i < PARTICLES; i++) {
        data[index++] = (Math.random() - 0.5) * 0.1;
        data[index++] = (Math.random() - 0.5) * 0.1;
        data[index++] = (Math.random() - 0.5) * 0.1;
        data[index++] = 1.0;
    }
}

function initParticles() {
    particleGeometry = new THREE.SphereGeometry(0.15, 16, 16);

    // We update position from GPGPU texture using vertex shader
    particleMaterial = new THREE.MeshPhysicalMaterial({
        color: 0x4488ff,
        roughness: 0.1,
        transmission: 0.9,
        thickness: 0.5,
        ior: 1.33
    });

    // We will inject shader chunks to read from the GPGPU texture
    particleMaterial.onBeforeCompile = (shader) => {
        shader.uniforms.tPosition = { value: null };
        particleMaterial.userData.shader = shader; // Save reference
        shader.vertexShader = `
            uniform sampler2D tPosition;
            attribute vec2 reference;
        ` + shader.vertexShader;

        shader.vertexShader = shader.vertexShader.replace(
            '#include <begin_vertex>',
            `
            vec4 posData = texture2D(tPosition, reference);
            vec3 transformed = vec3(position) + posData.xyz;
            `
        );
    };

    particleMesh = new THREE.InstancedMesh(particleGeometry, particleMaterial, PARTICLES);

    // Initialize standard instanced matrices to identity (since offset is handled by GPGPU posData)
    const dummy = new THREE.Object3D();
    for (let i = 0; i < PARTICLES; i++) {
        dummy.position.set(0, 0, 0);
        dummy.updateMatrix();
        particleMesh.setMatrixAt(i, dummy.matrix);
    }
    particleMesh.instanceMatrix.needsUpdate = true;

    particleMesh.castShadow = true;
    particleMesh.receiveShadow = true;

    // Set reference attribute for looking up position in texture
    const references = new Float32Array(PARTICLES * 2);
    let index = 0;
    for (let x = 0; x < WIDTH; x++) {
        for (let y = 0; y < WIDTH; y++) {
            references[index++] = (x + 0.5) / WIDTH;
            references[index++] = (y + 0.5) / WIDTH;
        }
    }
    particleGeometry.setAttribute('reference', new THREE.InstancedBufferAttribute(references, 2));

    scene.add(particleMesh);
}

function setupGUI() {
    const gui = new GUI({ title: 'Simulation Settings' });
    const config = {
        reset: () => {
            fillPositionTexture(gpuCompute.getCurrentRenderTarget(posVariable).texture);
            fillVelocityTexture(gpuCompute.getCurrentRenderTarget(velVariable).texture);
            fillPositionTexture(gpuCompute.getAlternateRenderTarget(posVariable).texture);
            fillVelocityTexture(gpuCompute.getAlternateRenderTarget(velVariable).texture);
        }
    };

    const folder = gui.addFolder('Physics');
    folder.add(densityUniforms.uTargetDensity, 'value', 1, 200).name('Target Density');
    folder.add(densityUniforms.uPressureMultiplier, 'value', 1, 1000).name('Pressure Mult');
    folder.add(velUniforms.uViscosity, 'value', 0.0, 1.0).name('Viscosity');
    folder.add(velUniforms.uGravity.value, 'y', -20, 0).name('Gravity Y');

    gui.add(config, 'reset').name('Reset Simulation');
}

function initHandTracking() {
    const videoElement = document.getElementById('input_video');

    const tryInit = setInterval(() => {
        if (typeof window.Hands !== 'undefined') {
            clearInterval(tryInit);
            startHandTracking(videoElement);
        }
    }, 100);

    // Timeout
    setTimeout(() => {
        clearInterval(tryInit);
        if (typeof window.Hands === 'undefined') {
            const infoMsg = document.querySelector('#info p:nth-of-type(2)');
            if (infoMsg) infoMsg.innerText = 'Error: MediaPipe Hands failed to load from CDN.';
        }
    }, 10000);
}

function startHandTracking(videoElement) {
    hands = new window.Hands({
        locateFile: (file) => {
            return `./vendor/mediapipe/hands/${file}`;
        }
    });

    hands.setOptions({
        maxNumHands: 2,
        modelComplexity: 1,
        minDetectionConfidence: 0.5,
        minTrackingConfidence: 0.5
    });

    hands.onResults(onHandResults);

    cameraInput = new window.Camera(videoElement, {
        onFrame: async () => {
            await hands.send({ image: videoElement });
        },
        width: 640,
        height: 480
    });

    cameraInput.start().then(() => {
        const infoMsg = document.querySelector('#info p:nth-of-type(2)');
        if (infoMsg) infoMsg.innerText = 'Camera Access Granted. Tracking Hands.';
    }).catch((err) => {
        const infoMsg = document.querySelector('#info p:nth-of-type(2)');
        if (infoMsg) infoMsg.innerText = 'Camera Error: ' + err.message;
    });
}

function onHandResults(results) {
    if (results.multiHandLandmarks) {
        // Reset old positions first
        for (let i = 0; i < 4; i++) {
            handPositions[i].set(0, 0, 0);
        }

        let handIndex = 0;
        for (const landmarks of results.multiHandLandmarks) {
            if (handIndex >= 2) break;

            // Map [0,1] screen coords to [-BOUNDS_SIZE/2, BOUNDS_SIZE/2] world coords
            const mapX = (x) => -(x - 0.5) * BOUNDS_SIZE * 1.5;
            const mapY = (y) => -(y - 0.5) * BOUNDS_SIZE * 1.5;

            // Landmark 8: Index Finder Tip
            handPositions[handIndex * 2].set(
                mapX(landmarks[8].x),
                mapY(landmarks[8].y),
                (landmarks[8].z * BOUNDS_SIZE) - 2.0
            );

            // Landmark 0: Wrist / Palm Proxy
            handPositions[handIndex * 2 + 1].set(
                mapX(landmarks[0].x),
                mapY(landmarks[0].y),
                (landmarks[0].z * BOUNDS_SIZE) - 2.0
            );

            handIndex++;
        }
    }
}

function onWindowResize() {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
}

function animate() {
    requestAnimationFrame(animate);

    const dt = Math.min(clock.getDelta(), 0.05); // cap dt
    velUniforms.uDeltaTime.value = dt;
    posUniforms.uDeltaTime.value = dt;

    // Run compute shaders
    gpuCompute.compute();

    // Feed result to particle material
    if (particleMaterial.userData.shader) {
        particleMaterial.userData.shader.uniforms.tPosition.value = gpuCompute.getCurrentRenderTarget(posVariable).texture;
    }

    controls.update();
    renderer.render(scene, camera);
}
