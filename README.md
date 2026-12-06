# 打字背單字

手機用的打字背英文單字網頁（PWA）。隨機出字、顯示中文，把單字打出來；搭配間隔複習與學習進度統計。
學習進度只存在裝置的瀏覽器（IndexedDB）裡，不會上傳。

## 開發

```
npm install          # 只有重建詞庫時需要
npm run serve        # http://localhost:5173
npm run dicts        # 從 raw-dicts/ 重建繁體詞庫
npm run icons        # 重新產生圖示
```

## 詞庫來源

`dicts/` 內的詞庫取自開源專案 [Qwerty Learner](https://github.com/RealKai42/qwerty-learner)（GPL-3.0），
經過去重、精簡並轉為繁體中文。靈感也來自該專案。
