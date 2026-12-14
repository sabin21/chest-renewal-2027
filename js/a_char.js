import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { FaceExpression } from './faceExpression.js';

// ==========================================================
// b_home 캐릭터: a_character와 같은 character.glb
// 뷰포트 아래쪽에 서 있다가, 일정 시간마다 좌우로 걸어서 이동
// 걷기/대기 자세는 js/main.js(a_character)의 walkPose, idle을 그대로 옮김
// ==========================================================

// ---------- 설정 ----------
const MODEL_URL = './assets/character.glb';
const CHAR_Z = 5.0;              // 캐릭터가 서는 깊이 (카드는 z 0, 카메라는 z 11)
const CHAR_HEIGHT = 0.9;         // 화면 속 캐릭터 키 (월드 단위)
const SMALL_VIEW_W = 1024;       // 이 폭 이하 = 1024 모드
const SMALL_CHAR_SCALE = 1.1;    // 1024 모드 캐릭터 크기 배율 (1.1 = 10% 크게)
const MOBILE_VIEW_W = 480;       // 이 폭 이하 = 480 모드
const MOBILE_CHAR_SCALE = 0.7;   // 480 모드 캐릭터 크기 (1024 모드 크기 대비, 0.7 = 70%)
const MOBILE_CHAR_DROP = -0.08;    // 480 모드에서 캐릭터를 내리는 양 (화면 높이 비율, 카드가 내려가는 양과 같게)
const BOTTOM_MARGIN = 0.02;      // 뷰포트 아래 끝에서 발까지 띄울 거리 (월드 단위, 바닥 바로 위)
const LIFT_RATIO = 0.07;         // 캐릭터를 화면 높이 대비 이만큼 더 올림 (0.07 = 7%)
const SIDE_MARGIN = 1.0;         // 좌우 끝에서 이 거리 안쪽까지만 걸어감
const SIDE_MARGIN_RATIO = 0.15;  // 좌우 여백 최대값 (화면 폭 비율) → 좁은 화면에서는 SIDE_MARGIN 대신 이 값
const IDLE_TIME = [2.5, 4.5];    // 멈춰 서 있는 시간 범위 (초)
const WALK_SPEED = 1.1;          // 걷는 속도 (월드 단위/초)
const MIN_STEP = 2.0;            // 한 번에 최소로 걸어가는 거리
const MAX_STEP = 6.0;            // 한 번에 최대로 걸어가는 거리
const TURN_SPEED = 8;            // 방향 전환 속도 (rad/초)
const ENTER_FROM = 1.2;          // 등장할 때 화면 오른쪽 끝에서 이만큼 바깥에서 출발
const ENTER_TO = 0.35;           // 등장해서 멈출 위치 (오른쪽 걷기 범위의 비율, 0 = 가운데)
const NAME_TAG_URL = './img/type_a/character_name_tag.png';   // 캐릭터에 호버하면 머리 위에 뜨는 이름표
const CLICK_URL = './a_character.html';   // 캐릭터를 클릭하면 이동할 페이지
const NAME_TAG_GAP = 0;          // 머리 꼭대기와 이름표 사이 간격 (px, 음수면 머리와 겹침)

const norm = (s) => s.replace(/[^a-z0-9]/gi, '').toLowerCase();
const angleTo = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
const rand = (a, b) => a + Math.random() * (b - a);
const _q = new THREE.Quaternion();
const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);

export function createCharacter(scene, camera, dom) {
  const root = new THREE.Group();          // 위치/방향은 root, 크기는 model
  root.name = 'character';
  scene.add(root);

  // 캐릭터용 조명 (카드는 조명을 쓰지 않는 셰이더라 영향 없음)
  const hemi = new THREE.HemisphereLight(0xffffff, 0xd8cfc2, 1.6);
  const sun = new THREE.DirectionalLight(0xffffff, 2.2);
  sun.position.set(2, 4, CHAR_Z + 3);
  scene.add(hemi, sun);

  let model = null, face = null;
  const bones = {}, rest = {};
  let footOffset = 0;

  // ---------- 호버 이름표 ----------
  // 캐릭터를 감싸는 투명 판정 상자에 마우스가 올라가면 머리 위에 이름표(img)를 보여줌
  const hit = new THREE.Mesh(
    new THREE.BoxGeometry(CHAR_HEIGHT * 0.7, CHAR_HEIGHT, CHAR_HEIGHT * 0.7),
    new THREE.MeshBasicMaterial({ visible: false }),
  );
  hit.position.y = CHAR_HEIGHT / 2;
  root.add(hit);
  const tag = document.createElement('img');
  tag.src = NAME_TAG_URL;
  tag.className = 'char-name-tag';
  tag.alt = '';
  document.body.appendChild(tag);
  const _tagRay = new THREE.Raycaster(), _mouse = new THREE.Vector2();
  let mouseIn = false, hovering = false, tagRect = null;
  // 캔버스 위치·크기는 화면 크기가 바뀔 때만 다시 읽음 (매 프레임 읽으면 레이아웃을 다시 계산해서 프레임이 떨림)
  const readRect = () => { tagRect = (dom || document.body).getBoundingClientRect(); };
  addEventListener('resize', readRect);
  addEventListener('scroll', readRect, { passive: true });   // 스크롤하면 캔버스가 위로 올라가므로 다시 읽음
  addEventListener('pointermove', (e) => {
    if (!tagRect) readRect();
    _mouse.set(((e.clientX - tagRect.left) / tagRect.width) * 2 - 1, -((e.clientY - tagRect.top) / tagRect.height) * 2 + 1);
    mouseIn = true;
  });
  document.addEventListener('pointerleave', () => { mouseIn = false; });
  // 캐릭터 클릭 → a_character.html 이동 (카드 드래그와 구분: 누른 자리에서 거의 안 움직였을 때만)
  let downX = 0, downY = 0, downOnChar = false;
  addEventListener('pointerdown', (e) => { downX = e.clientX; downY = e.clientY; downOnChar = hovering; });
  addEventListener('pointerup', (e) => {
    if (downOnChar && hovering && Math.hypot(e.clientX - downX, e.clientY - downY) < 6) location.href = CLICK_URL;
  });
  const _head = new THREE.Vector3();
  function updateTag() {
    let on = false;
    if (mouseIn && root.visible) {
      _tagRay.setFromCamera(_mouse, camera);
      on = _tagRay.intersectObject(hit, false).length > 0;
    }
    if (on !== hovering) {                                                         // 바뀔 때만 클래스·커서 변경
      hovering = on;
      tag.classList.toggle('is-on', on);
      const box = dom?.parentElement;                                              // 커서는 캔버스 컨테이너에 (클래스보다 우선)
      if (box) box.style.cursor = on ? 'pointer' : '';
    }
    if (!hovering) return;                                                         // 보일 때만 위치 갱신
    if (!tagRect) readRect();
    // 머리 꼭대기를 화면 좌표로 바꿔 이름표 위치 지정 (걷기 흔들림은 빼고 발 기준 고정 높이로)
    _head.set(0, CHAR_HEIGHT, 0);
    root.localToWorld(_head);
    _head.project(camera);
    const x = tagRect.left + (_head.x + 1) / 2 * tagRect.width;
    const y = tagRect.top + (1 - _head.y) / 2 * tagRect.height - NAME_TAG_GAP;
    tag.style.transform = `translate3d(${x}px, ${y}px, 0) translate(-50%, -100%)`;   // left/top 대신 transform (레이아웃 재계산 없음)
  }

  const state = {
    x: 0, yaw: 0, yawTarget: 0,
    mode: 'hidden',                 // 'hidden' | 'idle' | 'walk'
    entering: false,                // 오른쪽에서 걸어 들어오는 중
    pendingEnter: false,            // 모델 로드 전에 enter()가 불린 경우
    rightEdge: 4,
    timer: rand(...IDLE_TIME),
    targetX: 0,
    phase: 0, t: 0,
    groundY: 0, minX: -3, maxX: 3,
  };

  new GLTFLoader().load(MODEL_URL, (gltf) => {
    model = gltf.scene;
    model.traverse((o) => {
      if (o.isMesh) o.frustumCulled = false;
      if (o.isBone) { bones[norm(o.name)] = o; rest[norm(o.name)] = o.quaternion.clone(); }
    });

    // 키를 CHAR_HEIGHT에 맞추고, 발바닥이 root 원점에 오도록
    const box = new THREE.Box3().setFromObject(model);
    const s = CHAR_HEIGHT / (box.max.y - box.min.y);
    model.scale.setScalar(s);
    footOffset = -box.min.y * s;
    model.position.y = footOffset;

    root.add(model);
    root.visible = false;
    face = new FaceExpression(model);
    layout();
    if (state.pendingEnter) enter();
  }, undefined, (err) => console.error('캐릭터를 불러오지 못했어요', err));

  // ---------- 뷰포트 아래 끝 / 좌우 끝 계산 ----------
  const _ray = new THREE.Raycaster();
  const _plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -CHAR_Z);   // z = CHAR_Z 평면
  const _hit = new THREE.Vector3();
  const _ndc = new THREE.Vector2();
  function hitAt(nx, ny) {
    _ray.setFromCamera(_ndc.set(nx, ny), camera);
    return _ray.ray.intersectPlane(_plane, _hit) ? _hit.clone() : null;
  }

  // 화면 크기가 바뀔 때마다 호출 (camera.updateProjectionMatrix() 다음에)
  function layout() {
    // 캐릭터 크기 (발 기준): 1024 모드 SMALL_CHAR_SCALE, 480 모드는 거기에 MOBILE_CHAR_SCALE을 더 곱함
    root.scale.setScalar((window.innerWidth <= SMALL_VIEW_W ? SMALL_CHAR_SCALE : 1)
      * (window.innerWidth <= MOBILE_VIEW_W ? MOBILE_CHAR_SCALE : 1));
    camera.updateMatrixWorld();
    // setViewOffset으로 화면을 옮긴 경우(a_home 1024 모드) 옮기기 전 화면 기준으로 계산 → 캐릭터도 scene과 함께 이동
    const offset = camera.view && camera.view.enabled;
    if (offset) { camera.view.enabled = false; camera.updateProjectionMatrix(); }
    const bottom = hitAt(0, -1);
    const left = hitAt(-1, -1), right = hitAt(1, -1);
    const top = hitAt(0, 1);
    if (offset) { camera.view.enabled = true; camera.updateProjectionMatrix(); }
    if (!bottom || !left || !right) return;
    const viewH = top ? top.y - bottom.y : 0;                // 캐릭터 깊이(CHAR_Z)에서 보이는 화면 높이
    state.groundY = bottom.y + BOTTOM_MARGIN + viewH * LIFT_RATIO
      - (window.innerWidth <= MOBILE_VIEW_W ? viewH * MOBILE_CHAR_DROP : 0);   // 480 모드: 카드와 함께 아래로
    state.rightEdge = right.x;
    // 좌우 여백: 화면이 좁으면(480 모드) 화면 폭 비율로 줄임 → 걸어 다닐 공간 확보
    const margin = Math.min(SIDE_MARGIN, (right.x - left.x) * SIDE_MARGIN_RATIO);
    state.minX = left.x + margin;
    state.maxX = right.x - margin;
    if (state.minX > state.maxX) state.minX = state.maxX = 0;
    if (state.entering || state.mode === 'hidden') return;   // 등장 중에는 위치를 건드리지 않음
    state.x = THREE.MathUtils.clamp(state.x, state.minX, state.maxX);
    state.targetX = THREE.MathUtils.clamp(state.targetX, state.minX, state.maxX);
  }

  // ---------- 자세 ----------
  function pose(name, x = 0, y = 0, z = 0) {
    const k = norm(name), b = bones[k];
    if (!b) return;
    b.quaternion.copy(rest[k]);
    if (x) b.quaternion.multiply(_q.setFromAxisAngle(X, x));
    if (y) b.quaternion.multiply(_q.setFromAxisAngle(Y, y));
    if (z) b.quaternion.multiply(_q.setFromAxisAngle(Z, z));
  }

  function resetPose() {
    for (const k in bones) if (!k.startsWith('cloak')) bones[k].quaternion.copy(rest[k]);
  }

  // main.js idle
  function idlePose(t) {
    const b = Math.sin(t * 2.2);
    pose('spine', 0.03 * b);
    pose('head', 0.04 * Math.sin(t * 1.1), 0, 0.06 * Math.sin(t * 0.9));
    pose('upper_arm.L', -0.95 + 0.04 * b); pose('upper_arm.R', -0.95 + 0.04 * b);
    pose('forearm.L', -0.15); pose('forearm.R', -0.15);
    return 0.004 * (b + 1);                  // 몸이 살짝 들썩이는 높이 (모델 원래 크기 기준)
  }

  // main.js walkPose
  function walkPose(w) {
    const s = Math.sin;
    pose('leg.L', -0.5 * s(w)); pose('leg.R', 0.5 * s(w));
    pose('foot.L', 0.25 * Math.max(0, s(w))); pose('foot.R', 0.25 * Math.max(0, -s(w)));
    pose('upper_arm.L', -0.95, 0, 0.45 * s(w));
    pose('upper_arm.R', -0.95, 0, 0.45 * s(w));
    pose('forearm.L', -0.15); pose('forearm.R', -0.15);
    pose('spine', 0.08, 0.06 * s(w));
    pose('head', -0.04, 0, 0.05 * s(w));
    return 0.02 * Math.abs(s(w));
  }

  // ---------- 행동: 서 있기 → 좌우로 걷기 → 서 있기 ----------
  function pickTarget() {
    // 현재 위치에서 MIN_STEP ~ MAX_STEP 만큼, 갈 수 있는 쪽으로
    // 걸을 수 있는 범위가 좁으면(480 모드) 걷는 거리도 범위에 맞춰 줄임
    const range = state.maxX - state.minX;
    const dir = Math.random() < 0.5 ? -1 : 1;
    const dist = rand(Math.min(MIN_STEP, range * 0.4), Math.min(MAX_STEP, range * 0.8));
    let tx = state.x + dir * dist;
    if (tx < state.minX || tx > state.maxX) tx = state.x - dir * dist;   // 막히면 반대쪽
    return THREE.MathUtils.clamp(tx, state.minX, state.maxX);
  }

  // 화면 오른쪽 바깥에서 걸어 들어옴
  function enter() {
    if (!model) { state.pendingEnter = true; return; }
    state.pendingEnter = false;
    state.x = state.rightEdge + ENTER_FROM;
    state.yaw = state.yawTarget = -Math.PI / 2;           // 처음부터 왼쪽을 보고 걸어옴
    state.targetX = state.maxX * ENTER_TO;
    state.mode = 'walk';
    state.entering = true;
    root.visible = true;
  }

  function update(dt) {
    if (!model || state.mode === 'hidden') return;
    state.t += dt;

    if (state.mode === 'idle') {
      state.yawTarget = 0;                                  // 서 있을 때는 정면
      state.timer -= dt;
      if (state.timer <= 0) {
        state.targetX = pickTarget();
        if (Math.abs(state.targetX - state.x) > Math.min(0.3, (state.maxX - state.minX) * 0.1)) {
          state.mode = 'walk';
          face?.set('default');
        } else {
          state.timer = rand(...IDLE_TIME);
        }
      }
    } else {
      const dx = state.targetX - state.x;
      state.yawTarget = dx > 0 ? Math.PI / 2 : -Math.PI / 2;   // 진행 방향을 바라봄
      // 몸을 다 돌린 뒤에 앞으로 나아감
      const facing = Math.max(0, Math.cos(angleTo(state.yaw, state.yawTarget)));
      const step = Math.min(Math.abs(dx), WALK_SPEED * facing * dt);
      state.x += Math.sign(dx) * step;
      state.phase += dt * 7 * Math.max(0.35, facing);
      if (Math.abs(state.targetX - state.x) < 0.01) {         // 도착
        state.mode = 'idle';
        state.entering = false;
        state.timer = rand(...IDLE_TIME);
        // 웃는 표정은 쓰지 않음 (도착해도 기본 표정 유지)
        // face?.set('happy');
        // setTimeout(() => face?.set('default'), 1200);
      }
    }

    state.yaw += THREE.MathUtils.clamp(angleTo(state.yaw, state.yawTarget), -TURN_SPEED * dt, TURN_SPEED * dt);

    resetPose();
    const bob = state.mode === 'walk' ? walkPose(state.phase) : idlePose(state.t);
    root.position.set(state.x, state.groundY, CHAR_Z);
    root.rotation.y = state.yaw;
    model.position.y = footOffset + bob * model.scale.y;
    face.update(dt);
    root.updateMatrixWorld();
    updateTag();
  }

  return { root, update, layout, enter };
}
