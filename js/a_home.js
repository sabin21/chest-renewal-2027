import * as THREE from 'three';
import { createCharacter } from './a_char.js';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger.js';
import Lenis from 'lenis';

// ---------- 스크롤: Lenis(부드러운 스크롤) + GSAP ScrollTrigger ----------
// 라이브러리는 로컬 js/lib/gsap (gsap 3.15.1), js/lib/lenis (lenis 1.3.30) 사용
gsap.registerPlugin(ScrollTrigger);
const lenis = new Lenis({ autoRaf: false });   // 프레임은 아래 gsap.ticker가 돌림
lenis.on('scroll', ScrollTrigger.update);        // Lenis 스크롤 위치를 ScrollTrigger에 알림
gsap.ticker.add((time) => lenis.raf(time * 1000));
gsap.ticker.lagSmoothing(0);

// ---------- 헤더: 아래로 스크롤하면 숨기고, 위로 스크롤하면 다시 보이기 ----------
// scrollY가 HEADER_ACTIVE_Y보다 크면 .scroll-active, 그 이하면 제거
const HEADER_ACTIVE_Y = 100;   // 이 값(px)을 넘으면 헤더 숨김 동작 시작
const HEADER_HIDE_Y = -150;    // 숨길 때 헤더 top (px)
const header = document.querySelector('.app-header');
lenis.on('scroll', ({ scroll, direction }) => {
  if (!header) return;
  const active = scroll > HEADER_ACTIVE_Y;
  header.classList.toggle('scroll-active', active);
  if (!active) header.style.top = '0px';                          // 100px 이하: 항상 보임
  else if (direction > 0) header.style.top = `${HEADER_HIDE_Y}px`; // 아래로: 150px 위로 숨김
  else if (direction < 0) header.style.top = '0px';               // 위로: 다시 top 0
});

// ==========================================================
// b_home: 휘어진 가로 카드 캐러셀 (레퍼런스: jesperlandberg.com 첫 화면)
// ==========================================================

// ---------- 설정 ----------
const CARD_SOURCES = Array.from({ length: 11 }, (_, k) => `img/type_a/hero_card_${k + 1}.png`);   // hero_card_1~11
const CARD_COUNT = 20;            // hero_card_1~11을 순서대로 반복해서 20장
const CARD_ASPECT = 680 / 828;    // hero_card_{n}.png 원본 비율 (가로/세로)
const CARD_H = 4.2;               // 카드 높이 (월드 단위)
const CARD_W = CARD_H * CARD_ASPECT;
const GAP = 0.175;                // 카드 사이 간격
const RADIUS = 0.22;              // 카드 모서리 둥글기
const CURVE = 0.045;              // 캐러셀 전체 휨 (가운데에서 멀수록 뒤로)
const WAVE_MAX = 0.9;             // 이동 속도에 따른 물결 휨 최대값
const WHEEL_SPEED = 0.006;
const DRAG_SPEED = 0.012;
const EASE = 0.08;                // 관성 (작을수록 오래 미끄러짐)
const FLOOR_Y = -3.1;
const SIDE_FADE_START = 7.0;      // 양옆이 배경색으로 흐려지기 시작하는 거리 (가운데 기준)
const SIDE_FADE_END = 16.0;       // 가장 많이 흐려지는 거리
const SIDE_FADE_MAX = 0;          // 최대 흐림 정도 (0 ~ 1). 0 = 양옆 흐림 삭제 (기존 0.75)
const HOVER_ZONE = 1.6;           // 가운데에서 카드 몇 칸 이내일 때 호버 반응할지 (STEP 단위)
const HOVER_SCALE = 1.1;          // 호버한 카드 크기
const HOVER_Z = 0.4;              // 호버한 카드를 살짝 앞으로 (옆 카드와 겹칠 때 위로 보이게)
const HOVER_EASE = 0.12;
// 첫 진입 인트로
const INTRO_STACK_ROT = -0.95;    // 등장할 때 카드가 세로축(Y) 기준으로 비스듬히 돌아간 각도 (rad)
const INTRO_STACK_SPREAD = 0.07;  // 등장할 때 카드끼리 좌우 간격 (최종 위치의 비율)
const INTRO_STACK_DEPTH = 0.06;   // 등장할 때 가운데에서 멀수록 뒤로 들어가는 정도
const INTRO_APPEAR_GAP = 0.05;    // 카드가 한 장씩 나타나는 간격 (초)
const INTRO_APPEAR_TIME = 0.5;    // 한 장이 나타나는 시간 (초)
const INTRO_HOLD = 0.4;           // 다 나타난 뒤 펼치기 전 멈춤 (초)
const INTRO_SPREAD_TIME = 1.4;    // 좌우로 펼쳐지는 시간 (초)
const INTRO_SPREAD_GAP = 0.02;    // 가운데 카드부터 차례로 펼쳐지는 간격 (초)
const CHAR_ENTER_AT = 0;          // 카드가 펼쳐지기 시작한 뒤 캐릭터가 등장하는 시점 (초)
const BG_COLOR = 0xe6edef;          // 안개와 양옆 카드가 흐려지는 색 (CSS 배경과 맞춤)
const FLOOR_COLOR = 0xc8d2d5;       // 바닥 격자 선 색

// ---------- 렌더러, 씬, 카메라 ----------
const container = document.getElementById('container');

const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
// renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setPixelRatio(1.5);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.setClearColor(0x000000, 0);   // 씬 배경 투명 (뒤의 CSS 배경이 보임)
renderer.toneMapping = THREE.NeutralToneMapping;   // a_character와 같은 톤 (카드 셰이더에는 적용 안 됨)
container.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(BG_COLOR, 9, 30);

const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 100);
camera.position.set(0, 0, 11);   // 정면 (위에서 내려다보지 않도록 높이 0)
camera.lookAt(0, 0, 0);

// content-wrap이 화면 아래에서 올라오는 동안 카메라가 뒤(z)로 멀어짐 (스크롤에 맞춰 진행, 올리면 되돌아옴)
const CAM_DOWN = 3;   // 카메라가 내려가는 거리 (월드 단위, 화면에 보이는 카드 높이 기준 약 3/8)
const CAM_BACK = 5;   // 동시에 z축으로 멀어지는 거리 (처음 z 11 → 16)
gsap.to(camera.position, {
  // y: -CAM_DOWN,   // 아래로 내려가는 동작은 삭제 (z축으로 멀어지기만)
  z: camera.position.z + CAM_BACK,
  ease: 'none',
  scrollTrigger: { trigger: '.content-wrap', start: 'top bottom', end: 'top top', scrub: true },
});

// ---------- 캐릭터 (js/b_character.js) ----------
const character = createCharacter(scene, camera, renderer.domElement);

// ---------- 바닥 격자 ----------
// 카메라 앞쪽(z 8)부터 안쪽(z -30)까지만 선을 그림
function createFloor({ size = 2, halfX = 40, zNear = 8, zFar = -30 } = {}) {
  const points = [];
  for (let x = -halfX; x <= halfX; x += size) {
    points.push(x, 0, zNear, x, 0, zFar);         // 앞뒤 방향 선
  }
  for (let z = zNear; z >= zFar; z -= size) {
    points.push(-halfX, 0, z, halfX, 0, z);       // 좌우 방향 선
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  const mat = new THREE.LineBasicMaterial({ color: FLOOR_COLOR });
  return new THREE.LineSegments(geo, mat);
}
const FLOOR_CELL = 2;
const floor = createFloor({ size: FLOOR_CELL });
floor.position.y = FLOOR_Y;
// scene.add(floor);   // 바닥 격자 숨김 (다시 보이려면 주석 해제)

// ---------- 카드 셰이더 ----------
const vertexShader = /* glsl */ `
  uniform float uCurve;
  uniform float uWave;
  uniform float uFlat;            // 0 = 휨 적용, 1 = 평면 (호버한 카드)
  varying vec2 vUv;
  varying float vWorldX;

  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);

    // 가운데에서 멀어질수록 뒤로 휘어지게
    wp.z -= wp.x * wp.x * uCurve * (1.0 - uFlat);

    // 이동 속도에 따라 물결처럼 휨
    wp.z += sin(wp.x * 0.55 + uv.y * 1.2) * uWave * (1.0 - uFlat);

    vWorldX = wp.x;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const fragmentShader = /* glsl */ `
  uniform sampler2D uMap;
  uniform vec2 uSize;
  uniform float uRadius;
  uniform vec3 uBg;
  uniform vec2 uEdgeFade;         // x: 사라지기 시작하는 거리, y: 완전히 투명해지는 거리
  uniform vec3 uSideFade;         // x: 시작 거리, y: 끝 거리, z: 최대 흐림
  uniform float uFlat;            // 호버한 카드는 흐림 없이 또렷하게
  uniform float uOpacity;         // 인트로 등장용 투명도
  varying vec2 vUv;
  varying float vWorldX;

  float roundedBox(vec2 p, vec2 b, float r) {
    vec2 q = abs(p) - b + r;
    return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
  }

  void main() {
    vec2 p = (vUv - 0.5) * uSize;
    float d = roundedBox(p, uSize * 0.5, uRadius);
    float alpha = 1.0 - smoothstep(-0.01, 0.01, d);
    if (alpha <= 0.0) discard;

    vec4 tex = texture2D(uMap, vUv);

    // 가운데에서 멀수록 배경색 쪽으로 옅어지게
    float fade = smoothstep(uSideFade.x, uSideFade.y, abs(vWorldX)) * uSideFade.z * (1.0 - uFlat);

    // 반복 배치에서 카드가 반대편으로 넘어가는 지점 전에 완전히 투명하게
    alpha *= 1.0 - smoothstep(uEdgeFade.x, uEdgeFade.y, abs(vWorldX));
    alpha *= uOpacity;
    if (alpha <= 0.001) discard;

    gl_FragColor = vec4(mix(tex.rgb, uBg, fade), alpha);
    #include <colorspace_fragment>
  }
`;

// ---------- 카드 텍스처 (canvas에 PNG + 텍스트를 그려서 사용) ----------

const TEX_SCALE = 2;              // 선명도를 위해 원본의 2배 해상도로 그림
const TEX_W = 680 * TEX_SCALE;
const TEX_H = 828 * TEX_SCALE;
const FONT_FAMILY = '-apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", "Pretendard", sans-serif';

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

function roundRectPath(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

// PNG 위에 텍스트를 그린 canvas
function drawCard(ctx, img /* , { label, title } */) {
  const s = TEX_SCALE;
  ctx.clearRect(0, 0, TEX_W, TEX_H);
  ctx.drawImage(img, 0, 0, TEX_W, TEX_H);

}

const textureReady = [];
const textures = CARD_SOURCES.map((src, i) => {
  const canvas = document.createElement('canvas');
  canvas.width = TEX_W;
  canvas.height = TEX_H;
  const ctx = canvas.getContext('2d');

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = renderer.capabilities.getMaxAnisotropy();

  // 이미지와 폰트가 준비된 뒤 한 번만 그림 (문구가 바뀔 때만 다시 그리면 됨)
  textureReady.push(Promise.all([loadImage(src), document.fonts.ready]).then(([img]) => {
    drawCard(ctx, img /* , CARD_TEXTS[i % CARD_TEXTS.length] */);
    tex.needsUpdate = true;
  }));

  return tex;
});

// 휘어질 수 있도록 가로로 잘게 나눈 평면
const geometry = new THREE.PlaneGeometry(CARD_W, CARD_H, 32, 16);

const sharedUniforms = {
  uCurve: { value: CURVE },
  uWave: { value: 0 },
  uBg: { value: new THREE.Color(BG_COLOR) },
  uSideFade: { value: new THREE.Vector3(SIDE_FADE_START, SIDE_FADE_END, SIDE_FADE_MAX) },
  uEdgeFade: { value: new THREE.Vector2() },   // 아래에서 LOOP 기준으로 설정
};

const cards = [];
const total = CARD_COUNT;
for (let i = 0; i < total; i++) {
  const material = new THREE.ShaderMaterial({
    vertexShader,
    fragmentShader,
    transparent: true,
    uniforms: {
      ...sharedUniforms,
      uMap: { value: textures[i % textures.length] },
      uSize: { value: new THREE.Vector2(CARD_W, CARD_H) },
      uRadius: { value: RADIUS },
      uFlat: { value: 0 },
      uOpacity: { value: 0 },
    },
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = `card_${i + 1}`;
  mesh.userData.index = i;
  mesh.userData.focus = 0;        // 0 ~ 1, 호버 애니메이션 진행값
  scene.add(mesh);
  cards.push(mesh);
}

const STEP = CARD_W + GAP;
const LOOP = STEP * total;

// 카드 중심이 LOOP/2 에서 반대편으로 넘어가므로, 카드 가장자리까지 그보다 먼저 사라지게
sharedUniforms.uEdgeFade.value.set(LOOP / 2 - STEP * 4, LOOP / 2 - CARD_W);

// ---------- 첫 진입 인트로 ----------
// 1) 빈 화면에서 카드가 세로축 기준으로 비스듬히 선 채로 가운데에 한 장씩 나타남
// 2) 좌우로 이동하면서 원래 캐러셀 배치로 펼쳐짐
// 3) 캐릭터가 오른쪽에서 걸어 들어옴
// 인트로가 끝나기 전에는 휠, 드래그, 호버를 받지 않음
const intro = { started: false, done: false, t: 0, total: 0 };
const easeOutCubic = (x) => 1 - Math.pow(1 - x, 3);
const easeInOutCubic = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const wrapX = (v, size) => ((((v + size / 2) % size) + size) % size) - size / 2;

// 각 카드의 최종 위치 기준으로 등장 순서(왼쪽부터)와 펼침 순서(가운데부터)를 정함
{
  const byX = cards.map((m, i) => ({ m, x: wrapX(i * STEP, LOOP) })).sort((a, b) => a.x - b.x);
  byX.forEach(({ m }, rank) => { m.userData.appearDelay = rank * INTRO_APPEAR_GAP; });
  const byCenter = [...byX].sort((a, b) => Math.abs(a.x) - Math.abs(b.x));
  byCenter.forEach(({ m }, rank) => { m.userData.spreadDelay = rank * INTRO_SPREAD_GAP; });
}
const APPEAR_END = (total - 1) * INTRO_APPEAR_GAP + INTRO_APPEAR_TIME;
const SPREAD_START = APPEAR_END + INTRO_HOLD;
intro.total = SPREAD_START + (total - 1) * INTRO_SPREAD_GAP + INTRO_SPREAD_TIME;

// 카드 이미지가 모두 준비되면 시작
Promise.all(textureReady).then(() => { intro.started = true; });

// finalX: 원래 캐러셀 위치. 인트로 중의 위치/회전/투명도를 적용
function applyIntro(mesh, finalX) {
  const u = mesh.userData;
  const a = easeOutCubic(clamp01((intro.t - u.appearDelay) / INTRO_APPEAR_TIME));
  const p = easeInOutCubic(clamp01((intro.t - SPREAD_START - u.spreadDelay) / INTRO_SPREAD_TIME));

  const stackX = finalX * INTRO_STACK_SPREAD;
  const stackZ = -Math.abs(finalX) * INTRO_STACK_DEPTH;
  mesh.position.x = THREE.MathUtils.lerp(stackX, finalX, p);
  mesh.position.z = THREE.MathUtils.lerp(stackZ, 0, p);
  mesh.position.y = (1 - a) * -0.6;                       // 살짝 아래에서 떠오르며 나타남
  mesh.rotation.y = THREE.MathUtils.lerp(INTRO_STACK_ROT, 0, p);
  mesh.material.uniforms.uOpacity.value = a;
}

// ---------- 스크롤 (휠 + 드래그, 관성) ----------
let target = 0;
let current = 0;
let wave = 0;

/* [휠 사용 안 함] three.js 씬이 마우스 휠을 가져가지 않도록 주석 처리 (드래그로만 이동)
window.addEventListener(
  'wheel',
  (e) => {
    e.preventDefault();
    if (!intro.done) return;
    setHovered(null);
    // 세로 휠과 가로 휠 모두 가로 이동으로
    target += (Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY) * WHEEL_SPEED;
  },
  { passive: false }
);
*/

let dragging = false;
let lastX = 0;
container.addEventListener('pointerdown', (e) => {
  if (!intro.done) return;
  dragging = true;
  lastX = e.clientX;
  container.setPointerCapture(e.pointerId);
  container.classList.add('is-dragging');
  setHovered(null);
});
container.addEventListener('pointermove', (e) => {
  const r = container.getBoundingClientRect();   // 스크롤하면 컨테이너가 위로 올라가므로 화면 위치 기준으로 계산
  pointer.x = ((e.clientX - r.left) / r.width) * 2 - 1;
  pointer.y = -((e.clientY - r.top) / r.height) * 2 + 1;
  pointerInside = true;
  if (!dragging) {
    // 호버 판정은 마우스를 움직일 때만 (카드가 중앙으로 이동하는 동안 옆 카드로 연달아 넘어가지 않게)
    updateHover();
    return;
  }
  target -= (e.clientX - lastX) * DRAG_SPEED;
  lastX = e.clientX;
});
const endDrag = () => {
  dragging = false;
  container.classList.remove('is-dragging');
};
container.addEventListener('pointerup', endDrag);
container.addEventListener('pointercancel', endDrag);
container.addEventListener('pointerleave', () => {
  pointerInside = false;
  setHovered(null);
});

// ---------- 호버: 가운데 근처 카드를 중앙으로, 평면 + 확대 ----------
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
let pointerInside = false;
let hovered = null;

function setHovered(mesh) {
  if (mesh === hovered) return;
  hovered = mesh;
  container.classList.toggle('is-hovering', !!mesh);
  if (mesh) {
    // 이 카드가 x = 0 에 오도록 목표 위치를 옮김
    const xAtTarget = wrap(mesh.userData.index * STEP - target, LOOP);
    target += xAtTarget;
  }
}

function updateHover() {
  if (!intro.done || dragging || !pointerInside) return;
  raycaster.setFromCamera(pointer, camera);
  const hit = raycaster.intersectObjects(cards, false)[0];
  const mesh = hit ? hit.object : null;

  // 이미 호버 중인 카드 위에 있으면 유지, 새 카드는 가운데 근처일 때만
  if (mesh && (mesh === hovered || Math.abs(mesh.position.x) < STEP * HOVER_ZONE)) {
    setHovered(mesh);
  } else {
    setHovered(null);
  }
}

// ---------- 화면 크기 ----------
const SMALL_SCENE_W = 1024;          // 이 폭 이하 = 1024 모드
const SMALL_SCENE_SHIFT_Y = 0.1;     // 1024 모드에서 scene을 위로 올리는 양 (화면 높이 비율, 0.1 = 10%)
const MOBILE_SCENE_W = 480;          // 이 폭 이하 = 480 모드
const MOBILE_SCENE_ZOOM = 0.9;      // 480 모드 카드 크기 (카메라 줌, 1.15 = 15% 크게)
const MOBILE_SCENE_DROP_Y = 0;     // 480 모드에서 1024 모드 위치보다 scene을 내리는 양 (화면 높이 비율)
function resize() {
  const w = container.clientWidth;
  const h = container.clientHeight;
  renderer.setSize(w, h);
  camera.aspect = w / h;
  // 1024 모드: 화면에 그려지는 scene 전체를 SMALL_SCENE_SHIFT_Y(화면 높이 비율)만큼 위로 올림
  //   (setViewOffset으로 보는 영역만 아래로 옮김 → 카메라·물체 위치는 그대로, 레이캐스트도 같은 행렬을 쓰므로 그대로 맞음)
  // 480 모드: 카드를 MOBILE_SCENE_ZOOM만큼 크게, 위치는 1024 모드보다 MOBILE_SCENE_DROP_Y만큼 아래로
  const mobile = window.innerWidth <= MOBILE_SCENE_W;
  camera.zoom = mobile ? MOBILE_SCENE_ZOOM : 1;
  const shiftY = mobile ? SMALL_SCENE_SHIFT_Y - MOBILE_SCENE_DROP_Y
    : window.innerWidth <= SMALL_SCENE_W ? SMALL_SCENE_SHIFT_Y : 0;
  if (shiftY) camera.setViewOffset(w, h, 0, h * shiftY, w, h);
  else camera.clearViewOffset();
  camera.updateProjectionMatrix();
  character.layout();
}
resize();
window.addEventListener('resize', resize);

// ---------- 루프 ----------
const wrap = (v, size) => ((((v + size / 2) % size) + size) % size) - size / 2;

const clock = new THREE.Clock();

renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), 1 / 20);
  const prev = current;
  current += (target - current) * EASE;
  const velocity = current - prev;

  // 속도에 비례한 물결, 멈추면 천천히 펴짐
  const targetWave = THREE.MathUtils.clamp(velocity * 3.0, -WAVE_MAX, WAVE_MAX);
  wave += (targetWave - wave) * 0.1;
  sharedUniforms.uWave.value = wave;

  // 카드 위치: 끝없이 반복
  // 인트로 진행
  if (intro.started && !intro.done) {
    intro.t += dt;
    if (!intro.charEntered && intro.t >= SPREAD_START + CHAR_ENTER_AT) {
      intro.charEntered = true;
      character.enter();                                   // 카드가 펼쳐지기 시작하면 캐릭터 등장 (예전: 다 펼쳐진 뒤)
    }
    if (intro.t >= intro.total) {
      intro.done = true;
      cards.forEach((m) => { m.rotation.y = 0; m.position.y = 0; m.material.uniforms.uOpacity.value = 1; });
    }
  }

  cards.forEach((mesh, i) => {
    mesh.position.x = wrap(i * STEP - current, LOOP);

    if (!intro.done) {
      applyIntro(mesh, mesh.position.x);
      return;
    }

    // 호버 애니메이션: 평면화, 확대, 살짝 앞으로
    const f = mesh.userData.focus + ((mesh === hovered ? 1 : 0) - mesh.userData.focus) * HOVER_EASE;
    mesh.userData.focus = f;
    mesh.material.uniforms.uFlat.value = f;
    mesh.scale.setScalar(1 + (HOVER_SCALE - 1) * f);
    mesh.position.z = HOVER_Z * f;
    mesh.renderOrder = mesh === hovered ? 1 : 0;
  });

  // 바닥 격자도 함께 흐르게
  floor.position.x = -(current % FLOOR_CELL);

  character.update(dt);

  renderer.render(scene, camera);
});

// ---------- 1024 모드(≤1024px): 이미지 src를 _xl → _md로 교체 ----------
// 대상: #honor-banner (honor_xl/md), .dummy-content-block (content_wrap_xl/md), .app-footer img (app_footer_xl/md)
const MD_IMAGES = [...document.querySelectorAll('#honor-banner, .dummy-content-block, .app-footer img')]
  .map((img) => ({ img, base: img.getAttribute('src').replace(/_xl\.png$/, '') }));
// 480 모드(≤480px)에서는 XS_SELECTOR에 해당하는 이미지만 _xs로 교체 (나머지는 _md 유지)
const XS_SELECTOR = '#honor-banner, .dummy-content-block, .app-footer img';   // honor_xs.png, home_content_xs.png, app_footer_xs.png
const XS_SRC = { '.dummy-content-block': './img/type_a/home_content_xs.png' };   // 파일 이름이 {base}_xs.png 규칙과 다른 경우
const smallMQ = window.matchMedia('(max-width: 1024px)');
const xsMQ = window.matchMedia('(max-width: 480px)');
const applyMdImages = () => {
  MD_IMAGES.forEach(({ img, base }) => {
    const suffix = xsMQ.matches && img.matches(XS_SELECTOR) ? '_xs' : smallMQ.matches ? '_md' : '_xl';
    const xsSrc = suffix === '_xs' && Object.entries(XS_SRC).find(([sel]) => img.matches(sel))?.[1];
    img.src = xsSrc || `${base}${suffix}.png`;
    // _xs 파일이 아직 없으면(로드 실패) _md로 대신 표시
    img.onerror = suffix === '_xs' ? () => { img.onerror = null; img.src = `${base}_md.png`; } : null;
  });
};
smallMQ.addEventListener('change', applyMdImages);
xsMQ.addEventListener('change', applyMdImages);
applyMdImages();

// ---------- 480 모드(≤480px): .donate-panel을 donate_panel_xs.png로 교체 ----------
const donatePanel = document.querySelector('.donate-panel');
if (donatePanel) {
  const donateBase = donatePanel.getAttribute('src').replace(/\.png$/, '');   // ./img/type_a/donate_panel
  const mobileMQ = window.matchMedia('(max-width: 480px)');
  const applyDonateSrc = () => { donatePanel.src = `${donateBase}${mobileMQ.matches ? '_xs' : ''}.png`; };
  mobileMQ.addEventListener('change', applyDonateSrc);
  applyDonateSrc();
}
