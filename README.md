# 📺 웁스튜브 OopsTube — 아이들 안전 영상 앱

윤진·형원이를 위한 **아이들 전용 안전 유튜브**. `pokemon-quest` 폴더와 주소를 완전히 분리해
안드로이드 크롬에서 **크롬 마크 없는 독립 앱(WebAPK)** 으로 설치되도록 만든 저장소입니다.

- 라이브: https://seyeonac4-cell.github.io/oopstube/
- 매니페스트 `id`·`start_url`·`scope`: 모두 `/oopstube/`
- 서비스 워커: `sw.js` (범위 `/oopstube/`, 껍데기만 캐시·네트워크 우선)

## 파일

| 파일 | 역할 |
| --- | --- |
| `index.html` | 앱 본체(진짜 유튜브 피드 스타일 UI, 엄마 PIN 허락 OTT) |
| `oopstube-data.js` | 영상 목록(7개 폴더, 277편) |
| `manifest.json` | PWA 매니페스트(`/oopstube/` 기준) |
| `sw.js` | 오프라인 껍데기 캐시 + 설치 인식용 서비스 워커 |
| `pwa-install.js` | 화면 구석 「앱으로 설치」 알약 버튼 |
| `assets/oopstube/` | 앱 아이콘 180·192·512·512(maskable) |

## 설치

1. 안드로이드 **크롬**에서 https://seyeonac4-cell.github.io/oopstube/ 열기
2. 오른쪽 위 `⋮` → **홈 화면에 추가** → **설치**
   (화면 구석의 「앱으로 설치」 버튼을 눌러도 됩니다)

영상은 유튜브 임베드라서 인터넷이 필요합니다. 오프라인일 때는 앱 화면과 목록만 열립니다.
