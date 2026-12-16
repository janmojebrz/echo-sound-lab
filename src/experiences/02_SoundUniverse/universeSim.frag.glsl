uniform float uTime;
uniform float uDt;
uniform float uRms;
uniform float uSubBass;
uniform float uBass;
uniform float uMid;
uniform float uCentroid;
uniform float uTransient;
uniform float uShockRadius;

const float PI = 3.141592653589793;

vec4 permute(vec4 x) {
  return mod(((x * 34.0) + 1.0) * x, 289.0);
}

vec4 taylorInvSqrt(vec4 r) {
  return 1.79284291400159 - 0.85373472095314 * r;
}

// 3D Simplex noise returning vec4(noise, d/dx, d/dy, d/dz)
vec4 snoiseD(vec3 v) {
  const vec2 C = vec2(1.0 / 6.0, 1.0 / 3.0);
  const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);

  vec3 i  = floor(v + dot(v, C.yyy));
  vec3 x0 = v - i + dot(i, C.xxx);

  vec3 g = step(x0.yzx, x0.xyz);
  vec3 l = 1.0 - g;
  vec3 i1 = min(g.xyz, l.zxy);
  vec3 i2 = max(g.xyz, l.zxy);

  vec3 x1 = x0 - i1 + C.xxx;
  vec3 x2 = x0 - i2 + C.yyy;
  vec3 x3 = x0 - D.yyy;

  i = mod(i, 289.0);
  vec4 p = permute(
    permute(
      permute(i.z + vec4(0.0, i1.z, i2.z, 1.0))
      + i.y + vec4(0.0, i1.y, i2.y, 1.0)
    )
    + i.x + vec4(0.0, i1.x, i2.x, 1.0)
  );

  float n_ = 1.0 / 7.0;
  vec3 ns = n_ * D.wyz - D.xzx;

  vec4 j = p - 49.0 * floor(p * ns.z * ns.z);
  vec4 x_ = floor(j * ns.z);
  vec4 y_ = floor(j - 7.0 * x_);

  vec4 x = x_ * ns.x + ns.yyyy;
  vec4 y = y_ * ns.x + ns.yyyy;
  vec4 h = 1.0 - abs(x) - abs(y);

  vec4 b0 = vec4(x.xy, y.xy);
  vec4 b1 = vec4(x.zw, y.zw);

  vec4 s0 = floor(b0) * 2.0 + 1.0;
  vec4 s1 = floor(b1) * 2.0 + 1.0;
  vec4 sh = -step(h, vec4(0.0));

  vec4 a0 = b0.xzyw + s0.xzyw * sh.xxyy;
  vec4 a1 = b1.xzyw + s1.xzyw * sh.zzww;

  vec3 p0 = vec3(a0.xy, h.x);
  vec3 p1 = vec3(a0.zw, h.y);
  vec3 p2 = vec3(a1.xy, h.z);
  vec3 p3 = vec3(a1.zw, h.w);

  vec4 norm = taylorInvSqrt(vec4(dot(p0, p0), dot(p1, p1), dot(p2, p2), dot(p3, p3)));
  p0 *= norm.x;
  p1 *= norm.y;
  p2 *= norm.z;
  p3 *= norm.w;

  vec4 m = max(0.6 - vec4(dot(x0, x0), dot(x1, x1), dot(x2, x2), dot(x3, x3)), 0.0);
  vec4 m2 = m * m;
  vec4 m3 = m2 * m;
  vec4 m4 = m2 * m2;

  vec4 px = vec4(dot(p0, x0), dot(p1, x1), dot(p2, x2), dot(p3, x3));
  float val = 42.0 * dot(m4, px);

  // Analytical spatial gradient
  vec3 grad =
    -8.0 * (m3.x * px.x * x0 + m3.y * px.y * x1 + m3.z * px.z * x2 + m3.w * px.w * x3)
    + (m4.x * p0 + m4.y * p1 + m4.z * p2 + m4.w * p3);
  grad *= 42.0;

  return vec4(val, grad);
}

// Divergence-free 3D Curl Noise using analytical derivatives
vec3 curlNoise(vec3 p) {
  vec4 n1 = snoiseD(p);
  vec4 n2 = snoiseD(p + vec3(31.416, -47.853, 12.793));
  vec4 n3 = snoiseD(p + vec3(-23.191, 19.372, -59.417));

  float x = n3.z - n2.w;
  float y = n1.w - n3.y;
  float z = n2.y - n1.z;
  return vec3(x, y, z);
}

vec3 hash32(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yxz + 33.33);
  return fract((p3.xxy + p3.yzz) * p3.zyx);
}

void main() {
  vec2 uv = gl_FragCoord.xy / resolution.xy;
  vec4 state = texture2D(texturePosition, uv);

  vec3 pos = state.xyz;
  float life = state.w;

  float dt = clamp(uDt, 0.001, 0.05);
  float dist = length(pos);
  float r = length(pos.xz) + 0.0001;
  vec2 radialXZ = pos.xz / r;
  vec3 tangent = vec3(-radialXZ.y, 0.0, radialXZ.x);

  // 1. Divergence-free 3D Curl Noise turbulence
  float curlFreq = 0.24 + uCentroid * 0.18;
  vec3 curl = curlNoise(pos * curlFreq + vec3(0.0, uTime * 0.06, uTime * 0.04));
  float curlAmp = 0.12 + uMid * 0.48 + uRms * 0.22;

  // 2. Logarithmic Spiral Galactic Disk Attractor
  float spinSpeed = (0.38 + uMid * 0.78 + uCentroid * 0.48) / (0.55 + pow(r, 0.55));
  float theta = atan(pos.z, pos.x);
  float twist = 2.6 + uCentroid * 1.8;
  float armPhase = 2.0 * theta - twist * log(r + 0.45) - uTime * 0.22;
  float armPull = sin(armPhase) * 0.26 * smoothstep(0.3, 2.2, r);

  // Differential rotation + subtle spiral arm tangential/radial clustering
  vec3 spiralVel = tangent * spinSpeed + vec3(radialXZ.x, 0.0, radialXZ.y) * armPull;

  // Vertical disk restoring force (halo stars stay looser)
  float diskRestoring = -pos.y * (0.42 + 0.35 * exp(-r * 0.22));

  // 3. Gravitational Core Breathing (SubBass & Bass)
  vec3 dir3 = dist > 0.001 ? pos / dist : vec3(1.0, 0.0, 0.0);
  float coreGravity = -0.16 - uBass * 0.22 + uSubBass * 0.65 * exp(-dist * 0.45);
  vec3 coreForce = dir3 * coreGravity;

  // 4. Supernova Shock-Shell on percussive transients
  float shockDelta = dist - uShockRadius;
  float shockWave = exp(-shockDelta * shockDelta * 1.45) * uTransient * 4.2;
  vec3 shockForce = dir3 * shockWave;

  // Integrate velocity
  vec3 vel = spiralVel + curl * curlAmp + vec3(0.0, diskRestoring, 0.0) + coreForce + shockForce;
  pos += vel * dt;

  // 5. Particle Lifecycle & Inner-Spiral Respawning
  life += dt * (0.042 + uRms * 0.075);
  if (life >= 1.0 || length(pos) > 14.0) {
    vec3 rnd = hash32(uv * 137.3 + vec2(uTime * 1.9, life * 7.3));
    float arm = rnd.x > 0.5 ? 0.0 : PI;
    float spawnR = 0.25 + pow(rnd.y, 1.4) * 4.2;
    float spawnTheta = arm + log(spawnR + 0.45) * 1.3 + (rnd.z - 0.5) * 0.65 + uTime * 0.22;
    pos = vec3(
      cos(spawnTheta) * spawnR,
      (rnd.z - 0.5) * 0.32 * (1.0 + spawnR * 0.12),
      sin(spawnTheta) * spawnR
    );
    life = 0.0;
  }

  gl_FragColor = vec4(pos, life);
}
