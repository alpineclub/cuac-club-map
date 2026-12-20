# C.U.A.C 활동 기록 사이트

운영 사이트: https://alpineclub.github.io/cuac-club-map/ · 지도: https://alpineclub.github.io/cuac-club-map/map/
정본 저장소는 alpineclub/cuac-club-map이며 GitHub Pages는 cuac-web-mockup/을 배포한다.

## 화면과 저장

메인, 지도 4모드, 최근 활동·일정·장비대여·등산학교·사진을 제공한다. 로그인 없이 공유 기록을 관리하는 것은 의도된 운영 방식이다. 이것이 GitHub 코드 편집 권한을 부여하지는 않는다.

- 활동·일정·장비·교육·사진 페이지 기록과 기존 장소의 평점·새 메모: Apps Script 공유 저장소.
- 사진 페이지 업로드: Drive 전용 비공개 폴더에 압축 파일 저장. 서버는 등록된 사진만 읽어 제공한다. 폴더나 Drive 전체를 공개하지 않는다.
- 지도 방문 횟수·지도 개인 사진·사용자가 추가한 장소와 그 기록: 해당 브라우저 localStorage. 공유된 것으로 안내하지 않는다.
- 삭제는 숨김 처리하며 되돌리기 및 삭제된 기록 복구를 제공한다. 동시 수정 충돌·달력 날짜·속성 저장량을 검사한다.
- 모바일은 responsive.css에서 조정한다. 지도 한 손가락 이동과 두 손가락 확대·축소는 map/gesture.js와 map/app.js가 처리한다. 범위는 50~500%이다.

## 클라우드 날씨

Google Apps Script의 5분 시간 트리거가 한국시간 05:45·06:00·06:15에 GitHub Actions 배포를 요청하고 06:20에 후속 점검을 요청한다. PC 실행에 의존하지 않는다. GitHub 자체 cron은 보완 경로이며 실행 시각은 지연될 수 있다. 인증은 Apps Script 속성에 보관한 GitHub App 설정으로 단기 토큰을 발급한다. 비밀값은 저장소에 넣지 않는다.

별도 클라우드 후속 점검은 당일 42지점 예보와 실행별 시작·게시·결과 메일 수신을 확인한다. 실패 시 20분 간격 최대 6회 복구를 요청한다. 당일 정기 성공은 실제 로그와 받은편지함 기록으로 판정한다.

## 수정·검증·배포

- 정적 사이트: git pull/status 확인 → 수정 → node --check → 아래 회귀 시험 → PC/모바일 화면 확인 → push → Actions success와 공개 사이트 확인.
- node tests/storage-review.cjs
- node tests/map-gesture.cjs
- Apps Script 서버 변경은 .github/*-store.gs만 커밋해서 끝내지 않는다. 실제 프로젝트에 반영하고 기존 웹앱 URL을 유지하는 새 버전을 배포한다.
- publish.yml은 사이트 배포와 예보 수집, weather-audit.yml은 공개 예보 점검과 weather-reports 브랜치 기록을 담당한다.
- GitHub 브랜치 삭제·강제 덮어쓰기 방지와 Actions 최소 권한·커밋 SHA 고정을 유지한다.
- 검수는 가상 자료로 하고 종료 후 공개 목록에서 숨긴다. 사용자 자료를 임의 삭제하지 않는다.
