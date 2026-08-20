# 📦 HS코드 · 관세 조회기

물품을 설명하면 **HS 코드**를 찾아주고, 그 코드로 **수입국가별 관세율**을 한 번에 조회하는 웹 앱입니다.

- 한국어/영어 키워드 또는 HS 코드로 검색 (내장 사전 264개 소호 · 96개 류)
- 선택적으로 OpenAI 기반 품목분류 추천
- 한국 · 미국 · EU · 일본 · 중국 · 대만 등 **41개 수입국** 세율 조회
- CIF 기준 예상 관세·부가세 계산기

## 빠른 시작

```bash
npm install
cp .env.example .env      # 필요한 키를 채워 넣습니다 (없어도 실행됩니다)
npm start                 # http://localhost:3000
```

## 세율 데이터는 어디서 오는가

세율 수치는 **전부 실행 시점에 공개 API에서 가져옵니다.** 이 저장소에는 세율이 저장되어 있지 않고,
조회에 실패하면 추정값을 만들어내지 않고 실패 사유를 그대로 표시합니다.

| 대상 | 제공자 | 인증키 | 내용 |
| --- | --- | --- | --- |
| 🇰🇷 한국 | 관세청 UNIPASS `관세율기본조회` | **필요** | 기본세율·WTO협정세율·FTA 협정세율 등 세율구분별 원자료 |
| 🇺🇸 미국 | USITC HTS REST | 불필요 | HTSUS의 General(MFN) / Special(FTA) / Column 2 |
| 그 외 39개국 | World Bank WITS (UNCTAD TRAINS) | 불필요 | HS 6단위 MFN 실행세율(해당 소호 세번들의 단순평균) |

한국·미국은 전용 제공자를 먼저 쓰고, 실패하면 WITS 값으로 대체한 뒤 카드에 `대체 자료` 배지를 붙입니다.

### UNIPASS 인증키 발급

1. <https://unipass.customs.go.kr> 접속 → 로그인
2. `업무지원 > 정보제공 > OPEN API > 활용신청`에서 **관세율기본조회** 신청
3. 발급받은 인증키를 `.env`의 `UNIPASS_API_KEY`에 넣습니다

키가 없으면 한국도 WITS 평균세율로 표시되며, 화면 상단 배지에 `키 미설정`으로 나타납니다.
서비스 경로가 개편되면 코드를 고치지 않고 `UNIPASS_TARIFF_PATH`로 덮어쓸 수 있습니다.

### AI 추천 (선택)

`OPENAI_API_KEY`를 설정하면 `🤖 AI 추천` 버튼이 동작합니다. 모델이 제안한 코드는
내장 사전과 대조해 **사전에 없는 코드에는 경고 표시**를 붙입니다. 키가 없으면 버튼은
키워드 검색 결과로 대신 응답합니다.

## API

| 메서드 | 경로 | 설명 |
| --- | --- | --- |
| `GET` | `/api/health` | 제공자별 설정 상태 |
| `GET` | `/api/countries` | 조회 가능한 수입국 목록 |
| `GET` | `/api/chapters` | HS 류(2단위) 목록 |
| `GET` | `/api/hs/search?q=무선+이어폰` | 내장 사전 키워드/코드 검색 |
| `POST` | `/api/hs/ai` | `{"query":"..."}` — AI 품목분류 추천 |
| `GET` | `/api/tariff?hs=851830&countries=KR,US,JP` | 국가별 세율 조회 |

```bash
curl "http://localhost:3000/api/hs/search?q=전기자동차"
curl "http://localhost:3000/api/tariff?hs=870380&countries=KR,US,EU,JP,CN,TW"
```

`hs`는 6~10자리를 받습니다. 6자리를 주면 한국 조회 시 `0000`을 붙여 10단위 세번으로 질의하므로,
정확한 한국 세율이 필요하면 10자리 세번을 그대로 넣으세요.

## 배포

- **Vercel**: `vercel.json`이 `server.js`를 서버리스 함수로 라우팅합니다. 환경변수는 프로젝트 설정에 등록하세요.
- **Railway / Render / Fly**: `Procfile`의 `web: node server.js`를 그대로 사용합니다.

Node 18 이상이 필요합니다(전역 `fetch` 사용).

## 프로젝트 구조

```
server.js                 Express 앱과 라우트
src/hsSearch.js           내장 사전 검색 (키워드 점수 + 코드 접두 매칭)
src/tariff.js             국가별 제공자 선택과 대체 로직
src/countries.js          41개 수입국 레지스트리
src/providers/unipass.js  한국 관세청
src/providers/usitc.js    미국 HTSUS
src/providers/wits.js     World Bank WITS 다국가
src/http.js               타임아웃·재시도·TTL 캐시
src/xml.js                의존성 없는 최소 XML 파서
data/hs-codes.json        HS 2022 6단위 소호 사전 (한/영 품명 + 검색 키워드)
data/hs-chapters.json     HS 류(2단위) 96개
public/                   단일 페이지 프런트엔드
```

```bash
npm run check   # 문법 검사 + 데이터 무결성 검증
```

## 알아둘 점

- **내장 사전은 전체 HS가 아닙니다.** 자주 조회되는 264개 소호만 담았습니다. 사전에 없는 코드도
  6자리를 직접 입력하면 관세 조회는 그대로 동작합니다. 품목을 추가하려면 `data/hs-codes.json`에
  `{"c","ko","en","kw"}` 항목을 넣고 `npm run check`를 돌리세요.
- **WITS 세율은 6단위 평균값**입니다. 실제 부과 세율은 각국 8~10단위 세번에서 갈리므로,
  정밀한 값이 필요하면 해당국 세관 자료로 확인해야 합니다.
- **EU는 27개 회원국 공통관세(TARIC)** 기준 한 줄로 표시합니다.
- 대만·인도·스위스·노르웨이는 WITS reporter 코드 표기가 자료마다 달라 대체 코드로 한 번 더 시도합니다.
- 표시되는 모든 값은 참고용입니다. 실제 통관 세율은 세번 10단위 분류, 원산지 증명, 협정 적용 여부,
  조정관세·할당관세 등에 따라 달라집니다.

## 라이선스

MIT — `LICENSE` 참조.
