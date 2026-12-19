(function () {
  "use strict";

  const D = window.ERData;
  const ER = window.EREngine;
  const STORAGE_KEY = "er-first-shift-save-v2";
  const app = document.getElementById("app");
  const modalRoot = document.getElementById("modalRoot");
  const toastRoot = document.getElementById("toastRoot");

  let sim = null;
  let savedGame = null;
  let autoTimer = null;
  let toastTimer = null;
  let lastFeedbackId = null;

  function defaultUi() {
    return {
      screen: "landing",
      selectedId: null,
      tab: "overview",
      queueFilter: "all",
      auto: false,
      speed: 1,
      hint: true,
      feedbackId: null,
      mechOpen: {},
      modal: null,
      teachOpen: false,
      scrollWorkspace: false,
      lastFocusKey: null
    };
  }

  let ui = defaultUi();

  // ---------------------------------------------------------------------------
  // small helpers
  // ---------------------------------------------------------------------------

  function esc(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (ch) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch];
    });
  }

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  function icon(name, extraClass) {
    return '<svg class="icon ' + (extraClass || "") + '" aria-hidden="true"><use href="#i-' + name + '"></use></svg>';
  }

  function logoSvg() {
    return '<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M13 6h6v7h7v6h-7v7h-6v-7H6v-6h7z" fill="currentColor"/><circle cx="25" cy="7" r="2.5" fill="#f2b35a"/></svg>';
  }

  function findFocusKey(root, key) {
    if (!root || !key) return null;
    const nodes = root.querySelectorAll("[data-focus-key]");
    for (let i = 0; i < nodes.length; i += 1) {
      if (nodes[i].dataset.focusKey === key) return nodes[i];
    }
    return null;
  }

  function readSave() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      const data = JSON.parse(raw);
      if (!data || !data.sim || data.sim.version !== 2 || !Array.isArray(data.sim.patients)) return null;
      return data;
    } catch (err) {
      return null;
    }
  }

  function saveNow() {
    if (!sim) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        sim: sim,
        ui: {
          selectedId: ui.selectedId,
          tab: ui.tab,
          speed: ui.speed,
          hint: ui.hint
        },
        savedAt: Date.now()
      }));
      savedGame = readSave();
    } catch (err) {
      // localStorage may be unavailable under file:// or private modes; the simulation still works in memory.
    }
  }

  function showToast(text, tone) {
    if (!toastRoot) return;
    if (toastTimer) clearTimeout(toastTimer);
    toastRoot.innerHTML = '<div class="toast ' + (tone ? "is-" + tone : "") + '">' + esc(text) + "</div>";
    toastTimer = setTimeout(function () {
      toastRoot.innerHTML = "";
      toastTimer = null;
    }, 3000);
  }

  function stopAuto() {
    if (autoTimer) clearTimeout(autoTimer);
    autoTimer = null;
    ui.auto = false;
  }

  function speedDelay() {
    if (ui.speed >= 4) return 280;
    if (ui.speed >= 2) return 520;
    return 1000;
  }

  function syncFeedbackFromSim() {
    if (!sim || !sim.feedback.length) {
      lastFeedbackId = null;
      return;
    }
    const last = sim.feedback[sim.feedback.length - 1].id;
    if (last !== lastFeedbackId) {
      lastFeedbackId = last;
      ui.feedbackId = null;
    }
  }

  function toneOfRole(role) {
    return role || "event";
  }

  function locLabel(p) {
    if (p.status === "waiting") return "候诊";
    if (p.bed) return ER.bedLabel(sim, p.bed);
    if (p.location === "cathlab") return "导管室";
    if (p.location === "home") return "已出院";
    if (p.location === "deceased") return "已故";
    return p.outcomeLabel || "";
  }

  function severityBand(value) {
    if (value >= 70) return "high";
    if (value >= 45) return "mid";
    return "low";
  }

  function isCriticalPatient(p) {
    return p.triage === 1 || p.status === "critical" || p.severity >= 85;
  }

  function patientCtx(p) {
    return {
      time: sim.time,
      state: sim,
      vitals: ER.getVitals(p, sim.time),
      labs: ER.getLabs(p, sim.time)
    };
  }

  function severityTrend(p) {
    if (!sim || !p || (p.status !== "waiting" && p.status !== "active")) {
      return { label: "已定格", tone: "" };
    }
    const disease = ER.getDisease(p);
    const target = disease.target(p, patientCtx(p));
    const diff = target - p.severity;
    if (diff > 0.6) return { label: "上升中", tone: "up" };
    if (diff < -0.6) return { label: "好转中", tone: "down" };
    return { label: "平稳", tone: "" };
  }

  // ---------------------------------------------------------------------------
  // landing
  // ---------------------------------------------------------------------------

  function departmentCardsHTML() {
    return DATA_DEPARTMENTS().map(function (dept) {
      const count = dept.casesPerShift.reduce(function (a, b) { return a + b; }, 0);
      const beds = dept.zoneOrder.map(function (zid) {
        const z = dept.zones[zid];
        return '<span class="dept-bed-chip">' + esc(z.shortName) + " " + z.capacity + "</span>";
      }).join("");
      return (
        '<article class="department-card dept-' + dept.id + '">' +
          '<div class="dept-top"><span class="dept-index">0' + dept.order + '</span><span class="dept-station">' + esc(dept.station) + "</span></div>" +
          "<h3>" + esc(dept.name) + "</h3>" +
          '<p class="dept-tagline">' + esc(dept.tagline) + "</p>" +
          '<p class="dept-desc">' + esc(dept.description) + "</p>" +
          '<div class="dept-stats"><span><b>' + dept.casePool.length + "</b> 例病例池</span><span><b>" + count + "</b> 位 / 轮</span><span><b>" + dept.zoneOrder.length + "</b> 类床位</span></div>" +
          '<div class="dept-beds">' + beds + "</div>" +
          '<div class="dept-foot"><span>' + esc(dept.difficulty) + " · " + esc(dept.duration) + '</span><button type="button" class="btn btn-primary" data-act="start-dept" data-dept="' + dept.id + '" data-focus-key="start-' + dept.id + '">开始值班 ' + icon("arrow") + "</button></div>" +
        "</article>"
      );
    }).join("");
  }

  function DATA_DEPARTMENTS() {
    return Object.keys(D.DEPARTMENTS).map(function (id) { return D.DEPARTMENTS[id]; }).sort(function (a, b) { return a.order - b.order; });
  }

  function dataTotals() {
    const depts = DATA_DEPARTMENTS();
    const diseaseSet = {};
    let pool = 0;
    let perRun = 0;
    depts.forEach(function (dept) {
      pool += dept.casePool.length;
      perRun += dept.casesPerShift.reduce(function (a, b) { return a + b; }, 0);
      dept.casePool.forEach(function (c) { diseaseSet[c.disease] = true; });
    });
    return {
      departments: depts.length,
      diseases: Object.keys(diseaseSet).length,
      actions: Object.keys(D.ACTIONS).length,
      pool: pool,
      perRun: perRun
    };
  }

  function landingHTML() {
    const hasSave = !!(savedGame && savedGame.sim);
    const ended = hasSave && savedGame.sim.ended;
    const savedDept = hasSave ? ER.getDepartment(savedGame.sim) : null;
    const continueLabel = hasSave ? (ended ? "查看上次复盘 · " + savedDept.shortName : "继续上次演练 · " + savedDept.shortName) : "";
    const totals = dataTotals();
    return (
      '<div class="landing">' +
        '<header class="landing-nav">' +
          '<div class="brand">' +
            '<div class="logo-mark">' + logoSvg() + "</div>" +
            '<div><div class="brand-title">临床值班室</div><div class="brand-sub">医生模拟器 / 教学演练</div></div>' +
          "</div>" +
          '<div class="landing-nav-actions">' +
            '<button type="button" class="btn btn-text" data-act="open-help" data-focus-key="landing-help">教学说明 ' + icon("arrow") + "</button>" +
            '<button type="button" class="btn btn-ghost btn-small" data-act="open-help">先看怎么玩 ' + icon("help") + "</button>" +
          "</div>" +
        "</header>" +
        '<main class="landing-hero">' +
          '<section class="hero-copy">' +
            '<div class="kicker"><span class="kicker-line"></span> 医生模拟器 · 多科室教学演练</div>' +
            '<h1 class="hero-title"><span>七个科室，</span><em>开始值班。</em></h1>' +
            '<p class="hero-lead">从急诊到呼吸、心内，每个科室都是一次完整的 24 小时值班：分诊、床位、检查、处置、交班与复盘。病例每轮随机刷新，检查报告可以点开看图像。</p>' +
            '<div class="hero-actions">' +
              '<button type="button" class="btn btn-primary btn-large" data-act="scroll-departments" data-focus-key="landing-primary"><span>选择科室，开始值班</span>' + icon("arrow") + "</button>" +
              (hasSave ? '<button type="button" class="btn btn-secondary btn-large" data-act="continue-saved">' + icon("play") + " " + continueLabel + "</button>" : "") +
              '<button type="button" class="btn btn-text" data-act="open-help">先看怎么玩 ' + icon("chevron") + "</button>" +
            "</div>" +
            '<div class="hero-meta"><span>' + totals.departments + ' 个科室</span><span>' + totals.diseases + ' 个病种</span><span>' + totals.actions + ' 项处置</span><span>每轮随机刷新</span></div>' +
          "</section>" +
          '<section class="hero-board" aria-label="值班台预览">' +
            '<div class="board-card board-clock">' +
              '<div class="board-clock-top"><div><div class="board-clock-time">16:30</div><div class="board-clock-day">第 1 日 · 晚班</div></div><span class="board-shift">晚班 16:00–00:00</span></div>' +
              '<div class="board-timeline"><span style="--fill:100%"></span><span style="--fill:12%"></span><span style="--fill:0%"></span></div>' +
              '<div class="board-clock-foot"><span>已交班 2 位</span><span>仍有 2 位在处置</span></div>' +
              '<svg class="board-ecg" viewBox="0 0 300 40" preserveAspectRatio="none" aria-hidden="true"><path d="M0 22 H52 L62 22 L69 8 L78 34 L88 15 L96 22 H132 L144 22 L151 12 L160 30 L169 22 H214 L224 22 L232 6 L242 36 L251 22 H300"/></svg>' +
            "</div>" +
            '<div class="board-card board-patient board-patient-a">' +
              '<div class="board-patient-top"><span class="board-triage t1">Ⅰ级 · 立即</span><span class="board-patient-name">陈晓</span><span class="board-patient-demog">女 · 24 岁</span></div>' +
              '<p class="board-patient-complaint">进食虾后全身风团、胸闷 15 分钟</p>' +
              '<div class="board-patient-foot"><span class="board-status">待接诊</span><span>16:30 到达</span></div>' +
            "</div>" +
            '<div class="board-card board-patient board-patient-b">' +
              '<div class="board-patient-top"><span class="board-triage t2">Ⅱ级 · 紧急</span><span class="board-patient-name">王建国</span><span class="board-patient-demog">男 · 58 岁</span></div>' +
              '<p class="board-patient-complaint">胸痛 40 分钟，向左肩放射，伴大汗</p>' +
              '<div class="board-patient-foot"><span class="board-status">候诊中</span><span>已候诊 08 分钟</span></div>' +
            "</div>" +
            '<div class="board-card board-patient board-patient-c">' +
              '<div class="board-patient-top"><span class="board-triage t3">Ⅲ级 · 急</span><span class="board-patient-name">李秀兰</span><span class="board-patient-demog">女 · 72 岁</span></div>' +
              '<p class="board-patient-complaint">发热、咳嗽 3 天，气促半天</p>' +
              '<div class="board-patient-foot"><span class="board-status">留观中</span><span>留观-2</span></div>' +
            "</div>" +
            '<div class="board-stamp">多科室教学模型<span>SIMULATION</span></div>' +
          "</section>" +
        "</main>" +
        '<section class="department-section" id="departments" aria-label="选择科室">' +
          '<div class="dept-section-head"><div><div class="kicker"><span class="kicker-line"></span> 选择值班科室</div><h2>今天，值哪个科？</h2></div><p>每个科室独立配置班次、床位、病例池和带教路径；每轮随机抽取患者，随时可以刷新再来一轮。</p></div>' +
          '<div class="department-grid">' + departmentCardsHTML() + "</div>" +
        "</section>" +
        '<section class="landing-features" aria-label="演练特色">' +
          '<article class="feature-card"><div class="feature-index">01 / DEPARTMENTS</div><h3>七个科室</h3><p>急诊、呼吸、心内、消化、普外、感染和 PCCM 共用同一套时间、床位、患者与带教内核；EICU / RICU / CCU / SICU / 消化ICU / 感染ICU 各不相同。</p></article>' +
          '<article class="feature-card"><div class="feature-index">02 / RANDOM</div><h3>每轮随机刷新</h3><p>' + totals.pool + ' 例病例池，每轮抽取 ' + totals.perRun + ' 位：急诊 8 位、PCCM 9 位，其余科室各 6 位。病种组合、患者和到达时间都会变化；也可随时刷新。</p></article>' +
          '<article class="feature-card"><div class="feature-index">03 / REPORTS</div><h3>看得见的检查</h3><p>检查报告单独成区：检验有结构化数值，心电图、胸片、CTPA、超声和峰流速图可以点开查看可视化报告。</p></article>' +
        "</section>" +
        '<footer class="landing-footer"><span>仅供教学演练 · 不构成临床诊疗建议 · 病例、生命体征、影像与时间轴均为虚构简化数据</span><span>CLINICAL DUTY ROOM · v0.3.1</span></footer>' +
      "</div>"
    );
  }

  // ---------------------------------------------------------------------------
  // game topbar
  // ---------------------------------------------------------------------------

  function topbarHTML() {
    const dept = ER.getDepartment(sim);
    const shift = ER.getShift(sim, sim.time);
    const pct = clamp(((sim.time - dept.startTime) / (dept.endTime - dept.startTime)) * 100, 0, 100);
    const segs = dept.shifts.map(function (s) {
      const fill = clamp((sim.time - s.start) / (s.end - s.start), 0, 1) * 100;
      const cls = sim.time >= s.end ? "is-past" : sim.time >= s.start ? "is-current" : "";
      return '<div class="timeline-seg ' + cls + '" style="--fill:' + fill.toFixed(1) + '%"><span class="tl-label">' + s.name + '</span><span class="tl-range">' + s.range + "</span></div>";
    }).join("");
    const speedButtons = [1, 2, 4].map(function (n) {
      return '<button type="button" class="speed-btn ' + (ui.speed === n ? "is-active" : "") + '" data-act="set-speed" data-speed="' + n + '" aria-pressed="' + (ui.speed === n) + '" aria-label="自动推进速度 ' + n + ' 倍">' + n + "×</button>";
    }).join("");
    return (
      '<header class="topbar">' +
        '<div class="topbar-brand">' +
          '<div class="logo-mark">' + logoSvg() + "</div>" +
          '<div><div class="brand-title">临床值班室</div><div class="brand-sub">' + esc(dept.name) + " · 教学演练</div></div>" +
        "</div>" +
        '<div class="topbar-clock">' +
          '<div class="clock-line"><span class="clock-time">' + ER.formatClock(sim.time) + '</span><span class="clock-day">第 ' + ER.dayNumber(sim.time) + ' 日</span><span class="shift-pill">' + shift.name + " " + shift.range + "</span></div>" +
          '<div class="timeline" aria-label="24 小时时间轴">' + segs + '<div class="timeline-marker" style="left:' + pct.toFixed(1) + '%"></div></div>' +
        "</div>" +
        '<div class="topbar-actions">' +
          '<div class="score-pill" title="演练积分"><span>积分</span><strong class="' + (sim.score < 0 ? "is-negative" : "") + '">' + sim.score + "</strong></div>" +
          '<button type="button" class="icon-btn teach-toggle" data-act="open-teach" aria-label="打开带教反馈">' + icon("info") + '<span class="teach-badge"></span></button>' +
          '<button type="button" class="btn btn-auto ' + (ui.auto ? "is-on" : "") + '" data-act="toggle-auto" data-focus-key="toggle-auto" aria-pressed="' + ui.auto + '" title="自动推进时间（每格 10 分钟）">' + icon(ui.auto ? "pause" : "play") + (ui.auto ? "暂停" : "自动") + "</button>" +
          '<div class="speed-group" role="group" aria-label="自动推进速度">' + speedButtons + "</div>" +
          '<button type="button" class="btn btn-secondary btn-advance" data-act="advance-10" data-focus-key="advance-10" title="手动推进 10 分钟">' + icon("clock") + '<span class="btn-label">推进 10 分</span></button>' +
          '<button type="button" class="btn btn-secondary btn-next" data-act="advance-next" data-focus-key="advance-next" title="快进至下一事件；有在治患者时最多推进 20 分钟">' + icon("arrow") + '<span class="btn-label">下一事件</span></button>' +
          '<button type="button" class="btn btn-secondary btn-refresh" data-act="confirm-refresh" data-focus-key="confirm-refresh" title="同科室随机刷新病例并重开">' + icon("spark") + '<span class="btn-label">刷新</span></button>' +
          '<button type="button" class="btn btn-primary btn-review" data-act="open-debrief" data-focus-key="open-debrief">' + icon("check") + "复盘</button>" +
          '<button type="button" class="icon-btn" data-act="open-help" data-focus-key="open-help" aria-label="教学说明与菜单">' + icon("menu") + "</button>" +
        "</div>" +
      "</header>"
    );
  }

  // ---------------------------------------------------------------------------
  // sidebar
  // ---------------------------------------------------------------------------

  function queuePatients() {
    return sim.patients.filter(function (p) { return p.status === "waiting" || p.status === "active"; });
  }

  function sortedQueue(list) {
    return list.slice().sort(function (a, b) {
      if (a.triage !== b.triage) return a.triage - b.triage;
      const aw = a.status === "waiting" ? 0 : 1;
      const bw = b.status === "waiting" ? 0 : 1;
      if (aw !== bw) return aw - bw;
      return a.arrival - b.arrival;
    });
  }

  function queueRowHTML(p) {
    const sev = Math.round(p.severity);
    const band = severityBand(sev);
    const tri = D.TRIAGE[p.triage];
    let waitText = "";
    if (p.status === "waiting") waitText = "候诊 " + Math.max(0, sim.time - p.arrival) + " 分";
    else if (p.status === "active") waitText = "在治 " + Math.max(0, sim.time - (p.seenAt === null ? p.arrival : p.seenAt)) + " 分";
    const critical = isCriticalPatient(p);
    return (
      '<button type="button" class="patient-row triage-' + p.triage + " " + (ui.selectedId === p.id ? "is-selected" : "") + " " + (critical ? "is-critical" : "") + '" data-act="select-patient" data-id="' + p.id + '" data-focus-key="patient-' + p.id + '">' +
        '<span class="triage-strip"></span>' +
        '<span class="patient-row-main">' +
          '<span class="row-top"><span class="row-name">' + esc(p.name) + '</span><span class="row-demog">' + esc(p.sex) + " · " + p.age + '</span><span class="row-loc">' + esc(locLabel(p)) + "</span></span>" +
          '<span class="row-complaint">' + esc(p.complaint) + "</span>" +
          '<span class="row-bottom"><span class="triage-mini">' + tri.short + '级</span><span class="severity-mini"><i class="' + (band === "high" ? "is-high" : band === "mid" ? "is-mid" : "") + '" style="width:' + clamp(sev, 0, 100) + '%"></i></span><span class="row-sev">' + sev + '</span><span class="row-wait">' + waitText + "</span></span>" +
        "</span>" +
        (critical ? '<span class="row-alert" aria-label="高危提醒"></span>' : "") +
      "</button>"
    );
  }

  function sidebarHTML(stats) {
    const shift = stats.shift;
    const shiftSpan = shift.end - shift.start;
    const shiftPct = clamp((sim.time - shift.start) / shiftSpan, 0, 1) * 100;
    const waiting = sim.patients.filter(function (p) { return p.status === "waiting"; });
    const active = sim.patients.filter(function (p) { return p.status === "active"; });
    const all = queuePatients();
    const filtered = sortedQueue(all.filter(function (p) {
      if (ui.queueFilter === "waiting") return p.status === "waiting";
      if (ui.queueFilter === "active") return p.status === "active";
      return true;
    }));
    const filters = [
      { id: "all", label: "全部", count: all.length },
      { id: "waiting", label: "候诊", count: waiting.length },
      { id: "active", label: "在治", count: active.length }
    ].map(function (f) {
      return '<button type="button" class="filter-btn ' + (ui.queueFilter === f.id ? "is-active" : "") + '" data-act="set-queue-filter" data-filter="' + f.id + '" aria-pressed="' + (ui.queueFilter === f.id) + '">' + f.label + "<span>" + f.count + "</span></button>";
    }).join("");
    const bedCards = Object.keys(stats.beds).map(function (zoneId) {
      const zone = stats.beds[zoneId];
      const dots = zone.beds.map(function (b) {
        const cls = !b.occupied ? "" : b.status === "admitted" ? "is-admitted" : "is-full";
        return '<span class="bed-dot ' + cls + '" title="' + esc(b.occupied ? b.label + " · " + b.patientName : b.label + " · 空床") + '"></span>';
      }).join("");
      return (
        '<button type="button" class="bed-zone" data-act="open-bed" data-zone="' + zoneId + '" data-focus-key="bed-' + zoneId + '" aria-label="查看' + esc(zone.name) + "床位，已用 " + zone.used + " / " + zone.capacity + '" title="' + esc(zone.name + "：" + zone.used + "/" + zone.capacity + " · 点击查看与操作") + '">' +
          '<div class="bed-zone-top"><span class="bed-zone-name">' + zone.shortName + '</span><span class="bed-zone-kind">' + zone.kind + "</span></div>" +
          '<div class="bed-zone-count">' + zone.used + "<small>/" + zone.capacity + "</small></div>" +
          '<div class="bed-dots">' + dots + "</div>" +
        "</button>"
      );
    }).join("");
    let queueContent = "";
    if (filtered.length === 0) {
      const next = stats.nextArrival;
      let emptyText = "此刻没有候诊或在治患者。";
      if (ui.queueFilter === "waiting") emptyText = "候诊区暂时空着。";
      if (ui.queueFilter === "active") emptyText = "当前没有正在处置的患者。";
      if (next) emptyText += "<br>下一批患者预计 " + ER.formatDuration(stats.nextArrivalIn) + "后到达（" + ER.formatTime(next.arrival) + "）。";
      queueContent = '<div class="queue-empty">' + emptyText + "</div>";
    } else {
      queueContent = filtered.map(queueRowHTML).join("");
    }
    return (
      '<aside class="sidebar" aria-label="值班台">' +
        '<section class="side-block shift-card">' +
          '<div class="side-eyebrow">当前班次 · ' + esc(stats.department.shortName) + '</div>' +
          '<div class="shift-card-top">' +
            '<div><div class="shift-name">' + shift.name + '</div><p class="shift-motto">' + shift.motto + "</p></div>" +
            '<div class="shift-remaining"><span>距交班</span><strong>' + ER.formatDuration(stats.shiftRemaining) + "</strong></div>" +
          "</div>" +
          '<div class="shift-progress"><div style="width:' + shiftPct.toFixed(1) + '%"></div></div>' +
        "</section>" +
        '<section class="side-block">' +
          '<div class="side-heading"><h2>床位看板</h2><span class="side-note">点击查看 / 操作</span></div>' +
          '<div class="bed-grid">' + bedCards + "</div>" +
        "</section>" +
        '<section class="side-block queue-block">' +
          '<div class="side-heading"><h2>候诊与在治</h2><span class="count-badge">' + all.length + '</span></div>' +
          '<div class="queue-filters" role="group" aria-label="队列筛选">' + filters + "</div>" +
          '<div class="queue-list" id="queueList">' + queueContent + "</div>" +
        "</section>" +
      "</aside>"
    );
  }

  // ---------------------------------------------------------------------------
  // workspace: patient sheet
  // ---------------------------------------------------------------------------

  function vitalTileHTML(label, valueHtml, sub, abnormal, iconName) {
    return (
      '<div class="vital-tile ' + (abnormal ? "is-abnormal" : "") + '">' +
        '<div class="vital-label">' + (iconName ? icon(iconName) : "") + "<span>" + label + "</span></div>" +
        '<div class="vital-value">' + valueHtml + "</div>" +
        '<div class="vital-sub">' + sub + "</div>" +
      "</div>"
    );
  }

  function vitalsTilesHTML(p) {
    const v = ER.getVitals(p, sim.time);
    const mentalOk = v.mental.indexOf("清醒") === 0;
    return (
      '<div class="vitals-grid" aria-label="当前生命体征">' +
        vitalTileHTML("体温", v.temp.toFixed(1) + "<small>°C</small>", v.temp >= 37.5 ? "发热" : v.temp < 36 ? "偏低" : "正常", v.temp >= 37.5 || v.temp < 36, "thermometer") +
        vitalTileHTML("心率", v.hr + "<small>次/分</small>", v.hr > 100 ? "偏快" : v.hr < 60 ? "偏慢" : "正常", v.hr > 100 || v.hr < 60, "activity") +
        vitalTileHTML("血压", v.sbp + "/" + v.dbp + "<small>mmHg</small>", v.sbp < 90 ? "低血压" : v.sbp >= 140 || v.dbp >= 90 ? "偏高" : "正常", v.sbp < 90 || v.sbp >= 140 || v.dbp >= 90, "heart") +
        vitalTileHTML("呼吸", v.rr + "<small>次/分</small>", v.rr > 20 ? "气促" : v.rr < 12 ? "偏慢" : "正常", v.rr > 20 || v.rr < 12, "wind") +
        vitalTileHTML("SpO₂", v.spo2 + "<small>%</small>", v.spo2 < 94 ? "低氧" : "正常", v.spo2 < 94, "droplet") +
        vitalTileHTML("疼痛 NRS", v.pain + "<small>/ 10</small>", v.pain >= 7 ? "重度疼痛" : v.pain >= 4 ? "中度疼痛" : v.pain > 0 ? "轻度" : "无痛", v.pain >= 4, "alert") +
        vitalTileHTML("意识/精神", '<span class="vital-text">' + esc(v.mental) + "</span>", mentalOk ? "清楚" : "需关注", !mentalOk, "stethoscope") +
      "</div>"
    );
  }

  function labsStripHTML(p) {
    if (p.disease !== "dka") return "";
    const hasGlucose = p.flags.glucose_ketone && p.flags.glucose_ketone.status === "done";
    const hasK = p.flags.electrolytes && p.flags.electrolytes.status === "done";
    const hasGas = p.flags.blood_gas && p.flags.blood_gas.status === "done";
    if (!hasGlucose && !hasK && !hasGas) return "";
    const labs = ER.getLabs(p, sim.time);
    const chips = [];
    if (hasGlucose) {
      chips.push('<span class="lab-chip ' + (labs.glucose > 11.1 ? "is-abnormal" : "") + '">血糖 <b>' + labs.glucose + '</b><small>mmol/L</small></span>');
      chips.push('<span class="lab-chip ' + (labs.ketone > 1.0 ? "is-abnormal" : "") + '">血酮 <b>' + labs.ketone + '</b><small>mmol/L</small></span>');
    }
    if (hasK) chips.push('<span class="lab-chip ' + (labs.k < 3.5 || labs.k > 5.0 ? "is-abnormal" : "") + '">血钾 <b>' + labs.k + '</b><small>mmol/L</small></span>');
    if (hasGas) {
      chips.push('<span class="lab-chip ' + (labs.ph < 7.35 ? "is-abnormal" : "") + '">pH <b>' + labs.ph + "</b></span>");
      chips.push('<span class="lab-chip ' + (labs.hco3 < 22 ? "is-abnormal" : "") + '">HCO₃⁻ <b>' + labs.hco3 + '</b><small>mmol/L</small></span>');
      chips.push('<span class="lab-chip ' + (labs.lactate > 2.0 ? "is-abnormal" : "") + '">乳酸 <b>' + labs.lactate + '</b><small>mmol/L</small></span>');
    }
    return '<div class="labs-strip" aria-label="DKA 动态检验"><span class="diagnosis-label">动态检验</span>' + chips.join("") + "</div>";
  }

  function diagnosisLineHTML(p) {
    const visible = ER.getDiagnosisVisible(sim, p);
    const disease = ER.getDisease(p);
    if (visible) {
      return '<div class="diagnosis-line"><span class="diagnosis-label">临床印象</span><span class="diagnosis-chip">' + icon("check") + " " + esc(disease.name) + "</span></div>";
    }
    return '<div class="diagnosis-line"><span class="diagnosis-label">临床印象</span><span class="diagnosis-pending">待明确 · 完成关键检查后显示</span></div>';
  }

  function outcomeDescription(p) {
    if (p.status === "critical") {
      return "患者因病情持续进展，虽经抢救仍未能稳定。请回看预警与处置时效，并在复盘中复习该病例。";
    }
    if (p.outcome === "transferred") return "已启动导管室并转运至心内科，完成再灌注交接。";
    if (p.outcome === "admitted") return p.outcomeLabel + "，后续治疗由接收科室继续。床位仍占用，交班时请做好交接。";
    if (p.outcome === "discharged") return "已达到离院标准，完成患者教育及复诊安排。";
    return p.outcomeLabel || "已完成本次处置。";
  }

  function hasNextPatient() {
    return queuePatients().some(function (p) { return p.id !== ui.selectedId; });
  }

  function outcomeCardHTML(p, withActions) {
    const critical = p.status === "critical";
    let title = "已完成本次处置 · " + (p.outcomeLabel || "");
    if (critical) title = "抢救无效 · " + p.name;
    const actions = withActions
      ? '<div class="outcome-actions">' +
          (hasNextPatient() ? '<button type="button" class="btn btn-primary btn-small" data-act="next-patient">下一位患者 ' + icon("arrow") + "</button>" : "") +
          '<button type="button" class="btn btn-ghost btn-small" data-act="select-tab" data-tab="record">查看病程记录</button>' +
        "</div>"
      : "";
    return (
      '<div class="outcome-card ' + (critical ? "is-critical" : "") + '">' +
        '<div class="outcome-icon">' + icon(critical ? "alert" : "check") + "</div>" +
        '<div><p class="outcome-title">' + esc(title) + '</p><p class="outcome-text">' + esc(outcomeDescription(p)) + "</p></div>" +
        actions +
      "</div>"
    );
  }

  function receiveCardHTML(p) {
    const tri = D.TRIAGE[p.triage];
    const dept = ER.getDepartment(sim);
    const free = ER.findFreeBed(sim, "clinic");
    return (
      '<div class="receive-card">' +
        '<div class="receive-icon">' + icon("stethoscope") + "</div>" +
        "<h3>先接诊，再处置</h3>" +
        "<p>" + esc(p.name) + " 目前在候诊区。接诊后会占用一间" + esc(dept.zones.clinic.name) + "，并解锁病史、查体、检查与处置。" + (free ? "" : " 当前诊室已满，需要先完成一位在治患者的去向。") + "</p>" +
        '<button type="button" class="btn btn-primary btn-large" data-act="receive" data-id="' + p.id + '" data-focus-key="receive-' + p.id + '">' + icon("stethoscope") + " 接诊患者</button>" +
        '<p class="muted-note">分诊：' + tri.label + " · " + tri.desc + "</p>" +
      "</div>"
    );
  }

  function patientHeroHTML(p) {
    const tri = D.TRIAGE[p.triage];
    const sev = Math.round(p.severity);
    const band = severityBand(sev);
    const trend = severityTrend(p);
    const final = p.status !== "waiting" && p.status !== "active";
    let meta = '<span>' + icon("clock") + "到达 " + ER.formatTime(p.arrival) + "</span>";
    meta += '<span>' + icon(p.location === "home" ? "home" : "bed") + esc(locLabel(p)) + "</span>";
    if (p.status === "waiting") meta += "<span>已候诊 " + Math.max(0, sim.time - p.arrival) + " 分钟</span>";
    else if (final) {
      if (p.resolvedAt !== null) meta += "<span>完成于 " + ER.formatTime(p.resolvedAt) + "</span>";
    } else {
      if (p.seenAt !== null) meta += "<span>接诊于 " + ER.formatTime(p.seenAt) + " · 已诊 " + Math.max(0, sim.time - p.seenAt) + " 分钟</span>";
    }
    const critical = isCriticalPatient(p);
    return (
      '<div class="patient-hero triage-' + p.triage + '">' +
        '<div class="patient-identity">' +
          '<div class="patient-topline"><span class="triage-badge ' + (critical ? "is-critical" : "") + '">' + icon("alert") + tri.label + '</span><span class="patient-location-tag">' + esc(p.status === "waiting" ? "候诊区" : locLabel(p)) + "</span></div>" +
          '<h1 class="patient-name">' + esc(p.name) + "<span>" + esc(p.sex) + " · " + p.age + " 岁</span></h1>" +
          '<p class="patient-complaint">' + esc(p.complaint) + "</p>" +
          '<div class="patient-meta">' + meta + "</div>" +
        "</div>" +
        '<div class="severity-box">' +
          '<div class="severity-top"><div class="severity-number">' + sev + "<span>/ 100</span></div><span class=\"severity-trend " + trend.tone + '">' + trend.label + "</span></div>" +
          '<div class="severity-label">病情指数 · ' + (final ? "完成时" : "动态评估") + "</div>" +
          '<div class="severity-bar ' + (band === "high" ? "is-high" : band === "mid" ? "is-mid" : "") + '"><div style="width:' + clamp(sev, 0, 100) + '%"></div></div>' +
          '<div class="severity-hint">' + (final ? "已定格 · 数值越高表示病情越重" : "0–100，越高越危重 · 每 10 分钟更新") + "</div>" +
        "</div>" +
      "</div>"
    );
  }

  function tabsHTML(p) {
    const pendingCount = Object.keys(p.flags).filter(function (id) { return p.flags[id].status === "pending"; }).length;
    const reportCount = ER.getKnownResults(sim, p).length;
    const tabs = [
      { id: "overview", label: "病情与查体", count: "" },
      { id: "orders", label: "检查与处置", count: pendingCount > 0 ? '<span class="tab-count">待 ' + pendingCount + "</span>" : "" },
      { id: "reports", label: "检查报告", count: '<span class="tab-count">' + reportCount + "</span>" },
      { id: "record", label: "病程记录", count: '<span class="tab-count">' + p.timeline.length + "</span>" }
    ];
    return (
      '<div class="tabs" role="tablist" aria-label="患者信息">' +
        tabs.map(function (t) {
          return '<button type="button" class="tab-btn ' + (ui.tab === t.id ? "is-active" : "") + '" role="tab" aria-selected="' + (ui.tab === t.id) + '" data-act="select-tab" data-tab="' + t.id + '" data-focus-key="tab-' + t.id + '">' + t.label + t.count + "</button>";
        }).join("") +
      "</div>"
    );
  }

  function reportKindLabel(item) {
    if (item.kind === "consult") return "会诊意见";
    if (item.result.visual) return "图像 / 功能报告";
    return "检验 / 文字报告";
  }

  function reportRowsHTML(result) {
    if (!result.rows || !result.rows.length) return "";
    return '<div class="report-rows">' + result.rows.map(function (row) {
      return (
        '<div class="report-row">' +
          '<span class="report-row-label">' + esc(row.label) + "</span>" +
          '<span class="report-row-value ' + (row.flag ? "is-abnormal" : "") + '"><b>' + esc(row.value) + "</b> " + esc(row.unit || "") + (row.flag ? ' <em>' + esc(row.flag) + "</em>" : "") + "</span>" +
          '<span class="report-row-ref">参考 ' + esc(row.ref || "—") + "</span>" +
        "</div>"
      );
    }).join("") + "</div>";
  }

  function reportThumbHTML(item) {
    if (!item.result.visual || !window.ERVisuals) return "";
    const svg = window.ERVisuals.render(item.result.visual, item.result.visualData, item.result.visualTitle);
    return svg ? '<div class="report-thumb">' + svg + "</div>" : "";
  }

  function reportSummaryBoxHTML(p) {
    const known = ER.getKnownResults(sim, p);
    if (!known.length) {
      return '<div class="report-box report-box-empty"><div class="report-box-head"><div><h3>检查报告</h3><span>已回报 0 项</span></div></div><p class="muted-note">尚无回报报告。检验和图像报告会出现在这里，也会单独收纳到「检查报告」标签页。</p></div>';
    }
    const latest = known.slice().sort(function (a, b) { return b.time - a.time; }).slice(0, 2);
    return (
      '<div class="report-box">' +
        '<div class="report-box-head"><div><h3>检查报告</h3><span>已回报 ' + known.length + ' 项 · 图像 ' + known.filter(function (k) { return !!k.result.visual; }).length + ' 项</span></div><button type="button" class="btn btn-ghost btn-small" data-act="select-tab" data-tab="reports" data-focus-key="open-reports">打开报告区 ' + icon("arrow") + "</button></div>" +
        '<div class="report-summary-list">' + latest.map(function (item) {
          return (
            '<button type="button" class="report-summary-item ' + (item.result.critical ? "is-critical" : "") + '" data-act="open-report" data-patient-id="' + p.id + '" data-action-id="' + item.actionId + '" data-focus-key="summary-report-' + item.actionId + '">' +
              (item.result.visual ? reportThumbHTML(item) : '<span class="report-mini-icon">' + icon(item.kind === "consult" ? "users" : "flask") + "</span>") +
              '<span class="report-summary-text"><span class="report-summary-meta">' + reportKindLabel(item) + " · " + ER.formatTime(item.time) + '</span><strong>' + esc(item.title) + "</strong><span>" + esc(item.result.summary) + "</span></span>" +
              (item.result.visual ? '<span class="report-open-hint">查看图像 ' + icon("arrow") + "</span>" : '<span class="report-open-hint">查看 ' + icon("arrow") + "</span>") +
            "</button>"
          );
        }).join("") + "</div>" +
      "</div>"
    );
  }

  function reportCardHTML(item) {
    const visual = !!item.result.visual;
    const meta = '<div class="report-card-top"><span class="report-kind">' + reportKindLabel(item) + '</span><span class="report-time">' + ER.formatTime(item.time) + "</span>" + (item.result.critical ? '<span class="result-badge">危急 / 关键</span>' : "") + "</div>";
    if (visual) {
      return (
        '<article class="report-card report-visual-card ' + (item.result.critical ? "is-critical" : "") + '">' +
          '<button type="button" class="report-thumb-btn" data-act="open-report" data-patient-id="' + item.patientId + '" data-action-id="' + item.actionId + '" aria-label="查看' + esc(item.title) + '图像报告">' +
            reportThumbHTML(item) + '<span class="report-thumb-tag">' + icon("scan") + " 查看图像报告</span>" +
          "</button>" +
          '<div class="report-card-body">' + meta + "<h4>" + esc(item.title) + '</h4><p class="report-summary">' + esc(item.result.summary) + "</p>" +
            (item.result.detail ? '<p class="report-detail">' + esc(item.result.detail) + "</p>" : "") +
            '<button type="button" class="btn btn-secondary btn-small" data-act="open-report" data-patient-id="' + item.patientId + '" data-action-id="' + item.actionId + '">' + icon("scan") + " 打开图像报告</button>" +
          "</div>" +
        "</article>"
      );
    }
    return (
      '<article class="report-card report-text-card ' + (item.result.critical ? "is-critical" : "") + '">' +
        meta + "<h4>" + esc(item.title) + '</h4><p class="report-summary">' + esc(item.result.summary) + "</p>" +
        reportRowsHTML(item.result) +
        (item.result.detail ? '<p class="report-detail">' + esc(item.result.detail) + "</p>" : "") +
      "</article>"
    );
  }

  function reportsBodyHTML(p) {
    if (p.status === "waiting") return receiveCardHTML(p);
    const known = ER.getKnownResults(sim, p).map(function (item) { item.patientId = p.id; return item; });
    if (!known.length) {
      return '<div class="report-empty"><div class="receive-icon">' + icon("flask") + '</div><h3>还没有回报的检查</h3><p>结果会在回报后自动出现在这里。检验报告以结构化数值展示；心电图、胸片、CTPA、超声和峰流速等会带可视化图像。</p><p class="muted-note">等待结果时，可以到「病程记录」查看正在等待回报的项目。</p></div>';
    }
    const visuals = known.filter(function (k) { return !!k.result.visual; });
    const texts = known.filter(function (k) { return !k.result.visual; });
    return (
      (visuals.length ? '<section class="report-section"><div class="section-heading"><h3>图像 / 功能报告</h3><span>' + visuals.length + ' 项 · 点击可放大</span></div><div class="report-visual-grid">' + visuals.map(reportCardHTML).join("") + "</div></section>" : "") +
      (texts.length ? '<section class="report-section"><div class="section-heading"><h3>检验与文字报告</h3><span>' + texts.length + ' 项</span></div><div class="report-text-list">' + texts.map(reportCardHTML).join("") + "</div></section>" : "") +
      '<p class="muted-note">报告区独立于「病情与查体」；所有图像均为教学示意图，不是真实影像。</p>'
    );
  }

  function overviewBodyHTML(p) {
    if (p.status === "waiting") return receiveCardHTML(p);
    const disease = ER.getDisease(p);
    const final = p.status !== "active";
    return (
      (final ? outcomeCardHTML(p, true) : "") +
      diagnosisLineHTML(p) +
      '<div class="clue-grid">' +
        '<div class="clue-card"><p class="clue-label">' + icon("stethoscope") + '主诉与现病史</p><p class="clue-text">' + esc(p.history || disease.history) + "</p></div>" +
        '<div class="clue-card"><p class="clue-label">' + icon("shield") + '过敏史</p><p class="clue-text">' + esc(p.allergy || disease.allergy) + '</p><p class="clue-label" style="margin-top:10px">' + icon("heart") + '查体</p><p class="clue-text">' + esc(p.exam || disease.exam) + "</p></div>" +
      "</div>" +
      reportSummaryBoxHTML(p)
    );
  }

  function actionCardHTML(p, item) {
    const a = item.action;
    const title = ER.getActionTitle(sim, a.id);
    const st = item.status;
    const open = !!ui.mechOpen[a.id];
    const cardClass = "action-card group-" + a.group + " " + (st.state === "pending" ? "is-pending" : st.state === "done" ? "is-done" : st.state === "blocked" ? "is-blocked" : "");
    const preMsg = st.state === "blocked" && st.pre && st.pre.message ? '<p class="action-pre">' + esc(st.pre.message) + "</p>" : "";
    let exec = "";
    if (st.state === "pending") {
      exec = '<span class="exec-state is-pending">' + icon("clock") + " " + esc(st.label) + "</span>";
    } else if (st.state === "done") {
      exec = '<span class="exec-state is-done">' + icon("check") + " " + esc(st.label) + "</span>";
    } else {
      const blocked = st.state === "blocked";
      exec = '<button type="button" class="btn-exec ' + (blocked ? "is-blocked" : "") + '" data-act="perform" data-patient-id="' + p.id + '" data-action-id="' + a.id + '" data-focus-key="exec-' + p.id + "-" + a.id + '">' + esc(st.label) + (blocked ? "" : " " + icon("arrow")) + "</button>";
    }
    return (
      '<article class="' + cardClass + '" data-action-id="' + a.id + '">' +
        '<div class="action-main">' +
          '<div class="action-icon">' + icon(a.icon) + "</div>" +
          '<div class="action-text"><h4>' + esc(title) + '</h4><p class="action-sub">' + esc(a.sub) + "</p>" + preMsg + "</div>" +
        "</div>" +
        '<div class="action-foot">' +
          '<button type="button" class="mech-toggle" data-act="toggle-mech" data-action-id="' + a.id + '" data-focus-key="mech-' + p.id + "-" + a.id + '" aria-expanded="' + open + '"><span>机制</span>' + icon("chevron") + "</button>" +
          exec +
        "</div>" +
        (open ? '<div class="action-mech"><strong>作用机制</strong><p>' + esc(a.mechanism) + "</p></div>" : "") +
      "</article>"
    );
  }

  function ordersBodyHTML(p) {
    if (p.status === "waiting") return receiveCardHTML(p);
    if (p.status !== "active") {
      return (
        outcomeCardHTML(p, true) +
        '<div class="clue-card wide"><p class="clue-label">' + icon("spark") + '带教要点</p><p class="clue-text">' + esc(ER.getDisease(p).takeaway) + "</p></div>"
      );
    }
    const hintText = ui.hint ? ER.getNextHint(sim, p.id) : "";
    const actions = ER.getActionsForPatient(sim, p);
    const groupsHtml = Object.keys(D.ACTION_GROUPS).map(function (groupId) {
      const items = actions.filter(function (item) { return item.action.group === groupId; });
      if (items.length === 0) return "";
      const group = D.ACTION_GROUPS[groupId];
      return (
        '<section class="action-group" data-group="' + groupId + '">' +
          '<div class="group-head"><div><h3>' + group.label + "</h3><p>" + group.hint + '</p></div><span class="group-count">' + items.length + "</span></div>" +
          '<div class="action-grid">' + items.map(function (item) { return actionCardHTML(p, item); }).join("") + "</div>" +
        "</section>"
      );
    }).join("");
    return (
      (hintText ? '<div class="inline-hint">' + icon("info") + "<span><strong>带教提示：</strong>" + esc(hintText) + "</span></div>" : "") +
      groupsHtml +
      '<p class="muted-note">点击「执行」即完成本次处置；展开「机制」可看作用原理。检查与会诊需要等待回报，病情不会停下来等你。</p>'
    );
  }

  function recordBodyHTML(p) {
    const pendingIds = Object.keys(p.flags).filter(function (id) { return p.flags[id].status === "pending"; });
    const pendingHtml = pendingIds.length
      ? '<div class="pending-box"><h4>等待回报</h4>' + pendingIds.map(function (id) {
          const f = p.flags[id];
          return '<span class="pending-chip">' + icon("clock") + esc(ER.getActionTitle(sim, id)) + " · 预计 " + ER.formatTime(f.dueAt) + "</span>";
        }).join("") + "</div>"
      : "";
    const timeline = p.timeline.slice().reverse();
    const timelineHtml = timeline.length
      ? '<div class="record-list">' + timeline.map(function (item) {
          const timeText = item.time >= 1440 ? "次 " + ER.formatClock(item.time) : ER.formatClock(item.time);
          return (
            '<div class="record-item type-' + esc(item.type) + '">' +
              '<span class="record-time">' + timeText + "</span>" +
              '<span class="record-dot"></span>' +
              '<p class="record-text">' + esc(item.text) + "</p>" +
            "</div>"
          );
        }).join("") + "</div>"
      : '<p class="muted-note">暂无病程记录。</p>';
    return pendingHtml + timelineHtml;
  }

  function sheetBodyHTML(p) {
    if (ui.tab === "orders") return ordersBodyHTML(p);
    if (ui.tab === "reports") return reportsBodyHTML(p);
    if (ui.tab === "record") return recordBodyHTML(p);
    return overviewBodyHTML(p);
  }

  function patientSheetHTML(p) {
    return (
      '<section class="patient-sheet" aria-label="患者 ' + esc(p.name) + ' 的诊疗面板">' +
        patientHeroHTML(p) +
        vitalsTilesHTML(p) +
        labsStripHTML(p) +
        tabsHTML(p) +
        '<div class="sheet-body">' + sheetBodyHTML(p) + "</div>" +
      "</section>"
    );
  }

  function emptyWorkspaceHTML() {
    const stats = ER.getStats(sim);
    const next = stats.nextArrival;
    const nextText = next
      ? "下一批患者预计在 " + ER.formatDuration(stats.nextArrivalIn) + "后到达（" + ER.formatTime(next.arrival) + "）。可以推进时间，或先熟悉床位与流程。"
      : "所有教学患者都已到达。可以继续推进时间，或随时打开复盘。";
    return (
      '<section class="empty-workspace">' +
        '<div class="empty-icon">' + icon("stethoscope") + "</div>" +
        "<h2>值班台现在很安静</h2>" +
        "<p>" + nextText + "</p>" +
        '<div class="overview-actions">' +
          '<button type="button" class="btn btn-primary" data-act="advance-10">' + icon("clock") + " 推进 10 分钟</button>" +
          '<button type="button" class="btn btn-secondary" data-act="toggle-auto">' + icon(ui.auto ? "pause" : "play") + (ui.auto ? " 暂停自动推进" : " 开始自动推进") + "</button>" +
          '<button type="button" class="btn btn-text" data-act="open-help">' + icon("help") + " 查看规则</button>" +
        "</div>" +
        '<div class="overview-grid">' +
          '<div class="overview-card"><h3>本班目标</h3><p>' + ER.getShift(sim, sim.time).motto + " 优先处理高危患者，及时决定去向，并在交班前完成交接。</p></div>" +
          '<div class="overview-card"><h3>操作顺序</h3><ol><li>在左侧队列选择患者并接诊。</li><li>在「检查与处置」中一次点击执行。</li><li>看右侧带教反馈，再推进时间等结果。</li><li>达到标准后决定留观、住院、重症监护、转诊或出院。</li></ol></div>' +
        "</div>" +
      "</section>"
    );
  }

  function workspaceHTML() {
    const p = ui.selectedId ? ER.getPatient(sim, ui.selectedId) : null;
    return p ? patientSheetHTML(p) : emptyWorkspaceHTML();
  }

  // ---------------------------------------------------------------------------
  // teaching panel
  // ---------------------------------------------------------------------------

  function currentFeedback() {
    if (!sim || !sim.feedback.length) return null;
    if (ui.feedbackId) {
      const found = sim.feedback.find(function (f) { return f.id === ui.feedbackId; });
      if (found) return found;
    }
    return sim.feedback[sim.feedback.length - 1];
  }

  function feedbackCardHTML(fb) {
    const tone = toneOfRole(fb.role);
    const roleLabel = D.ROLE_LABELS[fb.role] || (fb.role === "event" ? "值班事件" : "反馈");
    const delta = fb.delta || 0;
    const timing = fb.timing || [];
    return (
      '<div class="feedback-card tone-' + tone + " " + (fb.critical ? "is-critical" : "") + '">' +
        '<div class="feedback-meta">' +
          '<span class="role-pill tone-' + tone + '">' + esc(roleLabel) + "</span>" +
          (fb.patientName ? "<span>" + esc(fb.patientName) + "</span>" : "") +
          "<span>" + ER.formatTime(fb.time) + "</span>" +
          (delta !== 0 ? '<span class="delta-pill ' + (delta > 0 ? "is-plus" : "is-minus") + '">' + (delta > 0 ? "+" : "") + delta + "</span>" : "") +
        "</div>" +
        '<h3 class="feedback-title">' + esc(fb.title) + "</h3>" +
        '<p class="feedback-message">' + esc(fb.message) + "</p>" +
        (timing.length ? '<div class="timing-list">' + timing.map(function (t) {
          return '<span class="timing-chip">' + icon("clock") + esc(t.label) + " +" + t.points + "</span>";
        }).join("") + "</div>" : "") +
        (fb.mechanism ? '<div class="mechanism-box"><strong>作用机制</strong><p>' + esc(fb.mechanism) + "</p></div>" : "") +
      "</div>"
    );
  }

  function welcomeTeachHTML() {
    return (
      '<div class="welcome-teach">' +
        "<h3>别急着开检查，<br>先看人。</h3>" +
        "<p>这里是你的带教台。每执行一次处置，都会得到即时反馈：推荐、合理、可选，还是不推荐，以及背后的机制。</p>" +
        '<ul class="welcome-steps">' +
          "<li><b>1</b><span>从左侧队列选患者，先接诊。</span></li>" +
          "<li><b>2</b><span>在「检查与处置」里一次点击完成。</span></li>" +
          "<li><b>3</b><span>推进时间，等结果、看病情变化。</span></li>" +
          "<li><b>4</b><span>做出合适的去向决定，再进入下一位。</span></li>" +
        "</ul>" +
      "</div>"
    );
  }

  function teachingPanelHTML() {
    const fb = currentFeedback();
    const selected = ui.selectedId ? ER.getPatient(sim, ui.selectedId) : null;
    const history = sim.feedback.slice(-18).reverse();
    const hintText = selected ? ER.getNextHint(sim, selected.id) : "先从左侧候诊队列选择一位患者；接诊后，带教提示会根据病情给出下一步建议。";
    const hintAction = selected && selected.status === "waiting"
      ? '<div class="hint-action"><button type="button" class="btn btn-primary btn-small" data-act="receive" data-id="' + selected.id + '">' + icon("stethoscope") + " 接诊患者</button></div>"
      : "";
    return (
      '<aside class="teaching-panel ' + (ui.teachOpen ? "is-open" : "") + '" id="teachingPanel" aria-label="带教台">' +
        '<section class="teach-block">' +
          '<div class="teach-head">' +
            '<div class="teach-head-left"><h2>带教台</h2><span class="teach-mode">教学模式</span></div>' +
            '<button type="button" class="icon-btn teach-close" data-act="close-teach" aria-label="关闭带教台">' + icon("close") + "</button>" +
          "</div>" +
          '<p class="teach-sub">一次点击完成处置，即时看到结果、机制与下一步提示。教学提示可以关掉，自己先判断。</p>' +
          '<div class="teach-toggle-row">' +
            '<button type="button" class="hint-switch" data-act="toggle-hint" aria-pressed="' + ui.hint + '" data-focus-key="toggle-hint"><span class="switch-track"></span><span>下一步提示</span></button>' +
            '<span class="side-note">' + (ui.hint ? "已开启" : "已关闭 · 自主判断") + "</span>" +
          "</div>" +
        "</section>" +
        '<section class="teach-block" aria-live="polite">' +
          (fb ? feedbackCardHTML(fb) : welcomeTeachHTML()) +
        "</section>" +
        (ui.hint
          ? '<section class="hint-card"><div class="hint-head">' + icon("info") + "<span>下一步提示</span></div><p class=\"hint-text\">" + esc(hintText) + "</p>" + hintAction + "</section>"
          : "") +
        '<section class="teach-block">' +
          '<div class="side-heading"><h2>带教记录</h2><span class="side-note">' + sim.feedback.length + ' 条</span></div>' +
          (history.length
            ? '<div class="feed-history" id="feedHistory">' + history.map(function (item) {
                const active = fb && item.id === fb.id;
                const delta = item.delta || 0;
                return (
                  '<button type="button" class="feed-item ' + (active ? "is-active" : "") + '" data-act="view-feedback" data-id="' + item.id + '" data-focus-key="feedback-' + item.id + '">' +
                    '<span class="feed-dot tone-' + toneOfRole(item.role) + '"></span>' +
                    '<span class="feed-item-title">' + esc(item.title) + "</span>" +
                    '<span class="feed-item-time">' + ER.formatClock(item.time) + "</span>" +
                    '<span class="feed-item-delta ' + (delta > 0 ? "is-plus" : delta < 0 ? "is-minus" : "") + '">' + (delta > 0 ? "+" + delta : delta < 0 ? String(delta) : "·") + "</span>" +
                  "</button>"
                );
              }).join("") + "</div>"
            : '<p class="feed-empty">尚无带教记录。接诊患者后，处置反馈会出现在这里。</p>') +
        "</section>" +
        '<p class="teach-footnote">教学简化模型，仅用于演练，不构成临床诊疗建议。真实临床请遵循所在机构规范与最新指南。</p>' +
      "</aside>"
    );
  }

  // ---------------------------------------------------------------------------
  // modals
  // ---------------------------------------------------------------------------

  function helpModalHTML() {
    const inGame = ui.screen === "game";
    const totals = dataTotals();
    return (
      '<div class="modal-backdrop" data-act="backdrop-close">' +
        '<div class="modal modal-help" role="dialog" aria-modal="true" aria-labelledby="modalTitle">' +
          '<button type="button" class="modal-close" data-act="close-modal" aria-label="关闭教学说明">' + icon("close") + "</button>" +
          '<div class="modal-kicker">教学说明 / FIELD NOTES</div>' +
          '<h2 id="modalTitle">把规则先讲清楚，<br>再上值班。</h2>' +
          '<p class="modal-lead">这是一个可以重来的教学演练，不是知识测验。你可以点错、可以回头看机制；重要的是理解为什么这样处置、为什么是这个顺序。</p>' +
          '<div class="help-steps">' +
            '<div class="help-step"><b>01 / 选科室</b><h3>七个科室，同一套规则</h3><p>急诊、呼吸、心内、消化、普外、感染和 PCCM 各自配置床位、病例池和带教路径；从封面选择科室开始。</p></div>' +
            '<div class="help-step"><b>02 / 接诊与处置</b><h3>先看人，再看病</h3><p>从左侧队列或床位弹窗接诊。检查、药物、会诊和去向决定都在「检查与处置」中，一次点击执行。</p></div>' +
            '<div class="help-step"><b>03 / 时间与刷新</b><h3>病情不会等你</h3><p>每格 10 分钟；每轮随机抽取病例。顶部「刷新」或复盘里的“随机再来一轮”会重新抽取患者。</p></div>' +
          "</div>" +
          '<div class="help-block"><h3>这个模型有什么</h3><ul class="help-list">' +
            "<li><strong>" + totals.departments + " 个科室：</strong>急诊（EICU）、呼吸（RICU）、心内（CCU）、消化（消化ICU）、普外（SICU）、感染（感染ICU）和呼吸与危重症医学科（RICU 4 床）；共 " + totals.diseases + " 个病种、" + totals.actions + " 个处置项。全部为虚构教学病例。</li>" +
            "<li><strong>每轮随机：</strong>" + totals.pool + " 例病例池，每轮抽取 " + totals.perRun + " 位（急诊 8、PCCM 9、其余 6）；病种组合、患者和到达时间都会变化。</li>" +
            "<li><strong>高难 PCCM：</strong>9 位患者、4 张 RICU 床位、机械通气、俯卧位、支气管镜、支气管动脉栓塞、系统溶栓和 ECMO 会诊；适合完成基础科室后挑战。</li>" +
            "<li><strong>床位可操作：</strong>点击床位看板打开预览：查看患者、同区域换床、按医嘱转区/收治、留观后办理出院；诊室空床可直接接诊候诊患者。</li>" +
            "<li><strong>报告单列：</strong>「检查报告」标签页分为图像/功能报告与检验/文字报告；心电图、胸片、CTPA、超声和峰流速图可点开放大。</li>" +
            "<li><strong>3 个班次：</strong>早班 08:00–16:00、晚班 16:00–00:00、夜班 00:00–08:00；交班时自动生成小结。</li>" +
            "<li><strong>会变的病情：</strong>每位患者都有 0–100 的病情指数、动态生命体征、检查结果与转归；不处置可能恶化，处置后逐渐好转。</li>" +
            "<li><strong>会等待的结果：</strong>检查与会诊需要时间回报；部分关键治疗有前置条件，例如启动胰岛素前需确认血钾。</li>" +
            "<li><strong>评分：</strong>推荐、合理、可选处置分别加分，不推荐处置扣分，及时处置有时效加分。只做核心处置也能完成演练，但理想路径得分更高。</li>" +
          "</ul></div>" +
          '<div class="help-block"><h3>模型边界</h3><ul class="help-list">' +
            "<li>这是高度简化的教学模型：药量、检查时序、生命体征变化和评分均为教学设定，不是临床指南或真实决策系统。</li>" +
            "<li>不处理任何真实患者数据，不需要登录，所有进度只保存在当前浏览器本地。</li>" +
            "<li>真实临床请遵循所在机构规范、最新指南和上级医师意见。</li>" +
          "</ul></div>" +
          '<div class="help-block"><h3>下一站路线</h3><ul class="help-list">' +
            "<li>继续扩展科室：全科门诊、儿科、神经内科、妇产科；继续沿用同一套配置化内核。</li>" +
            "<li>后续阶段：多科室会诊与转科、难度分级、教师端学情看板。</li>" +
          "</ul></div>" +
          '<div class="modal-actions">' +
            (inGame
              ? '<button type="button" class="btn btn-ghost" data-act="return-landing">返回封面</button><button type="button" class="btn btn-secondary" data-act="confirm-refresh">刷新病例</button><button type="button" class="btn btn-primary" data-act="close-modal" data-autofocus>继续演练 ' + icon("arrow") + "</button>"
              : '<button type="button" class="btn btn-primary" data-act="close-modal" data-autofocus>知道了，去选科室 ' + icon("arrow") + "</button>") +
          "</div>" +
        "</div>" +
      "</div>"
    );
  }

  function handoverSummary(shiftId) {
    const dept = ER.getDepartment(sim);
    const shift = dept.shifts[shiftId];
    const events = sim.events.filter(function (e) { return e.time >= shift.start && e.time <= shift.end; });
    const newPatients = sim.patients.filter(function (p) { return p.arrival >= shift.start && p.arrival <= shift.end; });
    const resolved = sim.patients.filter(function (p) { return p.resolvedAt !== null && p.resolvedAt >= shift.start && p.resolvedAt <= shift.end; });
    const pending = sim.patients.filter(function (p) { return p.status === "waiting" || p.status === "active"; });
    const alerts = events.filter(function (e) { return e.type === "alert" || e.type === "critical"; });
    return {
      shift: shift,
      nextShift: dept.shifts[shiftId + 1] || shift,
      newPatients: newPatients,
      resolved: resolved,
      pending: pending,
      alerts: alerts,
      shiftScore: sim.shiftScores[shiftId] || 0
    };
  }

  function handoverModalHTML(m) {
    const s = handoverSummary(m.shiftId);
    const pendingHtml = s.pending.length
      ? '<ul class="handover-list">' + s.pending.map(function (p) {
          const status = p.status === "waiting" ? "候诊中" : (locLabel(p) || "在治");
          return '<li><span class="triage-mini triage-' + p.triage + '">' + D.TRIAGE[p.triage].short + '级</span><span><strong>' + esc(p.name) + "</strong> · " + esc(p.complaint) + "（" + esc(status) + "）</span></li>";
        }).join("") + "</ul>"
      : '<p class="handover-empty">没有遗留的在治或候诊患者，可以干净地交班。</p>';
    const alertsHtml = s.alerts.length
      ? '<ul class="handover-list">' + s.alerts.slice(-4).map(function (e) {
          return '<li><span>' + ER.formatClock(e.time) + " · " + esc(e.text) + "</span></li>";
        }).join("") + "</ul>"
      : '<p class="handover-empty">本班没有触发危急或恶化提醒。</p>';
    return (
      '<div class="modal-backdrop" data-act="backdrop-close">' +
        '<div class="modal" role="dialog" aria-modal="true" aria-labelledby="modalTitle">' +
          '<button type="button" class="modal-close" data-act="close-modal" aria-label="关闭交班小结">' + icon("close") + "</button>" +
          '<div class="modal-kicker">' + ER.formatClock(s.shift.end) + " · 交班时间</div>" +
          '<h2 id="modalTitle">' + s.shift.name + "结束，" + s.nextShift.name + "接棒。</h2>" +
          '<p class="modal-lead">你已完成' + s.shift.name + '值班。下面是交给下一班的全部信息；接班前先看一眼，再继续推进时间。</p>' +
          '<div class="handover-stats">' +
            '<div class="stat-box"><span>本班新收</span><strong>' + s.newPatients.length + '</strong> <small>位</small></div>' +
            '<div class="stat-box"><span>完成处置</span><strong>' + s.resolved.length + '</strong> <small>位</small></div>' +
            '<div class="stat-box"><span>仍在候诊 / 在治</span><strong>' + s.pending.length + '</strong> <small>位</small></div>' +
            '<div class="stat-box"><span>危急提醒</span><strong>' + s.alerts.length + '</strong> <small>次</small></div>' +
          "</div>" +
          '<p class="modal-lead" style="margin-bottom:0"><strong>本班积分变化：' + (s.shiftScore > 0 ? "+" : "") + s.shiftScore + " 分</strong> · 当前累计 " + sim.score + " 分</p>" +
          '<div class="handover-block"><h3>交给下一班</h3>' + pendingHtml + "</div>" +
          '<div class="handover-block"><h3>本班提醒</h3>' + alertsHtml + "</div>" +
          '<div class="modal-actions">' +
            '<button type="button" class="btn btn-ghost" data-act="show-debrief">先看复盘</button>' +
            '<button type="button" class="btn btn-primary" data-act="close-modal" data-autofocus>接班，继续' + s.nextShift.name + " " + icon("arrow") + "</button>" +
          "</div>" +
        "</div>" +
      "</div>"
    );
  }

  function debriefModalHTML() {
    const d = ER.getDebrief(sim);
    const dept = ER.getDepartment(sim);
    const metrics = [
      { label: "决策得分", value: (d.decisionScore > 0 ? "+" : "") + d.decisionScore },
      { label: "时效加分", value: (d.timingScore > 0 ? "+" : "") + d.timingScore },
      { label: "完成病例", value: d.completedCount + " / " + d.totalCases },
      { label: "不推荐处置", value: String(d.counts.avoid) }
    ];
    const casesHtml = d.patients.length
      ? d.patients.map(function (row) {
          const chips = [];
          row.coreDone.forEach(function (c) { chips.push('<span class="case-chip">✓ ' + esc(c.title) + "</span>"); });
          row.missedCore.forEach(function (c) { chips.push('<span class="case-chip is-miss">遗漏：' + esc(c.title) + "</span>"); });
          row.avoidDone.forEach(function (c) { chips.push('<span class="case-chip is-avoid">不推荐：' + esc(c.title) + "</span>"); });
          const bad = row.status === "critical" || row.status === "waiting" || row.status === "active";
          return (
            '<article class="debrief-case">' +
              '<div class="debrief-case-top"><span class="triage-mini triage-' + row.triage + '">' + D.TRIAGE[row.triage].short + '级</span><span class="debrief-case-name">' + esc(row.name) + '</span><span class="debrief-case-demog">' + esc(row.sex) + " · " + row.age + ' 岁 · 到达 ' + ER.formatTime(row.arrival) + '</span><span class="debrief-case-points">' + (row.points > 0 ? "+" : "") + row.points + " 分</span></div>" +
              '<p class="debrief-case-diag">应诊断：' + esc(row.diagnosis) + "</p>" +
              '<p class="debrief-case-outcome ' + (bad ? "is-bad" : "") + '">' + esc(row.outcomeText) + "</p>" +
              (chips.length ? '<div class="case-chips">' + chips.join("") + "</div>" : "") +
              '<p class="case-takeaway"><strong>带教要点：</strong>' + esc(row.takeaway) + "</p>" +
            "</article>"
          );
        }).join("")
      : '<p class="handover-empty">尚无患者到达，暂时没有可复盘的病例。</p>';
    const earlyNote = d.endedEarly
      ? '<p class="muted-note">本次为提前结束：还有 ' + d.notArrivedCount + " 位患者尚未到达，" + d.unresolvedCount + " 位患者未完成本次处置。</p>"
      : "";
    return (
      '<div class="modal-backdrop" data-act="backdrop-close">' +
        '<div class="modal modal-debrief" role="dialog" aria-modal="true" aria-labelledby="modalTitle">' +
          '<button type="button" class="modal-close" data-act="close-modal" aria-label="关闭复盘">' + icon("close") + "</button>" +
          '<div class="debrief-scroll">' +
            '<div class="debrief-top">' +
              '<div class="grade-ring"><div class="grade-letter">' + d.grade + '</div><div class="grade-score"><b>' + d.score + "</b> 分</div></div>" +
              '<div class="debrief-title"><div class="modal-kicker">' + (!sim.ended ? "阶段复盘 · 提前查看" : dept.name + " · 24 小时复盘") + '</div><h2 id="modalTitle">这一班，<br>交得怎么样？</h2><span class="grade-title">' + esc(dept.name) + " · " + d.grade + " · " + esc(d.gradeTitle) + "</span><p>" + esc(d.gradeSummary) + "</p></div>" +
            "</div>" +
            '<div class="debrief-metrics">' + metrics.map(function (m) {
              return '<div class="stat-box"><span>' + m.label + "</span><strong>" + m.value + "</strong></div>";
            }).join("") + "</div>" +
            earlyNote +
            '<div class="advice-box"><h3>带教建议</h3><ul>' + d.advice.map(function (a) { return "<li>" + esc(a) + "</li>"; }).join("") + "</ul></div>" +
            '<div class="debrief-section-title"><h3>逐例回看</h3><span>已到达 ' + d.arrivedCount + " 位 · 完成 " + d.completedCount + " 位</span></div>" +
            casesHtml +
          "</div>" +
          '<div class="debrief-actions">' +
            (sim.ended
              ? '<button type="button" class="btn btn-secondary" data-act="return-landing">返回封面</button><button type="button" class="btn btn-primary" data-act="confirm-refresh" data-autofocus>随机刷新，再来一轮 ' + icon("arrow") + "</button>"
              : '<button type="button" class="btn btn-secondary" data-act="confirm-refresh">随机刷新</button><button type="button" class="btn btn-secondary" data-act="return-landing">返回封面</button><button type="button" class="btn btn-primary" data-act="close-modal" data-autofocus>继续演练 ' + icon("arrow") + "</button>") +
          "</div>" +
        "</div>" +
      "</div>"
    );
  }

  function confirmModalHTML(m) {
    return (
      '<div class="modal-backdrop" data-act="backdrop-close">' +
        '<div class="modal modal-confirm" role="dialog" aria-modal="true" aria-labelledby="modalTitle">' +
          '<button type="button" class="modal-close" data-act="close-modal" aria-label="取消">' + icon("close") + "</button>" +
          '<div class="modal-kicker">请确认</div>' +
          '<h2 id="modalTitle">' + esc(m.title) + "</h2>" +
          '<p class="modal-lead">' + esc(m.message) + "</p>" +
          '<div class="modal-actions">' +
            '<button type="button" class="btn btn-secondary" data-act="close-modal" data-autofocus>' + esc(m.cancelLabel || "取消") + "</button>" +
            '<button type="button" class="btn ' + (m.danger ? "btn-danger" : "btn-primary") + '" data-act="confirm-modal">' + esc(m.confirmLabel || "确认") + "</button>" +
          "</div>" +
        "</div>" +
      "</div>"
    );
  }

  function bedActionsHTML(p, zoneId) {
    const stats = ER.getStats(sim);
    const zone = stats.beds[zoneId];
    const sameZoneFree = zone.beds.find(function (b) { return !b.occupied && b.id !== p.bed; });
    const actions = ER.getActionsForPatient(sim, p);
    const transfers = p.status === "active" ? actions.filter(function (x) {
      return x.action.group === "disposition" && x.action.id !== "discharge" && (x.status.state === "available" || x.status.state === "repeatable");
    }) : [];
    const discharge = actions.find(function (x) { return x.action.id === "discharge"; });
    let html = "";
    if (transfers.length) {
      html += '<div class="bed-transfer-row">' + transfers.map(function (x) {
        return '<button type="button" class="btn btn-secondary btn-small" data-act="bed-transfer" data-patient-id="' + p.id + '" data-action-id="' + x.action.id + '">' + esc(ER.getActionTitle(sim, x.action.id)) + "</button>";
      }).join("") + "</div>";
    }
    html += '<div class="bed-action-row">';
    if (p.status === "active" && discharge) html += '<button type="button" class="btn btn-ghost btn-small" data-act="bed-discharge" data-patient-id="' + p.id + '">办理出院</button>';
    if (sameZoneFree) html += '<button type="button" class="btn btn-secondary btn-small" data-act="move-bed" data-patient-id="' + p.id + '" data-target-bed="' + sameZoneFree.id + '">换至 ' + esc(sameZoneFree.label) + "</button>";
    html += '<button type="button" class="btn btn-primary btn-small" data-act="bed-view-patient" data-patient-id="' + p.id + '">查看患者 ' + icon("arrow") + "</button>";
    html += "</div>";
    return '<div class="bed-occupant-actions">' + html + "</div>";
  }

  function bedModalHTML(m) {
    const stats = ER.getStats(sim);
    const zone = stats.beds[m.zoneId] || stats.beds[stats.department.zoneOrder[0]];
    const zoneId = zone.id;
    const waiting = sim.patients.filter(function (p) { return p.status === "waiting"; });
    const tabs = stats.department.zoneOrder.map(function (id) {
      const z = stats.beds[id];
      return '<button type="button" class="bed-zone-tab ' + (id === zoneId ? "is-active" : "") + '" data-act="bed-zone-tab" data-zone="' + id + '" aria-pressed="' + (id === zoneId) + '">' + esc(z.shortName) + " <span>" + z.used + "/" + z.capacity + "</span></button>";
    }).join("");
    const slots = zone.beds.map(function (b) {
      if (!b.occupied) {
        return (
          '<div class="bed-slot is-empty">' +
            '<div class="bed-slot-head"><span class="bed-slot-id">' + esc(b.label) + '</span><span class="bed-empty-label">空床</span></div>' +
            '<p class="bed-empty-note">' + (zoneId === "clinic" ? "可接诊候诊患者" : "空床待用 · 由医生下转区/收治医嘱") + "</p>" +
          "</div>"
        );
      }
      const p = ER.getPatient(sim, b.patientId);
      if (!p) return "";
      const sev = Math.round(p.severity);
      const band = severityBand(sev);
      return (
        '<div class="bed-slot is-occupied triage-' + p.triage + '">' +
          '<div class="bed-slot-head"><span class="bed-slot-id">' + esc(b.label) + '</span><span class="triage-mini triage-' + p.triage + '">' + D.TRIAGE[p.triage].short + '级</span><span class="bed-slot-status">' + esc(p.status === "active" ? "在治" : p.status === "admitted" ? "已收治" : locLabel(p)) + "</span></div>" +
          '<div class="bed-occupant-top"><strong>' + esc(p.name) + '</strong><span>' + esc(p.sex) + " · " + p.age + " 岁</span></div>" +
          '<p class="bed-occupant-complaint">' + esc(p.complaint) + "</p>" +
          '<div class="bed-severity"><span>病情指数</span><div class="severity-mini"><i class="' + (band === "high" ? "is-high" : band === "mid" ? "is-mid" : "") + '" style="width:' + clamp(sev, 0, 100) + '%"></i></div><b>' + sev + "</b></div>" +
          (p.outcomeLabel ? '<p class="bed-outcome">' + esc(p.outcomeLabel) + "</p>" : "") +
          bedActionsHTML(p, zoneId) +
        "</div>"
      );
    }).join("");
    const waitingHtml = zoneId === "clinic" && waiting.length && zone.used < zone.capacity
      ? '<div class="bed-waiting-box"><h3>候诊患者 · 可接诊到' + esc(zone.name) + '</h3><div class="bed-waiting-list">' + waiting.map(function (p) {
          return '<div class="bed-waiting-item"><span class="triage-mini triage-' + p.triage + '">' + D.TRIAGE[p.triage].short + '级</span><span class="bed-waiting-main"><strong>' + esc(p.name) + "</strong><span>" + esc(p.complaint) + '</span></span><button type="button" class="btn btn-primary btn-small" data-act="bed-receive" data-patient-id="' + p.id + '">接诊</button></div>';
        }).join("") + "</div></div>"
      : "";
    return (
      '<div class="modal-backdrop" data-act="backdrop-close">' +
        '<div class="modal modal-bed" role="dialog" aria-modal="true" aria-labelledby="modalTitle">' +
          '<button type="button" class="modal-close" data-act="close-modal" aria-label="关闭床位预览">' + icon("close") + "</button>" +
          '<div class="modal-kicker">床位预览 / BEDS</div>' +
          '<h2 id="modalTitle">' + esc(zone.name) + " <span class=\"bed-modal-count\">" + zone.used + " / " + zone.capacity + "</span></h2>" +
          '<p class="modal-lead">' + esc(zone.description || "") + '。点击床位卡片上的按钮可查看患者、换床、转区或办理出院。</p>' +
          '<div class="bed-zone-tabs" role="group" aria-label="切换床位区域">' + tabs + "</div>" +
          '<div class="bed-slot-grid">' + slots + "</div>" +
          waitingHtml +
          '<p class="muted-note">换床只限同一区域；转区/收治/出院仍按医嘱和临床条件执行。已收治患者的床位保留到交班。</p>' +
          '<div class="modal-actions"><button type="button" class="btn btn-primary" data-act="close-modal" data-autofocus>关闭</button></div>' +
        "</div>" +
      "</div>"
    );
  }

  function reportModalHTML(m) {
    const p = ER.getPatient(sim, m.patientId);
    if (!p) return "";
    const known = ER.getKnownResults(sim, p);
    const item = known.find(function (k) { return k.actionId === m.actionId; });
    if (!item) return "";
    const visual = item.result.visual && window.ERVisuals ? window.ERVisuals.render(item.result.visual, item.result.visualData, item.result.visualTitle) : "";
    return (
      '<div class="modal-backdrop" data-act="backdrop-close">' +
        '<div class="modal modal-report" role="dialog" aria-modal="true" aria-labelledby="modalTitle">' +
          '<button type="button" class="modal-close" data-act="close-modal" aria-label="关闭报告">' + icon("close") + "</button>" +
          '<div class="modal-kicker">检查报告 / REPORT</div>' +
          '<h2 id="modalTitle">' + esc(item.title) + "</h2>" +
          '<div class="report-modal-meta"><span>' + esc(p.name) + " · " + esc(p.sex) + " " + p.age + ' 岁</span><span>' + ER.formatTime(item.time) + ' 回报</span><span>' + reportKindLabel(item) + "</span>" + (item.result.critical ? '<span class="result-badge">危急 / 关键</span>' : "") + "</div>" +
          (visual ? '<div class="report-image">' + visual + '<p class="report-image-note">' + icon("info") + " 教学示意图，非真实影像 / 心电图纸</p></div>" : "") +
          '<div class="report-modal-body"><p class="report-summary">' + esc(item.result.summary) + "</p>" +
            reportRowsHTML(item.result) +
            (item.result.detail ? '<p class="report-detail">' + esc(item.result.detail) + "</p>" : "") +
          "</div>" +
          '<div class="modal-actions"><button type="button" class="btn btn-primary" data-act="close-modal" data-autofocus>关闭报告</button></div>' +
        "</div>" +
      "</div>"
    );
  }

  function modalHTML(m) {
    if (!m) return "";
    if (m.type === "help") return helpModalHTML();
    if (m.type === "handover") return handoverModalHTML(m);
    if (m.type === "debrief") return debriefModalHTML();
    if (m.type === "confirm") return confirmModalHTML(m);
    if (m.type === "bed") return bedModalHTML(m);
    if (m.type === "report") return reportModalHTML(m);
    return "";
  }

  // ---------------------------------------------------------------------------
  // game render
  // ---------------------------------------------------------------------------

  function gameHTML() {
    const stats = ER.getStats(sim);
    return (
      '<div class="game">' +
        topbarHTML() +
        '<div class="shell">' +
          sidebarHTML(stats) +
          '<main class="workspace" id="workspace" aria-label="患者工作区">' + workspaceHTML() + "</main>" +
          teachingPanelHTML() +
        "</div>" +
        '<div class="drawer-scrim ' + (ui.teachOpen ? "is-open" : "") + '" data-act="close-teach"></div>' +
      "</div>"
    );
  }

  function render() {
    const active = document.activeElement;
    const focusKey = active && active.dataset ? active.dataset.focusKey : null;
    const inModal = active && modalRoot.contains(active);
    const scrolls = {};
    ["queueList", "feedHistory"].forEach(function (id) {
      const el = document.getElementById(id);
      if (el) scrolls[id] = el.scrollTop;
    });
    const ws = document.querySelector(".workspace");
    if (ws) scrolls.workspace = ws.scrollTop;
    const sb = document.querySelector(".sidebar");
    if (sb) scrolls.sidebar = sb.scrollTop;
    const tp = document.querySelector(".teaching-panel");
    if (tp) scrolls.teaching = tp.scrollTop;

    document.body.dataset.screen = ui.screen;
    document.body.classList.toggle("drawer-open", ui.screen === "game" && !!ui.teachOpen);
    app.innerHTML = ui.screen === "landing" ? landingHTML() : gameHTML();
    modalRoot.innerHTML = ui.modal ? modalHTML(ui.modal) : "";

    ["queueList", "feedHistory"].forEach(function (id) {
      const el = document.getElementById(id);
      if (el && scrolls[id] !== undefined) el.scrollTop = scrolls[id];
    });
    const ws2 = document.querySelector(".workspace");
    if (ws2 && scrolls.workspace !== undefined && !ui.scrollWorkspace) ws2.scrollTop = scrolls.workspace;
    const sb2 = document.querySelector(".sidebar");
    if (sb2 && scrolls.sidebar !== undefined) sb2.scrollTop = scrolls.sidebar;
    const tp2 = document.querySelector(".teaching-panel");
    if (tp2 && scrolls.teaching !== undefined) tp2.scrollTop = scrolls.teaching;
    if (ui.scrollWorkspace && ws2) {
      ws2.scrollTop = 0;
      ui.scrollWorkspace = false;
    }

    if (ui.modal) {
      let el = inModal ? findFocusKey(modalRoot, focusKey) : null;
      if (!el) el = modalRoot.querySelector("[data-autofocus]");
      if (!el) el = modalRoot.querySelector("button");
      if (el) el.focus({ preventScroll: true });
    } else if (focusKey) {
      const el = findFocusKey(app, focusKey);
      if (el) el.focus({ preventScroll: true });
    }
  }

  // ---------------------------------------------------------------------------
  // actions / flows
  // ---------------------------------------------------------------------------

  function ensureSelection() {
    if (!sim) {
      ui.selectedId = null;
      return;
    }
    const current = ui.selectedId ? ER.getPatient(sim, ui.selectedId) : null;
    if (current) return;
    const candidates = sortedQueue(queuePatients());
    ui.selectedId = candidates.length ? candidates[0].id : null;
    ui.tab = "overview";
  }

  function openModal(modal) {
    if (!modal) return;
    stopAuto();
    const active = document.activeElement;
    if (active && !modalRoot.contains(active) && active.dataset && active.dataset.focusKey) {
      ui.lastFocusKey = active.dataset.focusKey;
    }
    ui.modal = modal;
    render();
  }

  function closeModal() {
    if (!ui.modal) return;
    ui.modal = null;
    render();
    if (ui.lastFocusKey) {
      const el = findFocusKey(app, ui.lastFocusKey);
      if (el) el.focus({ preventScroll: true });
      ui.lastFocusKey = null;
    }
  }

  function openConfirm(opts) {
    const modal = {
      type: "confirm",
      action: opts.action,
      title: opts.title,
      message: opts.message,
      confirmLabel: opts.confirmLabel || "确认",
      cancelLabel: opts.cancelLabel || "取消",
      danger: !!opts.danger
    };
    if (opts.extra) Object.assign(modal, opts.extra);
    openModal(modal);
  }

  function startNewGame(deptId, launchOptions) {
    stopAuto();
    const departmentId = deptId || "emergency";
    const options = Object.assign({ departmentId: departmentId }, launchOptions || {});
    sim = ER.createState(options);
    ui = defaultUi();
    ui.screen = "game";
    const next = ER.getNextArrival(sim);
    let guard = 0;
    while (next && sim.time < next.arrival && !sim.ended && guard < 400) {
      const step = ER.advance(sim, Math.min(10, next.arrival - sim.time));
      if (step.minutesAdvanced === 0) break;
      guard += 1;
    }
    ui.selectedId = sim.lastArrivalId || null;
    ui.tab = "overview";
    ui.auto = false;
    ui.teachOpen = false;
    lastFeedbackId = sim.feedback.length ? sim.feedback[sim.feedback.length - 1].id : null;
    saveNow();
    render();
    window.scrollTo(0, 0);
    const dept = ER.getDepartment(sim);
    const first = sim.patients.find(function (p) { return p.id === sim.lastArrivalId; });
    showToast(ER.formatTime(sim.time) + " · " + (first ? first.name : "新患者") + " 到达" + dept.shortName + "，请接诊并评估。", "info");
  }

  function continueSaved() {
    const data = readSave();
    if (!data || !data.sim) {
      showToast("没有找到可恢复的进度。", "warn");
      return;
    }
    stopAuto();
    sim = data.sim;
    const savedUi = data.ui || {};
    ui = defaultUi();
    ui.screen = "game";
    ui.selectedId = savedUi.selectedId || null;
    ui.tab = savedUi.tab || "overview";
    ui.speed = [1, 2, 4].indexOf(savedUi.speed) !== -1 ? savedUi.speed : 1;
    ui.hint = savedUi.hint !== false;
    ensureSelection();
    lastFeedbackId = sim.feedback.length ? sim.feedback[sim.feedback.length - 1].id : null;
    if (sim.ended) ui.modal = { type: "debrief" };
    render();
    window.scrollTo(0, 0);
    showToast(sim.ended ? "已打开上次演练的复盘。" : "已恢复上次值班。", "success");
  }

  function returnToLanding() {
    stopAuto();
    if (sim) saveNow();
    savedGame = readSave();
    ui = defaultUi();
    ui.screen = "landing";
    render();
    window.scrollTo(0, 0);
  }

  function scheduleAuto(delay) {
    if (autoTimer) clearTimeout(autoTimer);
    autoTimer = setTimeout(function () {
      autoTimer = null;
      if (!ui.auto || !sim || sim.ended || ui.modal || ui.screen !== "game") return;
      const result = ER.advance(sim, ER.getDepartment(sim).tickMinutes || 10);
      handleAdvanceResult(result);
    }, delay);
  }

  function startAuto() {
    if (!sim || sim.ended || ui.modal) return;
    ui.auto = true;
    render();
    scheduleAuto(0);
  }

  function toggleAuto() {
    if (!sim || sim.ended || ui.modal) return;
    if (ui.auto) {
      stopAuto();
      render();
    } else {
      startAuto();
    }
  }

  function handleAdvanceResult(result) {
    if (result.newArrivals && result.newArrivals.length) {
      const sel = ui.selectedId ? ER.getPatient(sim, ui.selectedId) : null;
      if (!sel || (sel.status !== "waiting" && sel.status !== "active")) {
        ui.selectedId = result.newArrivals[0];
        ui.tab = "overview";
        ui.scrollWorkspace = true;
      }
    }
    if (result.ended) {
      stopAuto();
      ui.modal = { type: "debrief" };
    } else if (result.stoppedByShift !== null && result.stoppedByShift !== undefined) {
      stopAuto();
      ui.modal = { type: "handover", shiftId: result.stoppedByShift };
    }
    const alertEvents = (result.newEvents || []).filter(function (ev) { return ev.type === "alert" || ev.type === "critical"; });
    if (alertEvents.length) {
      showToast(alertEvents[alertEvents.length - 1].text, "warn");
    } else if (result.newArrivals && result.newArrivals.length) {
      const names = result.newArrivals.map(function (id) {
        const np = ER.getPatient(sim, id);
        return np ? np.name : "";
      }).filter(Boolean);
      if (names.length) showToast("新患者到达：" + names.join("、") + "。请及时评估。", "info");
    }
    syncFeedbackFromSim();
    saveNow();
    render();
    if (ui.auto && !ui.modal && !sim.ended && ui.screen === "game") scheduleAuto(speedDelay());
  }

  function manualAdvance(minutes) {
    if (!sim || sim.ended || ui.modal) return;
    if (ui.auto) stopAuto();
    const result = ER.advance(sim, minutes);
    handleAdvanceResult(result);
  }

  function nextEvent() {
    if (!sim || sim.ended || ui.modal) return;
    if (ui.auto) stopAuto();
    const result = ER.advanceToNextEvent(sim);
    handleAdvanceResult(result);
  }

  function selectPatient(id) {
    if (!sim) return;
    if (ui.selectedId !== id) {
      ui.selectedId = id;
      ui.tab = "overview";
      ui.scrollWorkspace = true;
      render();
      if (window.innerWidth <= 900) {
        const el = document.getElementById("workspace");
        if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    }
  }

  function selectTab(tab) {
    if (ui.tab === tab) return;
    ui.tab = tab;
    ui.scrollWorkspace = true;
    render();
  }

  function nextPatient() {
    if (!sim) return;
    const candidates = sortedQueue(queuePatients()).filter(function (p) { return p.id !== ui.selectedId; });
    if (!candidates.length) {
      showToast("暂时没有其他候诊或在治患者，可以推进时间等待新患者。", "info");
      return;
    }
    const next = candidates[0];
    ui.selectedId = next.id;
    ui.tab = "overview";
    ui.scrollWorkspace = true;
    render();
    if (window.innerWidth <= 900) {
      const el = document.getElementById("workspace");
      if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }

  function receivePatient(id) {
    if (!sim || sim.ended) return;
    const result = ER.receivePatient(sim, id);
    if (result.ok) {
      ui.selectedId = id;
      ui.tab = "orders";
      ui.scrollWorkspace = true;
      if (window.innerWidth <= 1240) ui.teachOpen = false;
      showToast(result.message, "success");
    } else {
      showToast(result.message, "warn");
    }
    syncFeedbackFromSim();
    saveNow();
    render();
    if (result.ok && window.innerWidth <= 900) {
      const el = document.getElementById("workspace");
      if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }

  function performAction(patientId, actionId) {
    if (!sim || sim.ended) return;
    const result = ER.performAction(sim, patientId, actionId);
    if (result.ok) {
      const p = ER.getPatient(sim, patientId);
      if (p && p.status !== "active" && p.status !== "waiting") {
        ui.tab = "overview";
        ui.scrollWorkspace = true;
      }
      const fb = result.feedback || null;
      if (fb && fb.delta > 0) showToast(fb.title + " · 已执行，+" + fb.delta + " 分", "success");
      else if (fb && fb.delta < 0) showToast(fb.title + " · 不推荐， " + fb.delta + " 分", "warn");
    } else {
      showToast(result.message, "warn");
    }
    syncFeedbackFromSim();
    saveNow();
    render();
  }

  function openDebriefOrConfirm() {
    if (!sim) return;
    if (sim.ended) {
      openModal({ type: "debrief" });
      return;
    }
    const stats = ER.getStats(sim);
    const pending = stats.waitingCount + stats.activeCount;
    let message = "提前结束会立即生成阶段复盘；之后仍可回到值班继续演练。";
    if (pending > 0) message = "当前还有 " + pending + " 位患者未完成本次处置。结束后会生成阶段复盘，未完成项会计入带教建议；之后仍可继续演练。";
    else message = "当前没有未完成处置的患者。可以提前生成阶段复盘；之后仍可继续推进时间到 08:00。";
    openConfirm({
      action: "finish",
      title: "现在打开复盘？",
      message: message,
      confirmLabel: "打开复盘",
      cancelLabel: "再值一会儿"
    });
  }

  function confirmModalAction() {
    if (!ui.modal || ui.modal.type !== "confirm") return;
    const action = ui.modal.action;
    if (action === "finish") {
      ui.modal = { type: "debrief" };
      render();
    } else if (action === "newGame" || action === "newGameDept") {
      const deptId = ui.modal.deptId || "emergency";
      startNewGame(deptId);
    } else if (action === "restart" || action === "refresh") {
      const deptId = sim ? sim.departmentId : (ui.modal.deptId || "emergency");
      startNewGame(deptId);
    }
  }

  function askRefresh() {
    const dept = sim ? ER.getDepartment(sim) : null;
    openConfirm({
      action: "refresh",
      title: "随机刷新病例，重开本轮？",
      message: dept ? "会保留当前科室（" + dept.name + "），重新随机抽取患者和到达时间；当前进度将被清空。" : "重新随机抽取病例和到达时间。",
      confirmLabel: "随机刷新",
      cancelLabel: "保留当前进度",
      danger: true
    });
  }

  // ---------------------------------------------------------------------------
  // events
  // ---------------------------------------------------------------------------

  function handleClick(e) {
    const target = e.target.closest ? e.target.closest("[data-act]") : null;
    if (!target) return;
    const act = target.dataset.act;

    if (act === "backdrop-close") {
      if (e.target === target) closeModal();
      return;
    }
    if (act === "close-teach") {
      ui.teachOpen = false;
      render();
      return;
    }

    switch (act) {
      case "start-new":
        startNewGame("emergency");
        break;
      case "scroll-departments": {
        const el = document.getElementById("departments");
        if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
        break;
      }
      case "start-dept": {
        const deptId = target.dataset.dept || "emergency";
        const dept = ER.getDepartment(deptId);
        if (savedGame && savedGame.sim && !savedGame.sim.ended) {
          openConfirm({
            action: "newGameDept",
            extra: { deptId: deptId },
            title: "开始" + dept.name + "新一轮？",
            message: "会随机抽取病例，并覆盖当前保存的进度。",
            confirmLabel: "开始值班",
            cancelLabel: "保留进度",
            danger: true
          });
        } else {
          startNewGame(deptId);
        }
        break;
      }
      case "confirm-new-game":
        openConfirm({
          action: "newGame",
          title: "开始急诊科新一轮？",
          message: "当前保存的进度将被清空，并随机抽取新的急诊病例。",
          confirmLabel: "开始值班",
          cancelLabel: "保留进度",
          danger: true
        });
        break;
      case "continue-saved":
        continueSaved();
        break;
      case "start-from-help":
        ui.modal = null;
        startNewGame("emergency");
        break;
      case "open-help":
        openModal({ type: "help" });
        break;
      case "close-modal":
        closeModal();
        break;
      case "confirm-restart":
        askRefresh();
        break;
      case "confirm-refresh":
        askRefresh();
        break;
      case "confirm-modal":
        confirmModalAction();
        break;
      case "return-landing":
        returnToLanding();
        break;
      case "open-debrief":
        openDebriefOrConfirm();
        break;
      case "show-debrief":
        stopAuto();
        ui.modal = { type: "debrief" };
        render();
        break;
      case "open-teach":
        if (window.innerWidth <= 1240 && ui.auto) stopAuto();
        ui.teachOpen = true;
        render();
        break;
      case "toggle-auto":
        toggleAuto();
        break;
      case "set-speed":
        ui.speed = Number(target.dataset.speed) || 1;
        saveNow();
        if (ui.auto) scheduleAuto(speedDelay());
        render();
        break;
      case "advance-10":
        manualAdvance((sim && ER.getDepartment(sim).tickMinutes) || 10);
        break;
      case "advance-next":
        nextEvent();
        break;
      case "select-patient":
        selectPatient(target.dataset.id);
        break;
      case "set-queue-filter":
        ui.queueFilter = target.dataset.filter || "all";
        render();
        break;
      case "select-tab":
        selectTab(target.dataset.tab);
        break;
      case "open-bed":
        openModal({ type: "bed", zoneId: target.dataset.zone });
        break;
      case "bed-zone-tab":
        if (ui.modal && ui.modal.type === "bed") {
          ui.modal.zoneId = target.dataset.zone;
          render();
        }
        break;
      case "bed-view-patient": {
        const pid = target.dataset.patientId;
        ui.modal = null;
        ui.selectedId = pid;
        ui.tab = "overview";
        ui.scrollWorkspace = true;
        render();
        if (window.innerWidth <= 900) {
          const el = document.getElementById("workspace");
          if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
        }
        break;
      }
      case "bed-transfer":
        performAction(target.dataset.patientId, target.dataset.actionId);
        break;
      case "bed-discharge":
        performAction(target.dataset.patientId, "discharge");
        break;
      case "bed-receive":
        receivePatient(target.dataset.patientId);
        if (ui.modal && ui.modal.type === "bed") {
          ui.modal = null;
          ui.scrollWorkspace = true;
          render();
        }
        break;
      case "move-bed": {
        const result = ER.moveBed(sim, target.dataset.patientId, target.dataset.targetBed);
        if (result.ok) {
          saveNow();
          render();
          showToast(result.message, "success");
        } else {
          showToast(result.message, "warn");
        }
        break;
      }
      case "open-report":
        openModal({ type: "report", patientId: target.dataset.patientId, actionId: target.dataset.actionId });
        break;
      case "receive":
        receivePatient(target.dataset.id);
        break;
      case "perform":
        performAction(target.dataset.patientId, target.dataset.actionId);
        break;
      case "toggle-mech":
        ui.mechOpen[target.dataset.actionId] = !ui.mechOpen[target.dataset.actionId];
        render();
        break;
      case "next-patient":
        nextPatient();
        break;
      case "view-feedback":
        ui.feedbackId = target.dataset.id;
        render();
        break;
      case "toggle-hint":
        ui.hint = !ui.hint;
        saveNow();
        render();
        break;
      default:
        break;
    }
  }

  function handleKeydown(e) {
    if (e.key === "Escape") {
      if (ui.modal) {
        e.preventDefault();
        closeModal();
      } else if (ui.teachOpen) {
        ui.teachOpen = false;
        render();
      }
      return;
    }
    if (e.key === "Tab" && ui.modal) {
      const focusable = modalRoot.querySelectorAll('button:not([disabled]), a[href], input:not([disabled]), [tabindex]:not([tabindex="-1"])');
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (!modalRoot.contains(document.activeElement)) {
        e.preventDefault();
        first.focus();
        return;
      }
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
  }

  function init() {
    savedGame = readSave();
    document.addEventListener("click", handleClick);
    document.addEventListener("keydown", handleKeydown);
    try {
      const params = new URLSearchParams(window.location.search);
      const deptId = params.get("dept");
      if (deptId && D.DEPARTMENTS[deptId] && params.get("autostart") === "1") {
        const launchOptions = {};
        if (params.get("seed")) launchOptions.seed = Number(params.get("seed"));
        if (params.get("cases")) launchOptions.caseIds = params.get("cases").split(",").filter(Boolean);
        startNewGame(deptId, launchOptions);
        return;
      }
    } catch (err) {
      // URL parameters are optional; ignore malformed values.
    }
    render();
  }

  init();
})();
