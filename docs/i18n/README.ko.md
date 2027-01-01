[English](../../README.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja.md) · 한국어 · [Español](README.es.md) · [Português (Brasil)](README.pt-BR.md) · [Français](README.fr.md) · [Deutsch](README.de.md) · [हिन्दी](README.hi.md)

> 이 페이지는 번역본입니다. [영어 README](../../README.md)와 내용이 다르면 영어판이 최신입니다.

# ViewRight

**하나의 창에서 모든 문서를.** Windows와 macOS에서 Markdown, Word, PDF, HTML, 이미지, 텍스트 파일을 열고 편집하고 검색하는 로컬 우선 데스크톱 앱입니다. 계정도 클라우드도 필요 없습니다.

![ViewRight: 하나의 창에서 모든 문서를](../../docs/launch/assets/viewright-banner.png)

[웹사이트](https://viewright.cc) · [다운로드](https://viewright.cc/downloads/) · [기능 상세 설명](../../docs/FEATURES.md) · [변경 이력](../../CHANGELOG.md) · [기여하기](../../CONTRIBUTING.md)

> **다운로드 버전은 이 소스보다 오래되었고 기능도 더 적습니다.** 예를 들어 [다운로드 페이지](https://viewright.cc/downloads/)에는 PDF가 읽기 전용으로 나와 있습니다. 아래 표는 이 저장소의 소스인 버전 0.1.167을 기준으로 합니다.

## 열 수 있는 파일

| 형식 | 할 수 있는 작업 |
|---|---|
| Markdown, MDX | 디자인된 페이지로 읽기, 페이지에서 바로 또는 소스에서 편집 |
| Word(DOCX) | 읽기 및 편집, 메모, 변경 내용 추적, 머리글과 바닥글 표시(편집은 실험적 기능) |
| PDF | 기존 텍스트 편집, 텍스트 추가, 강조 표시, 펜으로 자유롭게 그리기, 스탬프, 양식 작성, 서명, 페이지 재정렬 및 추출, 스캔한 페이지 OCR |
| HTML | 대화형 미리보기 또는 스크립트를 끈 미리보기, 블록 편집, 소스 |
| 이미지(PNG, JPEG, WebP, GIF, BMP, SVG, AVIF, ICO, HEIC, TIFF) | 보기 및 폴더 안의 이미지 넘겨 보기, 자르기, 회전, 보정, 크기 조정, 텍스트 추가, 내보내기 |
| 텍스트 및 코드(TXT, JSON, YAML, CSV, 로그, TS, Python, SQL 등) | 일반 텍스트로 편집, CSV는 표, JSON은 트리, 코드는 구문 색상과 접기 지원 |
| 웹 주소 | 웹 페이지나 로컬 개발 서버를 샌드박스 탭에서 열기 |

## 주요 기능

- **문서처럼 읽히는 Markdown.** 콜아웃, 단계 목록, 비교, FAQ가 컴포넌트로 렌더링됩니다. 표, 각주, 개요, 코드 강조(Shiki), 수식(KaTeX), 다이어그램(Mermaid)을 지원합니다. 페이지와 소스를 나란히 놓고 볼 수 있습니다.
- **어디서나 똑같은 찾기 막대.** 모든 형식에서, 열려 있는 모든 탭에서, 폴더 안의 텍스트 파일 전체에서 같은 단축키로 찾습니다.
- **여러 파일을 동시에 다루기 위한 설계.** 탭, 두 문서 나란히 보기, 파일과 폴더 고정, 그리고 저장하지 않은 초안까지 되살리는 세션 복원을 제공합니다.
- **명령 팔레트**(Ctrl/Cmd+Shift+P), 라이트 및 다크 테마, 아홉 가지 강조 색상.
- **명령줄 도구.** `viewright-cli info <file>`은 파일 정보를 보여 주고, `viewright-cli open <file>`은 파일을 앱에서 열며, `viewright-cli contract --json`은 이 두 명령의 사용 규격을 스크립트와 에이전트가 읽을 수 있게 출력합니다.
- **작은 다운로드 용량.** [Tauri](https://tauri.app)로 만들어 브라우저를 함께 배포하는 대신 시스템 웹 뷰(macOS는 WebKit, Windows는 WebView2)를 사용합니다.

## 아직 지원하지 않는 기능

- PDF: 문단 리플로, 페이지 삽입, 이미지 및 벡터 개체 편집, 오른쪽에서 왼쪽으로 쓰는 문자와 복잡한 문자 체계의 텍스트 셰이핑을 지원하지 않습니다.
- DOCX: 실무에서 쓰는 복잡한 파일은 믿고 사용하기 전에 더 많은 테스트가 필요합니다.
- Linux, iOS, Android 빌드는 없습니다.

## 개인정보 보호

문서는 사용자의 컴퓨터에만 남습니다. 계정, 사용 분석, 텔레메트리가 없습니다. 앱은 사용자가 열거나 선택한 것만 읽을 수 있으며, Rust 쪽에서 모든 경로를 검사합니다. 선택 사항인 진단 로그는 기기에만 저장되며 설정에서 끌 수 있습니다.

앱은 다음 경우에만 네트워크를 사용합니다.

- 업데이트 확인: 사용자가 요청할 때(또는 해당 설정을 켠 경우 앱을 시작할 때)
- 사용자가 지정한 웹 콘텐츠: URL 열기, 문서에서 따라간 링크, 사용자가 연 Markdown이나 HTML의 원격 리소스(Markdown의 원격 이미지는 허용하기 전까지 차단됨)
- Windows에서 Microsoft의 WebView2가 없을 때 설치 중에 이를 다운로드하는 경우

## 설치

[viewright.cc/downloads](https://viewright.cc/downloads/)에서 다운로드하세요. 이 페이지에서 각 설치 프로그램의 버전과 SHA-256을 확인할 수 있습니다.

- **Windows:** Windows 10 및 11용 x64 설치 프로그램, 서명됨.
- **macOS:** DMG, 서명 및 공증됨.

## 무료 오픈 소스

앱은 모든 기능을 포함해 무료이며, 모든 업데이트도 무료입니다. 라이선스 구매도, 체험 기간도, 기능 제한도, 계정도 없습니다.

## 소스에서 빌드하기

**새로 클론한 저장소는 아직 빌드되지 않습니다.** 고정해 둔 [RightKit](https://github.com/bogusyogi/rightkit) 버전 중 일부가 아직 공개되지 않았기 때문입니다. 남은 작업은 [state.md](../../state.md)에 있습니다.

Node.js, pnpm 12.29 이상, `rust-toolchain.toml`에 지정된 Rust 툴체인, 사용 중인 시스템에 맞는 [Tauri 사전 요구 사항](https://tauri.app/start/prerequisites/), 그리고 [RustRight](https://github.com/bogusyogi/rustright)의 빌드 도구인 `gate`가 필요합니다.

```bash
pnpm install --frozen-lockfile
pnpm exec tsc --noEmit                 # types
pnpm exec biome lint <changed files>   # lint
gate preflight .                       # repository rules, formatting, lockfiles
gate build . --workspace src-tauri --release  # Rust and frontend build
```

동작은 실제 앱을 사용자의 이용 흐름대로 조작하는 사용자 여정 테스트로 검증합니다. [docs/TESTING.md](../../docs/TESTING.md)를 참고하세요.

## 구성 방식

앱은 Rust 백엔드 위에 React와 TypeScript를 얹은 구조입니다. 로직 대부분은 문서 편집기, 파일 호스트, 업데이트, 설정을 담당하는 Apache-2.0 공유 패키지 모음인 [RightKit](https://github.com/bogusyogi/rightkit)에 있습니다. 이 저장소에는 화면, 스타일, 문구, 구성 등 ViewRight에만 해당하는 것이 들어 있습니다.

| 폴더 | 내용 |
|---|---|
| `src/` | 화면, 스타일, 테마, 문구 |
| `src-tauri/` | Rust 백엔드, 명령줄 도구, Tauri 구성 |
| `qa/` | 실제 앱을 대상으로 하는 사용자 여정 테스트 |
| `functions/`, `workers/` | 업데이트와 대기자 명단을 위한 소규모 Cloudflare 함수 |
| `legal/` | 개인정보 처리방침 및 서드파티 고지 |

## 보안

취약점은 비공개로 제보해 주세요. [SECURITY.md](../../SECURITY.md)를 참고하세요.

## 라이선스

[Apache License 2.0](../../LICENSE)이 적용됩니다. [NOTICE](../../NOTICE)도 참고하세요. 함께 포함된 서드파티 구성 요소에는 각자의 라이선스가 그대로 적용되며, 목록은 [서드파티 고지](../../legal/THIRD_PARTY_NOTICES.md)에 있습니다. ViewRight 이름과 로고는 이 라이선스의 적용 대상이 아닙니다.

Rotten Hand LLC가 사용하는 상호인 [Orthic Labs](https://orthiclabs.com)에서 만들었습니다.
