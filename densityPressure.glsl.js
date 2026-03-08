// Poly_6 Kernel for Density
export const densityPressureShader = `
uniform float uParticleMass;
uniform float uSmoothingRadius;
uniform float uTargetDensity;
uniform float uPressureMultiplier;
uniform float uBoundsSize;

const float PI = 3.14159265359;

void main() {
    vec2 uv = gl_FragCoord.xy / resolution.xy;
    vec4 posData = texture2D(tPosition, uv);
    vec3 pos = posData.xyz;

    float density = 0.0;
    
    // Poly6 Kernel constant
    float h = uSmoothingRadius;
    float h2 = h * h;
    float h9 = pow(h, 9.0);
    float poly6Const = 315.0 / (64.0 * PI * h9);

    // Calculate density
    for (float y = 0.0; y < resolution.y; y++) {
        for (float x = 0.0; x < resolution.x; x++) {
            vec2 otherUv = vec2(x + 0.5, y + 0.5) / resolution.xy;
            vec4 otherPosData = texture2D(tPosition, otherUv);
            vec3 otherPos = otherPosData.xyz;

            vec3 rVec = pos - otherPos;
            float r2 = dot(rVec, rVec);

            if (r2 > 0.0 && r2 < h2) { // Exclude self automatically since r2 > 0
                float diff = h2 - r2;
                density += uParticleMass * poly6Const * diff * diff * diff;
            }
        }
    }
    
    // Self contribution
    density += uParticleMass * poly6Const * h2 * h2 * h2;

    // Calculate pressure (Tait equation or simple linear equation)
    // p = k * (density - target_density)
    // Prevent negative pressure (tension) unless we want droplet cohesion, but for stability max(0, p) is best.
    float pressure = max(uPressureMultiplier * (density - uTargetDensity), 0.0);
    
    // Store Density and Pressure in an intermediate texture (usually we might use tVelocity.w, but typically we just bind it to a new texture)
    // Actually, in GPUComputationRenderer, since we only have Pos and Vel variables, 
    // it's common to compute Density and Pressure inside the FORCE shader or pass as a separate variable.
    // To save passes, let's output Density to R, Pressure to G.
    gl_FragColor = vec4(density, pressure, 0.0, 1.0);
}
`;
