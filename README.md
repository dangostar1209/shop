# 바람상점 교육용 쇼핑몰

## 소개

바람상점은 상품 목록, 검색, 장바구니, 주문을 연습하는 교육용 쇼핑몰입니다. 로컬 Node.js 서버에서는 SQLite를 사용하고, GitHub Pages에서는 브라우저 저장소만 사용하는 데모로 동작합니다. 외부 인증, 결제, 데이터베이스 서비스에는 연결하지 않으며 실제 결제나 배송은 처리하지 않습니다.

## 파일 역할

| 파일 | 역할 |
|---|---|
| `README.md` | 프로젝트 소개, 준비 방법, 실행·테스트·배포 정보를 안내합니다. |
| `.env.example` | 비어 있는 `PAYMENT_API_KEY` 환경변수 예시입니다. 실제 값은 `.env`에만 두도록 안내합니다. |
| `.gitignore` | `node_modules/`, `.env`, `data/`가 Git에 올라가지 않도록 제외합니다. |
| `.github/copilot-instructions.md` | Copilot에게 전달하는 프로젝트 규칙과 작업 안내입니다. |
| `.github/workflows/ci.yml` | `npm test`를 실행하고, 성공한 `main` 변경을 GitHub Pages에 배포합니다. |
| `index.html` | 쇼핑몰 페이지의 HTML 뼈대와 화면 요소를 정의합니다. |
| `checkout.html` | 주문 상품과 주문자 정보 입력 화면을 정의합니다. |
| `product.html` | 상품 설명과 색상 옵션을 보여 주고, 선택한 색상을 장바구니와 주문에 담습니다. |
| `favorites.html` | 로그인한 계정의 찜 목록을 보여 줍니다. |
| `signup.html`, `login.html` | 로컬 회원가입과 로그인 화면을 정의합니다. |
| `mypage.html` | 회원 정보, 내 주문, 찜 목록, 리뷰를 보여 줍니다. |
| `style.css` | 쇼핑몰의 색상, 배치, 반응형 화면 모양을 정합니다. |
| `app.js` | 상품 표시·검색·장바구니와 화면 갱신을 처리합니다. |
| `checkout.js` | 주문서와 결제 방식 선택을 로컬 API에 보내고, 저장이 끝나면 주문 정보를 보여 줍니다. |
| `server.js` | 로컬 웹 서버와 주문·회원·찜·리뷰 API를 실행하고 주문 금액을 다시 계산합니다. |
| `database.js` | 로컬 SQLite 테이블을 만들고 기존 주문을 보존하면서 색상 옵션 저장 구조를 준비합니다. |
| `api.js` | GitHub Pages에서 API 요청 대신 브라우저 안에 데모 회원·주문·찜·리뷰 데이터를 저장합니다. |
| `product.js`, `favorites.js`, `signup.js`, `login.js`, `mypage.js` | 상품 상세, 찜, 회원 인증, 마이페이지 화면 동작을 처리합니다. |
| `auth-ui.js` | 로그인 상태에 따라 상단 회원 메뉴를 표시합니다. |
| `data/shop.sqlite` | 회원·세션·찜·리뷰·주문 정보를 저장합니다. Git에는 올라가지 않습니다. |
| `data/orders.json` | 이전 버전의 주문이 있으면 SQLite로 가져오는 원본입니다. 가져온 뒤에도 보존합니다. |
| `app.test.js` | 화면 코드의 상품 표시, 장바구니, 주문 링크 동작을 검사합니다. |
| `cart.js` | 장바구니 수량 검증, 가격 합계, 배송비 계산을 담당합니다. |
| `search.js` | 검색어를 정리하고 상품 목록을 필터링합니다. |
| `storage.js` | 브라우저 저장소에 색상별 장바구니를 저장하고 이전 장바구니도 복원합니다. |
| `products.json` | 상품 ID, 이름, 가격, 설명, 선택 가능한 색상 데이터를 담습니다. |
| `package.json` | 프로젝트 정보와 `npm start`, `npm test` 명령을 정의합니다. |
| `package-lock.json` | npm 패키지 버전을 고정합니다. |
| `tests/cart.test.mjs` | 장바구니 계산과 수량 검증 함수를 검사합니다. |
| `tests/search.test.mjs` | 상품 검색 함수를 검사합니다. |
| `tests/storage.test.mjs` | 장바구니 저장과 복원 함수를 검사합니다. |
| `tests/backend.test.mjs` | 로컬 주문, 색상 옵션, DB 마이그레이션, 회원별 데이터 분리와 리뷰 권한을 검사합니다. |
| `images/hero.png` | 첫 화면의 큰 배경 이미지입니다. |
| `images/mug.png` | 머그컵 상품 이미지 파일입니다. 현재 화면 코드에서 직접 참조되는지는 확인되지 않았습니다. |
| `images/notebook.png` | 노트 상품 이미지 파일입니다. 현재 화면 코드에서 직접 참조되는지는 확인되지 않았습니다. |
| `images/pouch.png` | 파우치 상품 이미지 파일입니다. 현재 화면 코드에서 직접 참조되는지는 확인되지 않았습니다. |
| `images/products/mug.png` | 상품 목록에서 사용하는 머그컵 이미지입니다. |
| `images/products/mug-white.png` | 머그컵 상세에서 화이트를 선택했을 때 표시하는 이미지입니다. |
| `images/products/mug-gray.png` | 머그컵 상세에서 그레이를 선택했을 때 표시하는 이미지입니다. |
| `images/products/notebook.png` | 상품 목록에서 사용하는 노트 이미지입니다. |
| `images/products/notebook-white.png` | 노트 상세에서 화이트를 선택했을 때 표시하는 이미지입니다. |
| `images/products/notebook-gray.png` | 노트 상세에서 그레이를 선택했을 때 표시하는 이미지입니다. |
| `images/products/pouch.png` | 상품 목록에서 사용하는 파우치 이미지입니다. |
| `images/products/pouch-white.png` | 파우치 상세에서 화이트를 선택했을 때 표시하는 이미지입니다. |
| `images/products/pouch-ivory.png` | 파우치 상세에서 아이보리를 선택했을 때 표시하는 이미지입니다. |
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

PowerShell에서 `npm start`가 실행 정책 때문에 막히면 `npm.cmd start`를 사용하세요.

`index.html` 파일을 더블클릭해서 열지 마세요. 로컬 서버로 실행해야 상품 데이터와 화면 기능이 정상 동작합니다.

로컬 서버의 새 주문과 회원 정보는 `data/shop.sqlite`에 저장됩니다. 기존 `data/orders.json`이 있으면 계정에 임의로 연결하지 않고 한 번 가져옵니다. 이 파일들은 `.gitignore`에 포함되어 GitHub에 올라가지 않습니다. GitHub Pages 데모에서는 데이터가 현재 브라우저의 저장소에만 남으며 다른 기기와 공유되지 않습니다. 데모에는 실제 개인정보나 비밀번호를 입력하지 마세요.

테스트 데이터를 초기화하려면 로컬 서버를 종료한 뒤 `data/shop.sqlite`를 직접 삭제할 수 있습니다. 기존 `data/orders.json`은 가져오기 원본이므로 삭제하지 마세요.

## 테스트

PowerShell에서 아래 명령으로 테스트합니다.

```powershell
npm test
```

PowerShell 실행 정책 때문에 `npm test`가 막히면 다음 명령을 사용하세요.

```powershell
npm.cmd test
```

현재 저장소에는 테스트가 **45개** 있습니다.

## 배포

배포 주소: [https://dangostar1209.github.io/shop/](https://dangostar1209.github.io/shop/)

저장소의 `.github/workflows`에는 GitHub Pages용 `ci.yml`만 있으며, Azure Static Web Apps 배포 파일은 확인되지 않았습니다. 따라서 Azure 설정값은 다음과 같습니다.

- 앱 위치: 확인 필요
- 출력 위치: 확인 필요
- `skip_app_build`: 확인 필요

현재 확인되는 workflow는 테스트가 성공한 뒤 `main`의 파일을 GitHub Pages에 배포하며, artifact 조회가 일시적으로 실패하면 잠시 기다린 뒤 한 번 재시도합니다. GitHub Actions에서 `main` 브랜치를 선택해 workflow를 수동 실행할 수도 있습니다. GitHub Pages에는 백엔드가 없으므로 회원가입·로그인·찜·주문·리뷰는 브라우저 저장소 기반의 데모로 동작합니다. 데이터는 그 브라우저에서만 보이며 보안이 필요한 실제 계정이나 주문용이 아닙니다.

## 장애 사례

[v2 수량 입력 장애 보고서](./docs/장애보고서_v2.md)

## 한계

실제 결제, 외부 인증·연동, 배송을 위한 주문 접수는 없습니다. 카드와 무통장 입금은 연습용 선택지만 저장합니다. GitHub Pages의 데모 계정과 데이터는 브라우저 저장소에 있으므로 다른 기기로 이어지지 않고, 사용자가 브라우저에서 수정할 수도 있습니다. 실제 개인정보나 비밀번호를 사용하지 마세요. 로컬 서버의 주문 합계는 서버가 상품 파일을 기준으로 다시 계산합니다.
