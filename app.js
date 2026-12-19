/**
 * app.js — 全螢幕閱讀頁
 * 操作：開始畫面 ↑↓ 選文章、→ 開始；閱讀中 → 下一頁、← 上一頁、Esc 結束。
 * 網址參數（選用）：?a=3 預選第 3 篇｜?fs=28 固定字級（px）｜?full=0 不自動進入全螢幕
 *                  ?lh=2.3 行距（字高的倍數）｜?ls=0.125 字距（字寬的倍數）
 */
(() => {
  'use strict';
  const qs = new URLSearchParams(location.search);
  const startEl = document.getElementById('start');
  const listEl = document.getElementById('list');
  const pageEl = document.getElementById('page');
  const LINE_HEIGHT = 2.3;                                  // 行距：字高的倍數
  const LETTER_SPACING = { zh: 0.125, en: 0.03 };           // 字距：字寬的倍數（中文 1/8 字寬）
  const NO_LINE_START = '，。、；：！？）」』》〉…—,.;:!?)';   // 不讓新的一頁以這些標點開頭

  let mode = 'start';          // 'start' | 'read'
  let sel = clampIdx((parseInt(qs.get('a'), 10) || 1) - 1);
  let art = 0, text = '', starts = [0], pageIdx = 0, pageEndPos = 0;

  function clampIdx(i) { return Math.min(ARTICLES.length - 1, Math.max(0, i || 0)); }

  /** 英文文章（lang: 'en'）：分頁不切斷單字，讀完只接英文文章 */
  const isEn = (a) => a.lang === 'en';

  /** 外掛正在校準、定格、測試時，網頁不處理任何按鍵（避免定格時換頁） */
  const extBusy = () => !!document.querySelector('.gr-exp-freeze, .gr-exp-veil, .gr-calib-layer, .gr-acc-layer');

  /* ── 開始畫面 ── */
  function buildList() {
    listEl.innerHTML = '';
    ARTICLES.forEach((a, i) => {
      const li = document.createElement('li');
      const g = document.createElement('span'); g.className = 'genre'; g.textContent = a.genre;
      const t = document.createElement('span'); t.className = 'title'; t.textContent = a.title;
      const n = document.createElement('span'); n.className = 'len'; n.textContent = isEn(a) ? a.text.split(/\s+/).length.toLocaleString('en') + ' words' : a.text.replace(/\s/g, '').length + ' 字';
      li.append(g, t, n);
      if (i === sel) li.className = 'sel';
      listEl.appendChild(li);
    });
    const cur = listEl.children[sel];
    if (cur) cur.scrollIntoView({ block: 'nearest' });
  }

  function showStart() {
    mode = 'start';
    pageEl.hidden = true;
    startEl.hidden = false;
    buildList();
  }

  /* ── 排版：字級與整數行高，讓文字鋪滿整個畫面 ── */
  function fontPx() {
    const f = parseInt(qs.get('fs'), 10);
    if (f >= 12 && f <= 80) return f;
    return Math.round(Math.min(36, Math.max(20, innerWidth / 46)));
  }

  /** 讀取網址參數的數值，超出範圍就用預設值 */
  function numParam(name, min, max, def) {
    const v = parseFloat(qs.get(name));
    return v >= min && v <= max ? v : def;
  }

  function layout() {
    const fs = fontPx(), lh = Math.round(fs * numParam('lh', 1.2, 4, LINE_HEIGHT));
    const ls = numParam('ls', 0, 1, isEn(ARTICLES[art]) ? LETTER_SPACING.en : LETTER_SPACING.zh);
    const padX = Math.max(12, Math.round(innerWidth * 0.012));
    const minPadY = Math.max(8, Math.round(innerHeight * 0.012));
    const lines = Math.max(3, Math.floor((innerHeight - 2 * minPadY) / lh));
    const h = lines * lh;
    Object.assign(pageEl.style, {
      fontSize: fs + 'px',
      lineHeight: lh + 'px',
      letterSpacing: ls + 'em',
      left: padX + 'px',
      width: (innerWidth - 2 * padX) + 'px',
      top: Math.round((innerHeight - h) / 2) + 'px',
      height: h + 'px'
    });
  }

  function articleText(i) {
    const a = ARTICLES[i];
    const open = isEn(a) ? '“' : '《', close = isEn(a) ? '”' : '》';
    const paras = a.text.split('\n').map((p) => p.trim()).filter(Boolean);
    return open + a.title + close + paras.map((p) => '　　' + p).join('');   // 段落以全形空格縮排相接，不換行，讓每一行都排滿
  }

  /** 從第 i 篇開始，依序接上其後同語言的各篇（繞一圈），讓每一頁都鋪滿，不會出現半頁空白 */
  function streamFrom(i) {
    const n = ARTICLES.length, parts = [];
    for (let k = 0; k < n * 2; k++) {
      const j = (i + k) % n;
      if (isEn(ARTICLES[j]) === isEn(ARTICLES[i])) parts.push(articleText(j));
    }
    return parts.join('　　');
  }

  function fits(s, e) {
    pageEl.textContent = text.slice(s, e);
    return pageEl.scrollHeight <= pageEl.clientHeight + 1;
  }

  /** 從 s 開始，能放進一頁的最多字數（二分搜尋） */
  function pageEnd(s) {
    if (fits(s, text.length)) return text.length;
    let lo = s + 1, hi = text.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (fits(s, mid)) lo = mid; else hi = mid - 1;
    }
    let e = lo;
    if (isEn(ARTICLES[art])) {                     // 英文：退到最近的空白，不把單字切成兩半
      while (e > s + 1 && !/\s/.test(text[e - 1]) && !/\s/.test(text[e])) e--;
      return e > s + 1 ? e : lo;
    }
    for (let k = 0; k < 3 && e > s + 1 && NO_LINE_START.includes(text[e]); k++) e--;   // 下一頁不以標點開頭
    return e;
  }

  function render() {
    const s = starts[pageIdx];
    pageEndPos = pageEnd(s);
    pageEl.textContent = text.slice(s, pageEndPos);
  }

  function openArticle(i) {
    art = i; pageEl.lang = isEn(ARTICLES[i]) ? 'en' : 'zh-Hant'; text = streamFrom(i); starts = [0]; pageIdx = 0;
    layout(); render();
  }

  function startReading() {
    mode = 'read';
    startEl.hidden = true;
    pageEl.hidden = false;
    const el = document.documentElement;
    if (qs.get('full') !== '0' && !document.fullscreenElement && el.requestFullscreen) el.requestFullscreen().catch(() => {});
    openArticle(sel);
  }

  function nextPage() {
    if (pageEndPos >= text.length) { openArticle(art); return; }   // 全部讀完兩輪才會回到開頭（實際上不會發生）
    starts[pageIdx + 1] = pageEndPos;
    starts.length = pageIdx + 2;
    pageIdx++;
    render();
  }

  function prevPage() {
    if (pageIdx === 0) return;
    pageIdx--;
    render();
  }

  /* ── 視窗大小改變（例如進出全螢幕）：保留目前閱讀位置重新分頁 ── */
  let resizeTimer = null;
  window.addEventListener('resize', () => {
    if (mode !== 'read') return;
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      const keep = starts[pageIdx];
      layout();
      starts = [0]; pageIdx = 0;
      for (let guard = 0; guard < 500; guard++) {
        const e = pageEnd(starts[pageIdx]);
        if (e > keep || e >= text.length) break;
        starts.push(e); pageIdx++;
      }
      render();
    }, 200);
  });

  /* ── 按鍵：只用方向鍵與 Esc ── */
  window.addEventListener('keydown', (e) => {
    if (e.altKey || e.ctrlKey || e.metaKey || extBusy()) return;
    if (mode === 'start') {
      if (e.key === 'ArrowUp') { sel = clampIdx(sel - 1); buildList(); e.preventDefault(); }
      else if (e.key === 'ArrowDown') { sel = clampIdx(sel + 1); buildList(); e.preventDefault(); }
      else if (e.key === 'ArrowRight') { startReading(); e.preventDefault(); }
      return;
    }
    if (e.key === 'ArrowRight') { nextPage(); e.preventDefault(); }
    else if (e.key === 'ArrowLeft') { prevPage(); e.preventDefault(); }
    else if (e.key === 'Escape') {
      e.preventDefault();
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
      showStart();
    }
  });

  // 全螢幕下按 Esc 由瀏覽器直接退出全螢幕（網頁收不到按鍵），在此回到開始畫面
  document.addEventListener('fullscreenchange', () => {
    if (!document.fullscreenElement && mode === 'read' && !extBusy()) showStart();
  });

  showStart();
})();
