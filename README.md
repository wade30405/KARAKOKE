# 卡拉 OK

網頁版卡拉 OK：YouTube 歌單當音源、歌詞逐字延伸跟唱、一個連結分享給親友。

## 使用
- 開啟網頁即載入預設歌單；貼上其他 YouTube 歌單網址可切換。
- 「分享這個歌單」複製含 `?list=` 的連結。
- 歌詞自動從 [LRCLIB](https://lrclib.net) 搜尋；對不準用「歌詞提早／延後 0.5s」校正，或「換歌詞」手動選、貼 LRC。校正與選擇會記在瀏覽器裡。

## 歌詞怎麼配對

優先順序（上面的優先）：

1. 你在這台裝置用「換歌詞」選的歌詞
2. **共享校正** `data/overrides.json`：人工指定的歌詞與時間差，所有人共用
3. **事前配對** `data/matches.json`：GitHub Actions 每天台北時間 03:17、以及修改歌單或校正檔時自動跑
4. 瀏覽器即時配對（配對表裡沒有的歌，例如別人分享的其他歌單）

配對表只存 LRCLIB 歌詞編號，不存歌詞全文。

- 要事前配對其他歌單：把歌單 ID 加進 `data/playlists.json`
- 要修正某首歌：在網頁上選好歌詞、調好時間差 → 按「共享這首的校正」→ 把產生的那一行貼進 `data/overrides.json`
- 要全部重新配對：Actions → 事前配對歌詞 → Run workflow → 勾「全部重新配對」
- 讀歌單預設不需要金鑰；如果 YouTube 擋了，可在 repo Settings → Secrets 加 `YOUTUBE_API_KEY`

## 人聲處理
YouTube 播放器的音訊無法被網頁處理，請在歌單中放「伴奏 / Karaoke / Off Vocal」版本。按「找伴奏版」可在 YouTube 搜尋。

## 部署
純靜態單檔 `index.html`，GitHub Pages（Settings → Pages → Deploy from branch `main` / root）即可。
