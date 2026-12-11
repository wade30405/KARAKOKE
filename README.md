# Cloud Gateway 卡拉 OK

網頁版卡拉 OK：YouTube 歌單當音源、歌詞逐字延伸跟唱、一個連結分享給親友。

## 使用
- 開啟網頁即載入預設歌單；貼上其他 YouTube 歌單網址可切換。
- 「分享這個歌單」複製含 `?list=` 的連結。
- 歌詞自動從 [LRCLIB](https://lrclib.net) 搜尋；對不準用「歌詞提早／延後 0.5s」校正，或「換歌詞」手動選、貼 LRC。校正與選擇會記在瀏覽器裡。

## 人聲處理
YouTube 播放器的音訊無法被網頁處理，請在歌單中放「伴奏 / Karaoke / Off Vocal」版本。按「找伴奏版」可在 YouTube 搜尋。

## 部署
純靜態單檔 `index.html`，GitHub Pages（Settings → Pages → Deploy from branch `main` / root）即可。
