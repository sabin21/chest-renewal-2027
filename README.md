# chest-draft-app

캐릭터 GLB(리깅, 얼굴 스프라이트 표정)를 확인하는 테스트용 웹앱이에요.

## 실행

브라우저 보안 때문에 `index.html`을 더블클릭해서 열면 모델이 안 불러와져요. 로컬 서버로 열어 주세요.

```bash
cd chest-draft-app
python3 -m http.server 8080
# 브라우저에서 http://localhost:8080
```

three.js는 CDN(jsdelivr)에서 불러오므로 인터넷 연결이 필요해요.

## 구성

| 파일 | 내용 |
|---|---|
| `assets/character.glb` | Blender에서 내보낸 캐릭터 (rig, mesh-body, mesh-hair, cloak, cloak-pin) |
| `js/main.js` | 씬, 조명, 테스트용 절차적 동작, UI |
| `js/faceExpression.js` | 얼굴 스프라이트 시트(2×2) 표정 전환 + 자동 깜빡임 |

## 테스트 패널

- **표정**: 기본 / 웃음 / 눈 감음 / 놀람, 자동 눈 깜빡임
- **동작**: 대기, 걷기(좌우 왕복), 손 흔들기, 빙글 돌기, 점프, T포즈
- **본 보기**: 스켈레톤 표시

## GLB 다시 내보낼 때

Blender glTF 내보내기에서 다음을 켜 주세요.
- Mesh → **Apply Modifiers** (cloak-pin의 Mirror 적용)

내보낸 파일로 `assets/character.glb`를 덮어쓰면 돼요.
