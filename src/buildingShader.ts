import * as THREE from 'three';

export type BuildingShaderMode = 'STANDARD' | 'WHITE_MASSING';

/**
 * Runtime procedural architectural white-massing GLSL ShaderMaterial.
 * Computes crisp flat-shaded face normals in screen space via dFdx/dFdy
 * (roof highlight + directional wall shading + subtle edge emphasis + u_alpha transparency)
 * without server-side tileset rebaking.
 *
 * Each call instantiates isolated uniforms to prevent cross-tab/cross-tileset alpha pollution.
 */
export function createWhiteMassingShaderMaterial(alpha = 0.86): THREE.ShaderMaterial {
  const clampedAlpha = Math.max(0.25, Math.min(1.0, alpha));
  return new THREE.ShaderMaterial({
    transparent: clampedAlpha < 0.99,
    depthWrite: clampedAlpha >= 0.85,
    uniforms: {
      u_alpha: { value: clampedAlpha },
      u_sunDir: { value: new THREE.Vector3(0.48, 0.78, 0.39).normalize() },
      u_roofTint: { value: new THREE.Color('#f8fafc') },
      u_wallTint: { value: new THREE.Color('#cbd5e1') },
      u_edgeTint: { value: new THREE.Color('#38bdf8') },
    },
    vertexShader: /* glsl */ `
      varying vec3 vViewPos;
      varying vec3 vWorldPos;
      varying vec3 vInstColor;

      void main() {
        vec4 localPos = vec4(position, 1.0);
        #ifdef USE_INSTANCING
          localPos = instanceMatrix * localPos;
        #endif
        #ifdef USE_INSTANCING_COLOR
          vInstColor = instanceColor;
        #else
          vInstColor = vec3(0.85, 0.92, 0.98);
        #endif
        vec4 worldPos = modelMatrix * localPos;
        vWorldPos = worldPos.xyz;
        vec4 mvPos = viewMatrix * worldPos;
        vViewPos = -mvPos.xyz;
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float u_alpha;
      uniform vec3 u_sunDir;
      uniform vec3 u_roofTint;
      uniform vec3 u_wallTint;
      uniform vec3 u_edgeTint;

      varying vec3 vViewPos;
      varying vec3 vWorldPos;
      varying vec3 vInstColor;

      void main() {
        // Screen-space partial derivatives produce exact flat face normals in world/view space
        vec3 dx = dFdx(vWorldPos);
        vec3 dy = dFdy(vWorldPos);
        vec3 faceNormal = normalize(cross(dx, dy));

        float roofFactor = clamp(abs(faceNormal.y), 0.0, 1.0);
        float sunDot = clamp(dot(faceNormal, u_sunDir) * 0.55 + 0.45, 0.18, 1.0);
        vec3 baseMass = mix(u_wallTint, u_roofTint, roofFactor * 0.85) * sunDot;

        // Subtle alarm/status accent blended into architectural white massing
        float statusSignal = clamp(vInstColor.r - vInstColor.b, 0.0, 1.0);
        vec3 tinted = mix(baseMass, mix(baseMass, vInstColor, 0.65), statusSignal);

        // Edge highlight using grazing view angle
        vec3 viewDir = normalize(vViewPos);
        float edge = pow(1.0 - clamp(abs(dot(normalize(cross(dFdx(vViewPos), dFdy(vViewPos))), viewDir)), 0.0, 1.0), 2.4);
        vec3 finalRgb = mix(tinted, u_edgeTint, edge * 0.28);

        gl_FragColor = vec4(finalRgb, u_alpha);
      }
    `,
  });
}
