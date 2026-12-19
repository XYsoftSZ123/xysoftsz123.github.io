(function (root, factory) {
  let DATA;
  if (typeof module === "object" && module.exports) {
    DATA = require("./data.js");
    require("./departments.js");
    require("./specialties.js");
    require("./case-pools.js");
  } else {
    DATA = root.ERData;
  }
  const api = factory(DATA);
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.EREngine = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function (DATA) {
  "use strict";

  const { ACTIONS, DISEASES, TRIAGE, ROLE_POINTS } = DATA;
  const FINAL_STATUSES = ["admitted", "transferred", "discharged", "critical"];

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  function pad2(n) {
    return String(n).padStart(2, "0");
  }

  function formatClock(time) {
    const m = ((Math.round(time) % 1440) + 1440) % 1440;
    return pad2(Math.floor(m / 60)) + ":" + pad2(m % 60);
  }

  function formatTime(time) {
    return (time >= 1440 ? "次日 " : "") + formatClock(time);
  }

  function formatDuration(minutes) {
    const m = Math.max(0, Math.round(minutes));
    if (m < 60) return m + " 分钟";
    const h = Math.floor(m / 60);
    const r = m % 60;
    return r ? h + " 小时 " + r + " 分钟" : h + " 小时";
  }

  function dayNumber(time) {
    return Math.floor(time / 1440) + 1;
  }

  function getDepartment(stateOrDept) {
    if (!stateOrDept) return DATA.DEPARTMENTS.emergency;
    if (typeof stateOrDept === "string") return DATA.DEPARTMENTS[stateOrDept] || DATA.DEPARTMENTS.emergency;
    if (stateOrDept.departmentId) return DATA.DEPARTMENTS[stateOrDept.departmentId] || DATA.DEPARTMENTS.emergency;
    if (stateOrDept.zones && stateOrDept.casePool) return stateOrDept;
    return DATA.DEPARTMENTS.emergency;
  }

  function getShift(stateOrDept, time) {
    const dept = getDepartment(stateOrDept);
    let t = time;
    if (typeof t !== "number") {
      t = stateOrDept && typeof stateOrDept.time === "number" ? stateOrDept.time : dept.startTime;
    }
    return dept.shifts.find(function (s) { return t < s.end; }) || dept.shifts[dept.shifts.length - 1];
  }

  function getActionTitle(stateOrDept, actionId) {
    const dept = getDepartment(stateOrDept);
    if (dept.actionLabels && dept.actionLabels[actionId]) return dept.actionLabels[actionId];
    return ACTIONS[actionId] ? ACTIONS[actionId].title : actionId;
  }

  function getDisease(p) {
    return DISEASES[p.disease];
  }

  function getPatient(state, id) {
    return state.patients.find(function (p) { return p.id === id; }) || null;
  }

  function isDone(p, id) {
    return !!(p.flags[id] && p.flags[id].status === "done");
  }

  function isPending(p, id) {
    return !!(p.flags[id] && p.flags[id].status === "pending");
  }

  function isHelpful(p, id) {
    return isDone(p, id) && p.flags[id].helpful !== false;
  }

  function bedId(zone, index) {
    return zone + "-" + index;
  }

  function bedLabel(stateOrDept, bed) {
    if (!bed) return "";
    const dept = getDepartment(stateOrDept);
    const parts = bed.split("-");
    const zone = dept.zones[parts[0]];
    return (zone ? zone.shortName : parts[0]) + "-" + parts[1];
  }

  function occupiedBeds(state) {
    const map = {};
    state.patients.forEach(function (p) {
      if (p.bed) map[p.bed] = p;
    });
    return map;
  }

  function findFreeBed(state, zone) {
    const dept = getDepartment(state);
    const z = dept.zones[zone];
    if (!z) return null;
    const occupied = occupiedBeds(state);
    for (let i = 1; i <= z.capacity; i += 1) {
      const id = bedId(zone, i);
      if (!occupied[id]) return id;
    }
    return null;
  }

  function getLabs(p, time) {
    if (p.disease !== "dka") return null;
    const insulin = p.flags.insulin && p.flags.insulin.status === "done" ? Math.max(0, time - p.flags.insulin.at) : 0;
    const fluids = p.flags.fluids && p.flags.fluids.status === "done" ? Math.max(0, time - p.flags.fluids.at) : 0;
    const potassium = isHelpful(p, "potassium");
    const glucose = clamp(28.6 - 0.28 * insulin - 0.02 * fluids, 5.5, 40);
    const k = clamp(5.2 - 0.032 * insulin - 0.01 * fluids + (potassium ? 0.5 : 0), 2.8, 6.5);
    const ph = clamp(7.18 + 0.0018 * fluids + 0.0028 * insulin + (potassium ? 0.01 : 0), 7.0, 7.5);
    const ketone = clamp(4.2 - 0.03 * insulin - 0.008 * fluids, 0.1, 8);
    const hco3 = Math.round(clamp(10 + 0.06 * insulin + 0.02 * fluids, 8, 26));
    const lactate = clamp(2.8 - 0.015 * fluids - 0.02 * insulin, 0.6, 10);
    return {
      glucose: Number(glucose.toFixed(1)),
      k: Number(k.toFixed(1)),
      ph: Number(ph.toFixed(2)),
      ketone: Number(ketone.toFixed(1)),
      hco3: hco3,
      lactate: Number(lactate.toFixed(1))
    };
  }

  function getMentalLabel(disease, severity) {
    const stages = disease.mentalStages || [];
    for (let i = 0; i < stages.length; i += 1) {
      if (severity < stages[i].below) return stages[i].label;
    }
    return stages.length ? stages[stages.length - 1].label : "清醒";
  }

  function getVitals(p, time) {
    const disease = getDisease(p);
    const s = clamp(p.severity, 0, 100);
    const f = s / 100;
    const a = disease.vitalsProfile.stable;
    const b = disease.vitalsProfile.critical;
    const mix = function (x, y) { return x + (y - x) * f; };
    let temp = Number(mix(a.temp, b.temp).toFixed(1));
    let hr = Math.round(mix(a.hr, b.hr));
    let sbp = Math.round(mix(a.sbp, b.sbp));
    let dbp = Math.round(mix(a.dbp, b.dbp));
    let rr = Math.round(mix(a.rr, b.rr));
    let spo2 = Math.round(mix(a.spo2, b.spo2));
    let pain = Math.round(mix(a.pain, b.pain));
    if (isDone(p, "oxygen")) spo2 = Math.min(99, spo2 + 5);
    if (isDone(p, "fluids") && ["anaphylaxis", "dka", "gastro", "ugib"].indexOf(p.disease) !== -1) {
      sbp += 6;
      hr -= 4;
    }
    hr = Math.max(35, hr);
    rr = Math.max(8, rr);
    sbp = Math.max(55, sbp);
    dbp = clamp(dbp, 30, sbp - 20);
    spo2 = clamp(spo2, 60, 100);
    pain = clamp(pain, 0, 10);
    return {
      temp: temp,
      hr: hr,
      sbp: sbp,
      dbp: dbp,
      rr: rr,
      spo2: spo2,
      pain: pain,
      mental: getMentalLabel(disease, s)
    };
  }

  function makeCtx(state, p) {
    return { time: state.time, state: state, vitals: getVitals(p, state.time), labs: getLabs(p, state.time) };
  }

  function getTarget(p, ctx) {
    return getDisease(p).target(p, ctx);
  }

  function randomSeed() {
    return ((Date.now() & 0x7fffffff) ^ Math.floor(Math.random() * 0x7fffffff)) >>> 0;
  }

  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function shuffle(list, rng) {
    const a = list.slice();
    for (let i = a.length - 1; i > 0; i -= 1) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = a[i];
      a[i] = a[j];
      a[j] = tmp;
    }
    return a;
  }

  function cloneCase(def, arrival) {
    return Object.assign({}, def, { arrival: arrival });
  }

  function buildSchedule(dept, rng, options) {
    options = options || {};
    if (Array.isArray(options.caseIds) && options.caseIds.length) {
      const selected = options.caseIds.map(function (id) {
        return dept.casePool.find(function (c) { return c.id === id; });
      }).filter(Boolean);
      const used = {};
      return selected.map(function (c, idx) {
        let arrival = typeof c.preferredArrival === "number" ? c.preferredArrival : (typeof c.arrival === "number" ? c.arrival : null);
        if (arrival === null) {
          const slots = dept.arrivalSlots[c.shift || 0] || dept.arrivalSlots[0];
          arrival = slots[idx % slots.length] || (dept.startTime + 30 + idx * 30);
        }
        while (used[arrival]) arrival += 5;
        used[arrival] = true;
        return cloneCase(c, arrival);
      }).sort(function (a, b) { return a.arrival - b.arrival; });
    }

    let chosen = [];
    for (let attempt = 0; attempt < 40; attempt += 1) {
      chosen = [];
      for (let s = 0; s < dept.shifts.length; s += 1) {
        const pool = dept.casePool.filter(function (c) { return (c.shift === undefined ? 0 : c.shift) === s; });
        const count = Math.min(dept.casesPerShift[s] || 0, pool.length);
        chosen = chosen.concat(shuffle(pool, rng).slice(0, count));
      }
      if (!dept.requireUrgent || chosen.some(function (c) { return c.triage <= 2; })) break;
    }

    const scheduled = [];
    for (let s = 0; s < dept.shifts.length; s += 1) {
      const shift = dept.shifts[s];
      const casesInShift = chosen.filter(function (c) { return (c.shift === undefined ? 0 : c.shift) === s; });
      const slots = shuffle((dept.arrivalSlots[s] || []).slice(), rng).slice(0, casesInShift.length).sort(function (a, b) { return a - b; });
      const used = {};
      casesInShift.forEach(function (c, idx) {
        const base = slots[idx] !== undefined ? slots[idx] : shift.start + 30 + idx * 40;
        const jitter = (Math.floor(rng() * 5) - 2) * 5;
        let arrival = base + jitter;
        arrival = Math.max(shift.start + 10, Math.min(shift.end - 20, arrival));
        while (used[arrival]) arrival += 5;
        used[arrival] = true;
        scheduled.push(cloneCase(c, arrival));
      });
    }
    return scheduled.sort(function (a, b) { return a.arrival - b.arrival; });
  }

  function createState(options) {
    options = options || {};
    const departmentId = options.departmentId || "emergency";
    const dept = getDepartment(departmentId);
    const seed = Number.isFinite(options.seed) ? (options.seed >>> 0) : randomSeed();
    const rng = mulberry32(seed);
    const cases = buildSchedule(dept, rng, options);
    return {
      version: 2,
      departmentId: dept.id,
      seed: seed,
      time: dept.startTime,
      ended: false,
      cases: cases,
      patients: [],
      score: 0,
      scores: { decision: 0, timing: 0 },
      shiftScores: dept.shifts.map(function () { return 0; }),
      counts: { core: 0, support: 0, optional: 0, avoid: 0, blocked: 0, timing: 0 },
      events: [],
      feedback: [],
      nextId: 1,
      lastArrivalId: null
    };
  }

  function addScore(state, points, bucket) {
    if (!points) return;
    state.score += points;
    state.scores[bucket] += points;
    const shift = getShift(state, state.time);
    state.shiftScores[shift.id] = (state.shiftScores[shift.id] || 0) + points;
  }

  function pushFeedback(state, data) {
    const fb = Object.assign({ id: "f" + state.nextId, time: state.time }, data);
    state.nextId += 1;
    state.feedback.push(fb);
    if (state.feedback.length > 480) state.feedback.splice(0, state.feedback.length - 480);
    return fb;
  }

  function addEvent(state, type, text, patientId) {
    state.events.push({ id: "e" + state.nextId, time: state.time, type: type, text: text, patientId: patientId || null });
    state.nextId += 1;
    if (state.events.length > 800) state.events.splice(0, state.events.length - 800);
  }

  function addTimeline(p, state, type, text) {
    p.timeline.push({ time: state.time, type: type, text: text });
  }

  function createPatient(def) {
    const disease = DISEASES[def.disease];
    return {
      id: def.id,
      disease: def.disease,
      name: def.name,
      age: def.age,
      sex: def.sex,
      triage: def.triage,
      arrival: def.arrival,
      complaint: def.complaint,
      history: def.history || disease.history,
      allergy: def.allergy || disease.allergy,
      exam: def.exam || disease.exam,
      status: "waiting",
      location: "waiting",
      bed: null,
      severity: typeof def.severity === "number" ? def.severity : disease.initialSeverity,
      criticalMinutes: 0,
      flags: {},
      results: {},
      observedSince: null,
      seenAt: null,
      resolvedAt: null,
      outcome: null,
      outcomeLabel: null,
      timing: {},
      warned: {},
      timeline: [],
      decisions: [],
      points: 0,
      avoidDone: []
    };
  }

  function addPatient(state, def) {
    const p = createPatient(def);
    p.timeline.push({
      time: state.time,
      type: "arrival",
      text: "到达" + getDepartment(state).shortName + "，分诊为 " + TRIAGE[def.triage].label + "。主诉：" + def.complaint
    });
    state.patients.push(p);
    state.lastArrivalId = p.id;
    addEvent(state, "arrival", p.name + " 到达" + getDepartment(state).shortName + " · " + TRIAGE[def.triage].label + " · " + def.complaint, p.id);
    pushFeedback(state, {
      role: "event",
      kind: "arrival",
      title: "新患者到达 · " + p.name,
      message: p.sex + "，" + p.age + " 岁。主诉：" + p.complaint + "。分诊：" + TRIAGE[p.triage].label + "（" + TRIAGE[p.triage].desc + "）。",
      mechanism: "",
      delta: 0,
      patientId: p.id,
      patientName: p.name,
      triage: p.triage
    });
    return p;
  }

  function getEval(state, p, actionId) {
    const entry = getDisease(p).plan[actionId];
    if (!entry) return null;
    const raw = typeof entry === "function" ? entry(p, makeCtx(state, p)) : entry;
    return Object.assign({}, raw, { points: raw.points !== undefined ? raw.points : ROLE_POINTS[raw.role] });
  }

  function checkPrecondition(state, p, actionId) {
    const action = ACTIONS[actionId];
    const dept = getDepartment(state);
    const disease = getDisease(p);
    if (!action) return { ok: false, message: "该处置不适用于当前患者。" };
    if (p.status === "waiting") return { ok: false, message: "请先接诊患者，再开立检查与处置。" };
    if (p.status !== "active") return { ok: false, message: "患者已完成" + dept.shortName + "处置，不能继续下医嘱。" };
    const f = p.flags[actionId];
    if (f && f.status === "pending") return { ok: false, message: "该项正在等待回报，请稍候。" };
    if (f && f.status === "done" && !action.repeatable) return { ok: false, message: "该处置已完成，无需重复。" };

    const has = function (id) { return isDone(p, id); };
    const pend = function (id) { return isPending(p, id); };
    const ctx = makeCtx(state, p);

    const required = (disease.requires && disease.requires[actionId]) || [];
    for (let i = 0; i < required.length; i += 1) {
      const req = required[i];
      if (pend(req)) {
        return { ok: false, message: "「" + getActionTitle(state, req) + "」正在等待回报，预计 " + formatTime(p.flags[req].dueAt) + " 回报；请稍候。" };
      }
      if (!has(req)) {
        const msg = disease.requireMessages && disease.requireMessages[actionId] && disease.requireMessages[actionId][req];
        return { ok: false, message: msg || ("请先完成「" + getActionTitle(state, req) + "」。") };
      }
    }

    if (typeof disease.precondition === "function") {
      const custom = disease.precondition(p, ctx, actionId, { state: state, dept: dept, has: has, isPending: pend, getActionTitle: function (id) { return getActionTitle(state, id); } });
      if (custom && custom.ok === false) return custom;
    }

    if (action.group === "disposition") {
      const rule = disease.dispositionRules && disease.dispositionRules[actionId];
      if (!rule) return { ok: false, message: "该患者不适合此去向，请选择更合适的处置。" };
      if (rule.blocked) return { ok: false, message: rule.blockedMessage || "该患者目前不适合此去向。" };

      const rReqs = rule.requires || [];
      for (let i = 0; i < rReqs.length; i += 1) {
        const req = rReqs[i];
        if (pend(req)) {
          return { ok: false, message: "「" + getActionTitle(state, req) + "」正在等待回报，预计 " + formatTime(p.flags[req].dueAt) + " 回报；请稍候。" };
        }
        if (!has(req)) {
          const msg = rule.requireMessages && rule.requireMessages[req];
          return { ok: false, message: msg || ("请先完成「" + getActionTitle(state, req) + "」，再决定去向。") };
        }
      }

      if (actionId === "discharge") {
        if (rule.observeMinutes !== undefined) {
          if (p.location !== "observation") return { ok: false, message: "请先转留观区，完成观察和复评后再评估出院。" };
          const observed = p.observedSince === null ? 0 : Math.max(0, state.time - p.observedSince);
          if (observed < rule.observeMinutes) {
            return { ok: false, message: "留观仅 " + observed + " 分钟，至少需 " + rule.observeMinutes + " 分钟并复评。继续观察，不要提前放行。" };
          }
        }
        if (rule.severityMax !== undefined && Math.round(p.severity) > rule.severityMax) {
          const msg = (rule.severityMessage || "病情指数仍为 X，未达到离院标准（需 ≤Y）。继续治疗并复评。")
            .replace("X", String(Math.round(p.severity))).replace("Y", String(rule.severityMax));
          return { ok: false, message: msg };
        }
        return { ok: true, message: "" };
      }

      let zone = null;
      if (actionId === "to_observation") {
        if (p.location === "observation") return { ok: false, message: "患者已在留观区。" };
        zone = "observation";
      } else if (actionId === "to_ward") {
        if (p.location === "ward") return { ok: false, message: "患者已在病房。" };
        zone = "ward";
      } else if (actionId === "to_icu") {
        if (p.location === "icu") return { ok: false, message: "患者已在重症监护室。" };
        zone = "icu";
      }

      if (rule.severityMax !== undefined && Math.round(p.severity) > rule.severityMax) {
        const msg = (rule.severityMessage || "病情仍不稳定（病情指数 X），不适合该去向。").replace("X", String(Math.round(p.severity)));
        return { ok: false, message: msg };
      }
      if (zone && !findFreeBed(state, zone)) {
        const z = dept.zones[zone];
        return { ok: false, message: z.name + "已满（" + z.capacity + "/" + z.capacity + "），请先腾出床位或选择其他去向。" };
      }
      return { ok: true, message: "" };
    }

    return { ok: true, message: "" };
  }

  function getActionStatus(state, p, actionId) {
    const action = ACTIONS[actionId];
    const flag = p.flags[actionId];
    if (flag && flag.status === "pending") {
      return { state: "pending", label: "待回报 · " + formatTime(flag.dueAt), pre: null, flag: flag };
    }
    if (flag && flag.status === "done" && !action.repeatable) {
      return { state: "done", label: "已完成 " + formatClock(flag.at), pre: null, flag: flag };
    }
    const pre = checkPrecondition(state, p, actionId);
    if (!pre.ok) return { state: "blocked", label: "暂不可执行", pre: pre, flag: flag };
    if (flag && flag.status === "done") return { state: "repeatable", label: "可再次执行", pre: pre, flag: flag };
    return { state: "available", label: "执行", pre: pre, flag: flag };
  }

  function composeMessage(role, why) {
    if (role === "core") return "推荐处置。" + why;
    if (role === "support") return "合理处置。" + why;
    if (role === "optional") return "可选处置，并非当前必需。" + why;
    if (role === "avoid") return "不推荐。" + why;
    return why;
  }

  function computeResult(state, p, actionId) {
    const disease = getDisease(p);
    const fn = disease.results ? disease.results[actionId] : null;
    if (typeof fn === "function") return fn(p, makeCtx(state, p));
    if (fn) return fn;
    return { summary: "结果已回报，未见明显异常。", detail: "" };
  }

  function pushResultFeedback(state, p, actionId, result) {
    const action = ACTIONS[actionId];
    const isConsult = action.kind === "consult";
    const role = isConsult ? "consult" : "result";
    const title = (isConsult ? "会诊意见" : "结果回报") + " · " + getActionTitle(state, actionId) + (result.critical ? "（危急）" : "");
    const fb = pushFeedback(state, {
      role: role,
      kind: "result",
      title: title,
      message: result.summary + (result.detail ? " " + result.detail : ""),
      mechanism: action.mechanism,
      delta: 0,
      actionId: actionId,
      patientId: p.id,
      patientName: p.name,
      critical: !!result.critical
    });
    if (result.critical) addEvent(state, "critical", "危急结果 · " + p.name + "：" + result.summary, p.id);
    return fb;
  }

  function completePending(state, p, actionId) {
    const flag = p.flags[actionId];
    const action = ACTIONS[actionId];
    if (!flag || flag.status !== "pending") return null;
    flag.status = "done";
    flag.resultAt = state.time;
    const result = computeResult(state, p, actionId);
    p.results[actionId] = result;
    addTimeline(p, state, "result", (action.kind === "consult" ? "会诊意见：" : "结果回报：") + result.summary);
    return pushResultFeedback(state, p, actionId, result);
  }

  function cancelPendingOrders(state, p, exceptActionId) {
    let cancelled = 0;
    Object.keys(p.flags).forEach(function (id) {
      if (id === exceptActionId) return;
      const f = p.flags[id];
      if (f && f.status === "pending") {
        f.status = "cancelled";
        cancelled += 1;
      }
    });
    if (cancelled > 0) addTimeline(p, state, "note", "未回报的检查/会诊已随交班转交接收科室，不再由" + getDepartment(state).shortName + "追踪结果。");
  }

  function resolveWithDisposition(state, p, actionId) {
    const dept = getDepartment(state);
    let newBed = null;
    if (actionId === "to_icu") newBed = findFreeBed(state, "icu");
    if (actionId === "to_ward") newBed = findFreeBed(state, "ward");
    p.bed = null;
    if (newBed) p.bed = newBed;
    p.resolvedAt = state.time;
    if (actionId === "activate_cath") {
      p.status = "transferred";
      p.location = "cathlab";
      p.outcome = "transferred";
      p.outcomeLabel = "启动导管室并转心内科";
    } else if (actionId === "to_icu") {
      p.status = "admitted";
      p.location = "icu";
      p.outcome = "admitted";
      const icuName = dept.zones.icu.name;
      p.outcomeLabel = /^[A-Za-z]/.test(icuName) ? "收入 " + icuName + " 继续监护" : "收入" + icuName + "继续监护";
    } else if (actionId === "to_ward") {
      p.status = "admitted";
      p.location = "ward";
      p.outcome = "admitted";
      p.outcomeLabel = "收入" + dept.zones.ward.name + "继续治疗";
    } else if (actionId === "discharge") {
      p.status = "discharged";
      p.location = "home";
      p.outcome = "discharged";
      p.outcomeLabel = "准予出院";
    }
    cancelPendingOrders(state, p, actionId);
    let text = "";
    if (actionId === "activate_cath") text = "启动导管室并转心内科，急诊处置完成。";
    else if (actionId === "to_icu") text = getActionTitle(state, actionId) + (newBed ? "（" + bedLabel(state, newBed) + "）" : "") + "，处置完成。";
    else if (actionId === "to_ward") text = getActionTitle(state, actionId) + (newBed ? "（" + bedLabel(state, newBed) + "）" : "") + "，处置完成。";
    else if (actionId === "discharge") text = "达到离院标准，准予出院并完成患者教育。";
    addTimeline(p, state, "disposition", text);
    addEvent(state, "disposition", p.name + "：" + p.outcomeLabel, p.id);
    return newBed;
  }

  function awardTiming(state, p, actionId) {
    const disease = getDisease(p);
    const raw = disease.timing ? disease.timing[actionId] : null;
    if (!raw || p.timing[actionId]) return [];
    const tiers = Array.isArray(raw) ? raw : [raw];
    const elapsed = Math.max(0, state.time - p.arrival);
    let hit = null;
    for (let i = 0; i < tiers.length; i += 1) {
      if (elapsed <= tiers[i].within) {
        hit = tiers[i];
        break;
      }
    }
    if (!hit) return [];
    const bonus = { within: hit.within, points: hit.points, label: hit.label, elapsed: elapsed };
    p.timing[actionId] = bonus;
    return [bonus];
  }

  function performAction(state, patientId, actionId) {
    if (state.ended) return { ok: false, message: "演练已结束，请查看复盘。" };
    const p = getPatient(state, patientId);
    if (!p) return { ok: false, message: "未找到该患者。" };
    const action = ACTIONS[actionId];
    if (!action) return { ok: false, message: "未找到该处置。" };
    if (!getDisease(p).plan[actionId]) return { ok: false, message: "该处置不适用于当前患者。" };
    const dept = getDepartment(state);
    const title = getActionTitle(state, actionId);

    const pre = checkPrecondition(state, p, actionId);
    if (!pre.ok) {
      state.counts.blocked += 1;
      const fb = pushFeedback(state, {
        role: "blocked", kind: "blocked", title: title, message: pre.message, mechanism: "", delta: 0,
        actionId: actionId, patientId: p.id, patientName: p.name
      });
      return { ok: false, feedback: fb, message: pre.message };
    }

    const evalResult = getEval(state, p, actionId);
    const role = evalResult.role;
    const previous = p.flags[actionId];
    const uses = (previous && previous.uses ? previous.uses : 0) + 1;
    const firstUse = uses === 1;
    const basePoints = firstUse ? evalResult.points : 0;
    const flag = {
      status: "pending",
      at: state.time,
      dueAt: state.time + (action.resolveIn || 0),
      uses: uses,
      helpful: role !== "avoid"
    };
    const feedbacks = [];
    let resultFeedback = null;
    let pendingEta = null;

    if (action.kind === "exam" || action.kind === "consult") {
      if ((action.resolveIn || 0) > 0) {
        p.flags[actionId] = flag;
        pendingEta = flag.dueAt;
        addTimeline(p, state, "order", "开具「" + title + "」，预计 " + formatTime(flag.dueAt) + " 回报。");
      } else {
        flag.status = "done";
        flag.resultAt = state.time;
        flag.dueAt = state.time;
        p.flags[actionId] = flag;
        addTimeline(p, state, "order", "完成「" + title + "」。");
        const result = computeResult(state, p, actionId);
        p.results[actionId] = result;
        addTimeline(p, state, "result", (action.kind === "consult" ? "会诊意见：" : "结果回报：") + result.summary);
      }
    } else if (actionId === "to_observation") {
      const newBed = findFreeBed(state, "observation");
      if (!newBed) return { ok: false, message: "留观区已满，无法转留观。" };
      p.bed = newBed;
      p.location = "observation";
      p.observedSince = state.time;
      flag.status = "done";
      p.flags[actionId] = flag;
      addTimeline(p, state, "disposition", getActionTitle(state, actionId) + "（" + bedLabel(state, newBed) + "），开始留观复评。");
      addEvent(state, "disposition", p.name + "：" + getActionTitle(state, actionId) + "（" + bedLabel(state, newBed) + "）", p.id);
    } else if (action.group === "disposition") {
      flag.status = "done";
      p.flags[actionId] = flag;
      resolveWithDisposition(state, p, actionId);
    } else {
      flag.status = "done";
      p.flags[actionId] = flag;
      addTimeline(p, state, "action", "执行「" + title + "」。");
    }

    const timing = firstUse ? awardTiming(state, p, actionId) : [];
    const timingPoints = timing.reduce(function (sum, t) { return sum + t.points; }, 0);
    const totalDelta = basePoints + timingPoints;
    if (firstUse) {
      state.counts[role] = (state.counts[role] || 0) + 1;
      if (role === "avoid") p.avoidDone.push(actionId);
    }
    if (timing.length) state.counts.timing += 1;
    addScore(state, basePoints, "decision");
    if (timingPoints) addScore(state, timingPoints, "timing");
    p.points += totalDelta;
    p.decisions.push({ actionId: actionId, title: title, role: role, points: totalDelta, time: state.time, firstUse: firstUse });

    let message = composeMessage(role, evalResult.why);
    if (pendingEta !== null) message += " 已开具，预计 " + formatTime(pendingEta) + " 回报；等待结果期间可继续其他评估与处置。";
    const actionFeedback = pushFeedback(state, {
      role: role, kind: "action", title: title, message: message, mechanism: action.mechanism,
      timing: timing, delta: totalDelta, actionId: actionId, patientId: p.id, patientName: p.name, group: action.group
    });
    feedbacks.push(actionFeedback);

    if (pendingEta === null && (action.kind === "exam" || action.kind === "consult")) {
      const result = p.results[actionId];
      if (result) {
        resultFeedback = pushResultFeedback(state, p, actionId, result);
        feedbacks.push(resultFeedback);
      }
    }
    return {
      ok: true,
      feedback: resultFeedback || actionFeedback,
      feedbacks: feedbacks,
      actionFeedback: actionFeedback,
      eval: evalResult,
      timing: timing,
      delta: totalDelta
    };
  }

  function receivePatient(state, patientId) {
    if (state.ended) return { ok: false, message: "演练已结束，请查看复盘。" };
    const p = getPatient(state, patientId);
    if (!p) return { ok: false, message: "未找到该患者。" };
    if (p.status !== "waiting") return { ok: false, message: "该患者已接诊或已完成处置。" };
    const bed = findFreeBed(state, "clinic");
    const dept = getDepartment(state);
    if (!bed) {
      state.counts.blocked += 1;
      const msg = dept.zones.clinic.name + "已满（" + dept.zones.clinic.capacity + "/" + dept.zones.clinic.capacity + "）。先完成一位在治患者的去向，腾出诊室后再接诊。";
      const fb = pushFeedback(state, {
        role: "blocked", kind: "blocked", title: "接诊 · " + p.name, message: msg, mechanism: "", delta: 0,
        patientId: p.id, patientName: p.name
      });
      return { ok: false, message: msg, feedback: fb };
    }
    p.bed = bed;
    p.location = "clinic";
    p.status = "active";
    p.seenAt = state.time;
    addTimeline(p, state, "receive", "接诊，进入" + bedLabel(state, bed) + "；开始评估与处置。");
    addEvent(state, "receive", p.name + " 已接诊（" + bedLabel(state, bed) + "）", p.id);
    return { ok: true, bed: bed, message: "已接诊 " + p.name + "，进入" + bedLabel(state, bed) + "。" };
  }

  function progressOneMinute(state, p) {
    if (p.status !== "waiting" && p.status !== "active") return;
    const disease = getDisease(p);
    const before = p.severity;
    const target = getTarget(p, makeCtx(state, p));
    p.severity = clamp(p.severity + clamp(target - p.severity, -disease.approach, disease.approach), 0, 100);

    if (p.severity >= 85 && !p.warned.high) {
      p.warned.high = true;
      const msg = p.name + " 病情恶化，病情指数 " + Math.round(p.severity) + "。请立即评估并优先处置。";
      addEvent(state, "alert", msg, p.id);
      addTimeline(p, state, "alert", "病情恶化，病情指数升至 " + Math.round(p.severity) + "。");
      pushFeedback(state, {
        role: "event", kind: "alert", title: "病情恶化 · " + p.name,
        message: msg + " 不要继续等待；先处理威胁生命的问题。", mechanism: "", delta: 0,
        patientId: p.id, patientName: p.name, critical: true
      });
    }
    if (p.severity >= 99.5) {
      p.criticalMinutes += 1;
      if (!p.warned.critical) {
        p.warned.critical = true;
        addTimeline(p, state, "alert", "病情危重，进入抢救窗口。");
        addEvent(state, "alert", p.name + " 病情危重，需立即抢救。", p.id);
      }
      if (p.criticalMinutes >= 20) {
        resolveCritical(state, p);
        return;
      }
    } else {
      p.criticalMinutes = 0;
    }
    if (p.disease === "dka") {
      const labs = getLabs(p, state.time);
      if (labs && labs.k < 3.3 && !p.warned.lowK) {
        p.warned.lowK = true;
        const msg = "危急值：血钾 " + labs.k + " mmol/L（<3.3）。请立即评估补钾，必要时复查心电图。";
        addEvent(state, "critical", p.name + "：" + msg, p.id);
        addTimeline(p, state, "alert", msg);
        pushFeedback(state, {
          role: "event", kind: "alert", title: "危急值 · 低钾血症", message: msg,
          mechanism: "胰岛素和补液使钾向细胞内转移。低钾可导致心律失常和呼吸肌无力。",
          delta: 0, patientId: p.id, patientName: p.name, critical: true
        });
      }
    }
    if (p.severity < before - 0.05 && p.severity <= 25 && !p.warned.recovered) {
      p.warned.recovered = true;
      addTimeline(p, state, "note", "病情明显好转，病情指数降至 " + Math.round(p.severity) + "，进入复评阶段。");
    }
  }

  function resolveCritical(state, p) {
    p.bed = null;
    p.status = "critical";
    p.location = "deceased";
    p.outcome = "critical";
    p.outcomeLabel = "病情危重，抢救无效";
    p.resolvedAt = state.time;
    p.criticalMinutes = 0;
    cancelPendingOrders(state, p, null);
    addTimeline(p, state, "critical", "病情持续危重，虽经抢救仍未能稳定，抢救无效。");
    addEvent(state, "critical", p.name + " 抢救无效：" + getDisease(p).name + " 进展。", p.id);
    addScore(state, -20, "decision");
    p.points -= 20;
    pushFeedback(state, {
      role: "event", kind: "alert", title: "抢救无效 · " + p.name,
      message: p.name + " 因「" + getDisease(p).name + "」病情持续进展，错失最佳干预窗口。复盘时请重点回看：哪些处置被延误，哪些预警被忽略。",
      mechanism: "", delta: -20, patientId: p.id, patientName: p.name, critical: true
    });
  }

  function getShiftBoundary(state, time) {
    const dept = getDepartment(state);
    for (let i = 0; i < dept.shifts.length; i += 1) {
      if (dept.shifts[i].end === time && time < dept.endTime) return dept.shifts[i].id;
    }
    return null;
  }

  function advance(state, minutes, options) {
    options = options || {};
    const dept = getDepartment(state);
    if (state.ended) return { minutesAdvanced: 0, newArrivals: [], stoppedByShift: null, ended: true, newEvents: [], newFeedback: [] };
    const startTime = state.time;
    const eventStart = state.events.length;
    const feedbackStart = state.feedback.length;
    const newArrivals = [];
    let stoppedByShift = null;
    const amount = Math.max(0, Math.floor(minutes || 0));
    const target = Math.min(state.time + amount, dept.endTime);

    while (state.time < target) {
      state.time += 1;
      for (let i = 0; i < state.cases.length; i += 1) {
        const def = state.cases[i];
        if (def.arrival === state.time && !getPatient(state, def.id)) {
          const p = addPatient(state, def);
          newArrivals.push(p.id);
        }
      }
      const snapshot = state.patients.slice();
      for (let i = 0; i < snapshot.length; i += 1) {
        const p = snapshot[i];
        if (p.status !== "active" && p.status !== "waiting") continue;
        const ids = Object.keys(p.flags);
        for (let j = 0; j < ids.length; j += 1) {
          const f = p.flags[ids[j]];
          if (f && f.status === "pending" && f.dueAt <= state.time) completePending(state, p, ids[j]);
        }
      }
      const progressing = state.patients.slice();
      for (let i = 0; i < progressing.length; i += 1) {
        const p = progressing[i];
        if (p.status === "waiting" || p.status === "active") progressOneMinute(state, p);
      }
      const boundary = getShiftBoundary(state, state.time);
      if (boundary !== null) {
        stoppedByShift = boundary;
        break;
      }
      if (options.stopAtArrival && newArrivals.length > 0) break;
      if (state.time >= dept.endTime) {
        state.ended = true;
        addEvent(state, "sim_end", "24 小时演练结束，进入复盘。");
        break;
      }
    }
    if (state.time >= dept.endTime && !state.ended) {
      state.ended = true;
      addEvent(state, "sim_end", "24 小时演练结束，进入复盘。");
    }
    return {
      minutesAdvanced: state.time - startTime,
      newArrivals: newArrivals,
      stoppedByShift: stoppedByShift,
      ended: state.ended,
      newEvents: state.events.slice(eventStart),
      newFeedback: state.feedback.slice(feedbackStart)
    };
  }

  function advanceToNextEvent(state) {
    if (state.ended) return advance(state, 0);
    const dept = getDepartment(state);
    let next = dept.endTime;
    for (let i = 0; i < state.cases.length; i += 1) {
      const def = state.cases[i];
      if (def.arrival > state.time && !getPatient(state, def.id)) next = Math.min(next, def.arrival);
    }
    for (let i = 0; i < dept.shifts.length; i += 1) {
      const end = dept.shifts[i].end;
      if (end > state.time && end < dept.endTime) next = Math.min(next, end);
    }
    let delta = Math.max(1, next - state.time);
    const anyActive = state.patients.some(function (p) { return p.status === "waiting" || p.status === "active"; });
    if (anyActive) delta = Math.min(delta, 20);
    return advance(state, delta, { stopAtArrival: true });
  }

  function getNextArrival(state) {
    for (let i = 0; i < state.cases.length; i += 1) {
      const def = state.cases[i];
      if (def.arrival > state.time && !getPatient(state, def.id)) return def;
    }
    return null;
  }

  function getStats(state) {
    const dept = getDepartment(state);
    const beds = {};
    dept.zoneOrder.forEach(function (zoneId) {
      const zone = dept.zones[zoneId];
      const list = [];
      for (let i = 1; i <= zone.capacity; i += 1) {
        const id = bedId(zoneId, i);
        const occupant = state.patients.find(function (p) { return p.bed === id; }) || null;
        list.push({
          id: id,
          label: bedLabel(state, id),
          occupied: !!occupant,
          patientId: occupant ? occupant.id : null,
          patientName: occupant ? occupant.name : null,
          status: occupant ? occupant.status : null
        });
      }
      beds[zoneId] = {
        id: zoneId,
        name: zone.name,
        shortName: zone.shortName,
        kind: zone.kind,
        description: zone.description,
        capacity: zone.capacity,
        used: list.filter(function (b) { return b.occupied; }).length,
        beds: list
      };
    });
    const waiting = state.patients.filter(function (p) { return p.status === "waiting"; });
    const active = state.patients.filter(function (p) { return p.status === "active"; });
    const admitted = state.patients.filter(function (p) { return p.status === "admitted"; });
    const completed = state.patients.filter(function (p) { return FINAL_STATUSES.indexOf(p.status) !== -1; });
    const shift = getShift(state, state.time);
    const nextArrival = getNextArrival(state);
    return {
      department: dept,
      beds: beds,
      waitingCount: waiting.length,
      activeCount: active.length,
      admittedCount: admitted.length,
      completedCount: completed.length,
      totalCases: state.cases.length,
      arrivedCount: state.patients.length,
      shift: shift,
      shiftRemaining: Math.max(0, shift.end - state.time),
      nextArrival: nextArrival,
      nextArrivalIn: nextArrival ? nextArrival.arrival - state.time : null,
      score: state.score
    };
  }

  function getDiagnosisVisible(state, p) {
    if (p.seenAt === null) return false;
    const disease = getDisease(p);
    if (!disease.revealOn || disease.revealOn.length === 0) return true;
    return disease.revealOn.some(function (id) { return isDone(p, id); });
  }

  function getNextHint(state, patientId) {
    const p = getPatient(state, patientId);
    if (!p) return "选择一位患者开始评估。";
    const dept = getDepartment(state);
    const disease = getDisease(p);
    if (p.status === "waiting") {
      const bed = findFreeBed(state, "clinic");
      if (!bed) return dept.zones.clinic.name + "已满（" + dept.zones.clinic.capacity + "/" + dept.zones.clinic.capacity + "）。先完成一位在治患者的去向，腾出诊室后再接诊 " + p.name + "。";
      return "立即接诊 " + p.name + "：" + TRIAGE[p.triage].label + "，" + p.complaint + "。接诊后才能开立检查与处置。";
    }
    if (p.status !== "active") return "已完成" + dept.shortName + "处置：" + p.outcomeLabel + "。可接诊下一位患者，或推进时间观察其他患者。";
    for (let i = 0; i < disease.hintOrder.length; i += 1) {
      const actionId = disease.hintOrder[i];
      const flag = p.flags[actionId];
      if (flag && flag.status === "pending") {
        const pendingEval = getEval(state, p, actionId);
        if (pendingEval && pendingEval.role === "core") {
          return "「" + getActionTitle(state, actionId) + "」正在回报中，预计 " + formatTime(flag.dueAt) + " 回报。结果出来后再决定下一步，不要提前放行。";
        }
        continue;
      }
      if (flag && flag.status === "done") continue;
      if (actionId === "to_icu" && p.location === "observation" && disease.dispositionRules && disease.dispositionRules.discharge && !disease.dispositionRules.discharge.blocked) continue;
      const evalResult = getEval(state, p, actionId);
      if (!evalResult || evalResult.role === "avoid") continue;
      const pre = checkPrecondition(state, p, actionId);
      if (!pre.ok) return pre.message;
      return "建议下一步：" + getActionTitle(state, actionId) + "。" + evalResult.why;
    }
    return "核心处置已完成。继续观察病情变化，推进时间并完成复评。";
  }

  function getActionsForPatient(state, p) {
    const disease = getDisease(p);
    return Object.keys(disease.plan).map(function (actionId) {
      return {
        action: ACTIONS[actionId],
        title: getActionTitle(state, actionId),
        eval: getEval(state, p, actionId),
        status: getActionStatus(state, p, actionId)
      };
    });
  }

  function getKnownResults(state, p) {
    const disease = getDisease(p);
    const out = [];
    Object.keys(disease.plan).forEach(function (actionId) {
      if (p.results[actionId]) {
        const flag = p.flags[actionId];
        out.push({
          actionId: actionId,
          title: getActionTitle(state, actionId),
          kind: ACTIONS[actionId].kind,
          group: ACTIONS[actionId].group,
          result: p.results[actionId],
          time: flag && flag.resultAt ? flag.resultAt : flag ? flag.at : state.time
        });
      }
    });
    return out;
  }

  function getMissedCore(state, p) {
    const disease = getDisease(p);
    const out = [];
    const resolved = FINAL_STATUSES.indexOf(p.status) !== -1;
    Object.keys(disease.plan).forEach(function (actionId) {
      const action = ACTIONS[actionId];
      if (resolved && action.group === "disposition") return;
      const evalResult = getEval(state, p, actionId);
      if (!evalResult || evalResult.role !== "core") return;
      const flag = p.flags[actionId];
      if (!flag || flag.status !== "done") out.push({ actionId: actionId, title: getActionTitle(state, actionId), why: evalResult.why });
    });
    return out;
  }

  function getCoreDone(state, p) {
    const out = [];
    const seen = {};
    (p.decisions || []).forEach(function (d) {
      if (d.firstUse && d.role === "core" && !seen[d.actionId]) {
        seen[d.actionId] = true;
        out.push({ actionId: d.actionId, title: d.title });
      }
    });
    return out;
  }

  function gradeFor(state) {
    const dept = getDepartment(state);
    const thresholds = dept.gradeThresholds || DATA.GRADE_THRESHOLDS;
    const standardCount = (dept.casesPerShift || []).reduce(function (sum, n) { return sum + n; }, 0) || state.cases.length || 1;
    const scale = (state.cases.length || standardCount) / standardCount;
    if (state.score >= thresholds.S * scale) return "S";
    if (state.score >= thresholds.A * scale) return "A";
    if (state.score >= thresholds.B * scale) return "B";
    return "C";
  }

  function outcomeText(p) {
    if (p.status === "waiting") return "尚未接诊";
    if (p.status === "active") return "仍在处置中";
    if (p.status === "critical") return "病情持续进展，虽经抢救仍未能稳定";
    if (p.status === "admitted") return p.outcomeLabel + "，继续治疗";
    if (p.status === "transferred") return p.outcomeLabel + "，完成再灌注交接";
    if (p.status === "discharged") return p.outcomeLabel + "，完成患者教育";
    return p.outcomeLabel || "未完成处置";
  }

  function getDebrief(state) {
    const dept = getDepartment(state);
    const arrived = state.patients.slice().sort(function (a, b) { return a.arrival - b.arrival; });
    const unresolved = arrived.filter(function (p) { return p.status === "waiting" || p.status === "active"; });
    const notArrived = state.cases.filter(function (c) { return !getPatient(state, c.id); });
    const completed = arrived.filter(function (p) { return FINAL_STATUSES.indexOf(p.status) !== -1; });
    const grade = gradeFor(state);
    const summaryByGrade = {
      S: "值班节奏稳健，关键处置及时，能够识别并优先处理高危患者。",
      A: "整体处置准确，少数环节仍有优化空间。回看时效与遗漏项，可以更接近理想路径。",
      B: "完成了基本流程，但关键动作或时效仍有遗漏。建议重点复习高危患者的优先处置顺序。",
      C: "本次演练有较多关键处置遗漏或延误。建议重新演练：先识别高危患者，再按轻重缓急安排检查、治疗与去向。"
    };
    const advice = [];
    arrived.forEach(function (p) {
      const missed = getMissedCore(state, p);
      if (missed.length > 0) advice.push(p.name + "：遗漏核心处置「" + missed[0].title + "」" + (missed.length > 1 ? "等 " + missed.length + " 项" : "") + "。");
      if (p.avoidDone.length > 0) {
        const firstAvoid = ACTIONS[p.avoidDone[0]];
        advice.push(p.name + "：执行了不推荐处置「" + getActionTitle(state, p.avoidDone[0]) + "」，复盘其适应证与资源影响。");
      }
    });
    if (unresolved.length > 0) advice.push("仍有 " + unresolved.length + " 位患者未完成处置，注意在交班前完成评估与去向决定。");
    if (advice.length === 0) advice.push("关键处置完整，时效与资源使用良好。可以尝试在更短时间内完成同样高质量的处置。");

    const patientRows = arrived.map(function (p) {
      const disease = getDisease(p);
      return {
        id: p.id, name: p.name, age: p.age, sex: p.sex, triage: p.triage, complaint: p.complaint,
        diagnosis: disease.name, shortDiagnosis: disease.shortName, diagnosisRevealed: getDiagnosisVisible(state, p),
        arrival: p.arrival, seenAt: p.seenAt, resolvedAt: p.resolvedAt, status: p.status,
        outcomeLabel: p.status === "waiting" || p.status === "active" ? "未完成处置" : (p.outcomeLabel || "未完成处置"),
        outcomeText: outcomeText(p), severity: Math.round(p.severity), points: Math.round(p.points || 0),
        coreDone: getCoreDone(state, p), missedCore: getMissedCore(state, p),
        avoidDone: p.avoidDone.map(function (id) { return { actionId: id, title: getActionTitle(state, id) }; }),
        takeaway: disease.takeaway
      };
    });

    return {
      departmentId: dept.id, departmentName: dept.name, grade: grade,
      gradeTitle: { S: "值班明星", A: "稳健住院医", B: "需要更多练习", C: "建议重新演练" }[grade],
      gradeSummary: summaryByGrade[grade], score: state.score, decisionScore: state.scores.decision,
      timingScore: state.scores.timing, counts: Object.assign({}, state.counts), completedCount: completed.length,
      arrivedCount: arrived.length, totalCases: state.cases.length, unresolvedCount: unresolved.length,
      notArrivedCount: notArrived.length, unresolvedNames: unresolved.map(function (p) { return p.name; }),
      patients: patientRows, advice: advice.slice(0, 6),
      endedEarly: !state.ended && (unresolved.length > 0 || notArrived.length > 0), time: state.time,
      gradeThresholds: dept.gradeThresholds
    };
  }

  function moveBed(state, patientId, targetBedId) {
    const p = getPatient(state, patientId);
    if (!p) return { ok: false, message: "未找到该患者。" };
    if (!p.bed) return { ok: false, message: "该患者当前没有床位，无法换床。" };
    if (p.bed === targetBedId) return { ok: false, message: "患者已经在该床位。" };
    const dept = getDepartment(state);
    const fromZone = p.bed.split("-")[0];
    const toParts = String(targetBedId).split("-");
    const toZone = toParts[0];
    const toIndex = Number(toParts[1]);
    if (fromZone !== toZone) return { ok: false, message: "只能在同一区域内换床；跨区域请使用转区/收治操作。" };
    const zone = dept.zones[toZone];
    if (!zone || !Number.isInteger(toIndex) || toIndex < 1 || toIndex > zone.capacity) return { ok: false, message: "目标床位不存在。" };
    if (occupiedBeds(state)[targetBedId]) return { ok: false, message: "目标床位已被占用。" };
    const oldBed = p.bed;
    p.bed = targetBedId;
    addTimeline(p, state, "note", "由 " + bedLabel(state, oldBed) + " 调至 " + bedLabel(state, targetBedId) + "（同区域换床）。");
    addEvent(state, "disposition", p.name + "：由 " + bedLabel(state, oldBed) + " 换至 " + bedLabel(state, targetBedId), p.id);
    return { ok: true, message: "已将 " + p.name + " 从 " + bedLabel(state, oldBed) + " 换至 " + bedLabel(state, targetBedId) + "。" };
  }

  return {
    createState: createState,
    advance: advance,
    advanceToNextEvent: advanceToNextEvent,
    receivePatient: receivePatient,
    performAction: performAction,
    getPatient: getPatient,
    getDisease: getDisease,
    getDepartment: getDepartment,
    getActionTitle: getActionTitle,
    getEval: getEval,
    checkPrecondition: checkPrecondition,
    getActionStatus: getActionStatus,
    getActionsForPatient: getActionsForPatient,
    getVitals: getVitals,
    getLabs: getLabs,
    getStats: getStats,
    getShift: getShift,
    getNextArrival: getNextArrival,
    getNextHint: getNextHint,
    getDiagnosisVisible: getDiagnosisVisible,
    getKnownResults: getKnownResults,
    getMissedCore: getMissedCore,
    getCoreDone: getCoreDone,
    getDebrief: getDebrief,
    gradeFor: gradeFor,
    formatClock: formatClock,
    formatTime: formatTime,
    formatDuration: formatDuration,
    dayNumber: dayNumber,
    bedLabel: bedLabel,
    findFreeBed: findFreeBed,
    occupiedBeds: occupiedBeds,
    moveBed: moveBed,
    getShiftScore: function (state, shiftId) { return state.shiftScores[shiftId] || 0; },
    DEPARTMENTS: DATA.DEPARTMENTS
  };
});
