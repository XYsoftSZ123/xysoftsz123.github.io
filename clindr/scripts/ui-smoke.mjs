import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const APP_URL = process.env.APP_URL || "http://127.0.0.1:4173/";
const BASE_URL = APP_URL.replace(/\/$/, "");
const CLASSIC_URL = BASE_URL + "/?dept=emergency&seed=1&cases=p1,p2,p3,p4,p5,p6&autostart=1";
const CDP_PORT = Number(process.env.CDP_PORT || 9333);
const EDGE_PATH = process.env.EDGE_PATH || "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
const OUT_DIR = path.resolve("screenshots");
const PROFILE_DIR = path.resolve(".tmp", "edge-profile-" + Date.now());
const MODE = process.argv[2] || "basic";

fs.mkdirSync(OUT_DIR, { recursive: true });
fs.mkdirSync(PROFILE_DIR, { recursive: true });

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

class CDP {
  constructor(wsUrl) {
    this.wsUrl = wsUrl;
    this.ws = null;
    this.nextId = 1;
    this.pending = new Map();
    this.errors = [];
  }

  async connect() {
    this.ws = new WebSocket(this.wsUrl);
    await new Promise((resolve, reject) => {
      this.ws.addEventListener("open", resolve, { once: true });
      this.ws.addEventListener("error", reject, { once: true });
    });
    this.ws.addEventListener("message", (event) => {
      const msg = JSON.parse(event.data);
      if (msg.id) {
        const p = this.pending.get(msg.id);
        if (!p) return;
        this.pending.delete(msg.id);
        if (msg.error) p.reject(new Error(msg.error.message));
        else p.resolve(msg.result);
        return;
      }
      if (msg.method === "Runtime.exceptionThrown") {
        const d = msg.params.exceptionDetails;
        this.errors.push("EXCEPTION: " + (d.exception?.description || d.text || "unknown"));
      }
      if (msg.method === "Runtime.consoleAPICalled" && msg.params.type === "error") {
        this.errors.push("CONSOLE: " + msg.params.args.map((a) => a.value ?? a.description ?? "").join(" "));
      }
    });
    await this.send("Runtime.enable");
    await this.send("Page.enable");
  }

  send(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = this.nextId++;
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async evaluate(expression, awaitPromise = false) {
    const result = await this.send("Runtime.evaluate", {
      expression,
      returnByValue: true,
      awaitPromise,
      userGesture: true
    });
    if (result.exceptionDetails) {
      throw new Error("evaluate failed: " + (result.exceptionDetails.exception?.description || result.exceptionDetails.text));
    }
    return result.result.value;
  }

  async waitFor(expression, timeout = 8000) {
    const start = Date.now();
    while (Date.now() - start < timeout) {
      if (await this.evaluate("!!(" + expression + ")")) return true;
      await sleep(100);
    }
    throw new Error("waitFor timeout: " + expression);
  }

  async click(selector) {
    const ok = await this.evaluate(
      "(() => { const el = document.querySelector(" + JSON.stringify(selector) + "); if (!el) return false; el.click(); return true; })()"
    );
    if (!ok) throw new Error("click target not found: " + selector);
    await sleep(160);
  }

  async screenshot(name) {
    const result = await this.send("Page.captureScreenshot", { format: "png", fromSurface: true });
    const file = path.join(OUT_DIR, name);
    fs.writeFileSync(file, Buffer.from(result.data, "base64"));
    console.log("SHOT " + file);
  }

  async screenshotFull(name) {
    const metrics = await this.send("Page.getLayoutMetrics");
    const size = metrics.cssContentSize || metrics.contentSize;
    const result = await this.send("Page.captureScreenshot", {
      format: "png",
      fromSurface: true,
      captureBeyondViewport: true,
      clip: { x: 0, y: 0, width: Math.ceil(size.width), height: Math.ceil(size.height), scale: 1 }
    });
    const file = path.join(OUT_DIR, name);
    fs.writeFileSync(file, Buffer.from(result.data, "base64"));
    console.log("SHOT " + file);
  }

  async viewport(width, height) {
    await this.send("Emulation.setDeviceMetricsOverride", {
      width,
      height,
      deviceScaleFactor: 1,
      mobile: width < 700
    });
    await sleep(200);
  }
}

async function getPageTarget() {
  const start = Date.now();
  while (Date.now() - start < 20000) {
    try {
      const list = await (await fetch("http://127.0.0.1:" + CDP_PORT + "/json/list")).json();
      const target = list.find((t) => t.type === "page" && t.url.startsWith(APP_URL.replace(/\/$/, "")));
      if (target) return target;
    } catch {
      // Edge is still starting.
    }
    await sleep(200);
  }
  throw new Error("Could not find Edge page target");
}

function logStep(label) {
  console.log("\n== " + label + " ==");
}

async function basicFlow(cdp) {
  logStep("deterministic classic game");
  await cdp.waitFor("document.querySelector('.game') && document.querySelector('.patient-sheet')");
  console.log("TITLE", await cdp.evaluate("document.title"));
  await cdp.screenshot("02-game-start.png");
  console.log("CLOCK", await cdp.evaluate("document.querySelector('.clock-time')?.innerText"));
  console.log("PATIENT", await cdp.evaluate("document.querySelector('.patient-name')?.innerText"));
  console.log("HINT", await cdp.evaluate("document.querySelector('.hint-text')?.innerText"));

  logStep("receive first patient");
  await cdp.click('[data-act="receive"]');
  await cdp.waitFor("document.querySelector('.action-grid')");
  await cdp.screenshot("03-patient-orders.png");
  console.log("ACTIONS", await cdp.evaluate("document.querySelectorAll('.action-card').length"));
  console.log("FEEDBACK", await cdp.evaluate("document.querySelector('.feedback-title')?.innerText + ' :: ' + document.querySelector('.feedback-message')?.innerText"));

  logStep("expand mechanism and perform first actions");
  await cdp.click('[data-act="toggle-mech"][data-action-id="ecg12"]');
  await cdp.waitFor("document.querySelector('.action-mech')");
  await cdp.click('[data-act="perform"][data-action-id="ecg12"]');
  await cdp.waitFor("document.querySelector('.feedback-title')?.innerText.includes('12 导联心电图')");
  await cdp.click('[data-act="select-tab"][data-tab="overview"]');
  await cdp.waitFor("document.querySelector('.diagnosis-chip')");
  console.log("DIAGNOSIS", await cdp.evaluate("document.querySelector('.diagnosis-chip')?.innerText"));
  await cdp.screenshot("04a-overview.png");
  logStep("reports tab and visual report modal");
  await cdp.click('[data-act="select-tab"][data-tab="reports"]');
  await cdp.waitFor("document.querySelector('.report-visual-card')");
  await cdp.screenshot("04b-reports.png");
  await cdp.click('.report-visual-card [data-act="open-report"]');
  await cdp.waitFor("document.querySelector('.modal-report .report-image svg')");
  await cdp.screenshot("04c-report-modal.png");
  console.log("REPORT_MODAL", await cdp.evaluate("document.querySelector('.modal-report h2')?.innerText + ' / svg=' + document.querySelectorAll('.modal-report .report-image svg').length"));
  await cdp.click('.modal-report [data-act="close-modal"]');
  await cdp.waitFor("!document.querySelector('.modal-backdrop')");
  await cdp.click('[data-act="select-tab"][data-tab="orders"]');
  await cdp.waitFor("document.querySelector('.action-grid')");
  await cdp.click('[data-act="perform"][data-action-id="aspirin"]');
  await cdp.click('[data-act="perform"][data-action-id="ticagrelor"]');
  await cdp.click('[data-act="perform"][data-action-id="consult_cardio"]');
  await cdp.waitFor("document.querySelector('.exec-state.is-pending')");
  await cdp.screenshot("04-after-first-actions.png");

  logStep("advance 10 minutes and view result");
  await cdp.click('[data-act="advance-10"]');
  await cdp.waitFor("document.querySelector('.exec-state.is-done') || document.querySelector('.feedback-card.tone-consult')");
  await cdp.screenshot("05-after-advance.png");
  console.log("FEEDBACK2", await cdp.evaluate("document.querySelector('.feedback-title')?.innerText + ' :: ' + document.querySelector('.feedback-message')?.innerText"));
  console.log("SCORE", await cdp.evaluate("document.querySelector('.score-pill strong')?.innerText"));
  console.log("SHIFT", await cdp.evaluate("document.querySelector('.shift-name')?.innerText"));

  logStep("help modal");
  await cdp.click('.topbar [data-act="open-help"]');
  await cdp.waitFor("document.querySelector('.modal-help')");
  await cdp.screenshot("06-help-modal.png");
  console.log("HELP_TITLE", await cdp.evaluate("document.querySelector('.modal-help h2')?.innerText.replace(/\\s+/g,' ')"));
  await cdp.click('.modal-help [data-act="close-modal"]');
  await cdp.waitFor("!document.querySelector('.modal-backdrop')");

  logStep("console errors");
  console.log(JSON.stringify(cdp.errors, null, 2));
}

async function auditMetrics(cdp, label) {
  const metrics = await cdp.evaluate(`(() => {
    const rect = (sel) => {
      const el = document.querySelector(sel);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      return {
        x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height),
        right: Math.round(r.right), bottom: Math.round(r.bottom),
        scrollW: el.scrollWidth, clientW: el.clientWidth, scrollH: el.scrollHeight, clientH: el.clientHeight,
        display: cs.display, position: cs.position, overflowX: cs.overflowX, overflowY: cs.overflowY,
        transform: cs.transform, gridCols: cs.gridTemplateColumns, fontSize: cs.fontSize, fontFamily: cs.fontFamily
      };
    };
    const w = window.innerWidth, h = window.innerHeight;
    const pageOverflowX = document.documentElement.scrollWidth > w + 1 || document.body.scrollWidth > w + 1;
    const offenders = Array.from(document.querySelectorAll('body *')).filter((el) => {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) return false;
      const cs = getComputedStyle(el);
      if (cs.position === 'fixed' || cs.visibility === 'hidden' || cs.display === 'none') return false;
      if (el.closest('.hero-board')) return false;
      if (el.closest('.teaching-panel') && w <= 1240) return false;
      return r.right > w + 1 || r.left < -1;
    }).slice(0, 10).map((el) => ({
      tag: el.tagName, cls: String(el.className).slice(0, 70),
      left: Math.round(el.getBoundingClientRect().left), right: Math.round(el.getBoundingClientRect().right),
      text: (el.innerText || '').slice(0, 46).replace(/\\s+/g, ' ')
    }));
    const boardCards = Array.from(document.querySelectorAll('.hero-board > *')).map((el) => {
      const r = el.getBoundingClientRect();
      return { cls: el.className, x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height), right: Math.round(r.right), bottom: Math.round(r.bottom) };
    });
    const innerOverflow = Array.from(document.querySelectorAll('.vital-tile, .vital-value, .action-card, .feedback-card, .patient-row, .bed-zone, .stat-box, .debrief-case, .help-step')).filter((el) => {
      return el.scrollWidth > el.clientWidth + 2;
    }).slice(0, 12).map((el) => ({
      cls: String(el.className).slice(0, 70),
      scrollW: el.scrollWidth, clientW: el.clientWidth,
      text: (el.innerText || '').slice(0, 48).replace(/\\s+/g, ' ')
    }));
    return {
      viewport: { w, h, dpr: window.devicePixelRatio },
      page: { scrollW: document.documentElement.scrollWidth, scrollH: document.documentElement.scrollHeight, pageOverflowX },
      rects: {
        landingHero: rect('.landing-hero'), heroBoard: rect('.hero-board'), boardClock: rect('.board-clock'),
        topbar: rect('.topbar'), shell: rect('.shell'), sidebar: rect('.sidebar'), workspace: rect('.workspace'),
        teaching: rect('.teaching-panel'), patientHero: rect('.patient-hero'), vitals: rect('.vitals-grid'),
        actionGrid: rect('.action-grid'), actionCard: rect('.action-card'), sheet: rect('.patient-sheet'),
        queueList: rect('.queue-list'), topbarActions: rect('.topbar-actions'), tabs: rect('.tabs')
      },
      boardCards, offenders, innerOverflow
    };
  })()`);
  console.log("AUDIT " + label + " " + JSON.stringify(metrics));
  return metrics;
}

async function auditFlow(cdp) {
  logStep("audit landing desktop");
  await cdp.waitFor("document.readyState === 'complete' && document.querySelector('.landing')");
  await cdp.screenshotFull("01-landing.png");
  await auditMetrics(cdp, "landing-1440x1000");

  logStep("audit game desktop");
  await cdp.click('[data-act="start-dept"][data-dept="emergency"]');
  await cdp.waitFor("document.querySelector('.game')");
  await auditMetrics(cdp, "game-1440x1000");
  await cdp.click('[data-act="receive"]');
  await cdp.waitFor("document.querySelector('.action-grid')");
  await auditMetrics(cdp, "orders-1440x1000");

  logStep("audit game 1280x800");
  await cdp.viewport(1280, 800);
  await auditMetrics(cdp, "orders-1280x800");

  logStep("audit game 1024x768");
  await cdp.viewport(1024, 768);
  await auditMetrics(cdp, "orders-1024x768");
  await cdp.click('[data-act="open-teach"]');
  await cdp.waitFor("document.querySelector('.teaching-panel.is-open')");
  await auditMetrics(cdp, "teach-drawer-1024x768");
  await cdp.click('[data-act="close-teach"]');
  await cdp.waitFor("!document.querySelector('.teaching-panel.is-open')");

  logStep("audit game 390x844");
  await cdp.viewport(390, 844);
  await cdp.evaluate("window.scrollTo(0, 0)");
  await auditMetrics(cdp, "orders-390x844");
  await cdp.screenshot("07-mobile-game.png");
  await cdp.click('[data-act="open-teach"]');
  await cdp.waitFor("document.querySelector('.teaching-panel.is-open')");
  await auditMetrics(cdp, "teach-drawer-390x844");
  await cdp.screenshot("08-mobile-teach.png");
  await cdp.click('[data-act="close-teach"]');

  logStep("audit landing mobile");
  await cdp.click('.topbar [data-act="open-help"]');
  await cdp.waitFor("document.querySelector('.modal-help')");
  await cdp.click('.modal-help [data-act="return-landing"]');
  await cdp.waitFor("document.querySelector('.landing')");
  await auditMetrics(cdp, "landing-390x844");
  await cdp.screenshot("09-mobile-landing.png");
  console.log("AUDIT_ERRORS " + JSON.stringify(cdp.errors));
}

async function has(cdp, selector) {
  return cdp.evaluate("!!document.querySelector(" + JSON.stringify(selector) + ")");
}

async function perform(cdp, patientId, actionId) {
  const selector = '[data-act="perform"][data-patient-id="' + patientId + '"][data-action-id="' + actionId + '"]';
  if (!(await has(cdp, selector))) {
    throw new Error("perform button missing: " + patientId + " / " + actionId);
  }
  await cdp.click(selector);
  await sleep(60);
}

async function receive(cdp, patientId) {
  const selector = '[data-act="receive"][data-id="' + patientId + '"]';
  await cdp.click(selector);
  await cdp.waitFor("document.querySelector('.action-grid')");
}

async function closeHandoverIfAny(cdp) {
  if (await has(cdp, ".modal-backdrop")) {
    const isHandover = await has(cdp, ".modal [data-act='show-debrief']");
    if (isHandover) {
      console.log("HANDOVER", await cdp.evaluate("document.querySelector('.modal h2')?.innerText.replace(/\\s+/g,' ')"));
      await cdp.screenshot("10-handover.png");
      await cdp.click('.modal [data-act="close-modal"][data-autofocus]');
      await cdp.waitFor("!document.querySelector('.modal-backdrop')");
      return true;
    }
  }
  return false;
}

async function advanceNextUntilPatient(cdp, patientId) {
  for (let i = 0; i < 8; i += 1) {
    await cdp.click('[data-act="advance-next"]');
    await sleep(220);
    if (await closeHandoverIfAny(cdp)) {
      await cdp.click('[data-act="advance-next"]');
      await sleep(220);
    }
    const selected = await cdp.evaluate("document.querySelector('.patient-row.is-selected')?.dataset.id || ''");
    if (selected === patientId) return;
  }
  throw new Error("Could not advance to patient " + patientId);
}

async function advanceTicks(cdp, n) {
  for (let i = 0; i < n; i += 1) {
    await cdp.click('[data-act="advance-10"]');
    await sleep(100);
    await closeHandoverIfAny(cdp);
  }
}

async function fullFlow(cdp) {
  logStep("full flow: start");
  await cdp.waitFor("document.querySelector('.game')");

  // p1 STEMI
  await receive(cdp, "p1");
  for (const id of ["ecg12", "troponin", "cxr", "aspirin", "ticagrelor", "consult_cardio"]) await perform(cdp, "p1", id);
  await advanceTicks(cdp, 1);
  await perform(cdp, "p1", "activate_cath");
  await cdp.waitFor("document.querySelector('.outcome-card')");
  console.log("P1", await cdp.evaluate("document.querySelector('.outcome-title')?.innerText"));

  // p2 CAP
  await advanceNextUntilPatient(cdp, "p2");
  await receive(cdp, "p2");
  for (const id of ["oxygen", "cxr", "cbc_crp", "blood_culture", "antibiotics_cap", "consult_resp"]) await perform(cdp, "p2", id);
  await advanceTicks(cdp, 4);
  await perform(cdp, "p2", "to_ward");
  await cdp.waitFor("document.querySelector('.outcome-card')");
  console.log("P2", await cdp.evaluate("document.querySelector('.outcome-title')?.innerText"));

  // p3 gastroenteritis
  await advanceNextUntilPatient(cdp, "p3");
  await receive(cdp, "p3");
  for (const id of ["stool_routine", "electrolytes", "fluids", "antiemetic", "ors", "to_observation"]) await perform(cdp, "p3", id);
  await advanceTicks(cdp, 2);
  await perform(cdp, "p3", "discharge");
  await cdp.waitFor("document.querySelector('.outcome-card')");
  console.log("P3", await cdp.evaluate("document.querySelector('.outcome-title')?.innerText"));

  // p4 anaphylaxis (crosses 16:00 handover)
  await advanceNextUntilPatient(cdp, "p4");
  await receive(cdp, "p4");
  for (const id of ["epinephrine", "oxygen", "fluids", "salbutamol", "antihistamine", "steroid_iv", "to_icu"]) await perform(cdp, "p4", id);
  await cdp.waitFor("document.querySelector('.outcome-card')");
  console.log("P4", await cdp.evaluate("document.querySelector('.outcome-title')?.innerText"));

  // p5 DKA
  await advanceNextUntilPatient(cdp, "p5");
  await receive(cdp, "p5");
  for (const id of ["glucose_ketone", "electrolytes", "blood_gas", "fluids", "consult_endocrine"]) await perform(cdp, "p5", id);
  await advanceTicks(cdp, 2);
  await perform(cdp, "p5", "insulin");
  await perform(cdp, "p5", "repeat_electrolytes");
  await advanceTicks(cdp, 2);
  await perform(cdp, "p5", "potassium");
  await perform(cdp, "p5", "to_icu");
  await cdp.waitFor("document.querySelector('.outcome-card')");
  console.log("P5", await cdp.evaluate("document.querySelector('.outcome-title')?.innerText"));

  // p6 asthma (crosses 00:00 handover)
  await advanceNextUntilPatient(cdp, "p6");
  await receive(cdp, "p6");
  for (const id of ["salbutamol", "ipratropium", "oxygen", "prednisone", "peak_flow", "cxr", "blood_gas", "consult_resp", "to_observation"]) await perform(cdp, "p6", id);
  await advanceTicks(cdp, 3);
  await perform(cdp, "p6", "discharge");
  await cdp.waitFor("document.querySelector('.outcome-card')");
  console.log("P6", await cdp.evaluate("document.querySelector('.outcome-title')?.innerText"));

  logStep("full flow: advance to end and debrief");
  await cdp.click('[data-act="advance-next"]');
  await cdp.waitFor("document.querySelector('.modal-debrief')");
  await cdp.screenshot("11-debrief.png");
  console.log("DEBRIEF_GRADE", await cdp.evaluate("document.querySelector('.grade-letter')?.innerText"));
  console.log("DEBRIEF_SCORE", await cdp.evaluate("document.querySelector('.grade-score')?.innerText.replace(/\\s+/g,' ')"));
  console.log("DEBRIEF_METRICS", await cdp.evaluate("Array.from(document.querySelectorAll('.debrief-metrics .stat-box')).map(e => e.innerText.replace(/\\s+/g,' ').trim()).join(' | ')"));
  console.log("DEBRIEF_CASES", await cdp.evaluate("document.querySelectorAll('.debrief-case').length"));
  console.log("DEBRIEF_TEXT", await cdp.evaluate("document.querySelector('.debrief-title')?.innerText.replace(/\\s+/g,' ')"));
  const modalRect = await cdp.evaluate("(() => { const m = document.querySelector('.modal-debrief'); const r = m.getBoundingClientRect(); const s = document.querySelector('.debrief-scroll'); return { w: Math.round(r.width), h: Math.round(r.height), top: Math.round(r.top), bottom: Math.round(r.bottom), scrollH: s.scrollHeight, clientH: s.clientHeight }; })()");
  console.log("DEBRIEF_RECT", JSON.stringify(modalRect));
  console.log("DEBRIEF_ADVICE", await cdp.evaluate("Array.from(document.querySelectorAll('.advice-box li')).map(e => e.innerText).join(' || ')"));
  await cdp.click('.debrief-actions [data-act="return-landing"]');
  await cdp.waitFor("document.querySelector('.landing')");
  console.log("LANDING_AFTER", await cdp.evaluate("Array.from(document.querySelectorAll('.landing .hero-actions button')).map(b => b.innerText.replace(/\\s+/g,' ').trim()).join(' | ')"));
  console.log("FULL_ERRORS " + JSON.stringify(cdp.errors));
}

async function text(cdp, selector) {
  return cdp.evaluate("(document.querySelector(" + JSON.stringify(selector) + ")?.innerText || '').replace(/\\s+/g,' ').trim()");
}

async function interactionsFlow(cdp) {
  logStep("interactions: start + blocked/avoid feedback");
  await cdp.waitFor("document.querySelector('.game')");
  await receive(cdp, "p1");
  const score0 = await text(cdp, ".score-pill strong");
  await cdp.click('[data-act="perform"][data-action-id="to_ward"]');
  await sleep(150);
  console.log("BLOCKED_ROLE", await text(cdp, ".feedback-card .role-pill"));
  console.log("BLOCKED_MESSAGE", await text(cdp, ".feedback-message"));
  const score1 = await text(cdp, ".score-pill strong");
  console.log("BLOCKED_SCORE", score0, "->", score1);
  if (score0 !== score1) throw new Error("blocked action changed score");

  await cdp.click('[data-act="perform"][data-action-id="oxygen"]');
  await sleep(150);
  console.log("AVOID_ROLE", await text(cdp, ".feedback-card .role-pill"));
  console.log("AVOID_DELTA", await text(cdp, ".feedback-card .delta-pill"));
  console.log("AVOID_SCORE", await text(cdp, ".score-pill strong"));
  if (!(await text(cdp, ".feedback-card .role-pill")).includes("不推荐")) throw new Error("oxygen should be avoid at 08:10");

  logStep("interactions: hint toggle, mechanism, history");
  await cdp.click('[data-act="toggle-hint"]');
  await sleep(100);
  console.log("HINT_OFF_CARDS", await cdp.evaluate("document.querySelectorAll('.hint-card').length"));
  await cdp.click('[data-act="toggle-hint"]');
  await sleep(100);
  console.log("HINT_ON_CARDS", await cdp.evaluate("document.querySelectorAll('.hint-card').length"));
  await cdp.click('[data-act="toggle-mech"][data-action-id="ecg12"]');
  await cdp.waitFor("document.querySelector('.action-mech')");
  console.log("MECH", (await text(cdp, ".action-mech")).slice(0, 60));
  const feedCount = await cdp.evaluate("document.querySelectorAll('.feed-item').length");
  if (feedCount >= 2) {
    await cdp.evaluate("document.querySelectorAll('.feed-item')[1].click()");
    await sleep(120);
    console.log("HISTORY_VIEW", await text(cdp, ".feedback-title"));
  }

  logStep("interactions: auto-play then pause");
  await cdp.click('.topbar [data-act="open-help"]');
  await cdp.waitFor("document.querySelector('.modal-help')");
  await cdp.click('.modal-help [data-act="confirm-refresh"]');
  await cdp.waitFor("document.querySelector('.modal-confirm')");
  await cdp.click('.modal-confirm [data-act="confirm-modal"]');
  await cdp.waitFor("document.querySelector('.game') && document.querySelector('.clock-time')");
  const t0 = await text(cdp, ".clock-time");
  await cdp.click('[data-act="toggle-auto"]');
  await sleep(2400);
  const t1 = await text(cdp, ".clock-time");
  await cdp.click('[data-act="toggle-auto"]');
  await sleep(1300);
  const t2 = await text(cdp, ".clock-time");
  console.log("AUTO_TIME", t0, "->", t1, "paused ->", t2);
  if (t1 === t0 || t1 !== t2) throw new Error("auto-play pause check failed");

  await cdp.click('[data-act="set-speed"][data-speed="4"]');
  await cdp.click('[data-act="toggle-auto"]');
  await sleep(1400);
  await cdp.click('[data-act="toggle-auto"]');
  const t3 = await text(cdp, ".clock-time");
  console.log("AUTO_4X_TIME", t3);
  if (t3 === t2) throw new Error("4x auto-play did not advance");

  logStep("interactions: save, reload, continue");
  await cdp.click('.topbar [data-act="open-help"]');
  await cdp.waitFor("document.querySelector('.modal-help')");
  await cdp.click('.modal-help [data-act="return-landing"]');
  await cdp.waitFor("document.querySelector('.landing')");
  console.log("LANDING_SAVE_BUTTONS", await cdp.evaluate("Array.from(document.querySelectorAll('.landing .hero-actions button')).map(b => b.innerText.replace(/\\s+/g,' ').trim()).join(' | ')"));
  await cdp.send("Page.navigate", { url: BASE_URL + "/" });
  await sleep(700);
  await cdp.waitFor("document.querySelector('.landing')");
  await cdp.click('[data-act="continue-saved"]');
  await cdp.waitFor("document.querySelector('.game')");
  console.log("RESTORED", await text(cdp, ".clock-time"), await text(cdp, ".score-pill strong"), await text(cdp, ".shift-name"));

  logStep("interactions: mobile drawer receive");
  await cdp.viewport(390, 844);
  await cdp.click('.topbar [data-act="open-help"]');
  await cdp.waitFor("document.querySelector('.modal-help')");
  await cdp.click('.modal-help [data-act="confirm-refresh"]');
  await cdp.waitFor("document.querySelector('.modal-confirm')");
  await cdp.click('.modal-confirm [data-act="confirm-modal"]');
  await cdp.waitFor("document.querySelector('.game') && document.querySelector('.clock-time')");
  await cdp.click('.topbar [data-act="open-teach"]');
  await cdp.waitFor("document.querySelector('.teaching-panel.is-open')");
  await cdp.click('.hint-action [data-act="receive"]');
  await cdp.waitFor("document.querySelector('.action-grid')");
  console.log("MOBILE_DRAWER_AFTER_RECEIVE", await cdp.evaluate("document.querySelector('.teaching-panel').classList.contains('is-open')"));
  console.log("MOBILE_RECEIVED_TAB", await cdp.evaluate("document.querySelector('.tab-btn.is-active')?.innerText.replace(/\\s+/g,' ')"));
  await auditMetrics(cdp, "mobile-after-receive");

  logStep("interactions: early debrief + escape");
  await cdp.click('.topbar [data-act="open-debrief"]');
  await cdp.waitFor("document.querySelector('.modal-confirm')");
  await cdp.click('.modal-confirm [data-act="confirm-modal"]');
  await cdp.waitFor("document.querySelector('.modal-debrief')");
  const rect = await cdp.evaluate("(() => { const m = document.querySelector('.modal-debrief'); const r = m.getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height), viewportW: innerWidth, viewportH: innerHeight, title: document.querySelector('.debrief-title h2')?.innerText.replace(/\\s+/g,' '), hasContinue: !!document.querySelector('.debrief-actions [data-act=\"close-modal\"]') }; })()");
  console.log("MOBILE_DEBRIEF", JSON.stringify(rect));
  await cdp.screenshot("12-mobile-debrief.png");
  await cdp.click('.debrief-actions [data-act="close-modal"]');
  await cdp.waitFor("!document.querySelector('.modal-backdrop')");
  await cdp.click('.topbar [data-act="open-help"]');
  await cdp.waitFor("document.querySelector('.modal-help')");
  await cdp.evaluate("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))");
  await sleep(150);
  console.log("ESCAPE_CLOSED", !(await has(cdp, ".modal-backdrop")));
  console.log("INTERACTIONS_ERRORS " + JSON.stringify(cdp.errors));
}

async function a11yCheck(cdp, label) {
  const res = await cdp.evaluate(`(() => {
    const visible = (el) => { const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none'; };
    const buttons = Array.from(document.querySelectorAll('button')).filter(visible);
    const unnamed = buttons.filter((b) => !(b.getAttribute('aria-label') || b.innerText.trim() || b.title)).map((b) => b.className).slice(0, 8);
    const ids = Array.from(document.querySelectorAll('[id]')).map((e) => e.id);
    const dupIds = Array.from(new Set(ids.filter((id, i) => ids.indexOf(id) !== i)));
    const headings = Array.from(document.querySelectorAll('h1,h2,h3,h4')).filter(visible).map((h) => h.tagName + ':' + h.innerText.replace(/\\s+/g, ' ').slice(0, 28));
    const imagesNoAlt = Array.from(document.querySelectorAll('img')).filter((i) => !i.hasAttribute('alt')).length;
    return { lang: document.documentElement.lang, title: document.title, buttons: buttons.length, unnamed, dupIds, headings: headings.slice(0, 18), imagesNoAlt };
  })()`);
  console.log("A11Y " + label + " " + JSON.stringify(res));
  if (res.unnamed.length || res.dupIds.length || res.imagesNoAlt) throw new Error("a11y basic check failed: " + label);
}

async function a11yFlow(cdp) {
  await cdp.waitFor("document.readyState === 'complete' && document.querySelector('.landing')");
  await a11yCheck(cdp, "landing");
  await cdp.click('[data-act="open-help"]');
  await cdp.waitFor("document.querySelector('.modal-help')");
  await a11yCheck(cdp, "help-modal");
  await cdp.click('.modal-help [data-act="close-modal"]');
  await cdp.waitFor("!document.querySelector('.modal-backdrop')");
  await cdp.click('[data-act="start-dept"][data-dept="emergency"]');
  await cdp.waitFor("document.querySelector('.game')");
  await a11yCheck(cdp, "game-waiting");
  await cdp.click('[data-act="receive"]');
  await cdp.waitFor("document.querySelector('.action-grid')");
  await a11yCheck(cdp, "game-orders");
  await cdp.click('[data-act="select-tab"][data-tab="overview"]');
  await a11yCheck(cdp, "game-overview");
  await cdp.click('.topbar [data-act="open-debrief"]');
  await cdp.waitFor("document.querySelector('.modal-confirm')");
  await cdp.click('.modal-confirm [data-act="confirm-modal"]');
  await cdp.waitFor("document.querySelector('.modal-debrief')");
  await a11yCheck(cdp, "debrief");
  console.log("A11Y_ERRORS " + JSON.stringify(cdp.errors));
}

async function featuresFlow(cdp) {
  logStep("features: bed preview and operations");
  await cdp.waitFor("document.querySelector('.game')");
  await cdp.click('.bed-zone[data-zone="clinic"]');
  await cdp.waitFor("document.querySelector('.modal-bed')");
  console.log("BED_MODAL", await text(cdp, ".modal-bed h2"), "| empty slots", await cdp.evaluate("document.querySelectorAll('.modal-bed .bed-slot.is-empty').length"));
  await cdp.screenshot("13-bed-modal.png");
  await cdp.click('.bed-waiting-item [data-act="bed-receive"]');
  await cdp.waitFor("!document.querySelector('.modal-bed') && document.querySelector('.action-grid')");
  await cdp.click('.bed-zone[data-zone="clinic"]');
  await cdp.waitFor("document.querySelector('.modal-bed .bed-slot.is-occupied')");
  const bedBefore = await text(cdp, ".modal-bed .bed-slot.is-occupied .bed-slot-id");
  await cdp.click('.modal-bed [data-act="move-bed"]');
  await sleep(220);
  const bedAfter = await text(cdp, ".modal-bed .bed-slot.is-occupied .bed-slot-id");
  console.log("MOVE_BED", bedBefore, "->", bedAfter);
  if (bedBefore === bedAfter) throw new Error("move-bed did not change bed");
  await cdp.click('.modal-bed [data-act="bed-view-patient"]');
  await cdp.waitFor("!document.querySelector('.modal-bed')");

  logStep("features: visual report from patient workspace");
  await cdp.click('[data-act="select-tab"][data-tab="orders"]');
  await cdp.waitFor("document.querySelector('.action-grid')");
  await cdp.click('[data-act="perform"][data-action-id="ecg12"]');
  await cdp.waitFor("document.querySelector('.feedback-title')?.innerText.includes('12 导联心电图')");
  await cdp.click('[data-act="select-tab"][data-tab="reports"]');
  await cdp.waitFor("document.querySelector('.report-visual-card')");
  await cdp.click('.report-visual-card [data-act="open-report"]');
  await cdp.waitFor("document.querySelector('.modal-report .report-image svg')");
  console.log("REPORT_VIEW", await text(cdp, ".modal-report h2"), "| svg", await cdp.evaluate("document.querySelectorAll('.modal-report .report-image svg').length"));
  await cdp.screenshot("14-report-modal.png");
  await cdp.click('.modal-report [data-act="close-modal"]');
  await cdp.waitFor("!document.querySelector('.modal-backdrop')");

  logStep("features: random refresh changes cases");
  const sigs = [];
  for (let i = 0; i < 3; i += 1) {
    await cdp.click('.topbar [data-act="confirm-refresh"]');
    await cdp.waitFor("document.querySelector('.modal-confirm')");
    await cdp.click('.modal-confirm [data-act="confirm-modal"]');
    await cdp.waitFor("document.querySelector('.game .patient-row.is-selected')");
    await sleep(260);
    sigs.push((await text(cdp, ".patient-row.is-selected .row-name")) + "|" + (await text(cdp, ".clock-time")));
  }
  console.log("REFRESH_SIGS", sigs.join(" ; "));
  if (new Set(sigs).size < 2) throw new Error("random refresh did not produce varied cases");

  logStep("features: respiratory department");
  await cdp.click('.topbar [data-act="open-help"]');
  await cdp.waitFor("document.querySelector('.modal-help')");
  await cdp.click('.modal-help [data-act="return-landing"]');
  await cdp.waitFor("document.querySelector('.landing')");
  await cdp.click('[data-act="start-dept"][data-dept="respiratory"]');
  await cdp.waitFor("document.querySelector('.modal-confirm')");
  await cdp.click('.modal-confirm [data-act="confirm-modal"]');
  await cdp.waitFor("document.querySelector('.game')");
  console.log("RESP_DEPT", await text(cdp, ".topbar-brand .brand-sub"), "| ICU", await text(cdp, ".bed-zone[data-zone='icu'] .bed-zone-name"));
  await cdp.click('[data-act="receive"]');
  await cdp.waitFor("document.querySelector('.action-grid')");
  console.log("RESP_ACTIONS", await cdp.evaluate("document.querySelectorAll('.action-card').length"));
  await cdp.click('.bed-zone[data-zone="icu"]');
  await cdp.waitFor("document.querySelector('.modal-bed')");
  console.log("RESP_ICU_MODAL", await text(cdp, ".modal-bed h2"));
  await cdp.screenshot("15-respiratory-bed.png");
  await cdp.click('.modal-bed [data-act="close-modal"]');
  await cdp.waitFor("!document.querySelector('.modal-backdrop')");

  logStep("features: cardiology department");
  await cdp.click('.topbar [data-act="open-help"]');
  await cdp.waitFor("document.querySelector('.modal-help')");
  await cdp.click('.modal-help [data-act="return-landing"]');
  await cdp.waitFor("document.querySelector('.landing')");
  await cdp.click('[data-act="start-dept"][data-dept="cardiology"]');
  await cdp.waitFor("document.querySelector('.modal-confirm')");
  await cdp.click('.modal-confirm [data-act="confirm-modal"]');
  await cdp.waitFor("document.querySelector('.game')");
  console.log("CARD_DEPT", await text(cdp, ".topbar-brand .brand-sub"), "| ICU", await text(cdp, ".bed-zone[data-zone='icu'] .bed-zone-name"));
  await cdp.click('[data-act="receive"]');
  await cdp.waitFor("document.querySelector('.action-grid')");
  console.log("CARD_ACTIONS", await cdp.evaluate("document.querySelectorAll('.action-card').length"));
  console.log("FEATURES_ERRORS " + JSON.stringify(cdp.errors));
}

async function respFlow(cdp) {
  logStep("respiratory PE deterministic flow");
  await cdp.waitFor("document.querySelector('.game')");
  console.log("RESP_PATIENT", await text(cdp, ".patient-name"), "| CLOCK", await text(cdp, ".clock-time"), "| DEPT", await text(cdp, ".topbar-brand .brand-sub"));
  await cdp.click('[data-act="receive"]');
  await cdp.waitFor("document.querySelector('.action-grid')");
  for (const id of ["oxygen", "ctpa", "d_dimer", "blood_gas", "anticoag_lmwh", "consult_senior", "ecg12"]) {
    const sel = '[data-act="perform"][data-action-id="' + id + '"]';
    if (await has(cdp, sel)) {
      await cdp.click(sel);
      await sleep(80);
    } else {
      console.log("RESP_ACTION_NOT_AVAILABLE", id);
    }
  }
  await cdp.click('[data-act="advance-10"]');
  await cdp.click('[data-act="advance-10"]');
  await cdp.click('[data-act="advance-10"]');
  await cdp.click('[data-act="select-tab"][data-tab="reports"]');
  await cdp.waitFor("document.querySelector('.report-visual-card')");
  console.log("RESP_VISUALS", await cdp.evaluate("Array.from(document.querySelectorAll('.report-visual-card h4')).map(e => e.innerText).join(' | ')"));
  await cdp.click('.report-visual-card [data-act="open-report"]');
  await cdp.waitFor("document.querySelector('.modal-report .report-image svg')");
  await cdp.screenshot("16-ctpa-report.png");
  console.log("RESP_REPORT", await text(cdp, ".modal-report h2"), "| has CTPA caption", (await cdp.evaluate("document.querySelector('.modal-report .report-image').innerText")).includes("CTPA"));
  await cdp.click('.modal-report [data-act="close-modal"]');
  await cdp.waitFor("!document.querySelector('.modal-backdrop')");
  await cdp.click('[data-act="select-tab"][data-tab="orders"]');
  await cdp.waitFor("document.querySelector('.action-grid')");
  await cdp.click('[data-act="perform"][data-action-id="to_ward"]');
  await cdp.waitFor("document.querySelector('.outcome-card')");
  console.log("RESP_OUTCOME", await text(cdp, ".outcome-title"));
  console.log("RESP_ERRORS " + JSON.stringify(cdp.errors));
}

async function bedOpsFlow(cdp) {
  logStep("bed ops: transfer clinic -> ward");
  await cdp.waitFor("document.querySelector('.game')");
  await cdp.click('[data-act="receive"]');
  await cdp.waitFor("document.querySelector('.action-grid')");
  await cdp.click('.bed-zone[data-zone="clinic"]');
  await cdp.waitFor("document.querySelector('.modal-bed .bed-slot.is-occupied')");
  console.log("BED_TRANSFER_BUTTONS", await cdp.evaluate("Array.from(document.querySelectorAll('.modal-bed [data-act=\"bed-transfer\"]')).map(e => e.innerText.trim()).join(' | ')"));
  await cdp.click('.modal-bed [data-act="bed-transfer"][data-action-id="to_ward"]');
  await sleep(250);
  await cdp.click('.modal-bed [data-act="bed-zone-tab"][data-zone="ward"]');
  await cdp.waitFor("document.querySelector('.modal-bed .bed-slot.is-occupied')");
  console.log("WARD_OCCUPANT", await text(cdp, ".modal-bed .bed-slot.is-occupied .bed-occupant-top strong"));
  await cdp.screenshot("17-ward-bed-after-transfer.png");
  await cdp.click('.modal-bed .bed-slot.is-occupied [data-act="bed-view-patient"]');
  await cdp.waitFor("!document.querySelector('.modal-bed')");
  await cdp.waitFor("document.querySelector('.outcome-card')");
  console.log("WARD_OUTCOME", await text(cdp, ".outcome-title"));

  logStep("bed ops: discharge from observation");
  await cdp.send("Page.navigate", { url: BASE_URL + "/?dept=emergency&seed=1&cases=p3&autostart=1" });
  await sleep(700);
  await cdp.waitFor("document.querySelector('.game')");
  await cdp.click('[data-act="receive"]');
  await cdp.waitFor("document.querySelector('.action-grid')");
  await cdp.click('[data-act="perform"][data-action-id="fluids"]');
  await cdp.click('[data-act="perform"][data-action-id="to_observation"]');
  await cdp.click('[data-act="advance-10"]');
  await cdp.click('[data-act="advance-10"]');
  await cdp.click('.bed-zone[data-zone="observation"]');
  await cdp.waitFor("document.querySelector('.modal-bed .bed-slot.is-occupied')");
  await cdp.click('.modal-bed [data-act="bed-discharge"]');
  await sleep(250);
  await cdp.click('.modal-bed [data-act="close-modal"]');
  await cdp.waitFor("!document.querySelector('.modal-backdrop')");
  await cdp.waitFor("document.querySelector('.outcome-card')");
  console.log("DISCHARGE_OUTCOME", await text(cdp, ".outcome-title"));
  console.log("BEDOPS_ERRORS " + JSON.stringify(cdp.errors));
}

async function v3Flow(cdp) {
  logStep("v3: GI variceal bleed");
  await cdp.waitFor("document.querySelector('.game')");
  console.log("GI_PATIENT", await text(cdp, ".patient-name"), "| CLOCK", await text(cdp, ".clock-time"), "| DEPT", await text(cdp, ".topbar-brand .brand-sub"));
  await cdp.click('[data-act="receive"]');
  await cdp.waitFor("document.querySelector('.action-grid')");
  for (const id of ["fluids", "octreotide", "ceftriaxone_iv", "type_screen", "cbc_crp", "coagulation", "endoscopy_consult", "consult_senior"]) {
    const sel = '[data-act="perform"][data-action-id="' + id + '"]';
    if (await has(cdp, sel)) { await cdp.click(sel); await sleep(70); }
  }
  await cdp.click('[data-act="advance-10"]');
  await cdp.click('[data-act="advance-10"]');
  await cdp.click('[data-act="perform"][data-action-id="to_icu"]');
  await cdp.waitFor("document.querySelector('.outcome-card')");
  console.log("GI_OUTCOME", await text(cdp, ".outcome-title"));

  logStep("v3: general surgery appendectomy");
  await cdp.send("Page.navigate", { url: BASE_URL + "/?dept=general_surgery&seed=1&cases=surg_append_1&autostart=1" });
  await sleep(700);
  await cdp.waitFor("document.querySelector('.game')");
  await cdp.click('[data-act="receive"]');
  await cdp.waitFor("document.querySelector('.action-grid')");
  for (const id of ["npo", "fluids", "analgesia", "antibiotics_broad", "abdominal_ultrasound", "cbc_crp", "surgical_consult"]) {
    const sel = '[data-act="perform"][data-action-id="' + id + '"]';
    if (await has(cdp, sel)) { await cdp.click(sel); await sleep(70); }
  }
  await cdp.click('[data-act="advance-10"]');
  await cdp.click('[data-act="perform"][data-action-id="appendectomy"]');
  await cdp.click('[data-act="perform"][data-action-id="to_ward"]');
  await cdp.waitFor("document.querySelector('.outcome-card')");
  console.log("SURG_OUTCOME", await text(cdp, ".outcome-title"));

  logStep("v3: infectious meningitis");
  await cdp.send("Page.navigate", { url: BASE_URL + "/?dept=infectious&seed=1&cases=inf_meningitis_1&autostart=1" });
  await sleep(700);
  await cdp.waitFor("document.querySelector('.game')");
  console.log("INF_PATIENT", await text(cdp, ".patient-name"), "| CLOCK", await text(cdp, ".clock-time"), "| DEPT", await text(cdp, ".topbar-brand .brand-sub"));
  await cdp.click('[data-act="receive"]');
  await cdp.waitFor("document.querySelector('.action-grid')");
  for (const id of ["isolation", "blood_culture", "dexamethasone_iv", "antibiotics_meningitis", "lumbar_puncture", "fluids", "oxygen"]) {
    const sel = '[data-act="perform"][data-action-id="' + id + '"]';
    if (await has(cdp, sel)) { await cdp.click(sel); await sleep(70); }
  }
  await cdp.click('[data-act="perform"][data-action-id="to_icu"]');
  await cdp.waitFor("document.querySelector('.outcome-card')");
  console.log("INF_OUTCOME", await text(cdp, ".outcome-title"));

  logStep("v3: PCCM severe pneumonia with intubation");
  await cdp.send("Page.navigate", { url: BASE_URL + "/?dept=pccm&seed=1&cases=pccm_severe_pneumonia_1&autostart=1" });
  await sleep(700);
  await cdp.waitFor("document.querySelector('.game')");
  console.log("PCCM_PATIENT", await text(cdp, ".patient-name"), "| CLOCK", await text(cdp, ".clock-time"), "| ICU", await text(cdp, ".bed-zone[data-zone='icu'] .bed-zone-name"));
  await cdp.click('[data-act="receive"]');
  await cdp.waitFor("document.querySelector('.action-grid')");
  for (const id of ["blood_culture", "blood_gas", "fluids", "antibiotics_broad", "vasopressor", "oxygen", "cxr", "procalcitonin"]) {
    const sel = '[data-act="perform"][data-action-id="' + id + '"]';
    if (await has(cdp, sel)) { await cdp.click(sel); await sleep(70); }
  }
  await cdp.click('[data-act="advance-10"]');
  await cdp.click('[data-act="advance-10"]');
  await cdp.click('[data-act="select-tab"][data-tab="reports"]');
  await cdp.waitFor("document.querySelector('.report-visual-card')");
  console.log("PCCM_VISUALS", await cdp.evaluate("Array.from(document.querySelectorAll('.report-visual-card h4')).map(e => e.innerText).join(' | ')"));
  await cdp.screenshot("18-pccm-reports.png");
  await cdp.click('[data-act="select-tab"][data-tab="orders"]');
  await cdp.waitFor("document.querySelector('.action-grid')");
  await cdp.click('[data-act="perform"][data-action-id="intubation_ventilation"]');
  await cdp.click('[data-act="perform"][data-action-id="consult_senior"]');
  await cdp.click('[data-act="perform"][data-action-id="to_icu"]');
  await cdp.waitFor("document.querySelector('.outcome-card')");
  console.log("PCCM_OUTCOME", await text(cdp, ".outcome-title"));
  console.log("V3_ERRORS " + JSON.stringify(cdp.errors));
}

async function poolFlow(cdp) {
  logStep("pool: new case with case-level history/exam override");
  await cdp.waitFor("document.querySelector('.game')");
  console.log("POOL_PATIENT", await text(cdp, ".patient-name"), "| CLOCK", await text(cdp, ".clock-time"));
  await cdp.click('[data-act="receive"]');
  await cdp.waitFor("document.querySelector('.action-grid')");
  await cdp.click('[data-act="select-tab"][data-tab="overview"]');
  await cdp.waitFor("document.querySelector('.clue-text')");
  const overview = await text(cdp, ".clue-grid");
  console.log("POOL_OVERRIDE", overview.includes("胰岛素泵"), overview.includes("烂苹果味"));
  if (!overview.includes("胰岛素泵") || !overview.includes("烂苹果味")) throw new Error("case-level history/exam override not rendered");
  console.log("POOL_ERRORS " + JSON.stringify(cdp.errors));
}

async function main() {
  const edge = spawn(
    EDGE_PATH,
    [
      "--headless=new",
      "--disable-gpu",
      "--no-first-run",
      "--no-default-browser-check",
      "--hide-scrollbars",
      "--remote-allow-origins=*",
      "--remote-debugging-port=" + CDP_PORT,
      "--user-data-dir=" + PROFILE_DIR,
      "--window-size=1440,1000",
      APP_URL
    ],
    { stdio: "ignore" }
  );

  let cdp;
  try {
    const target = await getPageTarget();
    cdp = new CDP(target.webSocketDebuggerUrl);
    await cdp.connect();
    await cdp.send("Page.reload", { ignoreCache: true });
    await sleep(500);
    if (["basic", "full", "interactions", "features"].includes(MODE)) {
      await cdp.send("Page.navigate", { url: CLASSIC_URL });
      await sleep(700);
    }
    if (MODE === "resp") {
      await cdp.send("Page.navigate", { url: BASE_URL + "/?dept=respiratory&seed=1&cases=resp_pe_1&autostart=1" });
      await sleep(700);
    }
    if (MODE === "bedops") {
      await cdp.send("Page.navigate", { url: BASE_URL + "/?dept=emergency&seed=1&cases=p2&autostart=1" });
      await sleep(700);
    }
    if (MODE === "v3") {
      await cdp.send("Page.navigate", { url: BASE_URL + "/?dept=gastroenterology&seed=1&cases=gi_variceal_1&autostart=1" });
      await sleep(700);
    }
    if (MODE === "pool") {
      await cdp.send("Page.navigate", { url: BASE_URL + "/?dept=emergency&seed=1&cases=er_dka_2&autostart=1" });
      await sleep(700);
    }
    if (MODE === "basic") {
      await basicFlow(cdp);
    } else if (MODE === "audit") {
      await auditFlow(cdp);
    } else if (MODE === "full") {
      await fullFlow(cdp);
    } else if (MODE === "interactions") {
      await interactionsFlow(cdp);
    } else if (MODE === "a11y") {
      await a11yFlow(cdp);
    } else if (MODE === "features") {
      await featuresFlow(cdp);
    } else if (MODE === "resp") {
      await respFlow(cdp);
    } else if (MODE === "bedops") {
      await bedOpsFlow(cdp);
    } else if (MODE === "v3") {
      await v3Flow(cdp);
    } else if (MODE === "pool") {
      await poolFlow(cdp);
    } else {
      throw new Error("Unknown mode: " + MODE);
    }
  } finally {
    try {
      if (cdp) cdp.ws.close();
    } catch {
      // ignore
    }
    edge.kill();
    await sleep(300);
    try {
      fs.rmSync(PROFILE_DIR, { recursive: true, force: true });
    } catch {
      // The browser may still be releasing files on Windows.
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
