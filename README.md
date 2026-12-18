# 列印駕照

北科工設系學會器材組的 3D 列印入門教材網站。新手在網站上看影片學習、做每章小測驗，兩部分都過關後參加結業考；考到及格分數，就會看到器材組 LINE 群組連結和切片軟體的取得方式。

- 第一部分：3D 列印基礎（9 章，影片來自 YouTube）
- 第二部分：Phrozen Arco 機台操作（8 章，含廠商教學影片和系學會使用規範）
- 結業考：從題庫隨機抽 30 題（基礎 15＋Arco 15），80 分及格，可重考

整個網站是純靜態檔案，不需要伺服器或資料庫，可以直接放在 GitHub Pages。

## 檔案

| 檔案 | 內容 |
| --- | --- |
| `index.html` | 頁面骨架 |
| `style.css` | 樣式 |
| `course.js` | **教材內容、題庫和設定**：平常只需要改這個檔案 |
| `app.js` | 網站程式（換頁、測驗、考試、駕照） |
| `media/` | 廠商教學影片（已壓縮成 540p）和影片封面 |
| `img/` | 從廠商影片截出的機台照片、螢幕畫面 |
| `vendor/qrcode.js` | 產生 LINE 群組 QR Code 的函式庫（qrcode-generator 1.4.4，MIT 授權） |

## 常改的設定

打開 `course.js`，最上面的 `config`：

```js
config: {
  lineUrl: 'https://line.me/R/ti/g/…',  // LINE 群組連結（換群組時改這裡）
  softwareUrl: '',                       // 切片軟體下載連結；空白時會顯示「請向器材長索取」
  softwareName: 'PhrozenOrca 切片軟體',
  passScore: 80,                         // 及格分數
  examPerPart: 15,                       // 每部分抽幾題
  ...
}
```

`softwareUrl` 可以填 Google Drive 共用資料夾的連結，放 Mac 和 Windows 的安裝檔。

## 改題目

題目都在 `course.js` 下方的 `questions`。每題一個物件，`ch` 是章節代號（`b1`–`b9` 是第一部分，`a1`–`a8` 是第二部分）：

```js
// 單選：ans 是正確選項的位置，從 0 開始算
{ ch: 'b5', type: 'single', q: '題目', opts: ['A', 'B', 'C', 'D'], ans: 0, exp: '解析' },
// 複選：ans 是陣列
{ ch: 'b5', type: 'multi', q: '題目（複選）', opts: ['A', 'B', 'C', 'D'], ans: [0, 2], exp: '解析' },
// 是非：ans 0 = 對、1 = 錯
{ ch: 'b9', type: 'tf', q: '敘述', ans: 1, exp: '解析' },
// 排序：items 照「正確順序」寫，網站會自己打亂
{ ch: 'a6', type: 'order', q: '題目', items: ['第一步', '第二步', '第三步'], exp: '解析' },
```

可以加 `img: 'img/檔名.jpg'` 在題目上放圖。選項在網站上會自動打亂順序。

每章小測驗會出那一章的全部題目，所以一章不要太多題（5–7 題剛好）。結業考從每部分的全部題目裡隨機抽 15 題，所以每部分至少要有 15 題。

## 放上 GitHub Pages

1. 把這個資料夾推到 GitHub 的一個 repository。
2. 到 repository 的 **Settings → Pages**。
3. **Source** 選 **Deploy from a branch**，Branch 選 `main`、資料夾選 `/ (root)`，按 Save。
4. 等一兩分鐘，網址會是 `https://<帳號>.github.io/<repository 名稱>/`。

之後只要改檔案、推上去，網站就會自動更新。

## 注意事項

- **答案和 LINE 連結看得到**：網站是純前端，懂得看原始碼的人可以直接在 `course.js` 找到答案和群組連結。這是當初選的做法（方案 A），器材長在群組裡核對駕照截圖上的姓名、學號和證號即可。
- **進度存在瀏覽器裡**：學習進度用 localStorage 存在每個人自己的瀏覽器，換手機或電腦要重做；清除瀏覽器資料也會不見。
- **YouTube 影片**：教材只嵌入影片、附上原始連結，影片版權屬於各頻道。如果某支影片被下架，在 `course.js` 換掉那一章的 `yt` 影片代號即可（網址 `watch?v=` 後面那串）。
- **廠商影片**：`media/` 裡是 Phrozen 經銷商提供的教學影片，公開放上網站前請先確認可以公開。
