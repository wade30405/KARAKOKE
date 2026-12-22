/* 歌詞自動配對規則：網頁（瀏覽器）與 GitHub Actions 事前配對（Node）共用同一份 */
(function (root) {
const NOISE = /karaoke|off ?vocal|instrumental|伴奏版?|純音樂|卡拉 ?ok|ktv|官方|完整版|高畫質|高音質|official|music video|lyrics? video|lyrics?|歌詞版?|動態歌詞|導唱|消音|去人聲|\bmv\b|\bhd\b|\b4k\b|\bhq\b|\blive\b|cover|翻唱|version|\bver\b\.?|中字|字幕|feat\.?|ft\./ig;
const strip = t => String(t).replace(NOISE, ' ').replace(/[|｜\-–—_/\\:：~～,，、!！?？"'#@]+/g, ' ').replace(/\s+/g, ' ').trim();
function cleanTitle(t) { return strip(String(t).replace(/[\[【(（「『《〈][^\]】)）」』》〉]*[\]】)）」』》〉]/g, ' ')); }

const norm = t => String(t).toLowerCase().replace(/[\s\p{P}\p{S}]/gu, '');

// 從 YouTube 標題與頻道名拆出可能的「歌名」「歌手」組合
const CJK = /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/;
function variants(x) {   // 「晴天 Sunny Day」→ 原樣、只留中日韓字、只留英文
  const out = [x];
  if (CJK.test(x) && /[a-z]/i.test(x)) {
    const c = strip(x.replace(/[^\s\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]+/g, ' '));
    const l = strip(x.replace(/[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]+/g, ' '));
    if (c) out.push(c); if (l.length >= 2) out.push(l);
  }
  return out;
}
function queriesFor(title, author) {
  const raw = String(title);
  const BR = /[\[【(（「『《〈]([^\]】)）」』》〉]+)[\]】)）」』》〉]/g;
  const brackets = [...raw.matchAll(BR)].map(m => strip(m[1])).filter(x => x && x.length <= 30);
  const base = cleanTitle(raw);
  const parts = raw.replace(BR, ' ').split(/\s[-–—|｜/]\s|[-–—|｜]/).map(strip).filter(Boolean);
  const artist = strip(String(author || '').replace(/官方|頻道|channel|official|vevo|topic|music|records?|entertainment|娛樂|唱片/ig, ' '));
  const qs = [];
  // 1) 括號內最常是歌名。先「每個歌名配最可能的歌手」，再「歌名單獨」，最後才是其他組合
  const titlesC = [...new Set(brackets.flatMap(variants))];
  const whos = [...new Set([...variants(parts[0] || ''), ...variants(artist)].filter(Boolean))]
    .sort((x, y) => (CJK.test(y) && !/[a-z]/i.test(y)) - (CJK.test(x) && !/[a-z]/i.test(x)) || x.length - y.length);
  const pair = (t, w) => w && norm(w) !== norm(t) && !norm(t).includes(norm(w)) ? t + ' ' + w : null;
  for (const t of titlesC) qs.push(pair(t, whos[0]) || t);
  for (const t of titlesC) qs.push(t);
  for (const t of titlesC) for (const w of whos.slice(1)) qs.push(pair(t, w) || t);
  // 2) 「歌手 - 歌名」格式
  if (parts.length >= 2) qs.push(parts[0] + ' ' + parts[1], parts[1], parts[0]);
  // 3) 整個標題、頻道名＋標題
  qs.push(base);
  if (artist && base && !norm(base).includes(norm(artist))) qs.push(artist + ' ' + base);
  return [...new Set(qs.filter(Boolean).map(q => q.trim()).filter(q => q.length >= 2))].slice(0, 10);
}

// 評分：歌長吻合最重要（伴奏版與原曲長度通常差不多），其次是歌名、歌手出現在 YouTube 標題
function score(c, ctx) {
  let s = 0;
  if (ctx.dur > 0 && c.duration) {
    const d = Math.abs(c.duration - ctx.dur);
    s += d <= 3 ? 40 : d <= 8 ? 28 : d <= 15 ? 12 : d <= 30 ? 0 : -25;
  }
  const tn = norm(c.trackName || ''), an = norm(c.artistName || '');
  const has = x => x && ctx.hay.some(h => h.includes(x));
  if (tn.length >= 1 && has(tn)) s += 30 + Math.min(10, tn.length);
  if (an.length >= 1 && has(an)) s += 20;
  return s;
}

async function autoMatch(title, author, dur, { search, cv }) {
  let qs = queriesFor(title, author);
  if (cv) qs = [...new Set(qs.flatMap(q => [q, cv.toCn(q)]))].slice(0, 12);
  const hayRaw = String(title) + ' ' + String(author || '');
  const ctx = { dur, hay: [norm(hayRaw)].concat(cv ? [norm(cv.toCn(hayRaw)), norm(cv.toTw(hayRaw))] : []) };
  const seen = new Map();
  let best = null;
  for (const q of qs) {
    let res = [];
    try { res = await search(q); } catch { continue; }
    for (const c of res.slice(0, 15)) {
      if (seen.has(c.id)) continue;
      const sc = score(c, ctx); seen.set(c.id, sc);
      if (!best || sc > best.sc) best = { c, sc };
    }
    if (best && best.sc >= 75) break;   // 歌長＋歌名＋歌手都吻合，不必再搜
  }
  return best && best.sc >= 25 ? best : null;
}
const api = { strip, cleanTitle, norm, variants, queriesFor, score, autoMatch };
if (typeof module === 'object' && module.exports) module.exports = api; else root.KMatch = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
