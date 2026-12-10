import * as THREE from 'three';

// ==========================================================
// 도시 배경 (textures/city_back_1.png)
// 가로로 긴 투명 PNG를 원통 안쪽에 둘러 붙여서, 카메라를 돌려도 어느 방향이든 도시가 보이게 함
// ==========================================================

const TEXTURE_URL = './textures/city_back_1.png';
const IMG_ASPECT = 1320 / 172;    // 원본 이미지 비율 (가로/세로)

/**
 * @param {THREE.Scene} scene
 * @param {object} [opts]
 * @param {number} [opts.radius=11.8]  원통 반지름 (바닥 원 반지름 12보다 살짝 안쪽)
 * @param {number} [opts.repeat=6]     한 바퀴에 이미지를 몇 번 반복할지 (작을수록 건물이 커짐)
 * @param {number} [opts.y=0]          원통 아래쪽 높이 (바닥 = 0)
 */
export function createCityBackdrop(scene, { radius = 11.8, repeat = 6, y = 0 } = {}) {
  // 이미지 비율을 유지하도록 높이 계산
  const circumference = Math.PI * 2 * radius;
  const height = circumference / repeat / IMG_ASPECT;

  const tex = new THREE.TextureLoader().load(TEXTURE_URL);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.repeat.set(-repeat, 1);       // 원통 안쪽에서 보면 좌우가 뒤집혀 보여서 음수로 되돌림
  tex.anisotropy = 8;

  const mesh = new THREE.Mesh(
    new THREE.CylinderGeometry(radius, radius, height, 128, 1, true),
    new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      side: THREE.BackSide,         // 안쪽 면만 그림
      depthWrite: false,
      toneMapped: false,            // 일러스트 원래 색 그대로
    })
  );
  mesh.name = 'city-backdrop';
  mesh.position.y = y + height / 2;
  mesh.renderOrder = -1;            // 다른 물체보다 먼저 (맨 뒤 배경)
  scene.add(mesh);
  return mesh;
}
