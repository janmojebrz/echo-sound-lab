uniform sampler2D uPositionTex;
uniform float uPixelRatio;
uniform float uTreble;
uniform float uTransient;
uniform float uShockRadius;
uniform float uTime;

attribute float aMass;

varying float vLife;
varying float vDist;
varying float vMass;
varying float vShockHit;
varying float vTwinkle;

void main() {
  // position.xy encodes GPGPU texture UV
  vec4 sim = texture2D(uPositionTex, position.xy);
  vec3 worldPos = sim.xyz;

  vec4 mvPosition = modelViewMatrix * vec4(worldPos, 1.0);
  gl_Position = projectionMatrix * mvPosition;

  float dist = length(worldPos);
  float shockDelta = dist - uShockRadius;
  float shockHit = exp(-shockDelta * shockDelta * 1.8) * uTransient;

  // High-frequency treble scintillation
  float twinkle = 0.85 + 0.35 * sin(uTime * 9.0 + aMass * 43.0) * uTreble;
  float sizeBase = mix(1.4, 3.6, aMass) * twinkle * (1.0 + shockHit * 0.8);

  gl_PointSize = clamp((sizeBase * uPixelRatio * 9.5) / max(1.0, -mvPosition.z), 1.0, 9.0);

  vLife = sim.w;
  vDist = dist;
  vMass = aMass;
  vShockHit = shockHit;
  vTwinkle = twinkle;
}
