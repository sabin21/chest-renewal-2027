import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { FaceExpression } from './faceExpression.js';
import { gsap } from 'gsap';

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
// 위치는 캐릭터 방향을 정한 뒤 아래 '[c_character] 주 조명 위치'에서 지정 (캐릭터 정면 오른쪽)
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
// 그림자 카메라 범위 (좁으면 그림자가 잘려 보임)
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
const pictUniforms = { uCurve: { value: PICT_CURVE }, uCurveX: { value: PICT_CURVE_X }, uWave: { value: PICT_WAVE }, uTime: { value: 0 }, uHoriz: { value: 0 } };
const pictVertex = /* glsl */ `
  uniform float uCurve;
  uniform float uCurveX;
  uniform float uWave;
  uniform float uTime;
  uniform float uHoriz;           // 0 = 세로 열(위아래로 흐름), 1 = 가로 줄(좌우로 흐름, 1024 모드). 그 사이 값은 바뀌는 중
  uniform float uOffsetY;         // 이 그림이 흐르는 방향의 벽 기준 위치 (매 프레임 갱신)
  varying vec2 vUv;
  varying float vY;
  void main() {
    vUv = uv;
    vec3 p = position;
    float y = mix(p.y, p.x, uHoriz) + uOffsetY;   // 흐르는 방향의 벽 기준 위치 (0 = 가운데)
    // [휨 효과 일단 주석 처리]
    // p.z -= y * y * uCurve;                              // 위아래로 멀수록 뒤로 휨
    // p.x -= y * y * uCurveX;                             // 위아래로 멀수록 왼쪽으로 휨 (활 모양)
    float w = sin(y * 0.9 - uTime) * uWave;             // 물결
    p.z += w;
    p.x += w * 0.6 * (1.0 - uHoriz);
    p.y += w * 0.6 * uHoriz;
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
// 기본: 세로 열 2개 (왼쪽 열은 위로, 오른쪽 열은 아래로)
// 1024 모드: 가로 줄 2개로 바꿈 (위 줄은 왼쪽으로, 아래 줄은 오른쪽으로). x = 열/줄의 가운데에서 떨어진 위치
const pictRows = [
  { x: -(PICT_SIZE + PICT_COL_GAP) / 2, dir: -1, start: 0, items: [] },         // 왼쪽 열 / 위 줄
  { x: (PICT_SIZE + PICT_COL_GAP) / 2, dir: 1, start: 6, items: [] },          // 오른쪽 열 / 아래 줄 (다른 그림부터 시작)
];
const isPictHoriz = () => innerWidth <= SMALL_VIEW_W;   // 1024 모드면 가로 줄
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
  // 가로 줄 정도: 1024 모드 첫 화면 = 1(가로 줄), 섹션 이동 모션 동안 0(세로 열)으로 바뀜. 넓은 화면은 항상 0
  const h = isPictHoriz() ? 1 - sec2.p : 0;
  pictUniforms.uHoriz.value = h;
  for (const row of pictRows) {
    row.offset += row.dir * PICT_SPEED * dt;
    row.items.forEach((m, k) => {
      const y = ((((k * PICT_STEP + row.offset) % PICT_LOOP) + PICT_LOOP) % PICT_LOOP) - PICT_LOOP / 2;
      // 세로 열 (row.x, -y): 위에서 아래로 1, 2, 3… / 가로 줄 (y, -row.x): 왼쪽에서 오른쪽으로 (위 줄 = 첫 번째 열)
      m.position.set(row.x + (y - row.x) * h, -y + (y - row.x) * h, 0);
      m.material.uniforms.uOffsetY.value = -y + 2 * y * h;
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

// [c_character] 주 조명 위치: 캐릭터가 바라보는 방향 기준
//   처음 상태: 정면 오른쪽 위 (캐릭터의 오른쪽 = 화면에서 볼 때 왼쪽) → 섹션 이동 후: 정면 왼쪽 위
// 섹션 이동 모션(sec2.p)에 맞춰 두 위치 사이를 부드럽게 옮김 (updateCharRoot에서 매 프레임)
const SUN_FRONT = 3;               // 캐릭터 앞쪽으로 떨어진 거리
const SUN_SIDE = 2.5;              // 캐릭터 옆으로 떨어진 거리
const SUN_HEIGHT = 4;              // 높이
// yaw: 캐릭터 방향 (yaw 0 = +Z), side: 1 = 캐릭터 오른쪽(모델의 -X), -1 = 캐릭터 왼쪽
function sunPosition(yaw, side, out) {
  return out.set(
    Math.sin(yaw) * SUN_FRONT - Math.cos(yaw) * SUN_SIDE * side,
    SUN_HEIGHT,
    Math.cos(yaw) * SUN_FRONT + Math.sin(yaw) * SUN_SIDE * side,
  );
}
sunPosition(Math.atan2(CAM_HOME.x, CAM_HOME.z) + CHAR_TURN, 1, sun.position);   // 처음 상태: 정면 오른쪽
scene.add(charRoot);

// [c_character] 바닥면: 캐릭터 발밑 중심에 깔린 밝은 회색 원판 (charRoot에 붙어 캐릭터와 같이 움직임)
// 지름 = 캐릭터 키 × FLOOR_SIZE (모델을 불러온 뒤 키를 알면 크기를 맞춤)
// 가장자리는 방사형 그라데이션으로 점점 투명해져 경계가 뚜렷하지 않음. 조명 영향 없이 정한 색 그대로 보이게 MeshBasicMaterial 사용
const FLOOR_COLOR = '#EDE7DD';     // 밝은 회색
const FLOOR_SIZE = 2;              // 지름 배율 (캐릭터 키의 2배)
const FLOOR_SOFT = 0.4;            // 가장자리에서 흐려지는 폭 (반지름 대비, 0.4 = 바깥쪽 40%에 걸쳐 투명해짐)
const floorCanvas = document.createElement('canvas');
floorCanvas.width = floorCanvas.height = 256;
{
  const g = floorCanvas.getContext('2d');
  const grad = g.createRadialGradient(128, 128, 0, 128, 128, 128);
  grad.addColorStop(0, FLOOR_COLOR);
  grad.addColorStop(1 - FLOOR_SOFT, FLOOR_COLOR);
  grad.addColorStop(1, FLOOR_COLOR + '00');        // 바깥 끝은 완전히 투명
  g.fillStyle = grad;
  g.fillRect(0, 0, 256, 256);
}
const floorTex = new THREE.CanvasTexture(floorCanvas);
floorTex.colorSpace = THREE.SRGBColorSpace;
const floor = new THREE.Mesh(
  new THREE.PlaneGeometry(1, 1),                   // 1×1 판 → scale로 지름을 맞춤 (원 모양은 텍스처가 만듦)
  new THREE.MeshBasicMaterial({ map: floorTex, transparent: true, depthWrite: false, toneMapped: false })
);
floor.rotation.x = -Math.PI / 2;
floor.renderOrder = -0.75;         // 뒤 그림 띠 다음, 캐릭터보다 먼저 그림
floor.visible = false;             // 키를 알기 전(모델 로드 전)에는 숨김
charRoot.add(floor);
// 바닥 그림자: 주 조명(sun)이 드리우는 캐릭터 그림자만 그리는 투명한 판 (바닥색은 위 floor가 담당)
// MeshBasicMaterial은 그림자를 받지 못하므로, 그림자만 받는 ShadowMaterial을 바닥 바로 위에 겹침
const FLOOR_SHADOW_OPACITY = 0.4;  // 그림자 진하기 (0 ~ 1, sun.shadow.intensity와 곱해짐)
const floorShadow = new THREE.Mesh(
  new THREE.CircleGeometry(0.5, 64),
  new THREE.ShadowMaterial({ opacity: FLOOR_SHADOW_OPACITY, depthWrite: false })
);
floorShadow.position.z = 0.001;    // 바닥과 겹쳐 깜빡이지 않게 살짝 위 (floor 기준 앞쪽 = 위쪽)
floorShadow.receiveShadow = true;
floorShadow.renderOrder = -0.7;    // 바닥 다음, 캐릭터보다 먼저 그림
floor.add(floorShadow);            // 바닥의 크기를 그대로 따라감 (floor 기준 좌표라 회전은 이미 적용됨)
const _camRight = new THREE.Vector3();
const _sunA = new THREE.Vector3(), _sunB = new THREE.Vector3();
// 매 프레임: 화면 너비의 CHAR_MOVE_X만큼 오른쪽, 몸 가운데 높이는 그대로 유지 (발 기준으로 줄어들면 아래로 처지므로 올려줌)
function updateCharRoot() {
  const dist = camera.position.distanceTo(camTarget);
  const viewH = 2 * dist * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) / viewZoom();
  const viewW = viewH * camera.aspect;
  _camRight.subVectors(camTarget, camera.position).cross(camera.up).setY(0).normalize();
  const p = sec2.p;                                   // 섹션 이동 진행도 (0 = 첫 화면 → 1 = 섹션 이동 후)
  const small = innerWidth <= SMALL_VIEW_W;           // 1024 모드: 첫 화면·섹션 이동 후의 캐릭터·그림 띠 크기와 위치를 따로 맞춤
  const lerp = THREE.MathUtils.lerp;

  // 캐릭터: 크기, 좌우 위치, 높이 (높이는 화면 높이 대비, 가운데 기준)
  const sc0 = CHAR_SCALE * (small ? SMALL_CHAR_SCALE : 1) * (innerWidth <= MOBILE_VIEW_W ? MOBILE_CHAR_SCALE : 1);   // 480 모드는 더 작게
  const sc1 = CHAR_SCALE * S2_CHAR_SCALE * (small ? SMALL_S2_CHAR_SCALE : 1) * (innerWidth <= MOBILE_VIEW_W ? MOBILE_S2_CHAR_SCALE : 1);   // 480 모드는 더 작게
  const sc = lerp(sc0, sc1, p);
  const cy0 = CHAR_MOVE_Y + (small ? SMALL_CHAR_MOVE_Y : 0);
  const cy1 = CHAR_MOVE_Y + (small ? SMALL_S2_CHAR_MOVE_Y : 0);
  charRoot.position.copy(_camRight).multiplyScalar(viewW * lerp(CHAR_MOVE_X, small ? SMALL_S2_CHAR_MOVE_X : S2_CHAR_MOVE_X, p));
  charRoot.scale.setScalar(sc);
  charRoot.position.y = (charRoot.userData.height || 0) * (1 - sc) / 2 + viewH * lerp(cy0, cy1, p);

  // 그림 띠: 벽은 캐릭터보다 멀리 있으므로 그 거리 기준으로 화면 너비·높이를 다시 계산
  const wallW = viewW * camera.position.distanceTo(pictWallBase) / dist;
  const wallH = wallW / camera.aspect;
  const horiz = isPictHoriz();
  const ps0 = small ? SMALL_PICT_SCALE : 1, ps1 = small ? SMALL_S2_PICT_SCALE : S2_PICT_SCALE;
  const px0 = horiz ? SMALL_PICT_MOVE_X : PICT_MOVE_X;
  const px1 = small ? SMALL_S2_PICT_MOVE_X : S2_PICT_MOVE_X;
  let py0 = 0, py1 = 0;                               // 벽 가운데 높이 (0 = 화면 가운데)
  if (horiz) {
    const half = PICT_SIZE + PICT_COL_GAP / 2;        // 가로 줄 2개 전체 높이의 절반 (크기 1일 때)
    py0 = wallH * (0.5 - SMALL_PICT_TOP) - half * ps0;          // 첫 화면: 위쪽 끝이 화면 위에서 SMALL_PICT_TOP
    // 섹션 이동 후는 세로 열로 돌아가 화면 왼쪽 가운데 높이 (py1 = 0)
  }
  pictWall.position.copy(pictWallBase).addScaledVector(_camRight, wallW * lerp(px0, px1, p));
  pictWall.position.y += lerp(py0, py1, p);
  pictWall.scale.setScalar(lerp(ps0, ps1, p));

  // 캐릭터는 이동하는 동안 Y축으로 한 바퀴 돎
  const turn1 = small ? SMALL_S2_CHAR_TURN : S2_CHAR_TURN;   // 섹션 이동 후 캐릭터 방향 (1024 모드는 따로)
  charRoot.rotation.y = THREE.MathUtils.lerp(CHAR_TURN, turn1, p) + S2_SPIN * p;

  // 주 조명: 처음 상태 캐릭터의 정면 오른쪽 → 섹션 이동 후 캐릭터의 정면 왼쪽
  const camYaw = Math.atan2(CAM_HOME.x, CAM_HOME.z);
  sunPosition(camYaw + CHAR_TURN, 1, _sunA);
  sunPosition(camYaw + turn1, -1, _sunB);
  sun.position.lerpVectors(_sunA, _sunB, p);
}

// ---------- [c_character] section-2 진입 연출 ----------
// section-1부터는 그림 띠가 작아지면서 화면 오른쪽으로, 캐릭터는 왼쪽으로 이동. section-0으로 돌아가면 되돌아감
const S2_CHAR_MOVE_X = -0.2;       // section-2에서 캐릭터 위치 (CHAR_MOVE_X와 같은 기준, 화면 너비 대비. 음수 = 가운데보다 왼쪽)
const PICT_MOVE_X = -0.08;         // 첫 화면에서 그림 띠 위치 (화면 너비 대비, 음수 = 왼쪽)
const SMALL_VIEW_W = 1024;          // 1024 모드 기준 폭 (이하)
const SMALL_PICT_MOVE_X = 0;       // 1024 모드 첫 화면에서 그림 띠(가로 줄) 좌우 위치 (화면 너비 대비, 0 = 원래 자리)
const SMALL_PICT_TOP = 0.1;        // 1024 모드 첫 화면에서 그림 띠(가로 줄) 위쪽 끝 위치 (화면 위에서부터, 화면 높이 대비. 0.1 = 10%)
const SMALL_PICT_SCALE = 0.8;      // 1024 모드 첫 화면에서 그림 띠 크기 배율
const SMALL_CHAR_SCALE = 1.6;      // 1024 모드 첫 화면에서 캐릭터 크기 배율 (1.2 = 20% 크게)
const SMALL_CHAR_MOVE_Y = -0.1;    // 1024 모드 첫 화면에서 캐릭터를 더 아래로 (화면 높이 대비)
const MOBILE_CHAR_SCALE = 0.8;     // 480 모드 첫 화면에서 캐릭터 크기 (1024 모드 첫 화면 크기 대비, 0.8 = 80%)
const MOBILE_S2_CHAR_SCALE = 0.7;  // 480 모드 섹션 이동 후 캐릭터 크기 (1024 모드 섹션 이동 후 크기 대비, 0.7 = 70%)
// 1024 모드 섹션 이동 후
const SMALL_S2_CHAR_SCALE = 0.6;   // 캐릭터 크기 (1024가 아닐 때 섹션 이동 후 크기 대비, 0.5 = 절반)
const SMALL_S2_CHAR_MOVE_Y = 0.425; // 캐릭터를 위로 (화면 높이 대비)
const SMALL_S2_CHAR_MOVE_X = 0.4; // 캐릭터 좌우 위치 (S2_CHAR_MOVE_X와 같은 기준, 화면 너비 대비. -0.2보다 가운데 쪽)
const SMALL_S2_CHAR_TURN = 0;      // 캐릭터 방향 (S2_CHAR_TURN과 같은 기준, 0 = 정면, 양수 = 화면에서 볼 때 오른쪽)
const SMALL_S2_PICT_MOVE_X = -0.2; // 그림 띠(세로 열로 돌아감) 좌우 위치 (화면 너비 대비, 음수 = 왼쪽)
const SMALL_S2_PICT_SCALE = 0.6;  // 그림 띠 크기 배율 (작게)
const S2_PICT_MOVE_X = 0.5;       // 섹션 이동 후 그림 띠 위치 (원래 자리 기준, 화면 너비 대비. 0.55에서 10% 왼쪽으로)
const S2_PICT_SCALE = 0.6;         // 그림 띠 크기 배율
const S2_CHAR_SCALE = 1.6;         // 섹션 이동 후 캐릭터 크기 배율 (처음 크기 대비. 기존 2배의 80%)
const S2_CHAR_TURN = THREE.MathUtils.degToRad(30);   // section-2 도착 후 캐릭터 방향 (양수 = 화면에서 볼 때 오른쪽)
const S2_SPIN = Math.PI * 2;       // 이동하면서 도는 각도 (한 바퀴, 음수면 반대 방향)
const S2_DURATION = 1.2;           // 이동 시간(초)
const sec2 = { p: 0 };
let sec2On = false;
function setSec2(on) {
  if (on === sec2On) return;
  sec2On = on;
  gsap.to(sec2, { p: on ? 1 : 0, duration: S2_DURATION, ease: 'power2.inOut', overwrite: true });
}
const SEC2_FROM = 1;               // 이 섹션(section-1)부터 이동한 상태, 그보다 앞(section-0)으로 돌아가면 되돌아감

// ---------- [c_character] 섹션 전환 ----------
// 섹션은 화면에 고정. 휠·키보드·터치로 한 섹션씩 넘기면, 지금 섹션의 요소는 위로 사라지고 다음 섹션의 요소가 아래에서 나타남
const SECTIONS = [...document.querySelectorAll('.content-wrap > .section')];

// 480 모드(화면 폭 480 이하)에서는 섹션 이미지(.title-full, .content-panel)를 작은 화면용(*_xs.png)으로 바꿈 (창 크기를 바꿔도 따라감)
const MOBILE_VIEW_W = 480;
const xsImages = [...document.querySelectorAll('.content-wrap .title-full, .content-wrap .content-panel')]
  .map((el) => ({ el, base: el.getAttribute('src').replace(/\.png$/, '') }));   // HTML에 적힌 기본 이미지 (확장자 제외)
const mobileMQ = matchMedia(`(max-width: ${MOBILE_VIEW_W}px)`);
const applyXsImages = () => {
  for (const { el, base } of xsImages) el.src = `${base}${mobileMQ.matches ? '_xs' : ''}.png`;
};
applyXsImages();
mobileMQ.addEventListener('change', applyXsImages);
const SEC_OUT_DUR = 0.45;      // 기존 요소가 사라지는 시간(s)
const SEC_IN_DUR = 0.7;        // 새 요소가 나타나는 시간(s)
const SEC_STAGGER = 0.08;      // 요소 사이 시차(s)
const SEC_SHIFT = 60;          // 요소가 위아래로 움직이는 거리(px)
const WHEEL_THRESHOLD = 30;    // 이만큼(누적 deltaY) 굴려야 섹션이 넘어감
const WHEEL_IDLE = 0.25;       // 휠이 이 시간(s) 동안 멈춰야 다음 휠 입력을 받음 (트랙패드 관성으로 여러 섹션이 넘어가는 것 방지)

let sectionIndex = 0;
let sectionTL = null;
const sectionItems = (el) => [...el.children];
SECTIONS.forEach((el, i) => el.classList.toggle('is-active', i === 0));   // 처음에는 section-0만 보임

function showSection(i) {
  i = gsap.utils.clamp(0, SECTIONS.length - 1, i);
  if (i === sectionIndex) return;
  const dir = i > sectionIndex ? 1 : -1;
  const from = SECTIONS[sectionIndex], to = SECTIONS[i];
  sectionIndex = i;
  setSec2(i >= SEC2_FROM);                         // 캐릭터·그림 띠 이동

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
  showSection(sectionIndex + Math.sign(wheelSum));
  wheelLocked = true; wheelSum = 0;
}, { passive: false });

// 키보드
addEventListener('keydown', (e) => {
  if (['ArrowDown', 'PageDown', ' '].includes(e.key)) { e.preventDefault(); showSection(sectionIndex + 1); }
  else if (['ArrowUp', 'PageUp'].includes(e.key)) { e.preventDefault(); showSection(sectionIndex - 1); }
  else if (e.key === 'Home') showSection(0);
  else if (e.key === 'End') showSection(SECTIONS.length - 1);
});

// 터치 스와이프 (위로 밀면 다음 섹션)
let touchY = null;
addEventListener('touchstart', (e) => { touchY = e.touches[0].clientY; }, { passive: true });
addEventListener('touchend', (e) => {
  if (touchY === null) return;
  const dy = touchY - e.changedTouches[0].clientY;
  if (Math.abs(dy) > 60) showSection(sectionIndex + Math.sign(dy));
  touchY = null;
}, { passive: true });

// ---------- 상태 ----------
const norm = (s) => s.replace(/[^a-z0-9]/gi, '').toLowerCase();
let model, face;
const bones = {};       // 정규화된 이름 → Bone
const rest = {};        // 정규화된 이름 → 기본 쿼터니언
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
  const bbox = new THREE.Box3().setFromObject(model);
  charRoot.userData.height = bbox.max.y - bbox.min.y;
  floor.scale.setScalar(charRoot.userData.height * FLOOR_SIZE);   // 바닥 지름 = 캐릭터 키 × FLOOR_SIZE
  floor.visible = true;
  charRoot.add(model);
  model.updateMatrixWorld(true);

  face = new FaceExpression(model);
  document.getElementById('loading')?.remove();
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
// 지금 자세에 회전을 더함 (마우스 바라보기에서 고개를 추가로 돌릴 때)
function turnBone(name, axis, angle) {
  const b = bones[norm(name)];
  if (b) b.quaternion.multiply(_q.setFromAxisAngle(axis, angle));
}

// 캐릭터 방향: 처음 카메라 위치를 정면으로 바라봄 (yaw 0 = +Z, 화면 앞쪽)
const CHAR_YAW = Math.atan2(CAM_HOME.x, CAM_HOME.z);

// 대기 동작: 숨쉬듯 살짝 들썩이고 고개를 천천히 움직임 (망토 본은 그대로 둠)
function animateIdle(t) {
  for (const k in bones) if (!k.startsWith('cloak')) bones[k].quaternion.copy(rest[k]);
  model.rotation.set(0, CHAR_YAW, 0);
  const s = Math.sin, b = s(t * 2.2);
  pose('spine', 0.03 * b);
  pose('head', 0.04 * s(t * 1.1), 0, 0.06 * s(t * 0.9));
  pose('upper_arm.L', -0.95 + 0.04 * b); pose('upper_arm.R', -0.95 + 0.04 * b);
  pose('forearm.L', -0.15); pose('forearm.R', -0.15);
  model.position.set(0, 0.004 * (b + 1), 0);
}

// ---------- 마우스 바라보기 ----------
// 마우스 위치 쪽으로 고개를 살짝 돌림
const LOOK_YAW = THREE.MathUtils.degToRad(40);       // 좌우 최대 각도
const LOOK_PITCH = THREE.MathUtils.degToRad(20);     // 위아래 최대 각도
const mouseNdc = new THREE.Vector2();                // 화면 기준 -1 ~ 1
const look = { x: 0, y: 0 };                         // 부드럽게 따라가는 현재 값
addEventListener('pointermove', (e) => mouseNdc.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1));
function updateLook(dt) {
  const k = 1 - Math.exp(-dt * 6);
  look.x += (mouseNdc.x - look.x) * k;
  look.y += (mouseNdc.y - look.y) * k;
  turnBone('head', Y, look.x * LOOK_YAW);            // 화면 왼쪽 = 캐릭터 오른쪽으로 고개
  turnBone('head', X, -look.y * LOOK_PITCH);         // 위쪽이면 고개를 듦
}

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

// ---------- 루프 ----------
const clock = new THREE.Clock();
const CHAR_ZOOM = 1.7;        // [c_character] 캐릭터가 보이는 크기 배율 (2 = 2배)
const SMALL_ZOOM = 0.7;       // [c_character] 1024 모드에서는 장면 전체를 이 배율로 더 작게 (0.7 = 70%)
const viewZoom = () => CHAR_ZOOM * (innerWidth <= SMALL_VIEW_W ? SMALL_ZOOM : 1);
const CHAR_SHIFT_X = 0.15;   // [c_character] 캐릭터를 화면 가운데에서 왼쪽으로 옮기는 정도 (화면 너비 대비, 0.3 = 30%)
function updateView() {
  // [c_character] 화면의 가운데 일부만 확대해서 보여줌 (CHAR_ZOOM배), 캐릭터는 화면 가운데에서 CHAR_SHIFT_X만큼 왼쪽
  const W = innerWidth, H = innerHeight;
  const w = W / viewZoom(), h = H / viewZoom();
  camera.setViewOffset(W, H, (W - w) / 2 + CHAR_SHIFT_X * w, (H - h) / 2, w, h);
}

renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), 1 / 20);
  updatePicts(dt);   // 뒤 그림 띠 이동
  if (model) {
    animTime += dt;
    animateIdle(animTime);
    updateLook(dt);
    face.update(dt);
  }
  updateView();
  updateCharRoot();   // [c_character] 캐릭터 크기·위치
  camera.lookAt(camTarget);
  renderer.render(scene, camera);
});
