uniform float uRms;
uniform float uTreble;

varying float vLife;
varying float vDist;
varying float vMass;
varying float vShockHit;
varying float vTwinkle;

void main() {
  vec2 centered = gl_PointCoord - vec2(0.5);
  float dist2 = dot(centered, centered);
  if (dist2 > 0.25) discard;

  // Soft Gaussian / Airy-disk optical point-spread function
  float core = exp(-dist2 * 22.0);
  float halo = smoothstep(0.25, 0.02, dist2) * 0.28;
  float intensity = core + halo;

  // Restrained Astrophysical Palette
  vec3 signalAmber = vec3(0.898, 0.663, 0.235);  // #E5A93C (core / shock)
  vec3 incandBone  = vec3(0.957, 0.945, 0.918);  // #F4F1EA (hot core)
  vec3 slateIndigo = vec3(0.169, 0.271, 0.384);  // #2B4562 (spiral nebula)
  vec3 tungstenBlue = vec3(0.424, 0.557, 0.643); // #6C8EA4 (arm filaments)
  vec3 boneWhite   = vec3(0.918, 0.918, 0.902);  // #EAEAE6 (halo stars)

  float coreFactor = exp(-vDist * 0.55);
  float armFactor = smoothstep(1.0, 5.5, vDist) * (1.0 - smoothstep(5.5, 9.5, vDist));
  float haloFactor = smoothstep(5.0, 9.0, vDist);

  vec3 coreCol = mix(signalAmber, incandBone, vMass * 0.65);
  vec3 armCol = mix(slateIndigo, tungstenBlue, vMass);
  vec3 col = mix(armCol, coreCol, coreFactor);
  col = mix(col, boneWhite, haloFactor * (0.55 + uTreble * 0.35));

  // Shock-shell highlight
  col = mix(col, signalAmber, clamp(vShockHit * 0.95, 0.0, 1.0));

  // Smooth fade-in and fade-out over particle lifecycle
  float lifeFade = smoothstep(0.0, 0.08, vLife) * (1.0 - smoothstep(0.86, 1.0, vLife));
  float alpha = intensity * lifeFade * (0.34 + vMass * 0.42 + uRms * 0.16) * vTwinkle;

  gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.92));
}
