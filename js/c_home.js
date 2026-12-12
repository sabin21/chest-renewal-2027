// ==========================================================
// c_home: 드래그·휠로 상하좌우로 끝없이 이어지는 카드 그리드
// (레퍼런스: 197historiasilustradas.com 의 그리드 화면)
// ==========================================================

// ---------- 설정 ----------
// 카드 이미지 비율: 3x4·1x1은 정해진 수, 나머지는 4x3·16x9 랜덤 (새로고침할 때마다 섞임)
const SHAPES = [
  { name: '4x3', w: 400, h: 300 },
  { name: '3x4', w: 360, h: 480 },   // 3:4 유지, 기본 너비 360
  { name: '16x9', w: 400, h: 225 },
  { name: '1x1', w: 400, h: 400 },
  { name: 'donate', w: 360, h: 480 },   // donate_panel.png (702×936, 3:4), 3x4 카드와 같은 크기
];
// 화면 폭에 따라 카드 크기와 카드 사이 간격(GAP_X/GAP_Y)을 같은 비율로 줄임
//   1024px 이하: 30% 줄임 (0.7, 480px 이하도 같은 크기)
// 페이지를 열 때 한 번만 판단 (창 크기를 바꾼 뒤엔 새로고침해야 반영)
const CARD_SCALE = innerWidth <= 1024 ? 0.7 : 1;
for (const s of SHAPES) { s.w = Math.round(s.w * CARD_SCALE); s.h = Math.round(s.h * CARD_SCALE); }
// true: 3x4 카드만 사용 (기부 카드 1장은 그대로 가운데), false: 여러 비율 섞어서 사용
const ONLY_3x4 = true;
const USED_SHAPES = ONLY_3x4 ? SHAPES.filter((s) => s.name === '3x4') : SHAPES;
const CARD_W = Math.max(...USED_SHAPES.map((s) => s.w));   // 한 칸 크기 = 쓰는 카드 중 가장 큰 카드 기준
const CARD_H = Math.max(...USED_SHAPES.map((s) => s.h));
const GAP_X = Math.round(60 * CARD_SCALE);   // 카드 사이 가로 간격 (기본 60px, 화면 폭에 따라 줄어듦)
const GAP_Y = Math.round(50 * CARD_SCALE);   // 카드 사이 세로 간격 (기본 50px, 화면 폭에 따라 줄어듦)
const STAGGER = 0.35;          // 홀수 열을 아래로 내리는 정도 (한 칸 높이 대비)
const COLS = 8;                // 반복되는 한 묶음의 열·행 수 (화면보다 크게)
const ROWS = 4;                // 총 카드 수 = COLS × ROWS = 32
// 4x3 카드 이미지 (hero_notice와 story를 번갈아 순서대로 돌아가며 사용)
const IMAGES = [1, 2, 3, 4].flatMap((n) => [`img/type_c/hero_notice_${n}.png`, `img/type_c/story_${n}.png`]);
// 3x4 카드 전용 이미지 (3x4 카드에 순서대로 돌아가며 사용)
const IMAGES_3x4 = [
  ...Array.from({ length: 7 }, (_, k) => `img/type_c/card_project_c_${k + 1}.png`),   // card_project_c_1~7
  ...Array.from({ length: 4 }, (_, k) => `img/type_c/notice_${k + 1}.png`),           // notice_1~4
  ...Array.from({ length: 6 }, (_, k) => `img/type_c/story_${k + 1}.png`),            // story_1~6
];
// banner_honor는 중요해서 기부 카드 바로 옆 칸(HONOR_CELL)에 1장만 고정
// 새로고침할 때마다 이미지 순서를 섞음 (17장을 다 쓴 뒤 같은 순서로 반복)
for (let k = IMAGES_3x4.length - 1; k > 0; k--) {
  const j = Math.floor(Math.random() * (k + 1));
  [IMAGES_3x4[k], IMAGES_3x4[j]] = [IMAGES_3x4[j], IMAGES_3x4[k]];
}
// 16x9 카드 전용 이미지 (16x9 카드에 순서대로 돌아가며 사용)
const IMAGES_16x9 = Array.from({ length: 4 }, (_, k) => `img/type_c/video_${k + 1}.png`);   // video_1~4
const COUNT_16x9 = 4;          // 16x9 카드 수 (종류마다 1장씩)
// 1x1 카드 이미지 (COUNT_1x1장 반복)
const IMAGE_1x1 = 'img/type_c/banner_honor.png';
const COUNT_1x1 = 1;
// 기부 카드: 항상 처음 화면 가운데에 오는 1장
const USE_DONATE = true;    // 기부 카드 사용 여부 (처음 로드할 때 화면 가운데)
const IMAGE_DONATE = 'img/type_c/donate_panel.png';
const DONATE_CELL = { c: 4, r: 2 };   // 기부 카드가 들어갈 칸 (짝수 열이라 엇갈림 없음)
const IMAGE_HONOR = 'img/type_c/banner_honor.png';
const HONOR_CELL = { c: 5, r: 2 };    // banner_honor 칸: 기부 카드 바로 오른쪽
const DRAG_EASE = 0.12;        // 목표 위치를 따라가는 부드러움 (작을수록 미끄러짐)
const WHEEL_SPEED = 1;
const INTRO_STEP = 25;         // 카드가 하나씩 나타나는 간격(ms)

const STEP_X = CARD_W + GAP_X;
const STEP_Y = CARD_H + GAP_Y;
const TOTAL_W = COLS * STEP_X;
const TOTAL_H = ROWS * STEP_Y;

const viewport = document.getElementById('gridViewport');
const grid = document.getElementById('grid');

// ---------- 카드 만들기 ----------
// 카드 비율 목록: 3x4는 전체의 RATIO_3x4 이상(32개 중 13개), 1x1은 COUNT_1x1개, 16x9는 COUNT_16x9개, 나머지는 4x3, 순서는 섞음
const RATIO_3x4 = 0.4;
const TOTAL = COLS * ROWS;
const count3x4 = Math.ceil(TOTAL * RATIO_3x4);
const shapeOf = (name) => SHAPES.find((s) => s.name === name);
const shapeList = Array.from({ length: TOTAL }, (_, k) =>
  ONLY_3x4 ? (USE_DONATE && k === 0 ? shapeOf('donate') : shapeOf('3x4'))
  : k < count3x4 ? shapeOf('3x4')
    : k < count3x4 + COUNT_1x1 ? shapeOf('1x1')
    : k < count3x4 + COUNT_1x1 + COUNT_16x9 ? shapeOf('16x9')
    : k < count3x4 + COUNT_1x1 + COUNT_16x9 + 1 ? shapeOf('donate')
    : shapeOf('4x3'));
for (let k = shapeList.length - 1; k > 0; k--) {
  const j = Math.floor(Math.random() * (k + 1));
  [shapeList[k], shapeList[j]] = [shapeList[j], shapeList[k]];
}
// 기부 카드는 DONATE_CELL 칸으로 옮김
const DONATE_INDEX = DONATE_CELL.r * COLS + DONATE_CELL.c;
const di = shapeList.findIndex((s) => s.name === 'donate');
if (di >= 0) [shapeList[di], shapeList[DONATE_INDEX]] = [shapeList[DONATE_INDEX], shapeList[di]];

const cards = [];
let n3x4 = 0;   // 3x4 카드 이미지 순번
let n16x9 = 0;  // 16x9 카드 이미지 순번
let n4x3 = 0;   // 4x3 카드 이미지 순번
for (let r = 0; r < ROWS; r++) {
  for (let c = 0; c < COLS; c++) {
    const i = r * COLS + c;
    const shape = shapeList[i];
    const isHonor = r === HONOR_CELL.r && c === HONOR_CELL.c && shape.name === '3x4';
    const src = isHonor ? IMAGE_HONOR
      : shape.name === '3x4' ? IMAGES_3x4[n3x4++ % IMAGES_3x4.length]
      : shape.name === '16x9' ? IMAGES_16x9[n16x9++ % IMAGES_16x9.length]
      : shape.name === '1x1' ? IMAGE_1x1
      : shape.name === 'donate' ? IMAGE_DONATE
      : IMAGES[n4x3++ % IMAGES.length];
    const el = document.createElement('a');
    el.className = `card is-${shape.name}`;
    el.style.width = `${shape.w}px`;
    el.href = '';
    el.draggable = false;
    el.innerHTML = `
      <div class="card-thumb" style="width:${shape.w}px;height:${shape.h}px"><img src="${src}" alt="" draggable="false" /></div>`;
    el.addEventListener('click', (e) => e.preventDefault());   // 링크 동작은 아직 없음
    grid.appendChild(el);
    // 칸 안에서 가로는 가운데, 세로는 아래쪽 정렬 (작은 카드도 칸 사이 간격이 일정하게 보이도록)
    const ox = (CARD_W - shape.w) / 2, oy = CARD_H - shape.h;
    cards.push({ el, donate: shape.name === 'donate', bx: c * STEP_X + ox, by: r * STEP_Y + oy + (c % 2) * STEP_Y * STAGGER });
  }
}

// ---------- 이동 (드래그 + 휠, 관성) ----------
// 처음에는 기부 카드 칸의 가운데가 화면 가운데에 오도록
let tx = innerWidth / 2 - (DONATE_CELL.c * STEP_X + CARD_W / 2);
let ty = innerHeight / 2 - (DONATE_CELL.r * STEP_Y + CARD_H / 2 + (DONATE_CELL.c % 2) * STEP_Y * STAGGER);
let x = tx, y = ty;
let drag = null;

viewport.addEventListener('pointerdown', (e) => {
  drag = { px: e.clientX, py: e.clientY, moved: 0 };
  viewport.setPointerCapture(e.pointerId);
});
viewport.addEventListener('pointermove', (e) => {
  if (!drag) return;
  const dx = e.clientX - drag.px, dy = e.clientY - drag.py;
  drag.px = e.clientX; drag.py = e.clientY;
  drag.moved += Math.abs(dx) + Math.abs(dy);
  if (drag.moved > 4) viewport.classList.add('is-dragging');   // 살짝 움직인 건 클릭으로 처리
  tx += dx; ty += dy;
});
const endDrag = () => { drag = null; viewport.classList.remove('is-dragging'); };
viewport.addEventListener('pointerup', endDrag);
viewport.addEventListener('pointercancel', endDrag);
viewport.addEventListener('wheel', (e) => {
  e.preventDefault();
  tx -= e.deltaX * WHEEL_SPEED;
  ty -= e.deltaY * WHEEL_SPEED;
}, { passive: false });

// ---------- 처음 등장 (레퍼런스처럼) ----------
// 1) 화면 가운데에 작은 카드들이 INTRO_ROWS 모양(3·4·3)으로 하나씩 나타남
// 2) 잠시 뒤 작은 카드들이 커지면서 각자 그리드 자리로 이동하고, 나머지 카드는 가까운 것부터 나타남
// 처음 등장하는 동안은 드래그·휠 입력을 막음
const INTRO_ROWS = [3, 4, 3];    // 처음 작게 보이는 카드 배치 (줄마다 카드 수)
const INTRO_COUNT = INTRO_ROWS.reduce((a, b) => a + b, 0);   // 총 10개
const INTRO_SCALE = 0.2;         // 처음 크기 (기본 대비)
const INTRO_GAP = 16;            // 작은 카드 사이 간격(px)
const INTRO_APPEAR = 180;        // 작은 카드가 하나씩 나타나는 간격(ms)
const INTRO_HOLD = 600;          // 다 나타난 뒤 기다리는 시간(ms)
const INTRO_MOVE = 1400;         // 그리드로 펼쳐지는 시간(ms)
const intro = { active: true, start: 0, t: 0, cards: [] };
const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

// ---------- 매 프레임: 위치 계산 (화면 밖으로 나간 카드는 반대편으로 넘겨서 끝없이 이어짐) ----------
const wrap = (v, size) => ((v % size) + size) % size;
function gridPos(c) {
  return [wrap(c.bx + x + STEP_X, TOTAL_W) - STEP_X, wrap(c.by + y + STEP_Y, TOTAL_H) - STEP_Y];   // -STEP ~ TOTAL - STEP
}
function frame(now) {
  if (intro.active) { tx = x; ty = y; }                            // 등장 중에는 입력 무시
  x += (tx - x) * DRAG_EASE;
  y += (ty - y) * DRAG_EASE;
  let e = 1;
  if (intro.active && intro.start) {
    intro.t = Math.min(1, (now - intro.start) / INTRO_MOVE);
    e = easeInOut(intro.t);
    if (intro.t >= 1) {
      intro.active = false;
      for (const c of intro.cards) c.el.style.transformOrigin = '';
    }
  } else if (intro.active) e = 0;
  for (const c of cards) {
    const [px, py] = gridPos(c);
    if (c.intro && intro.active) {
      const k = INTRO_SCALE + (1 - INTRO_SCALE) * e;
      const ix = c.intro[0] + (px - c.intro[0]) * e, iy = c.intro[1] + (py - c.intro[1]) * e;
      c.el.style.transform = `translate3d(${ix}px, ${iy}px, 0) scale(${k})`;
    } else {
      c.el.style.transform = `translate3d(${px}px, ${py}px, 0)`;
    }
  }
  requestAnimationFrame(frame);
}

// 화면 가운데에 가까운 순서로 정렬
const cx = innerWidth / 2, cy = innerHeight / 2;
const byDist = cards
  .map((c) => { const [px, py] = gridPos(c); return { c, d: Math.hypot(px + CARD_W / 2 - cx, py + CARD_H / 2 - cy) }; })
  .sort((a, b) => a.d - b.d)
  .map((o) => o.c);

// 작은 카드들의 처음 자리: 화면 가운데에 3·4·3 줄 (칸 크기는 가장 큰 카드 기준, 카드는 칸 가운데)
// 그리드에서 위쪽에 있는 카드를 위 줄에, 왼쪽 카드를 왼쪽에 배치해서 펼쳐질 때 덜 엇갈리게 함
intro.cards = byDist.slice(0, INTRO_COUNT);
const cellW = CARD_W * INTRO_SCALE, cellH = CARD_H * INTRO_SCALE;
const blockH = INTRO_ROWS.length * cellH + (INTRO_ROWS.length - 1) * INTRO_GAP;
const byY = [...intro.cards].sort((p, q) => gridPos(p)[1] - gridPos(q)[1]);
const slots = [];   // [카드, 칸 중심 x, 칸 중심 y]
let n = 0;
INTRO_ROWS.forEach((count, r) => {
  const row = byY.slice(n, n + count).sort((p, q) => gridPos(p)[0] - gridPos(q)[0]);
  n += count;
  const rowW = count * cellW + (count - 1) * INTRO_GAP;
  row.forEach((c, i) => slots.push([c,
    cx - rowW / 2 + i * (cellW + INTRO_GAP) + cellW / 2,
    cy - blockH / 2 + r * (cellH + INTRO_GAP) + cellH / 2]));
});
// 기부 카드는 가운데 줄의 가운데 쪽 칸에 두고, 가장 먼저 나타나게 함
const midRow = Math.floor(INTRO_ROWS.length / 2);
const midSlot = INTRO_ROWS.slice(0, midRow).reduce((a, b) => a + b, 0) + Math.floor((INTRO_ROWS[midRow] - 1) / 2);
const ds = slots.findIndex(([c]) => c.donate);
if (ds >= 0) [slots[ds][0], slots[midSlot][0]] = [slots[midSlot][0], slots[ds][0]];
for (const [c, sx, sy] of slots) {
  c.el.style.transformOrigin = '0 0';
  c.intro = [sx - c.el.offsetWidth * INTRO_SCALE / 2, sy - c.el.offsetHeight * INTRO_SCALE / 2];
}
requestAnimationFrame(frame);

// 1) 작은 카드가 가운데부터 바깥쪽 순서로 하나씩 나타남
slots
  .map(([c, sx, sy]) => ({ c, d: c.donate ? -1 : Math.hypot(sx - cx, sy - cy) }))
  .sort((p, q) => p.d - q.d)
  .forEach(({ c }, k) => setTimeout(() => c.el.classList.add('is-shown'), k * INTRO_APPEAR));
// 2) 펼쳐지기 시작 + 나머지 카드가 가까운 것부터 나타남
setTimeout(() => {
  intro.start = performance.now();
  byDist.slice(INTRO_COUNT).forEach((c, k) => setTimeout(() => c.el.classList.add('is-shown'), INTRO_MOVE * 0.5 + k * INTRO_STEP));
}, INTRO_COUNT * INTRO_APPEAR + INTRO_HOLD);
