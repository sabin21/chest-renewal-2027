import { gsap } from 'gsap';

// 다음/이전 버튼으로 지구(earth-wrap)를 60도씩 돌리고 섹션 제목을 바꿈
// 60도 × 6 = 한 바퀴 → 섹션 6개 (마지막에서 다음을 누르면 같은 방향으로 계속 돌아 처음으로)
const TITLES = [
  '열매둥이와 첫만남',
  '열매둥이 자기소개',
  '열매둥이의 비밀',
  '열매둥이 히스토리',
  '열매둥이 근황',
  '함께하기',
];
const STEP_DEG = 60;         // 한 번에 도는 각도
const ROTATE_DUR = 1;        // 회전 시간(초)
const TITLE_DUR = 0.25;      // 제목이 사라지고/나타나는 시간(초)

const earth = document.querySelector('.earth-wrap');
const titleEl = document.getElementById('section-title');
const btnNext = document.querySelector('.btn-next');
const btnPrev = document.querySelector('.btn-prev');

let step = 0;                // 누적 단계 (각도 = -step × 60, 음수 = 반시계방향)
const indexOf = (s) => ((s % TITLES.length) + TITLES.length) % TITLES.length;

function setTitle(text) {
  if (!titleEl) return;
  gsap.killTweensOf(titleEl);
  gsap.timeline()
    .to(titleEl, { autoAlpha: 0, y: -10, duration: TITLE_DUR, ease: 'power1.in' })
    .call(() => { titleEl.textContent = text; })
    .fromTo(titleEl, { y: 10 }, { autoAlpha: 1, y: 0, duration: TITLE_DUR, ease: 'power1.out' });
}

// 최초 상태(첫만남)를 벗어나면 타이틀 이미지는 사라지고 캐릭터는 CHAR_SCALE로 작아짐 (첫만남으로 돌아오면 원래대로)
const titles = document.querySelectorAll('.earth-wrap > .title');
const charCenter = document.querySelector('.char-center');
const CHAR_SCALE = 0.5;
const STATE_DUR = 0.5;
gsap.set(charCenter, { transformOrigin: '50% 100%' });   // 발 기준으로 줄어 지구 위에 서 있게
let isHome = true;
function setHome(home) {
  if (home === isHome) return;
  isHome = home;
  gsap.to(titles, { autoAlpha: home ? 1 : 0, duration: STATE_DUR, ease: 'power1.out', overwrite: true });
  gsap.to(charCenter, { scale: home ? 1 : CHAR_SCALE, duration: STATE_DUR, ease: 'power2.inOut', overwrite: true });
}

// 콘텐츠 패널: 처음 상태에서는 모두 숨김, 1~5단계에서는 panel-1~5 중 해당 패널만 보임
const panels = [...document.querySelectorAll('.content-panel-wrap > img')];

// 화면 폭에 따라 패널 이미지를 바꿈 (창 크기를 바꿔도 따라감)
//   480 이하: content_wrap_{n}_xs.png / 481~1024: content_wrap_{n}_md.png / 1025 이상: content_wrap_{n}.png
const MOBILE_VIEW_W = 480;
const SMALL_VIEW_W = 1024;
const mobileMQ = matchMedia(`(max-width: ${MOBILE_VIEW_W}px)`);
const smallMQ = matchMedia(`(max-width: ${SMALL_VIEW_W}px)`);
const applyPanelSrc = () => {
  const suffix = mobileMQ.matches ? '_xs' : smallMQ.matches ? '_md' : '';
  panels.forEach((el, k) => {
    const src = `./img/character_b/content_wrap_${k + 1}${suffix}.png`;
    if (el.getAttribute('src') !== src) el.src = src;
  });
};
applyPanelSrc();
mobileMQ.addEventListener('change', applyPanelSrc);
smallMQ.addEventListener('change', applyPanelSrc);
const PANEL_SHIFT = 30;      // 나타날 때 아래에서 올라오는 거리(px)
function showPanel(i) {      // i: 0이면 모두 숨김, 1~5면 panels[i-1]만 보임
  panels.forEach((el, k) => {
    const on = k === i - 1;
    if (on) gsap.fromTo(el, { autoAlpha: 0, y: PANEL_SHIFT }, { autoAlpha: 1, y: 0, duration: STATE_DUR, delay: STATE_DUR * 0.6, ease: 'power2.out', overwrite: true });
    else gsap.to(el, { autoAlpha: 0, duration: STATE_DUR * 0.6, ease: 'power1.in', overwrite: true });
  });
}

function go(delta) {
  step += delta;
  // 연타해도 끊기지 않게 목표 각도로 이어서 돌림 (overwrite로 이전 회전을 대체)
  gsap.to(earth, { rotation: -step * STEP_DEG, duration: ROTATE_DUR, ease: 'power2.inOut', overwrite: true });
  setTitle(TITLES[indexOf(step)]);
  setHome(indexOf(step) === 0);
  showPanel(indexOf(step));
}

btnNext?.addEventListener('click', () => go(1));    // 반시계방향 60도
btnPrev?.addEventListener('click', () => go(-1));   // 시계방향 60도 (되돌리기)

// 마우스 휠: 아래로 = 다음(반시계방향), 위로 = 이전(시계방향)
// 휠 한 번(트랙패드 관성 포함)에 한 단계만 움직이도록, 휠이 WHEEL_IDLE초 멈출 때까지 잠금
// 버튼과 같이 끝에서도 같은 방향으로 계속 돔 (함께하기 → 첫만남, 첫만남 → 함께하기)
const WHEEL_THRESHOLD = 30;  // 이만큼 굴러야 한 단계 이동 (작은 흔들림 무시)
const WHEEL_IDLE = 0.25;     // 휠이 이 시간(초) 동안 멈추면 다음 입력을 받음
let wheelSum = 0;
let wheelLocked = false;
let wheelIdleCall = null;
addEventListener('wheel', (e) => {
  e.preventDefault();
  wheelIdleCall?.kill();
  wheelIdleCall = gsap.delayedCall(WHEEL_IDLE, () => { wheelLocked = false; wheelSum = 0; });
  if (wheelLocked) return;
  wheelSum += e.deltaY;
  if (Math.abs(wheelSum) < WHEEL_THRESHOLD) return;
  const dir = Math.sign(wheelSum);
  wheelLocked = true; wheelSum = 0;
  go(dir);
}, { passive: false });
