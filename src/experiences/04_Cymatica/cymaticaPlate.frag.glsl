uniform vec2 uModeA;
uniform vec2 uModeB;
uniform float uModeMix;
uniform float uRms;
uniform float uHighMid;
uniform float uTreble;

varying vec2 vUv;

const float PI = 3.141592653589793;

float chladni(vec2 p, float n, float m) {
  return cos(n * PI * p.x) * cos(m * PI * p.y) - cos(m * PI * p.x) * cos(n * PI * p.y);
}

void main() {
  vec2 p = vUv * 2.0 - 1.0;

  // Brushed anodized dark plate base (#08090C)
  float brush = sin(vUv.x * 420.0) * 0.004 + sin(vUv.y * 140.0) * 0.002;
  vec3 plateBase = vec3(0.032, 0.035, 0.046) + vec3(brush);

  // Subtle underlying Chladni nodal contour lines
  float z1 = chladni(p, uModeA.x, uModeA.y);
  float z2 = chladni(p, uModeB.x, uModeB.y);
  float zPrimary = mix(z1, z2, uModeMix);
  float zOvertone = chladni(p, uModeB.x + 2.0, uModeB.y + 3.0);
  float overtoneW = clamp((uHighMid + uTreble) * 0.42, 0.0, 0.40);
  float z = zPrimary + zOvertone * overtoneW;

  float nodalLine = 1.0 - smoothstep(0.0, 0.045, abs(z));
  float contourFade = 0.025 + uRms * 0.055;
  vec3 bone = vec3(0.918, 0.918, 0.902);

  // Subtle radial vignette on plate
  float radial = 1.0 - dot(p, p) * 0.14;
  vec3 color = plateBase * radial + bone * nodalLine * contourFade;

  gl_FragColor = vec4(color, 1.0);
}
