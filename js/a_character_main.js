import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { FaceExpression } from './faceExpression.js';
import { createCityBackdrop } from './cityBackdrop.js';
import { createClouds, loadCleanTexture } from './clouds.js';
import { createSky } from './sky.js';
import { gsap } from 'gsap';

// ---------- 섹션 전환 ----------
// 페이지는 스크롤되지 않음. 섹션(.section)은 화면에 고정(fixed)으로 겹쳐 두고,
// 휠·키보드·터치 스와이프 한 번에 한 섹션씩 넘기며 섹션 안 콘텐츠가 모션으로 나타나고 사라짐 (아래 '섹션 전환' 참고)

// ---------- 기본 씬 ----------
const container = document.getElementById('app');
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.NeutralToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
container.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xf4f1ec);

const camera = new THREE.PerspectiveCamera(35, innerWidth / innerHeight, 0.05, 50);
// 화면 폭이 SMALL_ZOOM_W(1024) 이하이면 장면 전체를 SMALL_ZOOM배로 작게 보이게 함 (480 이하도 처음 상태는 같은 크기)
// (camera.zoom: 카메라 위치·원근은 그대로, 화면에 담기는 범위만 넓어져 가운데 기준으로 축소)
const SMALL_ZOOM_W = 1024;
const SMALL_ZOOM = 0.8;
const MOBILE_VIEW_W = 480;
const MOBILE_BOX_ZOOM = 0.6;                          // 480 모드 + 상자 메뉴일 때는 더 작게
const baseViewZoom = () => (innerWidth <= SMALL_ZOOM_W ? SMALL_ZOOM : 1);
const viewZoomTarget = () => (innerWidth <= MOBILE_VIEW_W && nav.box ? MOBILE_BOX_ZOOM : baseViewZoom());
const applyViewZoom = () => { camera.zoom = baseViewZoom(); };   // 시작·창 크기 변경 시 바로 맞춤 (상자 메뉴 쪽은 updateViewShift가 부드럽게)
applyViewZoom();
camera.updateProjectionMatrix();

// 480 모드(화면 폭 MOBILE_VIEW_W 이하)에서는 이미지를 작은 화면용(*_xs.png)으로 바꿈
// (img를 <picture>로 감싸면 섹션 직접 자식·CSS(>.chat-hello 등)가 달라지므로 src만 교체)
const IMG_DIR = './img/character_a/';
const XS_IMAGES = [
  ['.chat-hello', 'chat_hello'],
  ...[1, 2, 3, 4, 5].map((n) => [`.panel-${n}`, `content_wrap_${n}`]),
].map(([sel, name]) => [document.querySelector(sel), name]).filter(([el]) => el);
const mobileMQ = matchMedia(`(max-width: ${MOBILE_VIEW_W}px)`);
const applyXsImages = () => {
  const suffix = mobileMQ.matches ? '_xs' : '';
  for (const [el, name] of XS_IMAGES) el.src = `${IMG_DIR}${name}${suffix}.png`;
};
applyXsImages();
mobileMQ.addEventListener('change', applyXsImages);
// 캐릭터 눈높이(약 0.85)에서 정면에 가깝게 바라봄
const EYE_Y = 0.85;
const CAM_HOME = new THREE.Vector3(2.0, EYE_Y, 6.2);      // 처음 카메라 위치 ('처음으로' 메뉴가 여기로 되돌림)
const TARGET_HOME = new THREE.Vector3(0, EYE_Y, 0);
camera.position.copy(CAM_HOME);
const controls = new OrbitControls(camera, renderer.domElement);
controls.target.copy(TARGET_HOME);
controls.maxPolarAngle = Math.PI * 0.5;    // 수평보다 아래로 내려가지 않게 (눈높이 시점을 허용)
controls.enableDamping = true;
controls.maxDistance = 10;                 // 도시 배경 원통(반지름 11.8) 밖으로 나가지 않게
controls.enableZoom = false;               // 마우스 휠 줌 사용 안 함 (휠은 페이지 스크롤로)
controls.update();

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
scene.add(ground);

// 도시 배경 (textures/city_back_1.png)
// 하늘: 위쪽에 light sky blue를 살짝 (지평선은 배경색 그대로)
createSky(scene, { base: 0xf4f1ec, sky: 0x87cefa, strength: 0.45 });
createCityBackdrop(scene);
// 구름 30개: 하늘 한 바퀴에 랜덤 배치 (크기 3배)
const clouds = createClouds(scene, { count: 30, scale: 3, opacity: 0.8, yRange: [1.3, 3.3], speed: 0.012 });   // 반시계방향으로 천천히 회전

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
  scene.add(model);
  model.updateMatrixWorld(true);

  face = new FaceExpression(model);
  setupArmAim();


  document.getElementById('loading')?.remove();
  if (pendingSection !== null) goSection(pendingSection);   // 불러오는 동안 스크롤한 섹션 반영
  lastInput = performance.now();   // 메뉴 가리키기 대기 시간은 모델이 뜬 시점부터 계산
  status(`본 ${Object.keys(bones).length}개`);
}, undefined, (err) => {
  const loadingEl = document.getElementById('loading');
  if (loadingEl) loadingEl.textContent = '모델을 불러오지 못했어요. 로컬 서버로 열었는지 확인해 주세요.';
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
const nav = { path: [], box: null, phase: 0, speed: 0.75, happyTimer: 0 };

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
  // 팔은 내린 상태(X -0.95)에서 Z축으로 앞뒤로 흔듦 — 다리와 반대 박자 (왼발 앞 → 오른팔 앞)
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
    case 'nav': {
      // 상자로 걸어가는 중 (위치·방향은 updateNav에서 처리)
      walkPose(nav.phase);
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
  const atHome = char.pos.lengthSq() < 0.03 * 0.03 && anim === 'idle' && !nav.path.length && !camFollow;
  // 처음 상태에서 메뉴를 보며 가리키는 동작은 삭제 (마우스 따라 고개 돌리기만 유지)
  // const idle = (performance.now() - lastInput) / 1000;
  // const cycle = (idle - POINT_DELAY) % (POINT_RAMP + POINT_HOLD + POINT_REST);   // 반복 주기 안에서의 위치
  // const want = atHome && idle > POINT_DELAY && cycle < POINT_RAMP + POINT_HOLD ? 1 : 0;
  // pointW += (want - pointW) * (1 - Math.exp(-dt * (want ? 3 : 6)));      // 뻗을 때는 천천히, 입력이 오면 빠르게 원위치
  // if (pointW > 0.001) applyPoint(pointW);
  updateLook(dt, atHome);
}

// ---------- 상자 5개 (왼쪽 텍스트 메뉴와 순서대로 대응) ----------
// 처음 캐릭터 위치(원점)를 중심으로 같은 거리(BOX_RADIUS)에 부채꼴로 배치.
// 부채꼴은 캐릭터 뒤쪽(처음 카메라 반대편)으로 펼쳐지고, 카메라에서 볼 때 왼쪽부터 메뉴 순서.
const BOX_SIZE = 0.36 * 1.15;                       // 상자 한 변 (기존 0.36에서 15% 키움)
const BOX_RADIUS = 2.8;                              // 캐릭터와의 거리
const BOX_SPAN = THREE.MathUtils.degToRad(160);      // 부채꼴 전체 각도
const boxes = [];
const BOX_DEFS = [
  { color: 0x7cc6a4, name: '열매둥이 자기소개' },
  { color: 0xa99ad8, name: '열매둥이의 비밀' },   // yaw: 상자 회전 보정(도). 옆 상자에서 걸어오면 뚜껑이 얼굴에 닿아서 힌지를 뒤쪽으로 돌림
  { color: 0xf3d46b, name: '열매둥이 히스토리' },
  { color: 0xf2a65a, name: '열매둥이 근황' },
  { color: 0xe5594b, name: '함께하기' },   // 4번 상자에서 걸어오면 뚜껑이 얼굴에 닿아서 힌지를 뒤쪽으로 돌림
];
const FAN_CENTER = HOME_YAW + Math.PI;               // 처음 카메라 반대 방향
BOX_DEFS.forEach((b, i) => {
  const a = FAN_CENTER + BOX_SPAN / 2 - (i * BOX_SPAN) / (BOX_DEFS.length - 1);
  b.x = Math.sin(a) * BOX_RADIUS;
  b.z = Math.cos(a) * BOX_RADIUS;
  b.a = a;
});
// 상자는 바닥 + 벽 4개 + 뚜껑으로 만든 속이 빈 상자.
// 뚜껑은 윗면의 왼쪽 모서리(상자 앞에 선 캐릭터가 볼 때 왼쪽)에 힌지가 있어서, 캐릭터가 도착하면 열림
const BOX_WALL = 0.025;                              // 벽·뚜껑 두께
const LID_OPEN = THREE.MathUtils.degToRad(110);      // 뚜껑이 열리는 각도
// 상자 옆면 4개에 붙이는 마크 (textures/mark.png, 흰 원 + 물음표). 윗면·아랫면에는 붙이지 않음
const MARK_SIZE = 0.62;                              // 옆면 크기 대비 마크 크기
const markMat = new THREE.MeshStandardMaterial({
  transparent: true, roughness: 0.7, depthWrite: false,
  polygonOffset: true, polygonOffsetFactor: -2,      // 벽 면과 깜빡이며 겹치지 않도록 살짝 앞으로
});
loadCleanTexture('./textures/mark.png', markMat);    // 투명 영역 가장자리 검은 테두리 제거해서 불러옴
const markGeo = new THREE.PlaneGeometry(1, 1);
function makeBox(color) {
  const S = BOX_SIZE, t = BOX_WALL, Hw = S - t;      // Hw: 벽 높이 (그 위에 뚜껑이 얹힘)
  const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.7 });
  const g = new THREE.Group();
  const part = (w, h, d, x, y, z, parent = g) => {
    const p = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    p.position.set(x, y, z);
    p.castShadow = p.receiveShadow = true;
    parent.add(p);
    return p;
  };
  part(S, t, S, 0, t / 2, 0);                                    // 바닥
  part(S, Hw, t, 0, Hw / 2, S / 2 - t / 2);                      // 앞 벽 (+Z = 캐릭터가 서는 쪽)
  part(S, Hw, t, 0, Hw / 2, -S / 2 + t / 2);                     // 뒤 벽
  part(t, Hw, S - 2 * t, S / 2 - t / 2, Hw / 2, 0);              // 오른쪽 벽 (앞에 선 캐릭터가 볼 때 오른쪽 = +X)
  part(t, Hw, S - 2 * t, -S / 2 + t / 2, Hw / 2, 0);             // 왼쪽 벽 (-X)
  // 옆면 4개에 마크: [위치 x, z, 회전 y]
  const e = 0.001, ms = S * MARK_SIZE;
  for (const [x, z, ry] of [[0, S / 2 + e, 0], [0, -S / 2 - e, Math.PI], [S / 2 + e, 0, Math.PI / 2], [-S / 2 - e, 0, -Math.PI / 2]]) {
    const mk = new THREE.Mesh(markGeo, markMat);
    mk.scale.set(ms, ms, 1);
    mk.position.set(x, Hw / 2, z);
    mk.rotation.y = ry;
    mk.receiveShadow = true;
    g.add(mk);
  }
  const hinge = new THREE.Object3D();                            // 힌지: 윗면 왼쪽 모서리 (-X)
  hinge.position.set(-S / 2, Hw, 0);
  g.add(hinge);
  part(S, t, S, S / 2, t / 2, 0, hinge);                         // 뚜껑
  // 클릭·마우스오버 판정용 투명 상자 (상자 전체 크기)
  const hit = new THREE.Mesh(new THREE.BoxGeometry(S, S, S), new THREE.MeshBasicMaterial({ visible: false }));
  hit.position.y = S / 2;
  g.add(hit);
  return { g, mat, hinge, hit };
}
BOX_DEFS.forEach((b, i) => {
  const { g: m, mat, hinge, hit } = makeBox(b.color);
  m.position.set(b.x, 0, b.z);
  // 상자 앞쪽(+Z)이 처음 캐릭터 자리(원점)를 향하도록 회전
  m.rotation.y = Math.atan2(-b.x, -b.z) + THREE.MathUtils.degToRad(b.yaw || 0);
  m.userData = { name: b.name, index: i, mat, hinge, hit, open: 0, openTarget: 0 };
  hit.userData.box = m;
  scene.add(m);
  boxes.push(m);
});
// 매 프레임: 뚜껑을 목표 상태(열림/닫힘)로 부드럽게 움직임
function updateLids(dt) {
  const k = 1 - Math.exp(-dt * 5);
  for (const b of boxes) {
    const u = b.userData;
    u.open += (u.openTarget - u.open) * k;
    if (u.yawTarget !== undefined) b.rotation.y += angleTo(b.rotation.y, u.yawTarget) * k;   // 힌지가 캐릭터 반대쪽으로 가도록 회전
    u.hinge.rotation.z = LID_OPEN * u.open;                      // 양수 회전 = 오른쪽(자유단)이 위로 들림
  }
}
function closeLids() { for (const b of boxes) b.userData.openTarget = 0; }

const OBST_R = 0.5;            // 상자 회피 반경 (상자 + 캐릭터 몸 크기)
const STOP_DIST = 0.58;        // 상자 중심에서 멈출 거리
const _v = new THREE.Vector3(), _d = new THREE.Vector3();

// 다른 상자가 경로를 막으면 옆으로 돌아가는 경유점 하나를 추가
function planPath(from, to, ignore) {
  const path = [to.clone()];
  const seg = _d.subVectors(to, from); const len = seg.length();
  if (len < 1e-4) return path;
  const dir = seg.clone().divideScalar(len);
  for (const b of boxes) {
    if (b === ignore) continue;
    const c = new THREE.Vector3(b.position.x, 0, b.position.z);
    const t = THREE.MathUtils.clamp(_v.subVectors(c, from).dot(dir), 0, len);
    const closest = from.clone().addScaledVector(dir, t);
    const dist = closest.distanceTo(c);
    if (dist < OBST_R && t > 0.05 && t < len - 0.05) {
      let off = closest.clone().sub(c);
      if (off.lengthSq() < 1e-6) off.set(-dir.z, 0, dir.x);   // 정확히 중앙을 지나면 왼쪽으로
      off.normalize();
      path.unshift(c.addScaledVector(off, OBST_R + 0.15));
      break;
    }
  }
  return path;
}

// '처음으로': 캐릭터는 처음 자리(원점)로 걸어가 정면을 보고, 카메라는 처음 위치로 돌아감
let camReturn = false;
let camFollow = false;   // 상자 도착 후에도 캐릭터가 돌아서는 동안 카메라가 계속 정면을 따라감
function goHome() {
  nav.path = planPath(char.pos.clone(), new THREE.Vector3(0, 0, 0), null);
  nav.box = null;
  closeLids();
  setMenu(null);
  camReturn = false; camFollow = false;
  anim = 'nav';
  face?.set('default');
}
controls.addEventListener('start', () => { camReturn = false; camFollow = false; });   // 사용자가 카메라를 돌리면 복귀 중단

function goToBox(box) {
  const c = new THREE.Vector3(box.position.x, 0, box.position.z);
  const from = char.pos.clone();
  const away = from.clone().sub(c);
  if (away.lengthSq() < 1e-6) away.set(0, 0, 1);
  const target = c.clone().addScaledVector(away.normalize(), STOP_DIST);
  nav.path = planPath(from, target, box);
  // 뚜껑이 얼굴과 부딪치지 않도록: 힌지(-X)가 캐릭터가 설 자리의 반대쪽(상자 뒤)으로 가게 상자를 돌림
  const d = c.clone().sub(target).normalize();
  box.userData.yawTarget = Math.atan2(d.z, -d.x);
  if (nav.box !== box) closeLids();                 // 다른 상자로 가면 열려 있던 뚜껑은 닫음
  nav.box = box;
  setMenu(box);
  camReturn = false; camFollow = true;
  anim = 'nav';
  face?.set('default');
}

const NAV_MIN_FACING = 0.35;   // 방향을 크게 틀 때도 유지하는 최소 걷기 속도 비율
const angleTo = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));   // a→b 최소 회전각

function updateNav(dt) {
  // 방향은 항상 목표 방향으로 부드럽게 회전
  const turn = angleTo(char.yaw, char.yawTarget);
  char.yaw += THREE.MathUtils.clamp(turn, -8 * dt, 8 * dt);

  if (nav.happyTimer > 0) {
    nav.happyTimer -= dt;
    if (nav.happyTimer <= 0) face?.set('default');
  }
  if (anim !== 'nav' || !nav.path.length) return;

  const wp = nav.path[0];
  _d.subVectors(wp, char.pos); _d.y = 0;
  const dist = _d.length();
  if (dist < 0.02) {
    nav.path.shift();
    if (!nav.path.length) {                                   // 도착
      anim = 'idle'; animTime = 0;
      if (!nav.box) {                                         // '처음으로' 도착
        char.yawTarget = HOME_YAW;
        camReturn = true;
        status('처음 위치로 돌아왔어요');
        return;
      }
      const c = nav.box.position;
      char.yawTarget = Math.atan2(c.x - char.pos.x, c.z - char.pos.z);
      // 도착해도 표정은 바꾸지 않음 (놀란 표정 삭제)
      nav.box.userData.openTarget = 1;                    // 도착하면 뚜껑 열림
      status(`${nav.box.userData.name} 도착!`);
    }
    return;
  }
  char.yawTarget = Math.atan2(_d.x, _d.z);
  // 많이 돌아야 할 때는 천천히 걸음 (단, 0까지 떨어지면 돌아서는 동안 제자리에 멈춰 보이므로 최소 속도 유지)
  const facing = Math.max(NAV_MIN_FACING, Math.cos(angleTo(char.yaw, char.yawTarget)));
  const step = Math.min(dist, nav.speed * facing * dt);
  char.pos.addScaledVector(_d.normalize(), step);
  nav.phase += dt * 7 * Math.max(0.35, facing);
}

// 마우스 올리면 상자 강조 (상자 클릭으로 이동하는 기능은 삭제함, 이동은 왼쪽 메뉴로만)
const raycaster = new THREE.Raycaster(), pointer = new THREE.Vector2();
let hovered = null;
function pick(e) {
  pointer.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  raycaster.setFromCamera(pointer, camera);
  return raycaster.intersectObjects(boxes.map((b) => b.userData.hit), false)[0]?.object.userData.box ?? null;
}
function setHover(b) {
  if (b === hovered) return;
  if (hovered) hovered.userData.mat.emissive.setHex(0x000000);
  hovered = b;
  if (hovered) hovered.userData.mat.emissive.setHex(0x333333);
  menuItems.forEach((x) => x.classList.toggle('hover', hovered?.userData.index === +x.dataset.i));
}
renderer.domElement.addEventListener('pointermove', (e) => {
  setHover(pick(e));
});

// 왼쪽 텍스트 메뉴: 항목 i ↔ 상자 i
const menuItems = [...document.querySelectorAll('#menu button[data-i]')];
// 섹션: section-0 = 첫 만남(처음 자리), section-1~5 = 메뉴 1~5번 상자 (a_character.html의 section-0 ~ section-5)
const SECTIONS = [...Array(6)].map((_, i) => document.querySelector(`.section-${i}`)).filter(Boolean);
const menuHome = document.getElementById('menuHome');
menuHome.addEventListener('click', () => showSection(0));
// 현재 메뉴 표시: box가 없으면(처음 자리) 첫 메뉴 '첫 만남'이 active, 있으면 그 상자 메뉴가 active
// 기본 상태에서도 '첫 만남'이 active (a_character.html에도 class="active"로 지정)
function setMenu(box) {
  menuHome.classList.toggle('active', !box);
  menuItems.forEach((x) => x.classList.toggle('active', box?.userData.index === +x.dataset.i));
}
menuItems.forEach((btn) => {
  const box = boxes[+btn.dataset.i];
  btn.addEventListener('mouseenter', () => setHover(box));
  btn.addEventListener('mouseleave', () => setHover(null));
  btn.addEventListener('click', () => showSection(+btn.dataset.i + 1));
});

// ---------- 섹션 전환 (고정 섹션 + 콘텐츠 모션) ----------
// 섹션은 모두 화면에 고정되어 겹쳐 있고, 현재 섹션만 .is-active (나머지는 visibility: hidden)
// 휠 한 번(트랙패드 관성 포함 한 동작) = 한 섹션 이동. 키보드 ↑↓/PageUp/PageDown, 터치 스와이프도 지원
// 전환 모션: 섹션의 직접 자식 요소들이 순서대로
//   다음 섹션으로 갈 때: 기존 콘텐츠는 위로 사라지고, 새 콘텐츠는 아래에서 올라옴 (이전 섹션으로 갈 때는 반대)
// 섹션이 바뀌는 순간 캐릭터도 그 섹션의 상자(또는 처음 자리)로 이동
const SEC_OUT_DUR = 0.45;      // 기존 콘텐츠가 사라지는 시간(s)
const SEC_IN_DUR = 0.7;        // 새 콘텐츠가 나타나는 시간(s)
const SEC_STAGGER = 0.08;      // 콘텐츠 요소 사이 시차(s)
const SEC_SHIFT = 60;          // 콘텐츠가 위아래로 움직이는 거리(px)
const WHEEL_THRESHOLD = 30;    // 이만큼(누적 deltaY) 굴려야 섹션이 넘어감
const WHEEL_IDLE = 0.25;       // 휠이 이 시간(s) 동안 멈춰야 다음 휠 입력을 받음 (트랙패드 관성으로 여러 섹션이 넘어가는 것 방지)

let sectionIndex = 0;
let sectionTL = null;
const sectionItems = (el) => [...el.children];

// 처음 상태: section-0만 보이고 나머지는 숨김
SECTIONS.forEach((el, i) => el.classList.toggle('is-active', i === 0));

function showSection(i, forceDir) {                // forceDir: 콘텐츠 모션 방향을 직접 지정 (마지막 → 처음으로 넘어갈 때 아래로 넘기는 모션 유지)
  i = gsap.utils.clamp(0, SECTIONS.length - 1, i);
  if (i === sectionIndex) return;
  const dir = forceDir ?? (i > sectionIndex ? 1 : -1);
  const from = SECTIONS[sectionIndex], to = SECTIONS[i];
  sectionIndex = i;
  goSection(i);                                    // 캐릭터 이동 + 메뉴 active

  sectionTL?.progress(1).kill();                   // 진행 중인 전환은 끝 상태로 정리하고 새 전환 시작
  SECTIONS.forEach((el) => { if (el !== from && el !== to) el.classList.remove('is-active'); });
  to.classList.add('is-active');
  sectionTL = gsap.timeline()
    .to(sectionItems(from), { y: -SEC_SHIFT * dir, autoAlpha: 0, duration: SEC_OUT_DUR, ease: 'power2.in', stagger: SEC_STAGGER })
    .add(() => from.classList.remove('is-active'))
    .fromTo(sectionItems(to), { y: SEC_SHIFT * dir, autoAlpha: 0 },
      { y: 0, autoAlpha: 1, duration: SEC_IN_DUR, ease: 'power3.out', stagger: SEC_STAGGER }, `-=${SEC_OUT_DUR * 0.3}`);
}

// 휠: 한 동작에 한 섹션. 한 번 넘긴 뒤에는 휠이 WHEEL_IDLE초 동안 멈출 때까지 추가 입력 무시
let wheelSum = 0, wheelLocked = false, wheelIdleCall = null;
addEventListener('wheel', (e) => {
  e.preventDefault();
  wheelIdleCall?.kill();
  wheelIdleCall = gsap.delayedCall(WHEEL_IDLE, () => { wheelLocked = false; wheelSum = 0; });
  if (wheelLocked) return;
  wheelSum += e.deltaY;
  if (Math.abs(wheelSum) < WHEEL_THRESHOLD) return;
  const wheelDir = Math.sign(wheelSum);
  // 마지막(함께하기)에서 아래로 굴리면 처음(첫 만남)으로 돌아감
  if (wheelDir > 0 && sectionIndex === SECTIONS.length - 1) showSection(0, 1);
  else showSection(sectionIndex + wheelDir);
  wheelLocked = true; wheelSum = 0;
}, { passive: false });

// 키보드
addEventListener('keydown', (e) => {
  if (['ArrowDown', 'PageDown', ' '].includes(e.key)) { e.preventDefault(); showSection(sectionIndex + 1); }
  else if (['ArrowUp', 'PageUp'].includes(e.key)) { e.preventDefault(); showSection(sectionIndex - 1); }
  else if (e.key === 'Home') showSection(0);
  else if (e.key === 'End') showSection(SECTIONS.length - 1);
});

// 터치 스와이프 (위로 밀면 다음 섹션). 캔버스 위에서는 카메라 드래그와 겹치므로 세로로 크게 민 경우만
let touchY = null;
addEventListener('touchstart', (e) => { touchY = e.touches[0].clientY; }, { passive: true });
addEventListener('touchend', (e) => {
  if (touchY === null) return;
  const dy = touchY - e.changedTouches[0].clientY;
  if (Math.abs(dy) > 60) showSection(sectionIndex + Math.sign(dy));
  touchY = null;
}, { passive: true });

// ---------- 섹션 → 캐릭터 동작 ----------
// section-0 = 첫 만남(처음 자리), section-1~5 = 메뉴 1~5번 상자
let currentSection = 0;    // 처음에는 section-0 (처음 자리)
let pendingSection = null; // 모델이 아직 안 불러와졌을 때 들어온 섹션
function goSection(i) {
  if (!model) { pendingSection = i; return; }
  if (i === currentSection) return;
  currentSection = i;
  if (i === 0) { goHome(); status('처음 위치로 돌아가는 중…'); }
  else { const box = boxes[i - 1]; goToBox(box); status(`'${box.userData.name}' 상자로 이동 중…`); }
}

// ---------- UI ----------
// #status 요소가 없어도 오류가 나지 않게 (렌더 루프 안에서도 호출되는데, 오류가 나면 three.js 루프가 멈춰 화면 전체가 정지함)
const statusEl = document.getElementById('status');
function status(t) { if (statusEl) statusEl.textContent = t; }

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight; applyViewZoom(); camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

// ---------- 루프 ----------
const clock = new THREE.Clock();
// 상자로 이동할 때 카메라: 캐릭터 정면 쪽에서, 처음 카메라와 같은 거리·높이로 따라감
const _home = CAM_HOME.clone().sub(TARGET_HOME);
const CAM_SIDE = -0.4;   // 캐릭터 정면 기준 카메라 각도(rad). 0 = 정면, 음수 = 캐릭터의 오른쪽 (상자에 얼굴이 가리지 않게 살짝 비킴)
const HOME_AZ = Math.atan2(_home.x, _home.z), HOME_R = Math.hypot(_home.x, _home.z), HOME_H = _home.y;
const FOLLOW_DIST = 1.3;   // 상자 메뉴가 활성화됐을 때 카메라-캐릭터 거리 배율 (처음 거리 기준, 1.3 = 30% 멀리)
const _camT = new THREE.Vector3();

// 사용자 드래그로 돌릴 수 있는 카메라 좌우 각도: 캐릭터 정면 기준 ±CAM_LIMIT
// 카메라가 자동으로 움직이는 동안(이동·복귀·따라가기)은 제한을 풀어서 부드럽게 움직이게 함
const CAM_LIMIT = THREE.MathUtils.degToRad(30);
// 상자 메뉴가 활성화되면 화면(투영)을 오른쪽으로 VIEW_SHIFT만큼 밀어서 캐릭터를 왼쪽에 두고 오른쪽 공간을 비움
// (카메라 방향은 그대로, 화면만 옆으로 이동하므로 원근이 틀어지지 않음. '처음으로'면 0으로 돌아옴)
const VIEW_SHIFT = 0.25;                              // 화면 너비 대비 비율 (0.275 = 27.5%, 기존 17.5%에서 10% 더 오른쪽을 비움)
// 화면 폭이 SMALL_VIEW_W 이하이면 상자 메뉴일 때 장면을 왼쪽으로 SMALL_VIEW_SHIFT만큼 더 밈 (처음 상태·첫 만남은 가운데)
const SMALL_VIEW_W = 1024;
const SMALL_VIEW_SHIFT = 0.1;                         // 화면 너비 대비 10%
const baseViewShift = () => (innerWidth <= SMALL_VIEW_W ? SMALL_VIEW_SHIFT : 0);
let viewShift = 0;                                    // 처음 상태는 가운데
// 480 모드에서 상자 메뉴일 때는 장면을 화면 높이의 MOBILE_VIEW_SHIFT_Y만큼 위로 올림 (처음 상태는 가운데)
const MOBILE_VIEW_SHIFT_Y = 0.3;
// 1024 모드(480 초과 ~ 1024 이하)에서도 상자 메뉴일 때는 장면을 화면 높이의 SMALL_VIEW_SHIFT_Y만큼 위로 올림 (처음 상태는 가운데)
const SMALL_VIEW_SHIFT_Y = 0.3;
const viewShiftYTarget = () => {
  if (innerWidth <= MOBILE_VIEW_W) return nav.box ? MOBILE_VIEW_SHIFT_Y : 0;
  return nav.box && innerWidth <= SMALL_VIEW_W ? SMALL_VIEW_SHIFT_Y : 0;
};
let viewShiftY = 0;                                   // 처음 상태는 가운데
function updateViewShift(dt) {
  const k = 1 - Math.exp(-dt * 2.5);                  // 창 크기를 바꿔 기준 폭을 넘나들어도 부드럽게 이동
  const mobile = innerWidth <= MOBILE_VIEW_W;         // 480 모드는 옆이 아니라 위로만 올림
  const want = nav.box && !mobile ? VIEW_SHIFT + baseViewShift() : 0;
  const wantY = viewShiftYTarget();
  const zoomWant = viewZoomTarget();
  viewShift += (want - viewShift) * k;
  viewShiftY += (wantY - viewShiftY) * k;
  camera.zoom += (zoomWant - camera.zoom) * k;
  if (Math.abs(camera.zoom - zoomWant) < 1e-4) camera.zoom = zoomWant;
  if (Math.abs(viewShift) < 1e-4 && Math.abs(viewShiftY) < 1e-4 && want === 0 && wantY === 0) {
    if (camera.view?.enabled) camera.clearViewOffset(); else camera.updateProjectionMatrix();
    return;
  }
  camera.setViewOffset(innerWidth, innerHeight, viewShift * innerWidth, viewShiftY * innerHeight, innerWidth, innerHeight);
}

function updateCamLimit() {
  const auto = anim === 'nav' || camReturn || camFollow;
  if (auto || !model) {
    controls.minAzimuthAngle = -Infinity; controls.maxAzimuthAngle = Infinity;
  } else {
    const c = Math.atan2(Math.sin(char.yaw), Math.cos(char.yaw));      // -π ~ π로 정리
    controls.minAzimuthAngle = c - CAM_LIMIT; controls.maxAzimuthAngle = c + CAM_LIMIT;
  }
}
renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), 1 / 20);
  clouds.update(dt);
  updateLids(dt);
  if (model) {
    animTime += dt;
    updateNav(dt);
    animate(animTime, dt);
    updatePoint(dt);
    face.update(dt);
    if (anim === 'nav' || camFollow) {
      // 걸어가는 동안·도착 후 카메라는 캐릭터의 얼굴 쪽(정면에서 오른쪽으로 CAM_SIDE만큼)으로 돌아가 바라봄.
      // 거리·높이는 처음 카메라와 같음. 직선 보간은 캐릭터를 관통하므로 캐릭터 주위를 원을 그리며 이동
      const k = 1 - Math.exp(-dt * 2.5);
      _camT.set(char.pos.x, EYE_Y, char.pos.z);
      controls.target.lerp(_camT, k);
      const cur = camera.position.clone().sub(controls.target);
      const curA = Math.atan2(cur.x, cur.z);
      const a = curA + angleTo(curA, char.yaw + CAM_SIDE) * k;
      const r = THREE.MathUtils.lerp(Math.hypot(cur.x, cur.z), HOME_R * FOLLOW_DIST, k);
      const h = THREE.MathUtils.lerp(cur.y, HOME_H, k);
      camera.position.set(controls.target.x + Math.sin(a) * r, controls.target.y + h, controls.target.z + Math.cos(a) * r);
    } else if (camReturn) {
      // 처음 카메라 위치로 부드럽게 복귀
      const k = 1 - Math.exp(-dt * 2.5);
      // 직선 보간은 캐릭터를 관통할 수 있으므로 타깃 주위를 원을 그리며 돌아감
      controls.target.lerp(TARGET_HOME, k);
      const cur = camera.position.clone().sub(controls.target);
      const des = CAM_HOME.clone().sub(TARGET_HOME);
      const curA = Math.atan2(cur.x, cur.z), desA = Math.atan2(des.x, des.z);
      const a = curA + angleTo(curA, desA) * k;
      const r = THREE.MathUtils.lerp(Math.hypot(cur.x, cur.z), Math.hypot(des.x, des.z), k);
      const h = THREE.MathUtils.lerp(cur.y, des.y, k);
      camera.position.set(controls.target.x + Math.sin(a) * r, controls.target.y + h, controls.target.z + Math.cos(a) * r);
      if (camera.position.distanceTo(CAM_HOME) < 0.01 && controls.target.distanceTo(TARGET_HOME) < 0.01) {
        camera.position.copy(CAM_HOME); controls.target.copy(TARGET_HOME); camReturn = false;
      }
    }
  }
  updateCamLimit();
  updateViewShift(dt);
  controls.update();
  renderer.render(scene, camera);
});
