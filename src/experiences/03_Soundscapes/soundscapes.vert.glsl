uniform sampler2D uWaterfallTex;
uniform float uRowOffset;
uniform float uHeightScale;
uniform float uFlatness;
uniform float uTransient;
uniform float uTime;

varying float vElevation;
varying float vNormHeight;
varying vec3 vNormal;
varying vec3 vViewDir;
varying float vViewDist;
varying float vFrontEdge;

const float PI = 3.141592653589793;

float sampleElevation(vec2 uvCoord) {
  float wrappedV = fract(uRowOffset - uvCoord.y);
  float raw = texture2D(uWaterfallTex, vec2(clamp(uvCoord.x, 0.0, 1.0), wrappedV)).r;

  // Smooth Hanning-style edge taper so ridges rise cleanly from y = 0
  float xTaper = pow(sin(clamp(uvCoord.x, 0.0, 1.0) * PI), 0.72);
  float frontTaper = smoothstep(0.0, 0.025, uvCoord.y);
  float backTaper = 1.0 - smoothstep(0.88, 1.0, uvCoord.y);

  // Subtle micro-turbulence on active ridges driven by spectral flatness
  float microTurb = sin(uvCoord.x * 64.0 + uTime * 3.5) * cos(uvCoord.y * 48.0 - uTime * 2.2)
    * (0.04 * uFlatness * raw);

  return (raw + microTurb) * xTaper * frontTaper * backTaper;
}

void main() {
  vec2 texel = vec2(1.0 / 256.0, 1.0 / 180.0);

  float hC = sampleElevation(uv);
  float hL = sampleElevation(uv - vec2(texel.x, 0.0));
  float hR = sampleElevation(uv + vec2(texel.x, 0.0));
  float hD = sampleElevation(uv - vec2(0.0, texel.y));
  float hU = sampleElevation(uv + vec2(0.0, texel.y));

  float worldY = hC * uHeightScale;

  // Neighbor-sampled normal in local plane space (before -90 deg X rotation)
  float dx = 16.0 / 256.0;
  float dy = 22.0 / 180.0;
  vec3 localNormal = normalize(vec3(
    (hL - hR) * uHeightScale / (2.0 * dx),
    (hD - hU) * uHeightScale / (2.0 * dy),
    1.0
  ));

  vec3 displaced = position;
  displaced.z += worldY;

  vec4 mvPosition = modelViewMatrix * vec4(displaced, 1.0);
  vElevation = worldY;
  vNormHeight = hC;
  vNormal = normalize(normalMatrix * localNormal);
  vViewDir = normalize(-mvPosition.xyz);
  vViewDist = length(mvPosition.xyz);
  vFrontEdge = 1.0 - smoothstep(0.0, 0.06, uv.y);

  gl_Position = projectionMatrix * mvPosition;
}
