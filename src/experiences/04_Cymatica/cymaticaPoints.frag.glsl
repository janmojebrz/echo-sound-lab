varying float vHop;
varying float vSeed;
varying float vTransient;

void main() {
  vec2 centered = gl_PointCoord - vec2(0.5);
  float dist = dot(centered, centered);
  if (dist > 0.25) discard;

  // Soft circular silica grain falloff
  float alpha = smoothstep(0.25, 0.04, dist);

  // Studio key-light specular glint on silica grains
  vec3 bone = vec3(0.918, 0.918, 0.902);       // #EAEAE6
  vec3 tungsten = vec3(0.541, 0.541, 0.510);   // #8A8A82
  vec3 amber = vec3(0.898, 0.663, 0.235);      // #E5A93C

  float glint = smoothstep(0.65, 1.0, vSeed);
  vec3 baseCol = mix(tungsten, bone, 0.55 + glint * 0.45);

  // Agitated / transient-excited grains catch restrained signal-amber glints
  float excite = clamp(vHop * 12.0 + vTransient * 0.65, 0.0, 1.0);
  vec3 finalCol = mix(baseCol, amber, excite * 0.72);

  gl_FragColor = vec4(finalCol, alpha * (0.72 + glint * 0.26));
}
