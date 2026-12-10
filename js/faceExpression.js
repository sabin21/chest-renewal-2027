// faceExpression.js
// 얼굴 스프라이트 시트(2x2, face_sprite.png)로 표정을 바꾸는 three.js 모듈
//
// 시트 배치 (이미지 기준, 왼쪽 위부터)
//   ┌─────────┬─────────┐
//   │ default │ happy   │
//   ├─────────┼─────────┤
//   │ blink   │ surprised│
//   └─────────┴─────────┘
//
// 사용법:
//   import { FaceExpression } from './faceExpression.js';
//   const face = new FaceExpression(gltf.scene);   // 'mtl-face' 머티리얼을 자동으로 찾음
//   face.set('happy');
//   face.autoBlink = true;                        // 기본값 true
//   // 렌더 루프에서:
//   face.update(dt);

import * as THREE from 'three';

export const EXPRESSIONS = {
  default:   { col: 0, row: 0 },
  happy:     { col: 1, row: 0 },
  blink:     { col: 0, row: 1 },
  surprised: { col: 1, row: 1 },
};

export class FaceExpression {
  /**
   * @param {THREE.Object3D} root   gltf.scene
   * @param {object} [opts]
   * @param {string} [opts.materialName='mtl-face']
   * @param {number} [opts.cols=2]
   * @param {number} [opts.rows=2]
   */
  constructor(root, opts = {}) {
    const name = opts.materialName ?? 'mtl-face';
    this.cols = opts.cols ?? 2;
    this.rows = opts.rows ?? 2;
    this.material = null;
    root.traverse((o) => {
      if (!o.isMesh || this.material) return;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      this.material = mats.find((m) => m && m.name === name) ?? null;
    });
    if (!this.material || !this.material.map) {
      console.warn(`[FaceExpression] '${name}' 머티리얼(또는 텍스처)을 찾지 못했어요`);
      return;
    }
    const tex = this.material.map;
    tex.matrixAutoUpdate = true;
    tex.repeat.set(1, 1);              // UV가 이미 왼쪽 위 칸 크기로 잡혀 있음
    tex.rotation = 0;
    tex.center.set(0, 0);
    tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.needsUpdate = true;
    this.texture = tex;

    this.current = 'default';
    this.base = 'default';             // 깜빡임이 끝나면 돌아갈 표정
    this.autoBlink = opts.autoBlink ?? true;
    this.blinkInterval = [2.5, 5.0];   // 초 (랜덤 범위)
    this.blinkDuration = 0.12;         // 초
    this._timer = this._nextBlink();
    this._blinking = 0;
    this._apply('default');
  }

  _nextBlink() {
    const [a, b] = this.blinkInterval;
    return a + Math.random() * (b - a);
  }

  _apply(name) {
    const e = EXPRESSIONS[name];
    if (!e || !this.texture) return;
    // glTF UV는 위에서 아래로 v가 증가하므로 row만큼 +v
    this.texture.offset.set(e.col / this.cols, e.row / this.rows);
  }

  /** 표정 변경: 'default' | 'happy' | 'blink' | 'surprised' */
  set(name) {
    if (!EXPRESSIONS[name]) return console.warn(`[FaceExpression] 알 수 없는 표정: ${name}`);
    this.base = name;
    if (!this._blinking) { this.current = name; this._apply(name); }
  }

  /** 한 번 깜빡이기 */
  blink() {
    this._blinking = this.blinkDuration;
    this._apply('blink');
  }

  update(dt) {
    if (!this.texture) return;
    if (this._blinking > 0) {
      this._blinking -= dt;
      if (this._blinking <= 0) { this._blinking = 0; this._apply(this.base); }
      return;
    }
    // 눈을 감거나 이미 감은 표정(happy 눈웃음)일 땐 자동 깜빡임 생략
    if (this.autoBlink && this.base !== 'blink' && this.base !== 'happy') {
      this._timer -= dt;
      if (this._timer <= 0) { this.blink(); this._timer = this._nextBlink(); }
    }
  }
}
