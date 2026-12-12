import { gsap } from 'gsap';
import Lenis from 'lenis';

// 부드러운 스크롤: Lenis (a_home.js와 같은 방식, 프레임은 gsap.ticker가 돌림)
const lenis = new Lenis({ autoRaf: false });
gsap.ticker.add((time) => lenis.raf(time * 1000));
gsap.ticker.lagSmoothing(0);

// ---------- 헤더 ----------
// 숨김/표시: scrollY가 HEADER_HIDE_Y를 넘은 상태에서 아래로 스크롤하면 위로 사라지고, 위로 스크롤하면 다시 나타남
//   (top은 인트로에서 introTL이 쓰므로 숨김/표시는 yPercent로 따로 움직임, 인트로가 끝나기 전엔 동작 안 함)
// 색: 헤더 아래 끝이 intro-wrap 영역(아래 끝)을 넘어가면 (scrollY > intro-wrap 아래 끝 - 헤더 높이) .white, 안이면 .transperent
//   경계값은 스크롤마다 레이아웃을 읽지 않도록 캐시해 두고, resize와 intro-wrap 높이가 바뀔 때(1400px → 100vh)만 다시 계산
const HEADER_HIDE_Y = 100;   // 이 값(px) 이상에서 아래로 스크롤하면 헤더 숨김
const appHeader = document.querySelector('.app-header');
const introWrap = document.querySelector('.intro-wrap');
let headerReady = false;     // introTL에서 헤더가 내려온 뒤 true
let headerHidden = false;
let headerWhite = null;      // 현재 색 상태 (바뀔 때만 클래스 변경)
let headerColorY = 0;        // 이 scrollY를 넘으면 .white

function measureHeaderColorY() {
  headerColorY = introWrap.offsetTop + introWrap.offsetHeight - appHeader.offsetHeight;
}

function updateHeaderColor(scrollY) {
  const white = scrollY > headerColorY;
  if (white === headerWhite) return;
  headerWhite = white;
  appHeader.classList.toggle('white', white);
  appHeader.classList.toggle('transperent', !white);
}

function setHeaderHidden(hidden) {
  if (hidden === headerHidden) return;
  headerHidden = hidden;
  gsap.to(appHeader, { yPercent: hidden ? -100 : 0, duration: 0.4, ease: 'power2.out', overwrite: 'auto' });
}

lenis.on('scroll', ({ scroll, direction }) => {
  updateHeaderColor(scroll);   // 숨어 있는 동안에도 갱신 → 다시 나타날 때 위치에 맞는 색
  updateScrollIndicator(scroll);
  if (!headerReady) return;
  if (scroll < HEADER_HIDE_Y) setHeaderHidden(false);   // 100px 미만: 항상 보임
  else if (direction > 0) setHeaderHidden(true);        // 아래로: 숨김
  else if (direction < 0) setHeaderHidden(false);       // 위로: 다시 나타남
});
window.addEventListener('resize', () => {
  measureHeaderColorY();
  updateHeaderColor(lenis.scroll);
  updateScrollIndicator(lenis.scroll);
});
measureHeaderColorY();
updateHeaderColor(lenis.scroll);

// 인트로 타임라인
// 1) copy-row(overflow: hidden) 안의 copy-img가 시차를 두고 아래에서 위로 올라옴
// 2) intro-cut 1~4가 scale 0에서 원래 크기로 커짐 (transform, 가운데 기준)
// 3) 두 모션이 끝나면 cut-center가 화면 맨 위로 올라가며 전체 화면 크기로 커짐 → 뒤에 가려진 cut 1~4, intro-copy-wrap은 display: none,
//    intro-wrap은 배경 #252120, height 100vh로 변경
// 4) 인트로 모션이 끝나면 app-header가 위(top: -200px)에서 내려오고, 히어로 루프(heroTL) 시작
const introTL = gsap.timeline({ paused: true })
  .from('.intro-copy-wrap .copy-img', { yPercent: 100, duration: 0.9, ease: 'power3.out', stagger: 0.15 })
  .from('.intro-wrap .cut-1, .intro-wrap .cut-2, .intro-wrap .cut-3, .intro-wrap .cut-4', { scale: 0, duration: 1, ease: 'power3.inOut', stagger: 0.1 }, '-=0.5')
  .to('.intro-wrap .cut-center', { top: () => lenis.scroll, width: '100%', height: () => window.innerHeight, borderRadius: 0, duration: 1.2, ease: 'power3.inOut' })
  .set('.intro-wrap .cut-1, .intro-wrap .cut-2, .intro-wrap .cut-3, .intro-wrap .cut-4, .intro-wrap .intro-copy-wrap', { display: 'none' })
  .set('.intro-wrap', { backgroundColor: '#252120', height: '100vh' }, '<')
  .call(() => { measureHeaderColorY(); updateHeaderColor(lenis.scroll); }, null, '<')   // intro-wrap 높이가 바뀌었으므로 헤더 색 경계 다시 계산
  .add(() => heroTL.play(), '<')
  .to('.app-header', { top: 0, duration: 0.6, ease: 'power3.out', onComplete: () => { headerReady = true; } });

// 히어로 (cut-center가 전체 화면으로 커진 순간 heroTL 시작)
// 장면 전환 한 번: scale 0.7로 작아짐 → 화면 위로 사라짐
//   (동시에 다음 장면이 scale 0.7 상태로 화면 아래에서 올라옴) → scale 1로 커짐
//   이전(prev) 방향은 반대로: 아래로 사라지고 위에서 내려옴
// 1) heroTL: cut-center → hero-slide 1 전환은 한 번만 (cut-center는 다시 나오지 않음), 이때 donate-panel이 아래에서 올라옴
// 2) 이후 carousel: HERO_HOLD초마다 다음 slide로 자동 전환 (5 다음은 1), carousel-control로 조작
//    - btn-pause: 자동 전환 멈춤/재생 (.is-paused로 아이콘 전환)
//    - btn-prev / btn-next: 이전/다음 slide
//    - pagination .bullet: 해당 slide로 이동, 현재 slide는 .active
const HERO_HOLD = 2;        // 장면이 보여지는 시간(s)
const CUT_CENTER_HOLD = 0.8; // cut-center가 전체 화면으로 커진 뒤 작아지기 시작할 때까지(s)
const HERO_SCALE_DUR = 0.6; // scale 1 ↔ 0.7 시간(s)
const HERO_MOVE_DUR = 0.9;  // 위로 사라지고 아래에서 올라오는 시간(s)
const HERO_SCALE = 0.7;
const SLIDE_TIME_RATIO = 0.8; // slide ↔ slide 전환 시간 비율 (cut-center → slide 1 전환은 원래 시간)

const cutCenter = document.querySelector('.intro-wrap .cut-center');
const heroSlides = gsap.utils.toArray('.hero-carousel-wrap .hero-slide');
const donateImg = document.querySelector('.intro-wrap .donate-panel > img');   // .donate-panel은 높이가 0(이미지가 absolute)이라 이미지를 직접 움직임
const carouselControl = document.querySelector('.intro-wrap .carousel-control');
const btnPause = carouselControl.querySelector('.btn-pause');
const bullets = gsap.utils.toArray('.carousel-control .bullet');
gsap.set(heroSlides, { yPercent: 100, scale: HERO_SCALE });
gsap.set(donateImg, { yPercent: 100 });   // 처음엔 자기 높이만큼 아래(intro-wrap 밖)에 숨김

// item → next 장면 전환 한 번 (dir 1: 위로 넘김, -1: 아래로 넘김)
function heroTransition(item, next, dir = 1) {
  return gsap.timeline()
    .to(item, { scale: HERO_SCALE, duration: HERO_SCALE_DUR, ease: 'power2.inOut' })
    .to(item, { yPercent: -100 * dir, duration: HERO_MOVE_DUR, ease: 'power3.inOut' })
    .fromTo(next, { yPercent: 100 * dir, scale: HERO_SCALE }, { yPercent: 0, duration: HERO_MOVE_DUR, ease: 'power3.inOut' }, '<')
    .to(next, { scale: 1, duration: HERO_SCALE_DUR, ease: 'power2.inOut' });
}

// ---------- carousel 상태 ----------
let current = 0;            // 현재 보이는 slide 번호
let isReady = false;        // 첫 slide가 자리 잡기 전엔 조작 무시
let isPlaying = true;       // 자동 전환 여부 (btn-pause)
let transitionTL = null;    // 진행 중인 전환 (전환 중엔 조작 무시)
let autoCall = null;        // 다음 자동 전환 예약

function updateBullets() {
  bullets.forEach((b, i) => b.classList.toggle('active', i === current));
}

function scheduleNext() {
  autoCall?.kill();
  if (isPlaying) autoCall = gsap.delayedCall(HERO_HOLD, () => goTo(current + 1, 1));
}

function goTo(index, dir) {
  if (!isReady || transitionTL) return;
  const nextIndex = gsap.utils.wrap(0, heroSlides.length, index);
  if (nextIndex === current) return;
  autoCall?.kill();
  const prev = heroSlides[current];
  current = nextIndex;
  updateBullets();
  transitionTL = heroTransition(prev, heroSlides[current], dir).timeScale(1 / SLIDE_TIME_RATIO);
  transitionTL.eventCallback('onComplete', () => { transitionTL = null; scheduleNext(); });
}

carouselControl.querySelector('.btn-next').addEventListener('click', () => goTo(current + 1, 1));
carouselControl.querySelector('.btn-prev').addEventListener('click', () => goTo(current - 1, -1));
bullets.forEach((bullet, i) => bullet.addEventListener('click', () => goTo(i, i > current ? 1 : -1)));
btnPause.addEventListener('click', () => {
  isPlaying = !isPlaying;
  btnPause.classList.toggle('is-paused', !isPlaying);
  btnPause.setAttribute('aria-label', isPlaying ? '일시정지' : '재생');
  if (!isPlaying) autoCall?.kill();
  else if (isReady && !transitionTL) scheduleNext();   // 전환 중이면 끝난 뒤 onComplete에서 예약됨
});

// ---------- cut-center → slide 1 (한 번만) ----------
const heroTL = gsap.timeline({ paused: true })
  .set('.hero-carousel-wrap', { display: 'block' }, CUT_CENTER_HOLD)   // cut-center가 작아지기 시작할 때
  .add(heroTransition(cutCenter, heroSlides[0]), CUT_CENTER_HOLD)
  .to(donateImg, { yPercent: 0, duration: HERO_MOVE_DUR, ease: 'power3.out' }, CUT_CENTER_HOLD + HERO_SCALE_DUR)   // 첫 slide가 올라올 때 함께 올라옴
  .set(cutCenter, { display: 'none' }, CUT_CENTER_HOLD + HERO_SCALE_DUR + HERO_MOVE_DUR)   // 위로 사라진 뒤 숨김
  .call(() => { isReady = true; updateBullets(); scheduleNext(); });

// 시작 상태가 모두 잡혔으므로 intro-wrap 표시 (CSS에서 visibility: hidden으로 숨겨 둠)
gsap.set(introWrap, { visibility: 'visible' });

// 이미지 로드 후 재생 (높이가 확정된 뒤 yPercent가 정확히 적용되도록)
window.addEventListener('load', () => introTL.play());

// 모바일 스타일 스크롤바: 기본 스크롤바는 CSS에서 숨기고, 스크롤하는 동안에만 얇은 막대를 표시
// 위치는 Lenis가 캐시해 둔 값(scroll, limit)으로 계산 → 스크롤마다 scrollHeight를 읽지 않음 (위 lenis.on('scroll')에서 호출)
const scrollIndicator = document.createElement('div');
scrollIndicator.className = 'scroll-indicator';
document.body.appendChild(scrollIndicator);

const SCROLL_MARGIN = 3;    // 화면 위아래 여백(px)
const MIN_THUMB = 30;       // 막대 최소 길이(px)
const HIDE_DELAY = 800;     // 스크롤이 멈춘 뒤 사라지기까지(ms)
let hideTimer;
let indicatorOn = false;

function updateScrollIndicator(scroll) {
  const viewH = window.innerHeight;
  const maxScroll = lenis.limit;
  if (maxScroll <= 0) { scrollIndicator.style.height = '0'; return; }

  const track = viewH - SCROLL_MARGIN * 2;
  const thumbH = Math.max(track * (viewH / (maxScroll + viewH)), MIN_THUMB);
  const y = SCROLL_MARGIN + (scroll / maxScroll) * (track - thumbH);
  scrollIndicator.style.height = `${thumbH}px`;
  scrollIndicator.style.transform = `translate3d(0, ${y}px, 0)`;

  if (!indicatorOn) { indicatorOn = true; scrollIndicator.classList.add('is-on'); }
  clearTimeout(hideTimer);
  hideTimer = setTimeout(() => { indicatorOn = false; scrollIndicator.classList.remove('is-on'); }, HIDE_DELAY);
}
