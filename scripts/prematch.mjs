// 事前配對歌詞：讀取 data/playlists.json 的歌單 → 逐首到 LRCLIB 配對 → 寫入 data/matches.json
// 只存歌詞庫編號（lrclibId），不存歌詞全文。在 GitHub Actions 執行，也可本機 `npm run prematch`。
// 環境變數：YOUTUBE_API_KEY（選用，有就用官方 API 讀歌單）、FORCE=1（全部重新配對）
import { readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const KMatch = require('../match.js');
const OpenCC = require('opencc-js');

const ROOT = new URL('../', import.meta.url);
// 容忍人工編輯時多出的結尾逗號
const readJson = async f => JSON.parse((await readFile(new URL(f, ROOT), 'utf8')).replace(/,(\s*[}\]])/g, '$1'));
const UA = 'karaoke-prematch/1.0 (+https://lrclib.net)';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const FORCE = process.env.FORCE === '1' || process.env.FORCE === 'true';
const RETRY_DAYS = 7;

// ---------- 讀歌單 ----------
async function playlistViaApi(listId, key) {
  const out = [];
  let page = '';
  do {
    const u = `https://www.googleapis.com/youtube/v3/playlistItems?part=snippet,contentDetails&maxResults=50&playlistId=${listId}&key=${key}${page ? '&pageToken=' + page : ''}`;
    const j = await (await fetch(u)).json();
    if (j.error) throw new Error('YouTube API：' + j.error.message);
    for (const it of j.items || []) out.push({ id: it.contentDetails.videoId, title: it.snippet.title, author: it.snippet.videoOwnerChannelTitle || '', duration: 0 });
    page = j.nextPageToken || '';
  } while (page);
  for (let i = 0; i < out.length; i += 50) {   // 補歌長
    const ids = out.slice(i, i + 50).map(v => v.id).join(',');
    const j = await (await fetch(`https://www.googleapis.com/youtube/v3/videos?part=contentDetails&id=${ids}&key=${key}`)).json();
    for (const v of j.items || []) {
      const m = v.contentDetails.duration.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/) || [];
      const sec = (+m[1] || 0) * 3600 + (+m[2] || 0) * 60 + (+m[3] || 0);
      const t = out.find(x => x.id === v.id); if (t) t.duration = sec;
    }
  }
  return out;
}

function collectVideos(node, out) {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) { for (const n of node) collectVideos(n, out); return; }
  const r = node.playlistVideoRenderer;
  if (r && r.videoId) {
    out.push({
      id: r.videoId,
      title: (r.title?.runs || []).map(x => x.text).join('') || r.title?.simpleText || '',
      author: (r.shortBylineText?.runs || []).map(x => x.text).join(''),
      duration: +r.lengthSeconds || 0
    });
    return;
  }
  for (const k in node) collectVideos(node[k], out);
}
function findToken(node) {
  if (!node || typeof node !== 'object') return null;
  if (node.continuationCommand?.token) return node.continuationCommand.token;
  for (const k in node) { const t = findToken(node[k]); if (t) return t; }
  return null;
}

async function playlistViaPage(listId) {
  const headers = { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36', 'Accept-Language': 'zh-TW,zh;q=0.9,en;q=0.8' };
  const html = await (await fetch(`https://www.youtube.com/playlist?list=${listId}&hl=zh-TW`, { headers })).text();
  const m = html.match(/var ytInitialData = (\{.*?\});<\/script>/s) || html.match(/ytInitialData"\]\s*=\s*(\{.*?\});/s);
  if (!m) throw new Error('讀不到歌單頁面資料（可能被 YouTube 擋了）。可在 repo Secrets 設定 YOUTUBE_API_KEY 改用官方 API。');
  const data = JSON.parse(m[1]);
  const out = []; collectVideos(data, out);
  const ver = (html.match(/"INNERTUBE_CLIENT_VERSION":"([^"]+)"/) || [])[1] || '2.20241201.00.00';
  let token = findToken(data.contents?.twoColumnBrowseResultsRenderer?.tabs?.[0]?.tabRenderer?.content || data);
  for (let guard = 0; token && guard < 50; guard++) {   // 超過 100 首要翻頁
    const j = await (await fetch('https://www.youtube.com/youtubei/v1/browse?prettyPrint=false', {
      method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({ context: { client: { clientName: 'WEB', clientVersion: ver, hl: 'zh-TW' } }, continuation: token })
    })).json();
    const before = out.length; collectVideos(j.onResponseReceivedActions || j, out);
    token = out.length > before ? findToken(j.onResponseReceivedActions || j) : null;
    await sleep(300);
  }
  return out;
}

// ---------- LRCLIB ----------
async function search(q) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const r = await fetch('https://lrclib.net/api/search?q=' + encodeURIComponent(q), { headers: { 'User-Agent': UA } });
    if (r.status === 429 || r.status >= 500) { await sleep(2000 * (attempt + 1)); continue; }
    if (!r.ok) throw new Error('LRCLIB ' + r.status);
    await sleep(250);   // 對免費服務客氣一點
    return (await r.json()).filter(x => x.syncedLyrics);
  }
  throw new Error('LRCLIB 暫時無法使用');
}

// ---------- 主流程 ----------
const cv = { toCn: OpenCC.Converter({ from: 'tw', to: 'cn' }), toTw: OpenCC.Converter({ from: 'cn', to: 'tw' }) };
const { playlists } = await readJson('data/playlists.json');
const overrides = (await readJson('data/overrides.json')).songs || {};
const matches = await readJson('data/matches.json');
matches.songs ||= {};

const videos = new Map();
for (const listId of playlists) {
  const list = process.env.YOUTUBE_API_KEY ? await playlistViaApi(listId, process.env.YOUTUBE_API_KEY) : await playlistViaPage(listId);
  console.log(`歌單 ${listId}：${list.length} 首`);
  for (const v of list) videos.set(v.id, v);
}
if (!videos.size) throw new Error('歌單是空的或讀取失敗，不更新 matches.json');

const now = new Date();
let tried = 0, found = 0, kept = 0;
for (const v of videos.values()) {
  const old = matches.songs[v.id];
  const stale = !old || old.title !== v.title || (!old.lrclibId || old.score < 50) && (now - new Date(old.checkedAt || 0)) / 864e5 >= RETRY_DAYS;
  if (overrides[v.id]?.lrclibId) { console.log(`↷ 人工指定：${v.title}`); kept++; continue; }
  if (!FORCE && !stale) { kept++; continue; }
  tried++;
  let hit = null;
  try { hit = await KMatch.autoMatch(v.title, v.author, v.duration, { search, cv }); }
  catch (e) { console.log(`⚠ ${v.title}：${e.message}`); continue; }
  matches.songs[v.id] = {
    title: v.title, author: v.author, duration: v.duration,
    lrclibId: hit ? hit.c.id : null,
    match: hit ? `${hit.c.trackName} — ${hit.c.artistName}` : null,
    score: hit ? hit.sc : 0,
    checkedAt: now.toISOString()
  };
  if (hit) found++;
  console.log(`${hit ? (hit.sc >= 50 ? '✅' : '🟡') : '❌'} ${v.title}${hit ? ` → ${hit.c.trackName} — ${hit.c.artistName}（${hit.sc} 分）` : ''}`);
}
matches.updatedAt = now.toISOString();
await writeFile(new URL('data/matches.json', ROOT), JSON.stringify(matches, null, 2) + '\n');
const all = Object.values(matches.songs);
console.log(`\n本次配對 ${tried} 首，找到 ${found} 首；沿用 ${kept} 首。全部 ${all.length} 首中有歌詞的 ${all.filter(s => s.lrclibId).length} 首。`);
