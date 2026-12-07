# BOJ Problem Panel

백준(acmicpc.net) 제출 페이지를 편하게 만들어 주는 크롬 확장입니다.

## 기능

- **문제 패널**: 제출 페이지 왼쪽에 문제를 띄웁니다. 한국어/English 전환, 마지막으로 고른 언어 기억(📌).
- **문법 검사** (`⌘;`): 브라우저 안의 clang(WebAssembly)으로 C/C++ 코드를 검사하고, 에러 줄을 누르면 그 줄로 이동합니다.
- **예제 실행** (`⌘'`): 코드를 컴파일해 예제 입력으로 실행하고 예제 출력과 비교합니다. 입력·출력, 디버그 출력(stderr), 시간 초과(5초)·런타임 에러를 보여 줍니다. 런타임 에러·시간 초과 때는 IDE처럼 출력 순서 그대로의 콘솔과 원본 에러, 스택 트레이스(`at 함수 (main.cpp:줄)`, 누르면 그 줄로 이동), 종료 코드(SIGSEGV 등)를 보여 줍니다.
- **+ 예제**: 직접 만든 예제를 문제별로 저장해 함께 실행합니다. 기대 출력을 비우면 출력만 보여 줍니다.
- **임시저장**: 작성 중인 코드를 문제별로 자동 저장하고, 예제 실행 때마다 결과가 붙은 스냅샷을 남깁니다. 목록에서 미리보기 후 불러올 수 있습니다.
- **템플릿**: 빈 편집기에 C/C++ 템플릿을 자동으로 넣고, 버튼으로 언제든 적용할 수 있습니다. 템플릿은 확장 설정에서 수정합니다.
- **주석 토글** (`⌘/`): 선택한 줄에 주석을 넣거나 뺍니다.
- **📚 문제집 창**: 모든 BOJ 페이지 오른쪽 아래에서 그룹별 문제집과 그 안의 목록·문제를 접고 펼쳐 봅니다. 로그인하면 맞은(✓)·부분 점수(◐)·틀린(✗) 문제와 진행도를 표시합니다. 그룹은 그룹 페이지에 들어가면 자동으로 추가됩니다.
- **다크모드**: 확장 아이콘 메뉴에서 백준 사이트 전체를 다크모드로 바꿉니다.

Windows/Linux에서는 `⌘` 대신 `Ctrl`입니다.

## 설치

1. 이 저장소를 내려받습니다 (`git clone` 또는 ZIP).
2. 크롬에서 `chrome://extensions`를 열고 오른쪽 위 **개발자 모드**를 켭니다.
3. **압축해제된 확장 프로그램 로드**를 누르고 이 폴더를 선택합니다.

## 구조

빌드 과정 없이 그대로 로드합니다. 콘텐츠 스크립트는 모듈 하나가 파일 하나이고, 전역 네임스페이스 `BOJ`에 자신을 등록합니다. 로드 순서는 `manifest.json`에 적힌 순서입니다.

```
manifest.json
src/
  shared/templates.js        코드 템플릿 기본값·불러오기 (제출 페이지와 설정이 함께 사용)
  background/                서비스 워커: 요청을 오프스크린 문서로 전달
  offscreen/                 컴파일·실행 (오프스크린 문서와 Worker)
    offscreen.js               요청 분기
    compiler.js                clang Worker 관리        → clang-worker.js
    runner.js                  예제별 실행·시간 초과     → run-worker.js
    dwarf-lines.js             DWARF 줄 정보 읽기
    stack-trace.js             런타임 에러 스택 → 소스 줄
  options/                   설정 팝업 (다크모드, 템플릿 편집)
  content/
    dark-mode.js             다크모드
    common/dom.js            DOM 도우미, BOJ 네임스페이스
    submit/                  제출 페이지
      problem.js               문제 번호, 문제 페이지·예제 불러오기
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
    workbook/                문제집 창 (모든 페이지)
      store.js, groups.js      저장소, 그룹 목록
      sources.js, results.js   문제집 페이지 읽기, 내 채점 결과
      widgets.js, workbook-row.js, panel.js   화면
  page/                      페이지 월드(MAIN)에서 도는 스크립트
    mathjax.js, editor.js, comment-toggle.js
clang/, vendor/              서드파티 (아래)
```

## 한계

- 예제 실행은 브라우저 안의 clang(libc++, wasm32)을 쓰므로 BOJ의 GCC와 드물게 결과가 다를 수 있습니다 (`long`이 4바이트, GCC 전용 헤더 없음).
- 브라우저 실행 환경 한계로 재귀 깊이는 약 1만 단계까지입니다.
- 예제 실행에서는 C++ 예외(`try`/`throw`)를 쓸 수 없습니다.

## 서드파티

- `clang/`: [YoWASP Clang](https://github.com/YoWASP/clang) (`@yowasp/clang` 21.1.4-3) — LLVM/Clang, Apache License 2.0 with LLVM Exceptions. `clang/include/bits/stdc++.h`는 이 확장이 추가한 대체 헤더입니다.
- `vendor/wasi-shim.js`: [@bjorn3/browser_wasi_shim](https://github.com/bjorn3/browser_wasi_shim) 0.4.2 번들 — MIT OR Apache-2.0.
