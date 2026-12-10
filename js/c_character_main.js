import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { FaceExpression } from './faceExpression.js';
import { createSky } from './sky.js';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger.js';
import Lenis from 'lenis';

// ---------- [c_character] 스크롤: Lenis(부드러운 스크롤) + GSAP ScrollTrigger ----------
// 라이브러리는 로컬 js/lib/gsap (gsap 3.15.1), js/lib/lenis (lenis 1.3.30) 사용
gsap.registerPlugin(ScrollTrigger);
const lenis = new Lenis({ autoRaf: false });   // 프레임은 아래 gsap.ticker가 돌림
lenis.on('scroll', ScrollTrigger.update);        // Lenis 스크롤 위치를 ScrollTrigger에 알림
gsap.ticker.add((time) => lenis.raf(time * 1000));
gsap.ticker.lagSmoothing(0);
// 사용 예:
// gsap.to('.box', { y: 200, scrollTrigger: { trigger: '.box', start: 'top center', end: 'bottom top', scrub: true } });

// ---------- 기본 씬 ----------
const container = document.getElementById('app');
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });   // [c_character] 투명 배경
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.NeutralToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
container.appendChild(renderer.domElement);

const scene = new THREE.Scene();
// scene.background = new THREE.Color(0xf4f1ec);   // [c_character] 배경 투명 (뒤의 HTML/CSS 배경이 보임)
renderer.setClearColor(0x000000, 0);

const camera = new THREE.PerspectiveCamera(35, innerWidth / innerHeight, 0.05, 50);
// 캐릭터 눈높이(약 0.85)에서 정면에 가깝게 바라봄
const EYE_Y = 0.85;
const CAM_HOME = new THREE.Vector3(2.0, EYE_Y, 6.2);      // 처음 카메라 위치 ('처음으로' 메뉴가 여기로 되돌림)
const TARGET_HOME = new THREE.Vector3(0, EYE_Y, 0);
camera.position.copy(CAM_HOME);
const camTarget = TARGET_HOME.clone();
camera.lookAt(camTarget);

scene.add(new THREE.HemisphereLight(0xffffff, 0xd8cfc2, 1.6));
const sun = new THREE.DirectionalLight(0xffffff, 2.2);
sun.position.set(2, 4, 3);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
// 그림자 카메라 범위: 상자들이 모두 들어오도록 넉넉하게 (좁으면 그림자가 잘리거나 떨어져 보임)
sun.shadow.camera.left = sun.shadow.camera.bottom = -4;
sun.shadow.camera.right = sun.shadow.camera.top = 4;
sun.shadow.camera.near = 0.5;
sun.shadow.camera.far = 15;
sun.shadow.camera.updateProjectionMatrix();
sun.shadow.radius = 4;
sun.shadow.bias = -0.0003;
sun.shadow.normalBias = 0.01;
sun.shadow.intensity = 0.55;              // 그림자 농도 (1 = 원래 진하기, 0 = 그림자 없음)
scene.add(sun);

// 보조광: 주 조명(sun)의 반대편 뒤쪽에서 약하게 비춰 캐릭터 그늘진 쪽을 살림 (그림자 없음)
const fill = new THREE.DirectionalLight(0xdfe8ff, 0.7);
fill.position.set(-2, 2.5, -3);
scene.add(fill);

// 화면 좌·우 보조 조명 (그림자 없음): 카메라에 붙여서 카메라가 돌아도 항상 화면 왼쪽·오른쪽에서 캐릭터를 비춤
const SIDE_LIGHT = 1.0;                                    // 밝기
const sideTarget = new THREE.Object3D();
sideTarget.position.set(0, 0, -6);                         // 카메라 앞쪽(캐릭터 근처)을 향함
camera.add(sideTarget);
for (const x of [-5, 5]) {
  const l = new THREE.DirectionalLight(0xffffff, SIDE_LIGHT);
  l.position.set(x, 1, -3);                                // 카메라 기준 왼쪽/오른쪽, 살짝 위, 캐릭터 옆
  l.target = sideTarget;
  l.castShadow = false;
  camera.add(l);
}
scene.add(camera);                                         // 카메라에 붙인 조명이 적용되도록 카메라를 장면에 추가

const ground = new THREE.Mesh(
  new THREE.CircleGeometry(12, 96),
  new THREE.MeshStandardMaterial({ color: 0xe9e3da, roughness: 1 })
);
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
// scene.add(ground);   // [c_character] 바닥면 삭제

// createSky(scene, { base: 0xf4f1ec, sky: 0x87cefa, strength: 1.45 });

// ---------- [c_character] 캐릭터 뒤 그림 띠: img/char_pict_1~12.png가 세로 2열로 반복하며 흘러감 ----------
// 카메라 정면에 세운 벽(캐릭터 뒤쪽 PICT_DIST)에 붙어 있음. 왼쪽 열은 위로, 오른쪽 열은 아래로 이동
const PICT_COUNT = 12;                 // char_pict_{n}.png 개수
const PICT_SIZE = 1.0;                 // 그림 한 장 크기 (월드 단위, 정사각형)
const PICT_GAP = 0.08;                 // 그림 사이 간격 (위아래)
const PICT_COL_GAP = 0.08;             // 좌우 열 사이 간격
const PICT_DIST = 3;                   // 캐릭터 뒤로 떨어진 거리
const PICT_Y = EYE_Y;                  // 벽 가운데 높이
const PICT_SPEED = 0.25;               // 흐르는 속도 (월드 단위/초)
const pictLoader = new THREE.TextureLoader();
const pictTextures = Array.from({ length: PICT_COUNT }, (_, k) => {
  const tex = pictLoader.load(`./img/char_pict_${k + 1}.png`);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
  return tex;
});

// [c_character] 변형 효과 (a_home 카드 셰이더 참고, 세로 방향으로 적용)
//  - 휨: 화면 가운데(벽 높이 0)에서 위아래로 멀어질수록 뒤로 휘어짐 (가로로 누운 원통 모양)
//  - 물결: 시간에 따라 위아래로 흐르는 물결처럼 앞뒤로 출렁임
//  - 모서리 둥글게, 화면 위아래 끝으로 갈수록 투명하게
const PICT_CURVE = 0.13;               // 뒤로 휘는 정도 (a_home CURVE와 같은 방식)
const PICT_CURVE_X = 0.05;             // 옆으로 휘는 정도 (위아래 끝이 왼쪽으로 휘어 활 모양, 화면에서 잘 보이는 휨)
const PICT_WAVE = 0.12;                // 물결 크기 (앞뒤·좌우로 움직이는 거리)
const PICT_WAVE_SPEED = 1.2;           // 물결 속도
const PICT_RADIUS = 0.06;              // 모서리 둥글기
const PICT_FADE = [1.3, 2.4, 0.7];     // 투명해지기 시작하는 높이, 끝나는 높이, 최대 투명 정도
const pictUniforms = { uCurve: { value: PICT_CURVE }, uCurveX: { value: PICT_CURVE_X }, uWave: { value: PICT_WAVE }, uTime: { value: 0 } };
const pictVertex = /* glsl */ `
  uniform float uCurve;
  uniform float uCurveX;
  uniform float uWave;
  uniform float uTime;
  uniform float uOffsetY;         // 이 그림의 벽 기준 높이 (매 프레임 갱신)
  varying vec2 vUv;
  varying float vY;
  void main() {
    vUv = uv;
    vec3 p = position;
    float y = p.y + uOffsetY;     // 벽 기준 높이 (0 = 화면 가운데)
    // [휨 효과 일단 주석 처리]
    // p.z -= y * y * uCurve;                              // 위아래로 멀수록 뒤로 휨
    // p.x -= y * y * uCurveX;                             // 위아래로 멀수록 왼쪽으로 휨 (활 모양)
    float w = sin(y * 0.9 - uTime) * uWave;             // 물결
    p.z += w;
    p.x += w * 0.6;
    vY = y;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  }
`;
const pictFragment = /* glsl */ `
  uniform sampler2D uMap;
  uniform vec2 uSize;
  uniform float uRadius;
  uniform vec3 uFade;
  varying vec2 vUv;
  varying float vY;
  float roundedBox(vec2 p, vec2 b, float r) {
    vec2 q = abs(p) - b + r;
    return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
  }
  void main() {
    vec2 p = (vUv - 0.5) * uSize;
    float alpha = 1.0 - smoothstep(-0.004, 0.004, roundedBox(p, uSize * 0.5, uRadius));
    vec4 tex = texture2D(uMap, vUv);
    alpha *= tex.a;
    // [위아래 끝 흐려짐 삭제] alpha *= 1.0 - smoothstep(uFade.x, uFade.y, abs(vY)) * uFade.z;
    if (alpha <= 0.001) discard;
    gl_FragColor = vec4(tex.rgb, alpha);
    #include <colorspace_fragment>
  }
`;
function makePictMaterial(tex) {
  return new THREE.ShaderMaterial({
    uniforms: {
      ...pictUniforms,                                 // 휨·물결·시간은 모든 그림이 공유
      uOffsetY: { value: 0 },
      uMap: { value: tex },
      uSize: { value: new THREE.Vector2(PICT_SIZE, PICT_SIZE) },
      uRadius: { value: PICT_RADIUS },
      uFade: { value: new THREE.Vector3(...PICT_FADE) },
    },
    vertexShader: pictVertex,
    fragmentShader: pictFragment,
    transparent: true,
    depthWrite: false,
  });
}
const pictGeo = new THREE.PlaneGeometry(PICT_SIZE, PICT_SIZE, 16, 16);   // 휘어지도록 잘게 나눔
const pictWall = new THREE.Group();
pictWall.position.copy(TARGET_HOME).add(TARGET_HOME.clone().sub(CAM_HOME).setY(0).normalize().multiplyScalar(PICT_DIST));
pictWall.position.y = PICT_Y;
pictWall.lookAt(CAM_HOME.x, PICT_Y, CAM_HOME.z);    // 벽 앞면이 카메라를 향하도록
scene.add(pictWall);
const pictWallBase = pictWall.position.clone();   // [c_character] section-2 이동의 기준 위치
const PICT_STEP = PICT_SIZE + PICT_GAP;
const PICT_LOOP = PICT_COUNT * PICT_STEP;           // 한 열 전체 길이 (이 길이마다 반복)
const pictRows = [   // 세로 열 2개
  { x: -(PICT_SIZE + PICT_COL_GAP) / 2, dir: -1, start: 0, items: [] },         // 왼쪽 열: 위로
  { x: (PICT_SIZE + PICT_COL_GAP) / 2, dir: 1, start: 6, items: [] },          // 오른쪽 열: 아래로 (다른 그림부터 시작)
];
for (const row of pictRows) {
  for (let k = 0; k < PICT_COUNT; k++) {
    const m = new THREE.Mesh(pictGeo, makePictMaterial(pictTextures[(row.start + k) % PICT_COUNT]));
    m.frustumCulled = false;                          // 휨 때문에 실제 위치가 바뀌므로 화면 밖 판정 생략
    m.renderOrder = -1;                               // 캐릭터보다 먼저(뒤에) 그림
    pictWall.add(m);
    row.items.push(m);
  }
  row.offset = row.dir > 0 ? PICT_STEP / 2 : 0;       // 두 열이 엇갈려 보이도록
}
function updatePicts(dt) {
  pictUniforms.uTime.value += dt * PICT_WAVE_SPEED;
  for (const row of pictRows) {
    row.offset += row.dir * PICT_SPEED * dt;
    row.items.forEach((m, k) => {
      const y = ((((k * PICT_STEP + row.offset) % PICT_LOOP) + PICT_LOOP) % PICT_LOOP) - PICT_LOOP / 2;
      m.position.set(row.x, -y, 0);                   // 위에서 아래로 1, 2, 3… 순서
      m.material.uniforms.uOffsetY.value = -y;
    });
  }
}

// ---------- [c_character] 캐릭터 크기·위치 ----------
const CHAR_SCALE = 0.6;            // 캐릭터 크기 배율 (0.5 = 절반, 0.6 = 절반에서 20% 키움)
const CHAR_MOVE_Y = -0.1;          // 캐릭터를 아래로 옮기는 정도 (화면 높이 대비, -0.1 = 10% 아래)
const CHAR_MOVE_X = 0.5;           // 캐릭터를 오른쪽으로 옮기는 정도 (화면 너비 대비, 0.5 = 50%)
const charRoot = new THREE.Group();
charRoot.scale.setScalar(CHAR_SCALE);
const CHAR_TURN = THREE.MathUtils.degToRad(-30);   // 캐릭터를 Y축으로 돌리는 각도 (음수 = 화면에서 볼 때 왼쪽으로)
charRoot.rotation.y = CHAR_TURN;
scene.add(charRoot);

// [c_character] 캐릭터 발밑에 고정된 원형 그림자 (방사형 그라데이션 텍스처, 조명과 무관)
const SHADOW_SIZE = 0.75;          // 그림자 지름 (캐릭터 크기 기준 월드 단위)
const SHADOW_OPACITY = 0.35;       // 그림자 진하기 (0 ~ 1)
const shadowCanvas = document.createElement('canvas');
shadowCanvas.width = shadowCanvas.height = 128;
{
  const g = shadowCanvas.getContext('2d');
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, 'rgba(0,0,0,1)');
  grad.addColorStop(0.5, 'rgba(0,0,0,0.6)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
}
const blobShadow = new THREE.Mesh(
  new THREE.PlaneGeometry(SHADOW_SIZE, SHADOW_SIZE),
  new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(shadowCanvas), transparent: true, opacity: SHADOW_OPACITY, depthWrite: false, toneMapped: false })
);
const SHADOW_TILT = 0.3;           // 카메라가 거의 수평이라 바닥에 완전히 눕히면 선처럼 보여서, 카메라 쪽으로 살짝 세움(rad)
blobShadow.rotation.order = 'YXZ';
blobShadow.rotation.set(-Math.PI / 2 + SHADOW_TILT, Math.atan2(CAM_HOME.x, CAM_HOME.z) - CHAR_TURN, 0);   // 캐릭터 회전과 무관하게 카메라 쪽   // 바닥에 눕히고 카메라 방향으로 살짝 세움
blobShadow.renderOrder = -0.5;           // 뒤 그림 띠 다음, 캐릭터보다 먼저 그림
blobShadow.position.y = 0.002;           // 발바닥 높이 (살짝 위)
charRoot.add(blobShadow);                // charRoot에 붙어서 캐릭터 위치·크기를 따라가지만 몸 동작과는 무관하게 고정
const _camRight = new THREE.Vector3();
// 매 프레임: 화면 너비의 CHAR_MOVE_X만큼 오른쪽, 몸 가운데 높이는 그대로 유지 (발 기준으로 줄어들면 아래로 처지므로 올려줌)
function updateCharRoot() {
  const dist = camera.position.distanceTo(camTarget);
  const viewH = 2 * dist * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) / CHAR_ZOOM;
  const viewW = viewH * camera.aspect;
  _camRight.subVectors(camTarget, camera.position).cross(camera.up).setY(0).normalize();
  const p = sec2.p;                                   // section-2 진행도 (0 → 1)
  charRoot.position.copy(_camRight).multiplyScalar(viewW * THREE.MathUtils.lerp(CHAR_MOVE_X, S2_CHAR_MOVE_X, p));
  const sc = THREE.MathUtils.lerp(CHAR_SCALE, CHAR_SCALE * S2_CHAR_SCALE, p);   // section-2에서 캐릭터 크기
  charRoot.scale.setScalar(sc);
  charRoot.position.y = (charRoot.userData.height || 0) * (1 - sc) / 2 + viewH * CHAR_MOVE_Y;

  // 그림 띠: 벽은 캐릭터보다 멀리 있으므로 그 거리 기준으로 화면 너비를 다시 계산
  const wallW = viewW * camera.position.distanceTo(pictWallBase) / dist;
  pictWall.position.copy(pictWallBase).addScaledVector(_camRight, wallW * THREE.MathUtils.lerp(PICT_MOVE_X, S2_PICT_MOVE_X, p));
  pictWall.scale.setScalar(THREE.MathUtils.lerp(1, S2_PICT_SCALE, p));

  // 캐릭터는 이동하는 동안 Y축으로 한 바퀴 돎 (그림자는 계속 카메라 쪽을 향하게 반대로 돌려 줌)
  charRoot.rotation.y = THREE.MathUtils.lerp(CHAR_TURN, S2_CHAR_TURN, p) + S2_SPIN * p;
  blobShadow.rotation.y = Math.atan2(CAM_HOME.x, CAM_HOME.z) - charRoot.rotation.y;
}

// ---------- [c_character] section-2 진입 연출 ----------
// section-2에 들어오면 그림 띠는 작아지면서 화면 오른쪽으로, 캐릭터는 왼쪽으로 이동. 위로 다시 올라가면 되돌아감
const S2_CHAR_MOVE_X = -0.2;       // section-2에서 캐릭터 위치 (CHAR_MOVE_X와 같은 기준, 화면 너비 대비. 음수 = 가운데보다 왼쪽)
const PICT_MOVE_X = -0.08;         // 첫 화면에서 그림 띠 위치 (화면 너비 대비, 음수 = 왼쪽)
const S2_PICT_MOVE_X = 0.55;       // section-2에서 그림 띠 위치 (원래 자리 기준, 화면 너비 대비)
const S2_PICT_SCALE = 0.6;         // 그림 띠 크기 배율
const S2_CHAR_SCALE = 2;           // section-2에서 캐릭터 크기 배율 (처음 크기 대비, 2 = 2배)
const S2_CHAR_TURN = THREE.MathUtils.degToRad(30);   // section-2 도착 후 캐릭터 방향 (양수 = 화면에서 볼 때 오른쪽)
const S2_SPIN = Math.PI * 2;       // 이동하면서 도는 각도 (한 바퀴, 음수면 반대 방향)
const S2_DURATION = 1.2;           // 이동 시간(초)
const sec2 = { p: 0 };
gsap.to(sec2, {
  p: 1,
  duration: S2_DURATION,
  ease: 'power2.inOut',
  scrollTrigger: {
    trigger: '.section-2',
    start: 'top 60%',                                // section-2 위쪽이 화면 60% 높이에 닿으면 시작
    toggleActions: 'play none none reverse',         // 들어오면 재생, 위로 되돌아가면 되감기
  },
});

// ---------- 상태 ----------
const norm = (s) => s.replace(/[^a-z0-9]/gi, '').toLowerCase();
let model, face;
const bones = {};       // 정규화된 이름 → Bone
const rest = {};        // 정규화된 이름 → 기본 쿼터니언
let anim = 'idle';
let animTime = 0;

// ---------- 로드 ----------
new GLTFLoader().load('./assets/character.glb', (gltf) => {
  model = gltf.scene;
  model.traverse((o) => {
    if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false; }
    if (o.isBone) { bones[norm(o.name)] = o; rest[norm(o.name)] = o.quaternion.clone(); }
  });
  // [c_character] 캐릭터를 charRoot에 넣어 크기·위치를 조절 (뒤 그림 띠는 그대로)
  model.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(model);
  charRoot.userData.height = box.max.y - box.min.y;
  charRoot.add(model);
  model.updateMatrixWorld(true);

  face = new FaceExpression(model);
  setupArmAim();


  document.getElementById('loading').remove();
  lastInput = performance.now();   // 메뉴 가리키기 대기 시간은 모델이 뜬 시점부터 계산
}, undefined, (err) => {
  document.getElementById('loading').textContent = '모델을 불러오지 못했어요. 로컬 서버로 열었는지 확인해 주세요.';
  console.error(err);
});

// ---------- 절차적 동작 ----------
const _q = new THREE.Quaternion();
const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);

// 본 로컬 축 기준 회전 (Blender 포즈 회전과 같은 의미)
function pose(name, x = 0, y = 0, z = 0) {
  const k = norm(name), b = bones[k];
  if (!b) return;
  b.quaternion.copy(rest[k]);
  if (x) b.quaternion.multiply(_q.setFromAxisAngle(X, x));
  if (y) b.quaternion.multiply(_q.setFromAxisAngle(Y, y));
  if (z) b.quaternion.multiply(_q.setFromAxisAngle(Z, z));
}

// 본 로컬 포즈 쿼터니언을 직접 지정 (Blender에서 계산한 값)
function poseQuat(name, x, y, z, w) {
  const k = norm(name), b = bones[k];
  if (!b) return;
  b.quaternion.copy(rest[k]).multiply(_q.set(x, y, z, w));
}
// 본 로컬 축을 기준으로 회전
const _axis = new THREE.Vector3();
function poseAxis(name, ax, ay, az, angle) {
  const k = norm(name), b = bones[k];
  if (!b) return;
  b.quaternion.copy(rest[k]).multiply(_q.setFromAxisAngle(_axis.set(ax, ay, az).normalize(), angle));
}

// ---------- 팔 조준 (방향을 지정하면 엄지가 위로 오도록 비틀어서 회전) ----------
// 기본 자세(T포즈)의 오른팔 정보를 로드 직후에 저장해 둠
const armAim = {};
function setupArmAim() {
  const ua = bones[norm('upper_arm.R')], fa = bones[norm('forearm.R')];
  if (!ua || !fa) return;
  armAim.Bu = ua.getWorldQuaternion(new THREE.Quaternion());           // 위팔 기본 월드 회전
  const a = ua.getWorldPosition(new THREE.Vector3()), b = fa.getWorldPosition(new THREE.Vector3());
  armAim.e1 = b.sub(a).normalize();                                     // 기본 팔 방향 (-X)
  const thumb = new THREE.Vector3(0, 0.035, 0.999);                     // 기본 엄지 방향 (앞쪽)
  armAim.e2 = thumb.sub(armAim.e1.clone().multiplyScalar(thumb.dot(armAim.e1))).normalize();
  armAim.Mr = new THREE.Matrix4().makeBasis(armAim.e1, armAim.e2, armAim.e1.clone().cross(armAim.e2));
  armAim.MrT = armAim.Mr.clone().transpose();
  armAim.BuInv = armAim.Bu.clone().invert();
}
const _up = new THREE.Vector3(0, 1, 0), _th = new THREE.Vector3(), _t3 = new THREE.Vector3();
const _Mt = new THREE.Matrix4(), _qD = new THREE.Quaternion();
// dir: 월드 기준 팔 방향 (몸통이 기울면 같이 따라감)
function aimArmR(dir) {
  const ua = bones[norm('upper_arm.R')];
  if (!ua || !armAim.Bu) return;
  _th.copy(_up).addScaledVector(dir, -_up.dot(dir)).normalize();        // 엄지 = 위쪽 (아래로 내려가지 않음)
  _t3.crossVectors(dir, _th);
  _Mt.makeBasis(dir, _th, _t3).multiply(armAim.MrT);
  _qD.setFromRotationMatrix(_Mt);
  // 본 로컬 포즈 = Bu⁻¹ · D · Bu
  ua.quaternion.copy(rest[norm('upper_arm.R')]).multiply(armAim.BuInv.clone().multiply(_qD).multiply(armAim.Bu));
}

// 손 흔들기 기준 팔 방향 (three.js 좌표: +Y 위, +Z 앞). Blender에서 머리와 닿지 않는 범위로 확인한 값
const WAVE_BASE = new THREE.Vector3(-0.6, 0.45, 0.65).normalize();
const _wave = new THREE.Vector3();

// ---------- 캐릭터 위치/방향 (상자로 걸어가기) ----------
// yaw 0 = +Z(화면 앞쪽)를 바라봄
// 처음에는 처음 카메라 위치를 정면으로 바라봄
const HOME_YAW = Math.atan2(CAM_HOME.x, CAM_HOME.z);
const char = { pos: new THREE.Vector3(), yaw: HOME_YAW, yawTarget: HOME_YAW };

function resetPose() {
  for (const k in bones) if (!k.startsWith('cloak')) bones[k].quaternion.copy(rest[k]);
  model.position.copy(char.pos);
  model.rotation.set(0, char.yaw, 0);
}

// 걷기 자세 (본만, 위치 이동 없음)
function walkPose(w, amount = 1) {
  const s = Math.sin;
  pose('leg.L', -0.5 * amount * s(w)); pose('leg.R', 0.5 * amount * s(w));
  pose('foot.L', 0.25 * amount * Math.max(0, s(w))); pose('foot.R', 0.25 * amount * Math.max(0, -s(w)));
  pose('upper_arm.L', -0.95, 0, 0.45 * amount * s(w));
  pose('upper_arm.R', -0.95, 0, 0.45 * amount * s(w));
  pose('forearm.L', -0.15); pose('forearm.R', -0.15);
  pose('spine', 0.08 * amount, 0.06 * amount * s(w));
  pose('head', -0.04 * amount, 0, 0.05 * amount * s(w));
  model.position.y = char.pos.y + 0.02 * amount * Math.abs(s(w));
}

function animate(t, dt) {
  resetPose();
  const s = Math.sin, c = Math.cos;
  switch (anim) {
    case 'idle': {
      const b = s(t * 2.2);
      pose('spine', 0.03 * b);
      pose('head', 0.04 * s(t * 1.1), 0, 0.06 * s(t * 0.9));
      pose('upper_arm.L', -0.95 + 0.04 * b); pose('upper_arm.R', -0.95 + 0.04 * b);
      pose('forearm.L', -0.15); pose('forearm.R', -0.15);
      model.position.y = char.pos.y + 0.004 * (b + 1);
      break;
    }
    case 'walk': {
      walkPose(t * 7);
      // 좌우로 왕복하며 진행 방향을 바라봄 (망토가 뒤로 끌리는지 확인)
      const A = 0.8, f = 0.45;
      model.position.x = char.pos.x + A * s(t * f);
      const dir = c(t * f) >= 0 ? 1 : -1;
      model.rotation.y = THREE.MathUtils.lerp(-Math.PI / 2, Math.PI / 2, (dir + 1) / 2);
      break;
    }
    case 'wave': {
      const w = s(t * 6);                       // 흔들기 박자 (-1 ~ 1)
      // 오른팔 전체를 어깨에서부터 좌우로 흔듦 (앞쪽 바깥 위를 기준으로 ±0.35rad 와이퍼 회전)
      // 엄지는 항상 위쪽을 향하도록 비틀어서 아래로 내려가지 않음
      _wave.copy(WAVE_BASE).applyAxisAngle(Z, -0.35 * w);
      aimArmR(_wave);
      pose('upper_arm.L', -0.95);
      // 상반신이 박자에 맞춰 좌우로 흔들림 + 살짝 들썩임
      pose('spine', 0.03 + 0.015 * Math.abs(w), 0, 0.06 * w);
      pose('chest', 0, 0, 0.05 * w);
      // 머리: 캐릭터 기준 왼쪽(손 반대쪽)으로 기울이고 몸과 반대로 살짝 흔들어 균형
      pose('head', 0.05, 0, -0.2 - 0.04 * w);
      break;
    }
    case 'spin': {
      model.rotation.y = char.yaw + t * 4.0;
      pose('upper_arm.L', -0.5); pose('upper_arm.R', -0.5);
      pose('head', 0, 0, 0.08);
      break;
    }
    case 'jump': {
      const p = (t * 1.4) % 1;                // 0~1 주기
      const h = Math.max(0, s(p * Math.PI * 1.25));
      model.position.y = char.pos.y + 0.35 * h;
      const crouch = p > 0.82 ? (p - 0.82) / 0.18 : 0;
      pose('leg.L', -0.3 * crouch); pose('leg.R', -0.3 * crouch);
      pose('upper_arm.L', -0.4 + 0.9 * h); pose('upper_arm.R', -0.4 + 0.9 * h);
      pose('head', -0.1 * h);
      break;
    }
    default: break; // 'none' = T포즈
  }
}

// ---------- 메뉴 가리키기 ----------
// 처음 자리에서 대기 중이고 사용자 입력이 POINT_DELAY초 이상 없으면,
// 캐릭터가 왼쪽 텍스트 메뉴(캐릭터 기준 오른쪽) 쪽으로 고개를 돌리고 오른손을 뻗음
const POINT_DELAY = 2;                                                    // 초
const POINT_HOLD = 2;                                                     // 가리킨 상태를 유지하는 시간(초)
const POINT_REST = 3;                                                     // 원래 자세로 쉬는 시간(초). 입력이 없는 동안 가리키기 ↔ 쉬기를 반복
const POINT_RAMP = 0.6;                                                   // 팔을 뻗는 데 걸리는 시간(대략)
const POINT_DIR = new THREE.Vector3(-0.85, 0.25, 0.45).normalize();      // 팔 방향 (캐릭터 기준: -X = 오른쪽, +Z = 앞, +Y = 위)
const POINT_HEAD = 0.55;                                                  // 고개 돌리는 각도(rad)
const POINT_SPINE = 0.12;                                                 // 상체 살짝 비트는 각도(rad)
let lastInput = performance.now();
let pointW = 0;                                                           // 0 = 평소 대기, 1 = 완전히 가리킴
['pointermove', 'pointerdown', 'wheel', 'keydown', 'touchstart'].forEach((ev) =>
  addEventListener(ev, () => { lastInput = performance.now(); }, { passive: true }));

const _qa = new THREE.Quaternion(), _qb = new THREE.Quaternion();
function turnBone(name, axis, angle) {
  const b = bones[norm(name)];
  if (b) b.quaternion.multiply(_q.setFromAxisAngle(axis, angle));
}
function applyPoint(w) {
  // 오른팔: 지금 대기 자세와 가리키는 자세 사이를 w만큼 섞음
  const ua = bones[norm('upper_arm.R')];
  if (ua) {
    _qa.copy(ua.quaternion);
    aimArmR(POINT_DIR);
    _qb.copy(ua.quaternion);
    ua.quaternion.copy(_qa).slerp(_qb, w);
  }
  pose('forearm.R', -0.15 * (1 - w));                                     // 팔꿈치를 펴서 쭉 뻗음
  turnBone('spine', Y, -POINT_SPINE * w);
  turnBone('head', Y, -POINT_HEAD * w);
}

// ---------- 마우스 바라보기 ----------
// 처음 자리에서 대기 중일 때 마우스 위치 쪽으로 고개를 살짝 돌림 (메뉴를 가리키는 동안은 잠시 멈춤)
const LOOK_YAW = THREE.MathUtils.degToRad(40);       // 좌우 최대 각도
const LOOK_PITCH = THREE.MathUtils.degToRad(20);     // 위아래 최대 각도
const mouseNdc = new THREE.Vector2();                // 화면 기준 -1 ~ 1
const look = { x: 0, y: 0, w: 0 };                   // 부드럽게 따라가는 현재 값
addEventListener('pointermove', (e) => mouseNdc.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1));
function updateLook(dt, atHome) {
  const k = 1 - Math.exp(-dt * 6);
  look.w += ((atHome ? 1 : 0) - look.w) * k;
  look.x += (mouseNdc.x - look.x) * k;
  look.y += (mouseNdc.y - look.y) * k;
  const w = look.w * (1 - pointW);                   // 가리키는 동작 중에는 그쪽 고개 방향이 우선
  if (w < 0.001) return;
  turnBone('head', Y, look.x * LOOK_YAW * w);        // 화면 왼쪽 = 캐릭터 오른쪽으로 고개
  turnBone('head', X, -look.y * LOOK_PITCH * w);     // 위쪽이면 고개를 듦
}

function updatePoint(dt) {
  const atHome = char.pos.lengthSq() < 0.03 * 0.03 && anim === 'idle';
  const idle = (performance.now() - lastInput) / 1000;
  const cycle = (idle - POINT_DELAY) % (POINT_RAMP + POINT_HOLD + POINT_REST);   // 반복 주기 안에서의 위치
  const want = atHome && idle > POINT_DELAY && cycle < POINT_RAMP + POINT_HOLD ? 1 : 0;
  pointW += (want - pointW) * (1 - Math.exp(-dt * (want ? 3 : 6)));      // 뻗을 때는 천천히, 입력이 오면 빠르게 원위치
  if (pointW > 0.001) applyPoint(pointW);
  updateLook(dt, atHome);
}

// [c_character] 상자·상자로 이동·'처음으로'·상자 메뉴 관련 코드는 정리(삭제)함
const angleTo = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));   // a→b 최소 회전각

// 캐릭터 방향을 목표 방향(char.yawTarget)으로 부드럽게 회전
function updateYaw(dt) {
  const turn = angleTo(char.yaw, char.yawTarget);
  char.yaw += THREE.MathUtils.clamp(turn, -8 * dt, 8 * dt);
}

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

// ---------- 루프 ----------
const clock = new THREE.Clock();
const CHAR_ZOOM = 1.7;        // [c_character] 캐릭터가 보이는 크기 배율 (2 = 2배)
const CHAR_SHIFT_X = 0.15;   // [c_character] 캐릭터를 화면 가운데에서 왼쪽으로 옮기는 정도 (화면 너비 대비, 0.3 = 30%)
function updateView() {
  // [c_character] 화면의 가운데 일부만 확대해서 보여줌 (CHAR_ZOOM배), 캐릭터는 화면 가운데에서 CHAR_SHIFT_X만큼 왼쪽
  const W = innerWidth, H = innerHeight;
  const w = W / CHAR_ZOOM, h = H / CHAR_ZOOM;
  camera.setViewOffset(W, H, (W - w) / 2 + CHAR_SHIFT_X * w, (H - h) / 2, w, h);
}

renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), 1 / 20);
  // clouds.update(dt);   // [c_character] 구름 삭제
  updatePicts(dt);   // [c_character] 뒤 그림 띠 이동
  if (model) {
    animTime += dt;
    updateYaw(dt);
    animate(animTime, dt);
    // updatePoint(dt);   // [c_character] 입력이 없을 때 메뉴 쪽을 가리키는 동작 삭제
    updateLook(dt, char.pos.lengthSq() < 0.03 * 0.03 && anim === 'idle');   // 마우스 쪽으로 고개 돌리기는 유지
    face.update(dt);
  }
  updateView();
  updateCharRoot();   // [c_character] 캐릭터 크기·위치
  camera.lookAt(camTarget);
  renderer.render(scene, camera);
});
