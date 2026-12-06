# 2634infection — 감염병 탐구 바인더

> 초등 3학년 과학 4단원 감염병 — 학생 중심 프로젝트(PBL) 웹앱

## 🌐 배포 URL
`https://2634infection.pages.dev` (또는 Cloudflare Workers 연동 도메인)

## 🛠️ 기술 스택
- **Frontend**: React 19 + Vite
- **DB & Storage**: Supabase (PostgreSQL + Storage `2634infection`)
- **Hosting**: Cloudflare Workers with Static Assets

## 📚 10차시 최종 구성표
| 단계 | 차시 | 주제 | 핵심 탐구 자료 및 도구 |
|---|---|---|---|
| 도입 🟠 | 1차시 | 감염병과의 첫 만남 | 핵심질문 도입, 감염병 브레인스토밍, 마인드맵 |
| 도입 🟠 | 2차시 | 역사 속 감염병과 몬스터 탐구 | 📄 `꼬마 탐정과 감염병 몬스터.pdf`, 흑사병/스페인독감/코로나 역사 |
| 탐구 🟢 | 3차시 | 감염 경로 탐구 | 🖼️ `세균과 바이러스 침입 경로.png`, `감염병의 위험성과 전파.png` |
| 탐구 🟢 | 4차시 | 우리 몸 수비대와 면역 시스템 | 📄 `우리 몸 수비대.pdf`, 백혈구·항체·백신 원리 |
| 탐구 🟢 | 5차시 | 생활 습관과 예방 히어로 아카데미 | 📄 `슈퍼 건강 히어로 아카데미.pdf`, 🖼️ `3학년 매일 감염병 예방수칙.png`, 📄 `꼬마 탐험대의 병균 퇴치 작전.pdf` |
| 탐구 🟢 | 6차시 | 사회적 대응과 방역우산 | ☂️ **인터랙티브 '방역우산(집단면역)' 시뮬레이터**, 질병관리청/WHO |
| 적용 🔵 | 7차시 | 감염병 예방 캠페인 기획 | 공공 캠페인 기획서, 슬로건 보이스 녹음, 마인드맵 |
| 적용 🔵 | 8차시 | 캠페인 포스터 및 자료 제작 | 스케치패드 포스터 그리기, 안내문 작성, 작품 사진 업로드 |
| 발표 🟣 | 9차시 | 캠페인 발표 및 공유하기 | 1분 스피치 녹음 연습, 칭찬 샌드위치 피드백 |
| 성찰 🟡 | 10차시 | 성찰 및 포트폴리오 완성 | 🌟 핵심질문 최종 답변, 나의 성장 돌아보기, 바인더 완성 |

## 🎯 주요 기능
- **인라인 탐구 자료 뷰어**: PDF 및 고화질 이미지를 앱 내에서 바로 넘겨보거나 확대 보기 가능
- **인터랙티브 방역우산 시뮬레이터**: 100명이 움직이는 마을에서 접종률을 바꿔 실험, 회복·날짜별 그래프·실험 비교표 제공
  - **로그인 없이 공개**: `/sim` (QR 코드: `/sim/qr`, 교사 대시보드 '📱 시뮬레이터 QR' 버튼). 공개 페이지는 결과를 저장하지 않음
  - **도전 모드**: 병 종류(독감·코로나19 초기·홍역, 전파력 대략값) + 예방수칙(마스크·손 씻기·거리 두기·아프면 쉬기)
  - 계산 엔진 `src/lib/epidemic.js`, 보정 `execution/calibrate_epidemic.mjs`, 경향 확인 `execution/sweep_epidemic.mjs`
- **멀티모달 학습 도구**: 텍스트(자동저장), 퀴즈(즉시채점), SVG 스케치패드, Web Speech API 음성녹음, 사진 업로드
- **교사용 대시보드 (`/teacher`)**: 서버측 비밀번호 확인(5회 실패 시 1분 잠금), 화면에서 비밀번호 변경, 5초 자동 갱신, 상세 제출물 모달, CSV/HTML/PDF 다운로드

## 🔐 보안 구조 (2026-12-02 전환)
```
학생/교사 브라우저 ──(/api/*, 서명 토큰)──▶ Cloudflare Worker(worker.js) ──(service_role)──▶ Supabase
```
- 브라우저 번들에는 Supabase 키·교사 비밀번호가 **없습니다**.
- 학생: 반·번호·이름으로 로그인 → 30일 학생 토큰 → 자기 데이터만 읽기/쓰기.
- 교사: 비밀번호를 Worker가 확인 → 12시간 교사 토큰. 변경한 비밀번호는 `inf_teacher_settings`에 해시로 저장.
- anon 키로는 DB 접근 불가 (`supabase/secure_lockdown.sql`).

### Cloudflare 비밀값 (Workers → 2634infection → Settings → Variables and Secrets, 유형: Secret)
| 이름 | 값 |
|---|---|
| `SUPABASE_URL` | Supabase 프로젝트 URL |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase → Project Settings → API Keys → `service_role` (절대 공개 금지) |
| `TOKEN_SECRET` | 32자 이상 임의 문자열 |
| `TEACHER_PASSWORD` | 최초 교사 비밀번호 (화면에서 바꾸면 DB 값이 우선) |

### 전환 순서 (수업 없는 시간에)
1. Supabase SQL Editor에서 `supabase/fix_storage_bucket.sql` 실행 (사진·녹음 업로드 복구)
2. 위 비밀값 4개 등록
3. 새 코드 배포 (`npm run build` 후 배포)
4. 사이트에서 학생 로그인·저장·사진 업로드, `/teacher` 로그인·비밀번호 변경 확인
5. Supabase SQL Editor에서 `supabase/secure_lockdown.sql` 실행 (anon 직접 접근 차단)
6. `bash execution/verify_supabase.sh` → 모든 테이블이 0행/차단으로 나오면 완료

> 학생 브라우저에 남은 예전 로그인 정보는 무효 처리되어, 전환 후 한 번 다시 로그인하면 됩니다(기존 기록은 그대로).
