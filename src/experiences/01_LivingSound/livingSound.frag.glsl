uniform float uTime;
uniform float uRms;
uniform float uCentroid;
uniform float uFlatness;
uniform float uTransient;
uniform float uToneWeight;
uniform float uNoiseWeight;

varying vec3 vNormal;
varying vec3 vViewDir;
varying vec3 vWorldDir;
varying float vDisp;
varying float vShock;

float hash31(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}

void main() {
  vec3 N = normalize(vNormal);
  vec3 V = normalize(vViewDir);
  float ndotv = clamp(dot(N, V), 0.0, 1.0);

  // Obsidian core (#08090C)
  vec3 obsidian = vec3(0.031, 0.035, 0.047);

  // Restrained scientific palette
  vec3 slateCyan = vec3(0.290, 0.486, 0.608);   // #4A7C9B (low centroid / bass)
  vec3 boneSilver = vec3(0.918, 0.918, 0.902);  // #EAEAE6 (midrange / tonal)
  vec3 signalAmber = vec3(0.898, 0.663, 0.235); // #E5A93C (high centroid / transient)

  // Blend rim luminescence by spectral centroid + transient impulse
  vec3 lowToMid = mix(slateCyan, boneSilver, smoothstep(0.08, 0.45, uCentroid));
  vec3 rimTint = mix(lowToMid, signalAmber, clamp(smoothstep(0.45, 0.88, uCentroid) * 0.6 + uTransient * 0.85, 0.0, 1.0));

  // Studio two-point lighting
  vec3 keyDir = normalize(vec3(0.58, 0.72, 0.48));
  vec3 fillDir = normalize(vec3(-0.65, -0.35, 0.55));

  float keyDiff = max(dot(N, keyDir), 0.0);
  float fillDiff = max(dot(N, fillDir), 0.0);

  vec3 H1 = normalize(keyDir + V);
  vec3 H2 = normalize(fillDir + V);
  float specPower = mix(92.0, 36.0, uFlatness);
  float spec1 = pow(max(dot(N, H1), 0.0), specPower);
  float spec2 = pow(max(dot(N, H2), 0.0), 42.0) * 0.35;

  // Subsurface Fresnel rim
  float fresnel = pow(1.0 - ndotv, 3.1);
  float subsurface = pow(1.0 - ndotv, 1.8) * (0.06 + uRms * 0.22 + max(vDisp, 0.0) * 0.32);

  // Subtle animated micro-grain / thin-film iridescence on noise/breath
  float grain = hash31(vWorldDir * 64.0 + vec3(uTime * 4.5));
  float mistShimmer = (grain - 0.5) * (0.04 + 0.14 * uFlatness * uNoiseWeight);

  vec3 color = obsidian;
  color += rimTint * (keyDiff * 0.14 + fillDiff * 0.07);
  color += rimTint * subsurface * (0.45 + 0.35 * uToneWeight);
  color += rimTint * fresnel * (0.38 + uRms * 0.52 + uTransient * 0.35);
  color += mix(boneSilver, rimTint, 0.55) * (spec1 * 0.72 + spec2 * 0.4);
  color += signalAmber * abs(vShock) * 0.85;
  color += rimTint * mistShimmer;

  gl_FragColor = vec4(max(color, vec3(0.0)), 1.0);
}
