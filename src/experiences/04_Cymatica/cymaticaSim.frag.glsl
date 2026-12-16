uniform float uTime;
uniform float uDt;
uniform float uRms;
uniform float uHighMid;
uniform float uTreble;
uniform float uTransient;
uniform vec2 uModeA;
uniform vec2 uModeB;
uniform float uModeMix;

const float PI = 3.141592653589793;

vec2 hash22(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.xx + p3.yz) * p3.zy);
}

float chladni(vec2 p, float n, float m) {
  return cos(n * PI * p.x) * cos(m * PI * p.y) - cos(m * PI * p.x) * cos(n * PI * p.y);
}

float evalField(vec2 p) {
  float z1 = chladni(p, uModeA.x, uModeA.y);
  float z2 = chladni(p, uModeB.x, uModeB.y);
  float zPrimary = mix(z1, z2, uModeMix);

  // Secondary harmonic overtone layer weighted by highMid/treble
  float zOvertone = chladni(p, uModeB.x + 2.0, uModeB.y + 3.0);
  float overtoneW = clamp((uHighMid + uTreble) * 0.42, 0.0, 0.40);

  return zPrimary + zOvertone * overtoneW;
}

void main() {
  vec2 uv = gl_FragCoord.xy / resolution.xy;
  vec4 state = texture2D(texturePosition, uv);

  vec2 pos = state.xy;
  float zHop = state.z;
  float seed = state.w;

  float z = evalField(pos);
  float zAbs = abs(z);

  // Spatial gradient of |z(x, y)|
  float eps = 0.008;
  float gx = (abs(evalField(pos + vec2(eps, 0.0))) - abs(evalField(pos - vec2(eps, 0.0)))) / (2.0 * eps);
  float gy = (abs(evalField(pos + vec2(0.0, eps))) - abs(evalField(pos - vec2(0.0, eps)))) / (2.0 * eps);
  vec2 grad = vec2(gx, gy);

  // Acoustic drive (keep gentle baseline migration when sound is active)
  float drive = clamp(uRms * 1.45, 0.0, 1.0);
  float dtScale = clamp(uDt * 60.0, 0.2, 2.0);

  // Nodal lock vs antinode agitation
  float antinodeFactor = smoothstep(0.018, 0.42, zAbs);
  float nodalDamp = 1.0 - smoothstep(0.0, 0.06, zAbs);

  // Gradient descent toward nodal lines (|z| -> 0)
  vec2 drift = -grad * (0.0028 + drive * 0.011) * antinodeFactor * dtScale;

  // Stochastic vibrational jitter proportional to uRms * |z|
  vec2 rnd = hash22(pos * 17.3 + vec2(uTime * 3.1, seed * 19.7)) - 0.5;
  vec2 jitter = rnd * (0.001 + drive * 0.052) * antinodeFactor * dtScale;

  // Percussive transient "plate tap" scatter
  vec2 radialDir = length(pos) > 0.001 ? normalize(pos) : vec2(1.0, 0.0);
  vec2 tapScatter = (rnd * 0.045 + radialDir * 0.012) * uTransient * dtScale;

  // Lock settled grains inside nodal troughs
  float moveScale = mix(1.0, 0.08, nodalDamp * (1.0 - uTransient));
  pos += (drift + jitter) * moveScale + tapScatter;

  // Gentle boundary reflection / inward re-seed
  if (abs(pos.x) > 0.995) {
    pos.x = sign(pos.x) * (0.985 - abs(rnd.x) * 0.08);
  }
  if (abs(pos.y) > 0.995) {
    pos.y = sign(pos.y) * (0.985 - abs(rnd.y) * 0.08);
  }

  // Vertical grain hop height (pos.z)
  float targetHop = (drive * zAbs * 0.07 + uTransient * 0.16 * (0.3 + abs(rnd.x)));
  zHop = mix(zHop * 0.86, targetHop, 0.32 * dtScale);

  gl_FragColor = vec4(pos, zHop, seed);
}
