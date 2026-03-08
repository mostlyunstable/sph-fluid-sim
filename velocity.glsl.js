export const velocityShader = `
uniform float uParticleMass;
uniform float uSmoothingRadius;
uniform float uViscosity;
uniform vec3 uGravity;
uniform float uDeltaTime;
uniform float uBoundsSize;
uniform float uDamping;

// Hand interaction
uniform vec3 uHandPositions[4]; // Support up to 4 tracked points (e.g. index fingers and palms)
uniform float uHandRadius;
uniform float uHandForce;

const float PI = 3.14159265359;

void main() {
    vec2 uv = gl_FragCoord.xy / resolution.xy;
    vec4 posData = texture2D(tPosition, uv);
    vec3 pos = posData.xyz;
    
    vec4 velData = texture2D(tVelocity, uv);
    vec3 vel = velData.xyz;

    vec4 densData = texture2D(tDensity, uv);
    float density = densData.x;
    float pressure = densData.y;

    vec3 pressureForce = vec3(0.0);
    vec3 viscosityForce = vec3(0.0);

    float h = uSmoothingRadius;
    
    float spikyGradConst = -45.0 / (PI * pow(h, 6.0));
    float viscLapConst = 45.0 / (PI * pow(h, 6.0));

    for (float y = 0.0; y < resolution.y; y++) {
        for (float x = 0.0; x < resolution.x; x++) {
            vec2 otherUv = vec2(x + 0.5, y + 0.5) / resolution.xy;
            if (distance(otherUv, uv) < 0.001) continue;

            vec4 otherPosData = texture2D(tPosition, otherUv);
            vec3 otherPos = otherPosData.xyz;

            vec3 rVec = pos - otherPos;
            float r = length(rVec);

            if (r > 0.0 && r < h) {
                vec4 otherDensData = texture2D(tDensity, otherUv);
                float otherDensity = otherDensData.x;
                float otherPressure = otherDensData.y;

                float safeDensity = max(density, 0.0001);
                float safeOtherDensity = max(otherDensity, 0.0001);
                float massRatio = uParticleMass / safeOtherDensity;
                float hr = h - r;
                
                float pressureTerm = (pressure / (safeDensity * safeDensity)) + (otherPressure / (safeOtherDensity * safeOtherDensity));
                vec3 gradW = spikyGradConst * hr * hr * normalize(rVec + vec3(0.0001));
                pressureForce += -density * massRatio * pressureTerm * gradW;

                vec4 otherVelData = texture2D(tVelocity, otherUv);
                vec3 otherVel = otherVelData.xyz;
                vec3 velDiff = otherVel - vel;
                float lapW = viscLapConst * hr;
                viscosityForce += uViscosity * massRatio * velDiff * lapW;
            }
        }
    }

    // Hand Repulsion Force
    vec3 handForce = vec3(0.0);
    for (int i = 0; i < 4; i++) {
        vec3 hPos = uHandPositions[i];
        if (length(hPos) > 0.0) { // If hand point is active
            vec3 dir = pos - hPos;
            float dist = length(dir);
            if (dist > 0.0 && dist < uHandRadius) {
                float forceMag = uHandForce * (1.0 - (dist / uHandRadius));
                handForce += normalize(dir) * forceMag;
            }
        }
    }

    vec3 totalForce = pressureForce + viscosityForce + (uGravity * density) + (handForce * density);
    vec3 acceleration = totalForce / max(density, 0.0001); // Avoid div by zero
    
    // Clamp acceleration to prevent explosion
    float maxAccel = 1000.0;
    if (length(acceleration) > maxAccel) {
        acceleration = normalize(acceleration) * maxAccel;
    }
    
    vec3 newVelocity = vel + acceleration * uDeltaTime;
    
    // Clamp velocity
    float maxVel = 50.0;
    if (length(newVelocity) > maxVel) {
        newVelocity = normalize(newVelocity) * maxVel;
    }
    
    // Simple Boundary Collision (Damping velocity if touching wall)
    float halfBounds = uBoundsSize / 2.0;
    float boundaryDamping = uDamping;
    vec3 nextPos = pos + newVelocity * uDeltaTime;
    
    if (nextPos.x > halfBounds || nextPos.x < -halfBounds) { newVelocity.x *= -boundaryDamping; }
    if (nextPos.y > halfBounds || nextPos.y < -halfBounds) { newVelocity.y *= -boundaryDamping; }
    if (nextPos.z > halfBounds || nextPos.z < -halfBounds) { newVelocity.z *= -boundaryDamping; }

    gl_FragColor = vec4(newVelocity, 1.0);
}
`;
