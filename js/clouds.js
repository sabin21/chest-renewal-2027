import * as THREE from 'three';

// ==========================================================
// 하늘 구름 (textures/cloud_1.png, cloud_2.png)
// 도시 배경 원통 바로 안쪽, 건물 위 하늘에 구름을 랜덤 위치로 배치 (새로고침할 때마다 위치가 바뀜)
// 두 이미지를 번갈아 복사해서 사용
// ==========================================================

const CLOUDS = [
  { url: './textures/cloud_1.png', w: 70, h: 44 },
  { url: './textures/cloud_2.png', w: 74, h: 54 },
];
// 도시 배경 이미지와 같은 비율로 보이도록: 도시 이미지 172px 높이 = 원통 높이
const CITY_PX = (Math.PI * 2 * 11.8) / 6 / (1320 / 172) / 172;   // 1px 당 크기

// PNG의 완전 투명 픽셀은 색이 검정(0,0,0)으로 저장돼 있어서, 확대할 때 가장자리에 검은 윤곽선이 섞임.
// 픽셀을 읽어서 알파는 그대로 두고 색만 흰색으로 바꾼 데이터 텍스처를 사용 (원본 PNG는 수정하지 않음)
// (캔버스에 다시 그리면 투명 픽셀 색이 또 검정으로 돌아가므로 DataTexture로 직접 올림)
// 텍스처가 준비되면 재질에 넣고 보이게 함 (준비 전에는 흰 사각형이 보이지 않도록 숨김)
// main.js의 상자 마크(textures/mark.png)에도 같이 사용
export function loadCleanTexture(url, mat) {
  mat.visible = false;
  new THREE.ImageLoader().load(url, (img) => {
    const w = img.width, h = img.height;
    const ctx = Object.assign(document.createElement('canvas'), { width: w, height: h }).getContext('2d');
    ctx.drawImage(img, 0, 0);
    const src = ctx.getImageData(0, 0, w, h).data;
    const out = new Uint8Array(w * h * 4);
    for (let y = 0; y < h; y++) {                       // 위아래 뒤집기 (텍스처 좌표는 아래가 0)
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4, o = ((h - 1 - y) * w + x) * 4;
        out[o] = out[o + 1] = out[o + 2] = 255;         // 색은 모두 흰색
        out[o + 3] = src[i + 3];                        // 알파는 원본 그대로
      }
    }
    const tex = new THREE.DataTexture(out, w, h);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.generateMipmaps = true;
    tex.needsUpdate = true;
    mat.map = tex;
    mat.visible = true;
    mat.needsUpdate = true;
  });
}

/**
 * @param {THREE.Scene} scene
 * @param {object} [opts]
 * @param {number} [opts.count=20]           구름 개수
 * @param {number} [opts.radius=11.5]        배치 반지름 (도시 배경 11.8보다 살짝 안쪽)
 * @param {number[]} [opts.yRange=[1.9,4.3]] 구름 높이 범위 (건물 꼭대기 약 1.6 위)
 * @param {number} [opts.scale=2]            크기 배율 (1 = 도시 배경과 같은 픽셀 비율)
 * @param {number[]} [opts.sizeRange=[0.5,1]] 구름마다 크기 랜덤 배율 범위 (scale 기준, 0.5 = 50% 작게 ~ 1 = 그대로)
 * @param {number} [opts.opacity=0.8]       구름 불투명도 (1 = 그대로, 0 = 안 보임)
 * @param {number} [opts.jitter=0.4]        칸 안에서 위치를 흔드는 정도 (0 = 균등 간격, 0.5 = 최대로 불규칙)
 * @param {number} [opts.speed=0.012]       회전 속도(rad/초). 양수 = 위에서 볼 때 반시계방향 (0.012 ≈ 한 바퀴 약 9분)
 * @returns {{ group: THREE.Group, clouds: THREE.Mesh[], update: (dt: number) => void }}
 */
export function createClouds(scene, { count = 20, radius = 11.5, yRange = [1.9, 4.3], scale = 2, sizeRange = [0.5, 1], opacity = 0.8, jitter = 0.4, speed = 0.012 } = {}) {
  const rand = (a, b) => a + Math.random() * (b - a);

  // 이미지별 텍스처·재질·지오메트리는 한 번만 만들고 복사본끼리 공유
  const kinds = CLOUDS.map((c) => {
    const mat = new THREE.MeshBasicMaterial({ transparent: true, opacity, depthWrite: false, toneMapped: false });
    loadCleanTexture(c.url, mat);
    return { geo: new THREE.PlaneGeometry(c.w * CITY_PX * scale, c.h * CITY_PX * scale), mat };
  });

  // 배치: 한 바퀴를 count칸으로 나누고, 각 칸 안에서 jitter만큼 랜덤으로 흔듦
  // → 완전 랜덤처럼 한쪽에 몰리거나 오래 비는 구간은 없고, 칸 배치처럼 규칙적으로 보이지도 않음
  //   (jitter 0 = 똑같은 간격, 0.5 = 칸 끝까지 흔듦. 클수록 불규칙)
  const group = new THREE.Group();          // 구름 전체를 묶어서 한꺼번에 회전
  group.name = 'clouds';
  scene.add(group);
  const clouds = [];
  const placed = [];                        // [각도, 높이]
  const slot = (Math.PI * 2) / count;
  const offset = Math.random() * slot;
  for (let i = 0; i < count; i++) {
    const a = offset + (i + 0.5 + rand(-jitter, jitter)) * slot;
    // 바로 옆 구름과 높이가 비슷하면 겹쳐 보이므로 몇 번 다시 뽑아봄
    let y = rand(yRange[0], yRange[1]);
    for (let t = 0; t < 10 && placed.length && Math.abs(y - placed[placed.length - 1][1]) < 0.5; t++) y = rand(yRange[0], yRange[1]);
    placed.push([a, y]);
    const k = kinds[Math.random() < 0.5 ? 0 : 1];
    const mesh = new THREE.Mesh(k.geo, k.mat);
    const r = radius - rand(0, 1.2);                                 // 거리도 조금씩 다르게 (앞뒤 깊이감)
    mesh.position.set(Math.sin(a) * r, y, Math.cos(a) * r);
    mesh.lookAt(0, y, 0);                                           // 장면 중심을 바라봄
    const sz = rand(sizeRange[0], sizeRange[1]);                    // 현재 크기 기준 랜덤 배율
    mesh.scale.set(Math.random() < 0.5 ? -sz : sz, sz, 1);          // 절반은 좌우 뒤집기
    mesh.name = `cloud-${i + 1}`;
    mesh.renderOrder = -1;
    group.add(mesh);
    clouds.push(mesh);
  }

  // 매 프레임 호출: 장면 중심의 세로축(Y)을 기준으로 천천히 회전
  const update = (dt) => { group.rotation.y += speed * dt; };
  return { group, clouds, update };
}
