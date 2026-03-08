export const positionShader = `
uniform float uDeltaTime;
uniform float uBoundsSize;
uniform float uDamping;

void main() {
    vec2 uv = gl_FragCoord.xy / resolution.xy;
    vec4 posData = texture2D(tPosition, uv);
    vec3 pos = posData.xyz;

    vec4 velData = texture2D(tVelocity, uv);
    vec3 vel = velData.xyz;

    // Boundary Handling
    float halfBounds = uBoundsSize / 2.0;
    
    vec3 newPos = pos + vel * uDeltaTime;

    // Reset Velocity in case of collision
    // Since we can't write to tVelocity from positionShader,
    // we just clamp position. Ideally velocity is damped here,
    // but without shared output, we just keep particles inside.
    // A better approach writes velocity limits in velocity shader,
    // but simple clamping here visually works for SPH boundaries until pressure kicks in.
    
    if (newPos.x > halfBounds) { newPos.x = halfBounds; }
    if (newPos.x < -halfBounds) { newPos.x = -halfBounds; }
    
    if (newPos.y > halfBounds) { newPos.y = halfBounds; }
    if (newPos.y < -halfBounds) { newPos.y = -halfBounds; }
    
    if (newPos.z > halfBounds) { newPos.z = halfBounds; }
    if (newPos.z < -halfBounds) { newPos.z = -halfBounds; }

    gl_FragColor = vec4(newPos, 1.0);
}
`;
