uniform sampler2D uPositionTex;
uniform float uPixelRatio;
uniform float uPlateHalfSize;
uniform float uRms;
uniform float uTransient;

varying float vHop;
varying float vSeed;
varying float vTransient;

void main() {
  // Position attribute encodes texture UV in xy
  vec4 sim = texture2D(uPositionTex, position.xy);

  // Map normalized plate coordinates [-1, 1] -> world XZ [-uPlateHalfSize, uPlateHalfSize]
  vec3 worldPos = vec3(
    sim.x * uPlateHalfSize,
    0.012 + sim.z,
    sim.y * uPlateHalfSize
  );

  vec4 mvPosition = modelViewMatrix * vec4(worldPos, 1.0);
  gl_Position = projectionMatrix * mvPosition;

  float baseSize = mix(1.35, 2.35, sim.w);
  float energyBoost = 1.0 + uRms * 0.25 + uTransient * 0.35;
  gl_PointSize = clamp((baseSize * energyBoost * uPixelRatio * 4.2) / max(0.5, -mvPosition.z), 1.0, 5.5);

  vHop = sim.z;
  vSeed = sim.w;
  vTransient = uTransient;
}
