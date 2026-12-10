import * as THREE from 'three';

// ==========================================================
// 하늘 그라데이션: 지평선은 배경색 그대로, 위로 올라갈수록 light sky blue가 살짝 섞임
// 장면을 감싸는 큰 구의 안쪽 면에 그림 (카메라를 돌려도 같은 하늘)
// ==========================================================

/**
 * @param {THREE.Scene} scene
 * @param {object} [opts]
 * @param {number} [opts.base=0xf4f1ec]    지평선 색 (기존 배경색)
 * @param {number} [opts.sky=0x87cefa]     하늘 색 (light sky blue)
 * @param {number} [opts.strength=0.45]    맨 위에서 하늘색이 섞이는 정도 (0~1)
 * @param {number} [opts.start=0.01]       하늘색이 시작되는 높이 (0 = 지평선, 1 = 머리 위)
 * @param {number} [opts.end=0.35]         하늘색이 최대가 되는 높이
 * @param {number} [opts.radius=40]        구 반지름 (카메라 far 50보다 작게)
 */
export function createSky(scene, { base = 0xf4f1ec, sky = 0x87cefa, strength = 0.45, start = 0.02, end = 0.45, radius = 40 } = {}) {
  const mesh = new THREE.Mesh(
    new THREE.SphereGeometry(radius, 32, 16),
    new THREE.ShaderMaterial({
      uniforms: {
        uBase: { value: new THREE.Color(base) },
        uSky: { value: new THREE.Color(sky) },
        uStrength: { value: strength },
        uStart: { value: start },
        uEnd: { value: end },
      },
      vertexShader: /* glsl */`
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: /* glsl */`
        uniform vec3 uBase, uSky;
        uniform float uStrength, uStart, uEnd;
        varying vec3 vDir;
        void main() {
          float t = smoothstep(uStart, uEnd, vDir.y) * uStrength;
          gl_FragColor = vec4(mix(uBase, uSky, t), 1.0);
          #include <colorspace_fragment>
        }`,
      side: THREE.BackSide,
      depthWrite: false,
      toneMapped: false,
    })
  );
  mesh.name = 'sky';
  mesh.renderOrder = -2;           // 도시 배경·구름보다 먼저
  scene.add(mesh);
  return mesh;
}
