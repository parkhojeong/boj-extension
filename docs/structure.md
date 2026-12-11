# 구조

빌드 과정 없이 그대로 로드합니다. 콘텐츠 스크립트는 모듈 하나가 파일 하나이고, 전역 네임스페이스 `BOJ`에 자신을 등록합니다. 로드 순서는 `manifest.json`에 적힌 순서입니다.

```
manifest.json
src/
  shared/templates.js        코드 템플릿 기본값·불러오기 (제출 페이지와 설정이 함께 사용)
  background/                서비스 워커: 요청을 오프스크린 문서로 전달
  offscreen/                 컴파일·실행 (오프스크린 문서와 Worker)
    offscreen.js               요청 분기
    compiler.js                clang Worker 관리        → clang-worker.js
    runner.js                  예제별 실행·시간 초과     → run-worker.js (C / C++), python-worker.js (Python),
                                                         java-compile-worker.js · java-run-worker.js (Java)
    java-complete.js           Java 자동완성 (클래스 정보와 소스에서 타입 추적)
    python-completer.js        Python 자동완성 Worker 관리  → python-complete-worker.js, python/complete.py (분석)
    java-rewrite.js            Java 소스를 실행 환경에 맞게 바꾸기  + java/ (대체 클래스: 입출력, Scanner, 서식)
    dwarf-lines.js             DWARF 줄 정보 읽기
    stack-trace.js             런타임 에러 스택 → 소스 줄
  options/                   설정 팝업 (다크모드, 템플릿 편집)
  content/
    dark-mode.js             다크모드
    common/dom.js            DOM 도우미, BOJ 네임스페이스
    common/problem-cache.js  문제 페이지 저장소 (최근 100문제, 제출 페이지에서 BOJ에 묻지 않고 씀)
    problem/save.js          문제 페이지: 열 때 문제를 저장
    submit/                  제출 페이지
      problem.js               문제 번호, 문제 페이지·예제 불러오기 (저장된 것 먼저)
      page-bridge.js           페이지 월드(src/page)와 주고받는 이벤트
      language.js              선택한 제출 언어
      problem-panel.js         문제 패널             + problem-language.js (언어 전환)
      toolbar.js               오른쪽 아래 버튼 줄·단축키
      result-box.js            결과 상자             + diagnostics.js (컴파일러 출력)
      code-job.js              컴파일러를 쓰는 버튼의 공통 흐름
      syntax-check.js          문법 검사
      example-run.js           예제 실행·채점        + run-report.js (결과 표시)
      custom-tests.js          추가 예제 저장        + custom-tests-editor.js (편집 창)
      draft-store.js           임시저장 저장소       + draft-menu.js (목록·미리보기)
      code-template.js         템플릿 버튼
      drafts.js                열 때 복원, 자동 저장, 실행 스냅샷
      toast.js                 알림
      autocomplete.js          자동완성 요청 전달 (C / C++ / Java / Python), 켬/끔 버튼
    workbook/                문제집 창 (모든 페이지): 그룹별 문제집 이름 목록
      store.js, groups.js      저장소, 그룹 목록
      shortcuts.js             직접 추가한 문제집 바로가기
      sources.js               그룹의 문제집 목록 페이지 읽기
      widgets.js, panel.js     화면
  page/                      페이지 월드(MAIN)에서 도는 스크립트
    mathjax.js, editor.js, comment-toggle.js
    autocomplete.js            자동완성 목록 (편집기에서 열고 고르기)
test/
  run.mjs                    예제 실행 종단 테스트 (헤드리스 Chromium + 가짜 BOJ 페이지)
  cases/<이름>/              문제 유형별 예제(N.in, N.out)와 언어별 풀이
  completions.mjs            자동완성 케이스 (어디서 무엇이 나와야 하는지)
  editor.mjs                 편집기에 입력해 자동완성 목록·토글 확인
  vendor/codemirror/         테스트 페이지용 CodeMirror 5
clang/, vendor/              서드파티
```

`clang/`과 `vendor/`의 출처와 라이선스는 [README](../README.md#서드파티)에 있습니다.
