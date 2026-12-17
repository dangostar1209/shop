# 바람상점 교육용 쇼핑몰

## 소개

바람상점은 상품 목록, 상품 검색, 장바구니를 연습하는 교육용 쇼핑몰입니다. 실제 결제 기능은 없고 개인정보를 저장하지 않습니다.

## 파일 역할

| 파일 | 역할 |
|---|---|
| `README.md` | 프로젝트 소개, 준비 방법, 실행·테스트·배포 정보를 안내합니다. |
| `.env.example` | 비어 있는 `PAYMENT_API_KEY` 환경변수 예시입니다. 실제 값은 `.env`에만 두도록 안내합니다. |
| `.gitignore` | `node_modules/`와 `.env`가 Git에 올라가지 않도록 제외합니다. |
| `.github/copilot-instructions.md` | Copilot에게 전달하는 프로젝트 규칙과 작업 안내입니다. |
| `.github/workflows/ci.yml` | `npm test`를 실행하고, 성공한 `main` 변경을 GitHub Pages에 배포합니다. |
| `index.html` | 쇼핑몰 페이지의 HTML 뼈대와 화면 요소를 정의합니다. |
| `style.css` | 쇼핑몰의 색상, 배치, 반응형 화면 모양을 정합니다. |
| `app.js` | 상품 표시·검색·장바구니와 화면 갱신을 처리합니다. |
| `app.test.js` | 화면 코드의 상품 표시와 사용자 동작을 검사합니다. |
| `cart.js` | 장바구니 수량 검증, 가격 합계, 배송비 계산을 담당합니다. |
| `search.js` | 검색어를 정리하고 상품 목록을 필터링합니다. |
| `storage.js` | 브라우저 저장소에 장바구니를 저장하고 다시 불러옵니다. |
| `products.json` | 상품 ID, 이름, 가격 데이터를 담습니다. |
| `package.json` | 프로젝트 정보와 `npm start`, `npm test` 명령을 정의합니다. |
| `package-lock.json` | npm 패키지 버전을 고정합니다. |
| `tests/cart.test.mjs` | 장바구니 계산과 수량 검증 함수를 검사합니다. |
| `tests/search.test.mjs` | 상품 검색 함수를 검사합니다. |
| `tests/storage.test.mjs` | 장바구니 저장과 복원 함수를 검사합니다. |
| `images/hero.png` | 첫 화면의 큰 배경 이미지입니다. |
| `images/mug.png` | 머그컵 상품 이미지 파일입니다. 현재 화면 코드에서 직접 참조되는지는 확인되지 않았습니다. |
| `images/notebook.png` | 노트 상품 이미지 파일입니다. 현재 화면 코드에서 직접 참조되는지는 확인되지 않았습니다. |
| `images/pouch.png` | 파우치 상품 이미지 파일입니다. 현재 화면 코드에서 직접 참조되는지는 확인되지 않았습니다. |
| `images/products/mug.png` | 상품 목록에서 사용하는 머그컵 이미지입니다. |
| `images/products/notebook.png` | 상품 목록에서 사용하는 노트 이미지입니다. |
| `images/products/pouch.png` | 상품 목록에서 사용하는 파우치 이미지입니다. |
| `docs/비밀값_점검표.md` | 저장소의 비밀값 점검 내용을 기록합니다. |
| `docs/장애보고서_v2.md` | v2 수량 입력 장애와 확인·조치 기록을 정리합니다. |

## 준비

- Windows
- Visual Studio Code
- Node.js 22 이상
- Git

## 실행

VS Code Copilot에게 다음과 같이 요청할 수 있습니다.

> 이 쇼핑몰을 내 컴퓨터에서 볼 수 있게 띄워 줘

또는 VS Code 터미널에서 프로젝트 폴더로 이동한 뒤 다음을 실행하고, 터미널에 표시된 로컬 서버 주소를 브라우저에서 여세요.

```powershell
npm start
```

`index.html` 파일을 더블클릭해서 열지 마세요. 로컬 서버로 실행해야 상품 데이터와 화면 기능이 정상 동작합니다.

## 테스트

PowerShell에서 아래 명령으로 테스트합니다.

```powershell
npm test
```

PowerShell 실행 정책 때문에 `npm test`가 막히면 다음 명령을 사용하세요.

```powershell
npm.cmd test
```

현재 저장소에는 테스트가 **33개** 있습니다. (요청에 적힌 20개와 실제 실행 결과가 달라, 실행 결과를 기준으로 적었습니다.)

## 배포

배포 주소: [https://dangostar1209.github.io/shop/](https://dangostar1209.github.io/shop/)

저장소의 `.github/workflows`에는 GitHub Pages용 `ci.yml`만 있으며, Azure Static Web Apps 배포 파일은 확인되지 않았습니다. 따라서 Azure 설정값은 다음과 같습니다.

- 앱 위치: 확인 필요
- 출력 위치: 확인 필요
- `skip_app_build`: 확인 필요

현재 확인되는 workflow는 테스트가 성공한 뒤 `main`의 파일을 GitHub Pages에 배포합니다.

## 장애 사례

[v2 수량 입력 장애 보고서](./docs/장애보고서_v2.md)

## 한계

실제 결제, 회원 기능, 주문 접수 기능은 없습니다. 브라우저에 표시되는 합계는 보여 주기용입니다. 실제 서비스에서는 서버에서 가격과 합계를 다시 계산해야 합니다.
