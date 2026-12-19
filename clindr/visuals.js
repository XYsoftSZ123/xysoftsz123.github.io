(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.ERVisuals = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  let seq = 0;
  const FONT = "Microsoft YaHei, Noto Sans SC, sans-serif";
  const LEADS = ["I", "aVR", "V1", "V4", "II", "aVL", "V2", "V5", "III", "aVF", "V3", "V6"];

  function esc(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (ch) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch];
    });
  }

  function svgWrap(w, h, inner, title) {
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + w + " " + h + '" class="report-svg" role="img" aria-label="' + esc(title) + '">' + inner + "</svg>";
  }

  function caption(w, h, text) {
    return '<text x="' + (w / 2) + '" y="' + (h - 10) + '" text-anchor="middle" font-family="' + FONT + '" font-size="11" fill="#7f9c97">' + esc(text) + "</text>";
  }

  // ---------------------------------------------------------------------------
  // ECG
  // ---------------------------------------------------------------------------

  function ecgWave(leadIndex, kind, x, y, w, h) {
    const base = y + h * 0.66;
    const amp = h * 0.2;
    const leadName = LEADS[leadIndex];
    let st = 0;
    let pr = 0;
    let noP = false;
    let irregular = false;
    let highlight = false;
    if (kind === "ecg-stemi") {
      if (["V2", "V3", "V4", "V5", "V6"].indexOf(leadName) !== -1) { st = 1; highlight = true; }
      if (["III", "aVF"].indexOf(leadName) !== -1) st = -0.38;
    } else if (kind === "ecg-nstemi") {
      if (["V2", "V3", "V4", "V5"].indexOf(leadName) !== -1) { st = -0.7; highlight = true; }
      if (["I", "aVL"].indexOf(leadName) !== -1) st = -0.3;
    } else if (kind === "ecg-af") {
      noP = true; irregular = true; highlight = true;
    } else if (kind === "ecg-pericarditis") {
      if (leadName === "aVR") { st = -0.5; highlight = true; }
      else if (leadName !== "V1") { st = 0.55; pr = -0.1; highlight = true; }
    }
    const pts = [];
    const widths = irregular ? [0.86, 0.68, 1.04] : [1, 1, 1];
    const totalW = widths.reduce(function (a, b) { return a + b; }, 0);
    let cursor = 0;
    for (let b = 0; b < widths.length; b += 1) {
      const bw = (widths[b] / totalW) * w;
      const x0 = x + cursor;
      const p = function (t, dy) { pts.push((x0 + t * bw).toFixed(1) + "," + (base + dy * amp).toFixed(1)); };
      p(0, 0);
      if (noP) {
        p(0.08, -0.05 * Math.sin(b * 1.7));
        p(0.16, 0.07 * Math.sin(b * 2.3));
        p(0.24, -0.03 * Math.sin(b * 1.3));
      } else {
        p(0.08, pr);
        p(0.15, -0.1 + pr);
        p(0.22, pr);
      }
      p(0.30, 0.08);
      p(0.36, -0.95);
      p(0.42, 0.2);
      p(0.48, -st * 0.86);
      p(0.58, -st * 0.9);
      p(0.67, -st * 0.9 - 0.24);
      p(0.76, -st * 0.9);
      p(0.84, 0);
      cursor += bw;
    }
    return { points: pts.join(" "), highlight: highlight, st: st };
  }

  function renderECG(kind, title) {
    const uid = "ecg" + (++seq);
    const w = 720, h = 430;
    const cellW = 164, cellH = 112, gapX = 8, gapY = 8, startX = 16, startY = 18;
    let inner = '<rect width="' + w + '" height="' + h + '" fill="#0b2223"/>';
    inner += '<defs><pattern id="' + uid + 'Grid" width="16" height="16" patternUnits="userSpaceOnUse"><path d="M16 0H0V16" fill="none" stroke="#1d4343" stroke-width="0.8"/></pattern>';
    inner += '<pattern id="' + uid + 'GridBig" width="80" height="80" patternUnits="userSpaceOnUse"><path d="M80 0H0V80" fill="none" stroke="#285555" stroke-width="1"/></pattern></defs>';
    inner += '<rect width="' + w + '" height="' + h + '" fill="url(#' + uid + 'Grid)"/><rect width="' + w + '" height="' + h + '" fill="url(#' + uid + 'GridBig)"/>';
    for (let i = 0; i < 12; i += 1) {
      const col = i % 4;
      const row = Math.floor(i / 4);
      const x = startX + col * (cellW + gapX);
      const y = startY + row * (cellH + gapY);
      const wave = ecgWave(i, kind, x + 4, y, cellW - 8, cellH);
      inner += '<rect x="' + x + '" y="' + y + '" width="' + cellW + '" height="' + cellH + '" rx="5" fill="#0e292a" stroke="' + (wave.highlight ? "#8a4e43" : "#234647") + '" stroke-width="1"/>';
      inner += '<clipPath id="' + uid + 'Clip' + i + '"><rect x="' + (x + 2) + '" y="' + (y + 2) + '" width="' + (cellW - 4) + '" height="' + (cellH - 4) + '" rx="4"/></clipPath>';
      inner += '<text x="' + (x + 8) + '" y="' + (y + 16) + '" font-family="' + FONT + '" font-size="12" font-weight="700" fill="' + (wave.highlight ? "#ff9b86" : "#a9cbc5") + '">' + LEADS[i] + "</text>";
      if (wave.highlight && kind === "ecg-stemi") inner += '<text x="' + (x + cellW - 8) + '" y="' + (y + 16) + '" text-anchor="end" font-family="' + FONT + '" font-size="10" fill="#ff9b86">ST↑</text>';
      if (wave.highlight && kind === "ecg-nstemi") inner += '<text x="' + (x + cellW - 8) + '" y="' + (y + 16) + '" text-anchor="end" font-family="' + FONT + '" font-size="10" fill="#ff9b86">ST↓</text>';
      inner += '<g clip-path="url(#' + uid + 'Clip' + i + ')"><polyline points="' + wave.points + '" fill="none" stroke="' + (wave.highlight ? "#ffad97" : "#d7ede7") + '" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"/></g>';
    }
    inner += caption(w, h, "12 导联心电图 · 教学示意图（非真实心电图纸）");
    return svgWrap(w, h, inner, title || "12 导联心电图示意图");
  }

  // ---------------------------------------------------------------------------
  // Chest X-ray
  // ---------------------------------------------------------------------------

  function renderCXR(kind, title) {
    const uid = "cxr" + (++seq);
    const w = 720, h = 460;
    let inner = '<defs>';
    inner += '<radialGradient id="' + uid + 'Vig" cx="50%" cy="45%" r="65%"><stop offset="0%" stop-color="#223d3d"/><stop offset="100%" stop-color="#061415"/></radialGradient>';
    inner += '<radialGradient id="' + uid + 'Opacity" cx="50%" cy="50%" r="50%"><stop offset="0%" stop-color="#e1e9e3" stop-opacity="0.8"/><stop offset="62%" stop-color="#b7c8c4" stop-opacity="0.45"/><stop offset="100%" stop-color="#b7c8c4" stop-opacity="0"/></radialGradient>';
    inner += '<linearGradient id="' + uid + 'Fluid" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#d7e1db" stop-opacity="0.18"/><stop offset="100%" stop-color="#e6eee8" stop-opacity="0.78"/></linearGradient>';
    inner += '</defs><rect width="' + w + '" height="' + h + '" fill="#061415"/><rect width="' + w + '" height="' + h + '" fill="url(#' + uid + 'Vig)"/>';
    // chest wall and soft tissue
    inner += '<path d="M160 36 Q84 92 96 260 Q108 410 230 438 L490 438 Q612 410 624 260 Q636 92 560 36 Z" fill="#243b3b" stroke="#57706e" stroke-width="2"/>';
    inner += '<path d="M160 36 Q250 16 360 20 Q470 16 560 36 L545 86 Q455 64 360 66 Q265 64 175 86 Z" fill="#425a58" opacity="0.7"/>';
    // lungs
    const hyper = kind === "cxr-copd";
    const lungL = hyper ? "M205 92 Q128 150 138 280 Q148 370 235 392 Q306 360 312 270 Q322 158 268 104 Z" : "M196 98 Q140 150 148 270 Q155 350 232 376 Q296 350 302 270 Q310 162 260 106 Z";
    const lungR = hyper ? "M515 92 Q592 150 582 280 Q572 370 485 392 Q414 360 408 270 Q398 158 452 104 Z" : "M524 98 Q580 150 572 270 Q565 350 488 376 Q424 350 418 270 Q410 162 460 106 Z";
    inner += '<path d="' + lungL + '" fill="' + (hyper ? "#101f20" : "#182d2d") + '" stroke="#3f5a58" stroke-width="1.5"/>';
    inner += '<path d="' + lungR + '" fill="' + (hyper ? "#101f20" : "#182d2d") + '" stroke="#3f5a58" stroke-width="1.5"/>';
    // ribs
    for (let i = 0; i < 6; i += 1) {
      const y = 120 + i * 42;
      inner += '<path d="M150 ' + y + ' Q240 ' + (y - 32) + ' 328 ' + (y + 6) + '" fill="none" stroke="#91a5a0" stroke-width="4" opacity="0.34" stroke-linecap="round"/>';
      inner += '<path d="M570 ' + y + ' Q480 ' + (y - 32) + ' 392 ' + (y + 6) + '" fill="none" stroke="#91a5a0" stroke-width="4" opacity="0.34" stroke-linecap="round"/>';
    }
    // spine
    for (let i = 0; i < 8; i += 1) inner += '<rect x="345" y="' + (70 + i * 43) + '" width="30" height="35" rx="7" fill="#9daea9" opacity="' + (0.62 - i * 0.035) + '"/>';
    // clavicles
    inner += '<path d="M165 92 Q250 60 342 88 M555 92 Q470 60 378 88" fill="none" stroke="#a8b8b2" stroke-width="6" opacity="0.55" stroke-linecap="round"/>';
    // heart shadow (viewer right = patient left)
    const heartScale = hyper ? 0.86 : 1;
    inner += '<g transform="translate(360 258) scale(' + heartScale + ') translate(-360 -258)"><path d="M324 224 Q382 194 444 228 Q486 300 434 358 Q382 388 344 350 Q312 300 324 224 Z" fill="#aab8b3" opacity="0.78"/></g>';
    // diaphragm
    if (hyper) {
      inner += '<path d="M150 378 Q250 358 342 386 M570 378 Q470 358 378 386" fill="none" stroke="#b8c8c1" stroke-width="7" opacity="0.6" stroke-linecap="round"/>';
    } else {
      inner += '<path d="M148 372 Q240 342 330 384 M572 372 Q480 342 390 384" fill="none" stroke="#b8c8c1" stroke-width="8" opacity="0.58" stroke-linecap="round"/>';
    }
    let label = "胸部正位片 · 教学示意图（非真实影像）";
    let finding = "";
    if (kind === "cxr-pneumonia") {
      inner += '<ellipse cx="242" cy="296" rx="82" ry="70" fill="url(#' + uid + 'Opacity)"/><ellipse cx="214" cy="330" rx="46" ry="34" fill="url(#' + uid + 'Opacity)" opacity="0.8"/>';
      finding = "右下肺实变影";
    } else if (kind === "cxr-effusion") {
      inner += '<path d="M150 332 Q235 286 324 342 L326 398 Q236 426 158 384 Z" fill="url(#' + uid + 'Fluid)"/><path d="M150 332 Q235 286 324 342" fill="none" stroke="#e2ece6" stroke-width="3" opacity="0.72"/>';
      finding = "右侧中大量胸腔积液";
    } else if (kind === "cxr-pneumothorax") {
      inner += '<path d="M278 108 Q198 180 196 300 Q196 342 214 368 Q160 330 156 250 Q150 160 220 104 Z" fill="#071617" opacity="0.92"/>';
      inner += '<path d="M278 108 Q198 180 196 300 Q196 342 214 368" fill="none" stroke="#e7f1eb" stroke-width="3" opacity="0.92"/>';
      finding = "右侧气胸 · 脏层胸膜线";
    } else if (kind === "cxr-edema") {
      inner += '<ellipse cx="250" cy="230" rx="74" ry="76" fill="url(#' + uid + 'Opacity)"/><ellipse cx="470" cy="230" rx="74" ry="76" fill="url(#' + uid + 'Opacity)"/>';
      inner += '<ellipse cx="230" cy="310" rx="66" ry="42" fill="url(#' + uid + 'Opacity)" opacity="0.7"/><ellipse cx="490" cy="310" rx="66" ry="42" fill="url(#' + uid + 'Opacity)" opacity="0.7"/>';
      finding = "双肺门蝶翼状渗出 · 心影增大";
    } else if (kind === "cxr-copd") {
      finding = "肺过度充气 · 膈肌低平";
    } else if (kind === "cxr-tb") {
      inner += '<ellipse cx="238" cy="176" rx="62" ry="52" fill="url(#' + uid + 'Opacity)"/><circle cx="248" cy="170" r="20" fill="#0c2021" stroke="#e5eee8" stroke-width="3" opacity="0.9"/><ellipse cx="210" cy="250" rx="34" ry="26" fill="url(#' + uid + 'Opacity)" opacity="0.7"/>';
      finding = "右上肺斑片、结节及空洞影";
    } else if (kind === "cxr-viral") {
      inner += '<ellipse cx="236" cy="226" rx="74" ry="86" fill="url(#' + uid + 'Opacity)" opacity="0.72"/><ellipse cx="484" cy="226" rx="74" ry="86" fill="url(#' + uid + 'Opacity)" opacity="0.72"/><ellipse cx="250" cy="312" rx="58" ry="36" fill="url(#' + uid + 'Opacity)" opacity="0.6"/><ellipse cx="470" cy="312" rx="58" ry="36" fill="url(#' + uid + 'Opacity)" opacity="0.6"/>';
      finding = "双肺弥漫性磨玻璃 / 间质渗出";
    } else if (kind === "cxr-ards") {
      inner += '<ellipse cx="238" cy="222" rx="88" ry="102" fill="url(#' + uid + 'Opacity)" opacity="0.92"/><ellipse cx="482" cy="222" rx="88" ry="102" fill="url(#' + uid + 'Opacity)" opacity="0.92"/><ellipse cx="238" cy="320" rx="74" ry="50" fill="url(#' + uid + 'Opacity)" opacity="0.82"/><ellipse cx="482" cy="320" rx="74" ry="50" fill="url(#' + uid + 'Opacity)" opacity="0.82"/>';
      finding = "双肺弥漫性渗出 · 白肺样改变";
    }
    inner += '<text x="58" y="70" font-family="' + FONT + '" font-size="20" font-weight="700" fill="#d8e5df" opacity="0.7">R</text>';
    inner += '<text x="650" y="70" font-family="' + FONT + '" font-size="20" font-weight="700" fill="#d8e5df" opacity="0.7">L</text>';
    inner += '<rect x="20" y="20" width="192" height="28" rx="6" fill="#061415" opacity="0.62"/><text x="30" y="39" font-family="' + FONT + '" font-size="12" fill="#e8b865">' + esc(finding || "胸部正位片") + "</text>";
    inner += caption(w, h, label);
    return svgWrap(w, h, inner, title || "胸部 X 线示意图");
  }

  // ---------------------------------------------------------------------------
  // CT head / CTPA
  // ---------------------------------------------------------------------------

  function renderCTHead(title) {
    const uid = "cth" + (++seq);
    const w = 720, h = 460;
    let inner = '<defs><radialGradient id="' + uid + 'Bg" cx="50%" cy="50%" r="70%"><stop offset="0%" stop-color="#183535"/><stop offset="100%" stop-color="#071617"/></radialGradient></defs><rect width="' + w + '" height="' + h + '" fill="#071617"/><rect width="' + w + '" height="' + h + '" fill="url(#' + uid + 'Bg)"/>';
    inner += '<ellipse cx="360" cy="225" rx="178" ry="162" fill="#c5d0ca"/><ellipse cx="360" cy="225" rx="154" ry="140" fill="#5e706d"/><ellipse cx="360" cy="225" rx="132" ry="118" fill="#71817d"/>';
    inner += '<path d="M360 110 Q338 200 348 340 M360 110 Q382 200 372 340" fill="none" stroke="#314543" stroke-width="5" opacity="0.8"/>';
    inner += '<ellipse cx="318" cy="214" rx="24" ry="42" fill="#253d3b" opacity="0.85"/><ellipse cx="402" cy="214" rx="24" ry="42" fill="#253d3b" opacity="0.85"/>';
    inner += '<path d="M300 270 Q360 300 420 270" fill="none" stroke="#3f5451" stroke-width="4" opacity="0.65"/>';
    inner += '<rect x="24" y="22" width="216" height="30" rx="6" fill="#061415" opacity="0.65"/><text x="34" y="42" font-family="' + FONT + '" font-size="13" fill="#e8b865">头颅 CT 平扫 · 未见出血</text>';
    inner += caption(w, h, "头颅 CT 轴位 · 教学示意图（非真实影像）");
    return svgWrap(w, h, inner, title || "头颅 CT 示意图");
  }

  function renderCTPA(title) {
    const uid = "ctp" + (++seq);
    const w = 720, h = 460;
    let inner = '<defs><radialGradient id="' + uid + 'Bg" cx="50%" cy="50%" r="70%"><stop offset="0%" stop-color="#183535"/><stop offset="100%" stop-color="#071617"/></radialGradient></defs><rect width="' + w + '" height="' + h + '" fill="#071617"/><rect width="' + w + '" height="' + h + '" fill="url(#' + uid + 'Bg)"/>';
    inner += '<ellipse cx="360" cy="230" rx="225" ry="164" fill="#bccac4"/><ellipse cx="360" cy="230" rx="203" ry="144" fill="#263d3c"/>';
    inner += '<ellipse cx="238" cy="236" rx="104" ry="112" fill="#101f20" stroke="#365250" stroke-width="2"/><ellipse cx="482" cy="236" rx="104" ry="112" fill="#101f20" stroke="#365250" stroke-width="2"/>';
    inner += '<path d="M322 150 Q386 128 442 172 Q470 230 442 298 Q386 340 322 310 Z" fill="#8d9e99" opacity="0.9"/>';
    // pulmonary arteries
    inner += '<path d="M352 216 Q300 190 256 214 M352 236 Q300 250 252 272 M378 216 Q430 190 480 208 M378 240 Q430 264 488 272" fill="none" stroke="#e7f0eb" stroke-width="13" stroke-linecap="round"/>';
    // filling defects
    inner += '<ellipse cx="302" cy="200" rx="10" ry="8" fill="#0b2223" stroke="#e8b865" stroke-width="2"/><ellipse cx="283" cy="263" rx="9" ry="7" fill="#0b2223" stroke="#e8b865" stroke-width="2"/>';
    inner += '<circle cx="302" cy="200" r="22" fill="none" stroke="#ff9b86" stroke-width="2" stroke-dasharray="4 4"/>';
    inner += '<text x="332" y="180" font-family="' + FONT + '" font-size="12" fill="#ffb09e">充盈缺损</text>';
    inner += '<rect x="24" y="22" width="260" height="30" rx="6" fill="#061415" opacity="0.65"/><text x="34" y="42" font-family="' + FONT + '" font-size="13" fill="#e8b865">CTPA · 右下肺动脉充盈缺损</text>';
    inner += caption(w, h, "CT 肺动脉造影轴位 · 教学示意图（非真实影像）");
    return svgWrap(w, h, inner, title || "CTPA 示意图");
  }

  // ---------------------------------------------------------------------------
  // echo / ultrasound
  // ---------------------------------------------------------------------------

  function renderEcho(kind, title) {
    const uid = "echo" + (++seq);
    const w = 720, h = 460;
    const low = kind === "echo-low-ef";
    const smallEffusion = kind === "echo-small-effusion";
    const vegetation = kind === "echo-vegetation";
    let inner = '<defs><radialGradient id="' + uid + 'Fan" cx="50%" cy="10%" r="85%"><stop offset="0%" stop-color="#284747"/><stop offset="100%" stop-color="#0c2324"/></radialGradient><clipPath id="' + uid + 'Sector"><path d="M360 426 L120 120 Q360 24 600 120 Z"/></clipPath></defs><rect width="' + w + '" height="' + h + '" fill="#061415"/>';
    inner += '<g clip-path="url(#' + uid + 'Sector)"><rect x="80" y="20" width="560" height="420" fill="url(#' + uid + 'Fan)"/>';
    for (let i = 0; i < 10; i += 1) inner += '<path d="M360 426 L' + (90 + i * 62) + ' 80" stroke="#3c6060" stroke-width="0.8" opacity="0.5"/>';
    for (let i = 0; i < 8; i += 1) inner += '<path d="M110 ' + (130 + i * 38) + ' Q360 ' + (50 + i * 30) + ' 610 ' + (130 + i * 38) + '" fill="none" stroke="#3c6060" stroke-width="0.8" opacity="0.45"/>';
    // left ventricle
    const scale = low ? 0.84 : 1;
    inner += '<g transform="translate(360 250) scale(' + scale + ') translate(-360 -250)"><ellipse cx="350" cy="248" rx="116" ry="78" fill="#73857f" opacity="0.88"/><ellipse cx="350" cy="248" rx="86" ry="52" fill="#152e2e" opacity="0.95"/><path d="M286 236 Q348 194 418 238" fill="none" stroke="#e7b866" stroke-width="3" opacity="0.7"/></g>';
    if (smallEffusion) inner += '<path d="M220 300 Q360 354 500 300 Q460 360 360 364 Q260 360 220 300 Z" fill="#071617" stroke="#d5e3dd" stroke-width="2" opacity="0.9"/>';
    if (vegetation) {
      inner += '<circle cx="385" cy="214" r="10" fill="#f0c16d" stroke="#fff3d1" stroke-width="2"/><circle cx="401" cy="229" r="7" fill="#f0c16d" stroke="#fff3d1" stroke-width="2"/><path d="M388 214 L414 238" stroke="#ffd58a" stroke-width="2" stroke-dasharray="3 3"/>';
    }
    inner += '</g>';
    inner += '<text x="34" y="44" font-family="' + FONT + '" font-size="13" fill="#e8b865">' + (vegetation ? "主动脉瓣赘生物 12 mm · 重度反流" : low ? "LVEF 32% · 左室扩大 · 弥漫性运动减弱" : smallEffusion ? "少量心包积液 · 未见填塞" : "LVEF 52% · 左房扩大") + "</text>";
    inner += '<text x="360" y="418" text-anchor="middle" font-family="' + FONT + '" font-size="12" fill="#cfe4dd">' + (vegetation ? "主动脉瓣赘生物" : low ? "LVEF 32%" : smallEffusion ? "心包积液" : "LVEF 52%") + "</text>";
    inner += caption(w, h, "床旁超声心动图 · 教学示意图（非真实影像）");
    return svgWrap(w, h, inner, title || "超声心动图示意图");
  }

  function renderUltrasoundEffusion(title) {
    const uid = "us" + (++seq);
    const w = 720, h = 460;
    let inner = '<defs><radialGradient id="' + uid + 'Fan" cx="50%" cy="15%" r="85%"><stop offset="0%" stop-color="#294848"/><stop offset="100%" stop-color="#0c2324"/></radialGradient><clipPath id="' + uid + 'Sector"><path d="M360 426 L110 120 Q360 26 610 120 Z"/></clipPath></defs><rect width="' + w + '" height="' + h + '" fill="#061415"/>';
    inner += '<g clip-path="url(#' + uid + 'Sector)"><rect x="70" y="20" width="580" height="420" fill="url(#' + uid + 'Fan)"/>';
    inner += '<path d="M190 260 Q360 170 530 260 L560 330 Q360 290 160 330 Z" fill="#061415" stroke="#c8dcd4" stroke-width="3"/>';
    inner += '<path d="M240 320 Q360 280 480 320 Q420 390 360 396 Q300 390 240 320 Z" fill="#6f8580" opacity="0.85"/>';
    inner += '<path d="M300 360 Q360 340 420 360" fill="none" stroke="#dfece6" stroke-width="2" opacity="0.6"/>';
    inner += '</g>';
    inner += '<text x="34" y="44" font-family="' + FONT + '" font-size="13" fill="#e8b865">右侧胸腔大量无回声区 · 可见分隔</text>';
    inner += '<text x="360" y="418" text-anchor="middle" font-family="' + FONT + '" font-size="12" fill="#cfe4dd">积液深度约 7 cm</text>';
    inner += caption(w, h, "床旁胸腔超声 · 教学示意图（非真实影像）");
    return svgWrap(w, h, inner, title || "胸腔超声示意图");
  }

  // ---------------------------------------------------------------------------
  // peak flow chart
  // ---------------------------------------------------------------------------

  function renderPeakFlow(data, title) {
    const pre = data && typeof data.pre === "number" ? data.pre : 58;
    const post = data && typeof data.post === "number" ? data.post : 76;
    const w = 720, h = 380;
    let inner = '<rect width="' + w + '" height="' + h + '" fill="#f7f3e8"/>';
    inner += '<text x="48" y="48" font-family="' + FONT + '" font-size="21" font-weight="700" fill="#122b2a">呼气峰流速（PEF）</text><text x="48" y="72" font-family="' + FONT + '" font-size="12" fill="#5b6d69">占预计值百分比 · 支气管舒张前后</text>';
    const chartX = 86, chartY = 108, chartW = 570, chartH = 200;
    for (let i = 0; i <= 4; i += 1) {
      const y = chartY + chartH - (i / 4) * chartH;
      inner += '<line x1="' + chartX + '" y1="' + y + '" x2="' + (chartX + chartW) + '" y2="' + y + '" stroke="#d8d1c0" stroke-width="1"/>';
      inner += '<text x="' + (chartX - 12) + '" y="' + (y + 4) + '" text-anchor="end" font-family="' + FONT + '" font-size="11" fill="#5b6d69">' + i * 25 + '%</text>';
    }
    const barW = 110;
    const x1 = chartX + 130, x2 = chartX + 330;
    const h1 = (pre / 100) * chartH, h2 = (post / 100) * chartH;
    inner += '<rect x="' + x1 + '" y="' + (chartY + chartH - h1) + '" width="' + barW + '" height="' + h1 + '" rx="8" fill="#d87763"/><rect x="' + x2 + '" y="' + (chartY + chartH - h2) + '" width="' + barW + '" height="' + h2 + '" rx="8" fill="#0d6b61"/>';
    inner += '<text x="' + (x1 + barW / 2) + '" y="' + (chartY + chartH - h1 - 12) + '" text-anchor="middle" font-family="' + FONT + '" font-size="22" font-weight="700" fill="#a43828">' + pre + '%</text>';
    inner += '<text x="' + (x2 + barW / 2) + '" y="' + (chartY + chartH - h2 - 12) + '" text-anchor="middle" font-family="' + FONT + '" font-size="22" font-weight="700" fill="#0d6b61">' + post + '%</text>';
    inner += '<text x="' + (x1 + barW / 2) + '" y="' + (chartY + chartH + 24) + '" text-anchor="middle" font-family="' + FONT + '" font-size="13" fill="#122b2a">舒张前</text><text x="' + (x2 + barW / 2) + '" y="' + (chartY + chartH + 24) + '" text-anchor="middle" font-family="' + FONT + '" font-size="13" fill="#122b2a">舒张后</text>';
    const refY = chartY + chartH - 0.8 * chartH;
    inner += '<line x1="' + chartX + '" y1="' + refY + '" x2="' + (chartX + chartW) + '" y2="' + refY + '" stroke="#bd8428" stroke-width="2" stroke-dasharray="6 5"/><text x="' + (chartX + chartW - 4) + '" y="' + (refY - 7) + '" text-anchor="end" font-family="' + FONT + '" font-size="11" fill="#77531b">正常预计值 80%</text>';
    inner += '<text x="48" y="' + (h - 26) + '" font-family="' + FONT + '" font-size="12" fill="#5b6d69">支气管舒张后改善 ' + (post - pre) + ' 个百分点，提示可逆性气流受限。</text>';
    inner += '<text x="' + (w / 2) + '" y="' + (h - 8) + '" text-anchor="middle" font-family="' + FONT + '" font-size="10" fill="#7b8c88">教学示意图</text>';
    return svgWrap(w, h, inner, title || "呼气峰流速示意图");
  }

  function render(kind, data, title) {
    switch (kind) {
      case "ecg-stemi":
      case "ecg-nstemi":
      case "ecg-af":
      case "ecg-pericarditis":
        return renderECG(kind, title);
      case "cxr-pneumonia":
      case "cxr-effusion":
      case "cxr-pneumothorax":
      case "cxr-edema":
      case "cxr-copd":
      case "cxr-tb":
      case "cxr-viral":
      case "cxr-ards":
        return renderCXR(kind, title);
      case "ct-head-normal":
        return renderCTHead(title);
      case "ctpa-pe":
        return renderCTPA(title);
      case "echo-low-ef":
      case "echo-preserved":
      case "echo-small-effusion":
      case "echo-vegetation":
        return renderEcho(kind, title);
      case "ultrasound-effusion":
        return renderUltrasoundEffusion(title);
      case "peak-flow":
        return renderPeakFlow(data, title);
      default:
        return "";
    }
  }

  return {
    render: render,
    kinds: ["ecg-stemi", "ecg-nstemi", "ecg-af", "ecg-pericarditis", "cxr-pneumonia", "cxr-effusion", "cxr-pneumothorax", "cxr-edema", "cxr-copd", "cxr-tb", "cxr-viral", "cxr-ards", "ct-head-normal", "ctpa-pe", "echo-low-ef", "echo-preserved", "echo-small-effusion", "echo-vegetation", "ultrasound-effusion", "peak-flow"]
  };
});
