# 旅頁 Travel Pages v0.4.20

**旅頁**是一款在 Windows 本機執行的旅行照片書應用程式：把旅行照片、影片與心情筆記，整理成可以翻頁閱讀的精裝書，收藏在木質書架上。所有資料都保存在使用者自己的電腦，不需要帳號、雲端服務或 API 金鑰。

**Travel Pages** is a local-first Windows desktop app that turns travel photos, videos and notes into a flippable hardcover photo book, kept on a wooden bookshelf. All data stays on the user's own computer — no accounts, cloud services or API keys required.

![書架 Bookshelf](docs/screenshots/v02-bookshelf.png)

## 功能特色 / Features

- **本機書櫃 / Local library** — 匯入資料夾中的照片、影片與音訊，建立旅行書；支援備份與還原（ZIP）。
  Import photo/video/audio folders into travel books, with full ZIP backup and restore.
- **擬真翻頁書 / Physical book experience** — 封面、序、可點選目錄、內頁跨頁與封底；支援拖曳頁角翻頁、標準／大尺寸與適合視窗顯示。
  Cover, preface, clickable contents, body spreads and back cover, with corner-drag page turns and resizable views.
- **多種版面 / Editorial layouts** — 主圖＋細節、章節開場、照片備註與自訂章節。
  Hero/detail layouts, chapter openers, photo notes and editable chapters.
- **照片框與書架裝飾 / Frames and shelf decor** — 自訂相框、裝飾擺件與照片比例自適應。
  Custom photo frames, shelf ornaments and optional adaptive photo framing.
- **旅程地圖 / Journey maps** — 依照片 GPS 或離線城市索引產生「洲 › 國家 › 行政區 › 城市」三層地圖與虛線路線；地圖資料隨程式附帶，不會呼叫線上地理編碼服務。
  Offline continent › country › region › city atlas built from photo GPS or a bundled city index; no online geocoding calls.
- **影片播放 / Video playback** — 支援多種影片容器，必要時可在本機轉成 H.264/AAC 以便播放。
  Multiple video containers, with optional on-demand local conversion for playback.
- **匯出與分享 / Export and sharing** — 匯出 PDF、EPUB、翻頁 MP4 影片，以及可獨立開啟的網頁閱讀版 ZIP。
  Export to PDF, EPUB, flipbook MP4, and a standalone web-reader ZIP.
- **依時間排序 / Chronological copy** — 依拍攝時間建立重新排序的獨立副本，不更動原書。
  Create a time-sorted independent copy without modifying the original book.

## 截圖 / Screenshots

| 封面 Cover | 跨頁 Spread |
|---|---|
| ![封面](docs/screenshots/v02-cover.png) | ![跨頁](docs/screenshots/v02-spread.png) |

| 目錄 Contents | 序 Preface |
|---|---|
| ![目錄](docs/screenshots/v02-contents.png) | ![序](docs/screenshots/v02-preface.png) |

> 截圖中的照片與文字皆為示範用的生成素材（京都示範書）。
> Photos and text in the screenshots are generated demonstration assets (sample Kyoto book).

## 技術 / Tech stack

- Electron + React 19 + Vite
- page-flip / react-pageflip（翻頁效果）
- sharp、exifr、ffmpeg-static（影像、EXIF/GPS、影片處理）
- pdf-lib（PDF 匯出）
- d3-geo、topojson-client、world-atlas、Natural Earth（地圖）
- GeoNames 城市資料（CC BY 4.0，見 `src/city-data-license.txt`）

## 開發 / Development

```bash
npm install
npm run dev        # 瀏覽器預覽 / browser preview
npm start          # 以 Electron 啟動 / run in Electron
npm test           # 單元測試 / unit tests
npm run package:win  # 打包 Windows 免安裝版 / build Windows portable exe
```

需要 Node.js 與 npm。Windows 打包（`package:win`）需在 Windows 上執行。
Requires Node.js and npm. `package:win` targets Windows.

選用的本機環境變數見 `.env.example`（不需要任何金鑰）。
See `.env.example` for optional local environment variables (no keys needed).

## 隱私 / Privacy

本儲存庫只包含程式碼與示範素材，**不包含任何使用者的照片、旅行日記、資料庫或個人資料**。
This repository contains only source code and demonstration assets — **no user photos, travel diaries, databases or personal data**.

## 專案結構 / Project layout

```
desktop/   Electron 主程式與本機資料庫邏輯 / Electron main process and local library logic
src/       React 介面、翻頁書、地圖 / React UI, book reader, maps
public/    示範素材與裝飾圖 / demo and decorative assets
scripts/   建置與資料準備腳本 / build and data-prep scripts
tests/     測試 / tests
worker/    靜態預覽 worker / static preview worker
build/     應用程式圖示 / app icon
docs/      截圖 / screenshots
```

## 授權 / License

尚未指定授權條款。 / No license has been specified yet.
