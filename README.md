# bojx

백준(acmicpc.net) 제출 페이지에서 코드를 작성하고, 예제를 실행하고, 오류를 확인할 수 있는 크롬 확장입니다.

![제출 페이지에서 문제 패널과 예제 실행 결과가 보이는 화면](docs/screenshot.jpg)

## 설치

1. 이 저장소를 내려받습니다 (`git clone` 또는 ZIP).
2. 크롬에서 `chrome://extensions`를 열고 오른쪽 위 **개발자 모드**를 켭니다.
3. **압축해제된 확장 프로그램 로드**를 누르고 이 폴더를 선택합니다.

### 선택 설치: 로컬 언어 팩

위 방법은 모든 언어를 포함합니다. 필요한 언어만 배포하거나 설치하려면,
전체 저장소를 받은 배포자가 Node.js로 분리된 폴더를 만듭니다.

```sh
node scripts/package.mjs dist
# 특정 팩만 만들려면: node scripts/package.mjs dist-python python
```

출력 경로는 아직 없는 폴더여야 합니다. `core/`와 필요한 팩 폴더를 각각 압축해
배포하면 설치자는 전체 저장소를 받지 않아도 됩니다. core와 팩은 같은 빌드에서 생성한 것을 사용하세요.

1. `core/`의 압축을 풀고, 사용할 팩 폴더의 **내용물**을 `core/` 안에 합칩니다.
   예를 들어 Python은 `core/vendor/pyodide/`와
   `core/runtime-packs/python.json`이 생겨야 합니다.
2. Chrome에서 **압축해제된 확장 프로그램 로드**로 `core/`를 선택합니다.
   나중에 팩을 추가했다면 `chrome://extensions`에서 이 확장을 새로고침합니다.

| 팩 폴더 | 지원 기능 |
| --- | --- |
| `clang/` | C / C++ 문법 검사, 예제 실행, 자동완성 |
| `python/` | Python 문법 검사와 예제 실행 |
| `java/` | Java 문법 검사, 예제 실행, 자동완성 |

팩을 하나도 넣지 않아도 문제 패널, 임시저장, 템플릿 등을 쓸 수 있습니다.
설치하지 않은 언어의 검사·실행을 누르면 설치 안내가 표시됩니다. 팩은 해당 언어의 기능이 요청될 때만 로드하며, 실행 중 원격에서 내려받지 않습니다.

## 지원 언어

C, C++, Python 3 (PyPy3 포함), Java

- C / C++의 표준 버전은 제출 폼에서 고른 언어를 따릅니다 (`C++17` → `gnu++17`, `C11` → `gnu11`).
- Python 3와 PyPy3는 둘 다 같은 CPython으로 실행합니다.
- Java는 제출 폼에서 고른 버전(Java 8 / 11 / 15 등)과 상관없이 같은 컴파일러로 실행합니다.

## 기능

### 문제 보기

- **문제 패널**: 제출 페이지 왼쪽에 문제를 띄웁니다. 한국어/English 전환, 마지막으로 고른 언어 기억(📌).

### 검사·실행

- **문법 검사** (`⌘;`): 브라우저 안에서 코드를 검사하고(C / C++는 clang, Python은 CPython, Java는 javac), 에러 줄을 누르면 그 줄로 이동합니다.
- **예제 실행** (`⌘'`): 코드를 예제 입력으로 실행하고 예제 출력과 비교합니다. 입력·출력, 디버그 출력(stderr), 시간 초과(5초)·런타임 에러를 보여 줍니다. 런타임 에러·시간 초과 때는 IDE처럼 출력 순서 그대로의 콘솔과 원본 에러, 스택 트레이스(`at 함수 (main.cpp:줄)`, 누르면 그 줄로 이동), 종료 코드(SIGSEGV 등)를 보여 줍니다.
- **+ 예제**: 직접 만든 예제를 문제별로 저장해 함께 실행합니다. 기대 출력을 비우면 출력만 보여 줍니다.

### 코드 작성

- **임시저장**: 작성 중인 코드를 문제별로 자동 저장하고, 예제 실행 때마다 결과가 붙은 스냅샷을 남깁니다. 목록에서 미리보기 후 불러올 수 있습니다.
- **템플릿**: 빈 편집기에 선택한 언어(C / C++ / Java / Python)의 템플릿을 자동으로 넣고, 버튼으로 언제든 적용할 수 있습니다. 템플릿은 확장 설정에서 수정합니다.
- **자동완성** (C / C++ / Java): 이름을 두 글자 이상 치거나 `.` `->` `::` 뒤에서 후보 목록이 뜹니다. 변수의 타입을 따라가므로 `v.` 뒤에는 `vector`의 멤버가, 구조체 변수 뒤에는 그 필드가, Java의 `list.get(0).` 뒤에는 원소 타입의 메서드가 나옵니다. `↑` `↓`로 고르고 `Enter` / `Tab`으로 넣고 `Esc`로 닫습니다. `Ctrl+Space`로 직접 열 수 있고, 버튼 줄의 **자동완성 켬/끔** 버튼(지원 언어를 골랐을 때만 보임)이나 확장 설정에서 끌 수 있습니다.
- **주석 토글** (`⌘/`): 선택한 줄에 주석을 넣거나 뺍니다.

### 사이트 전체

- **📚 문제집 창**: 모든 BOJ 페이지 오른쪽 아래에서 그룹별 문제집과 그 안의 목록·문제를 접고 펼쳐 봅니다. 로그인하면 맞은(✓)·부분 점수(◐)·틀린(✗) 문제와 진행도를 표시합니다. 그룹은 그룹 페이지에 들어가면 자동으로 추가됩니다.
- **다크모드**: 확장 아이콘 메뉴에서 백준 사이트 전체를 다크모드로 바꿉니다.

Windows/Linux에서는 `⌘` 대신 `Ctrl`입니다.

## 제한사항

문법 검사와 예제 실행은 BOJ 서버가 아니라 브라우저 안의 WebAssembly 실행 환경(C / C++는 clang, Python은 Pyodide, Java는 TeaVM)으로 돌아갑니다. 그래서 여기서 맞아도 BOJ에서 틀릴 수 있고, 반대도 가능합니다.

### C / C++

- 32비트(wasm32) 환경이라 `long`과 포인터가 4바이트입니다 (BOJ는 8바이트). 큰 수는 `long long`을 쓰세요.
- 브라우저 실행 환경 한계로 재귀 깊이는 약 1만 단계까지입니다. 깊은 재귀는 BOJ에서 통과해도 여기서는 멈출 수 있습니다.
- 실행 시간은 BOJ와 다르게 나오고, 메모리 제한은 확인하지 않습니다. 시간 초과는 문제의 제한과 상관없이 5초입니다.

- 자동완성은 처음 한 번 준비에 몇 초 걸립니다 (편집기를 처음 누를 때 미리 시작). 10분 동안 쓰지 않으면 다시 준비합니다.

### C++만

- 표준 라이브러리가 GCC의 libstdc++가 아니라 libc++입니다. `<ext/pb_ds/...>` 같은 GCC 전용 헤더는 없습니다 (`<bits/stdc++.h>`는 대체 헤더로 지원).
- 예제 실행에서는 예외(`try`/`throw`)를 쓸 수 없습니다. 문법 검사에는 영향이 없습니다.

### Python

- Pyodide의 CPython 3.14로 실행합니다. PyPy3를 골라도 CPython이라 실행 시간이 BOJ와 많이 다를 수 있습니다.
- 표준 라이브러리만 쓸 수 있습니다.
- 메모리 제한은 확인하지 않습니다. 시간 초과는 문제의 제한과 상관없이 5초입니다.

### Java

- JVM이 아니라 [TeaVM](https://teavm.org)으로 WebAssembly로 바꿔 실행합니다. Java 표준 라이브러리의 일부만 있어서, 없는 기능(스레드, `Integer.sum`·`Long.max` 같은 일부 메서드)을 쓰면 BOJ에서는 되는 코드도 여기서는 컴파일 에러가 납니다.
- 입출력(`System.in`, `Scanner`, `BufferedReader`, `BufferedWriter`, `PrintWriter`), `printf` / `String.format`, `System.exit`은 확장이 만든 대체 구현으로 돌아갑니다. 흔히 쓰는 범위는 되지만 JVM과 완전히 같지는 않습니다 (`Scanner`는 주요 메서드만, 서식은 `%d %s %c %b %f %e %x %o %n`).
- 배열 범위 초과·0으로 나누기·널 참조는 Java 예외가 아니라 바로 런타임 에러로 끝나서 `try`/`catch`로 잡을 수 없습니다. 런타임 에러의 스택 트레이스(줄 번호)는 나오지 않습니다. 잘못된 형 변환은 `ClassCastException` 없이 넘어갑니다.
- 재귀 깊이는 함수에 따라 약 2천~6천 단계까지입니다 (C / C++보다 얕음). 깊은 재귀(큰 트리·그래프 DFS)는 BOJ에서 통과해도 여기서는 멈출 수 있습니다.
- 클래스 이름은 BOJ처럼 `Main`이어야 합니다.
- 자동완성은 컴파일러가 아니라 확장이 소스를 훑어 타입을 추정하는 방식입니다. 변수·필드·메서드 호출·배열·제네릭은 따라가지만, 람다의 매개변수나 `stream().map(...)`처럼 추론이 필요한 타입에서는 후보가 나오지 않거나 `Object`의 메서드만 나옵니다. 후보는 이 실행 환경에 있는 메서드만 나옵니다.
- 실행 시간은 BOJ와 다르게 나오고, 메모리 제한은 확인하지 않습니다. 시간 초과는 문제의 제한과 상관없이 5초입니다.

## 서드파티

- `clang/`: [YoWASP Clang](https://github.com/YoWASP/clang) (`@yowasp/clang` 21.1.4-3) — LLVM/Clang, Apache License 2.0 with LLVM Exceptions. `clang/include/bits/stdc++.h`는 이 확장이 추가한 대체 헤더입니다.
- `vendor/wasi-shim.js`: [@bjorn3/browser_wasi_shim](https://github.com/bjorn3/browser_wasi_shim) 0.4.2 번들 — MIT OR Apache-2.0.
- `vendor/pyodide/`: [Pyodide](https://github.com/pyodide/pyodide) 314.0.8 (core 배포판 일부) — MPL-2.0. CPython과 표준 라이브러리 포함.

- `vendor/teavm/`: [TeaVM](https://github.com/konsoletyper/teavm)과 [teavm-javac](https://github.com/konsoletyper/teavm-javac) (teavm.org playground 배포본, 2025-06) — TeaVM은 Apache License 2.0, 포함된 javac(OpenJDK)는 GPLv2 with Classpath Exception. `teavm-runtime.js`는 확장 페이지에서 돌도록 `new Function`을 없앤 수정본이고, `compile-classlib-teavm.bin`은 `patch-sdk.py`로 메서드 이름 오류(`getMessage`, `getClass`, `StringBuilder.append` 등)를 고친 수정본입니다.

## 개발

코드 구조는 [docs/structure.md](docs/structure.md)에 있습니다.

### 테스트

```
node test/run.mjs            # 전체
node test/run.mjs bfs        # 이름에 bfs가 들어간 것만
node test/run.mjs Main.java  # Java 풀이만
node test/run.mjs completion # 자동완성 후보만
node test/run.mjs editor     # 편집기의 자동완성 목록만
```

`test/cases/`의 문제 유형별 풀이(입출력, 정렬, BFS/DFS, 다익스트라, DP, 유니온 파인드, 이분 탐색, 문자열, 스택, 큰 수, 실수 출력, 백트래킹 등)를 헤드리스 Chromium에 올린 확장의 **예제 실행**으로 돌려 채점 결과를 확인합니다. BOJ 페이지는 가짜로 대체하므로 acmicpc.net에 접속하지 않습니다. Node 22 이상과 Chromium이 필요합니다 (`npx playwright install chromium` 또는 `CHROME_PATH` 지정).

케이스 추가: `test/cases/<이름>/`에 예제(`1.in`, `1.out`, …)와 풀이(`Main.java`, `main.py`, `main.cpp`, `main.c` 중 원하는 것)를 넣습니다. 에러가 나야 하는 케이스는 결과에 맞아야 할 정규식을 `expect.txt`에 적습니다. 자동완성 케이스는 `test/completions.mjs`(어디서 무엇이 나와야 하는지)와 `test/editor.mjs`(편집기에 실제로 입력해 목록·키·토글 확인)에 있습니다. 테스트 페이지의 편집기는 `test/vendor/codemirror/`의 CodeMirror 5(MIT)입니다.
