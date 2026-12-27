# Today’s Sky · 오늘의 하늘

[지금 안산의 하늘 보기](https://todays-sky-sage.vercel.app/) · [뉴욕의 여름밤 열기](https://todays-sky-sage.vercel.app/#sky=5128581.29753400.1) · [데모 소스](https://github.com/betterthanhajin/todays-sky/tree/c5728ea7a85e7cff4f2ccf8f21bcd982d2d8737a)

휴대폰에서 하늘을 좌우로 밀면 시간이 흐릅니다. 일출 직전의 빛부터 밤하늘의 별자리까지, 기기 시계를 바꾸지 않고 한 장소의 하루를 살펴볼 수 있습니다. Next.js와 TypeScript로 장소와 시간을 관리하고 WebGL로 하늘을 그립니다.

## 뉴욕에서 같은 밤 만나기

1. 위의 뉴욕 링크를 열면 현지 시각 **2026년 7월 27일 밤 10시**에 별자리 안내가 켜집니다.
2. 하늘을 밀어 시간을 바꾸고 계절 버튼으로 다른 달의 하늘과 비교해 보세요.
3. 날짜 옆의 **이 하늘 공유** 버튼을 누르면 다른 기기에서도 같은 장소와 시각을 열 수 있습니다.

공유 링크는 도시, 시각, 별자리 표시 여부를 담습니다. 공유 화면의 구름은 예시입니다. 그날의 실제 날씨를 재현하지는 않습니다.

## 구현에서 살펴볼 두 가지

### 뉴욕에 새벽 1시 30분이 두 번 오는 날

서머타임이 끝나는 날에는 시계를 한 시간 뒤로 돌립니다. 현지 시각만 공유하면 첫 번째 1시 30분과 두 번째 1시 30분을 구분할 수 없습니다. 링크에 도시 ID와 UTC 기준 분을 넣고, 열 때 해당 도시의 시간대로 바꿉니다. [공유 링크 처리](https://github.com/betterthanhajin/todays-sky/blob/c5728ea7a85e7cff4f2ccf8f21bcd982d2d8737a/lib/sky-link.ts)와 [한 시간 차이가 유지되는지 확인하는 테스트](https://github.com/betterthanhajin/todays-sky/blob/c5728ea7a85e7cff4f2ccf8f21bcd982d2d8737a/tests/sky-link.test.mjs)를 함께 볼 수 있습니다.

### 휴대폰을 돌릴 때 하늘이 깜빡이는 문제

캔버스의 크기를 바꾸는 순간 기존 그림이 지워집니다. 화면 크기가 달라지면 새 치수를 기록해 두고, 다음 프레임에서 하늘을 그리기 직전에 캔버스 크기를 바꿉니다. [SkyShader의 측정과 그리기](https://github.com/betterthanhajin/todays-sky/blob/c5728ea7a85e7cff4f2ccf8f21bcd982d2d8737a/components/SkyShader.tsx)에서 순서를 확인할 수 있습니다.

## 데모와 같은 버전 실행하기

기본 브랜치에는 초기 버전이 있습니다. 날짜 선택과 공유를 포함한 데모를 재현하려면 아래 커밋을 사용하세요. Node.js 22.16 이상과 npm을 권장합니다.

```sh
git clone --branch feat/sky-time-scrubber https://github.com/betterthanhajin/todays-sky.git
cd todays-sky
git switch --detach c5728ea7a85e7cff4f2ccf8f21bcd982d2d8737a
npm ci
npm run dev
```

[로컬 화면](http://localhost:3000/)을 열어 확인하세요. 개발 서버를 종료한 뒤 다음 명령으로 시간대 계산, 위치 검색, 공유 링크를 포함한 테스트와 빌드를 확인할 수 있습니다.

```sh
npm test
npm run lint
npm run build
```

## 천문 자료

[별자리 자료 출처](https://github.com/betterthanhajin/todays-sky/blob/c5728ea7a85e7cff4f2ccf8f21bcd982d2d8737a/public/stars/credits.txt)와 [달 표면 자료](https://github.com/betterthanhajin/todays-sky/tree/c5728ea7a85e7cff4f2ccf8f21bcd982d2d8737a/public/moon)를 소스와 함께 제공합니다.
