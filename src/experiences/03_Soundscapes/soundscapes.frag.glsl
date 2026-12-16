uniform float uTransient;
uniform float uFogDensity;

varying float vElevation;
varying float vNormHeight;
varying vec3 vNormal;
varying vec3 vViewDir;
varying float vViewDist;
varying float vFrontEdge;

void main() {
  vec3 N = normalize(vNormal);
  vec3 V = normalize(vViewDir);

  // Studio directional lighting
  vec3 keyDir = normalize(vec3(0.45, 0.82, 0.35));
  vec3 fillDir = normalize(vec3(-0.6, 0.35, -0.45));
  float keyDiff = max(dot(N, keyDir), 0.0);
  float fillDiff = max(dot(N, fillDir), 0.0);

  vec3 H = normalize(keyDir + V);
  float spec = pow(max(dot(N, H), 0.0), 48.0);

  // Restrained Hypsometric Palette
  vec3 obsidian    = vec3(0.0235, 0.0235, 0.0314); // #060608
  vec3 slateLow    = vec3(0.165, 0.224, 0.282);    // #2A3948
  vec3 tungstenMid = vec3(0.431, 0.498, 0.553);    // #6E7F8D
  vec3 boneHigh    = vec3(0.918, 0.918, 0.902);    // #EAEAE6
  vec3 signalAmber = vec3(0.898, 0.663, 0.235);    // #E5A93C

  float h = clamp(vNormHeight, 0.0, 1.0);
  vec3 terrainCol = mix(obsidian, slateLow, smoothstep(0.02, 0.28, h));
  terrainCol = mix(terrainCol, tungstenMid, smoothstep(0.28, 0.62, h));
  terrainCol = mix(terrainCol, boneHigh, smoothstep(0.62, 0.95, h));

  // Lit surface
  vec3 litCol = terrainCol * (0.38 + keyDiff * 0.72 + fillDiff * 0.24) + boneHigh * spec * 0.14;

  // Screen-space anti-aliased LIDAR contour lines (fwidth)
  float contourCoord = vElevation * 14.0;
  float contourDist = abs(fract(contourCoord - 0.5) - 0.5) / max(fwidth(contourCoord), 0.0001);
  float contourMask = 1.0 - smoothstep(0.0, 1.35, contourDist);

  // Contour color shifts from subtle bone on slopes to signal-amber on high peaks/transients
  vec3 contourCol = mix(boneHigh, signalAmber, smoothstep(0.55, 0.9, h) * 0.75 + uTransient * 0.45);
  float contourAlpha = (0.12 + smoothstep(0.05, 0.85, h) * 0.42) * contourMask;
  litCol = mix(litCol, contourCol, clamp(contourAlpha, 0.0, 0.88));

  // Subtle signal-amber crest flash on active incoming wavefront during transients
  litCol += signalAmber * vFrontEdge * h * uTransient * 0.35;

  // Exponential distance fog matching #060608
  float fogFactor = 1.0 - exp(-pow(vViewDist * uFogDensity, 2.0));
  vec3 finalCol = mix(litCol, obsidian, clamp(fogFactor, 0.0, 1.0));

  gl_FragColor = vec4(finalCol, 1.0);
}
