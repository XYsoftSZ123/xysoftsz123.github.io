const test = require("node:test");
const assert = require("node:assert/strict");
const ER = require("../engine.js");
const DATA = require("../data.js");
const VISUALS = require("../visuals.js");

function advanceTo(state, target) {
  let guard = 0;
  while (state.time < target && !state.ended && guard < 3000) {
    const r = ER.advance(state, Math.min(10, target - state.time));
    if (r.minutesAdvanced === 0) break;
    guard += 1;
  }
}

function solveCase(deptId, caseDef) {
  const state = ER.createState({ departmentId: deptId, seed: 1, caseIds: [caseDef.id] });
  advanceTo(state, state.cases[0].arrival);
  const received = ER.receivePatient(state, caseDef.id);
  assert.equal(received.ok, true, caseDef.id + " receive: " + received.message);
  const p = ER.getPatient(state, caseDef.id);
  const disease = ER.getDisease(p);
  const usedOnce = new Set();
  let guard = 0;
  while (p.status === "active" && guard < 400) {
    let acted = false;
    const pendingCore = disease.hintOrder.some(function (id) {
      return p.flags[id] && p.flags[id].status === "pending" && ER.getEval(state, p, id).role === "core";
    });
    for (const actionId of disease.hintOrder) {
      const st = ER.getActionStatus(state, p, actionId);
      if (st.state !== "available" && st.state !== "repeatable") continue;
      if (st.state === "repeatable" || usedOnce.has(actionId)) continue;
      if (pendingCore && ["to_observation", "to_ward", "to_icu", "activate_cath", "discharge"].includes(actionId)) continue;
      const ev = ER.getEval(state, p, actionId);
      if (!ev || ev.role === "avoid") continue;
      const r = ER.performAction(state, p.id, actionId);
      assert.equal(r.ok, true, caseDef.id + "/" + actionId + ": " + r.message);
      usedOnce.add(actionId);
      acted = true;
      break;
    }
    if (!acted) {
      if (state.ended) break;
      ER.advance(state, 5);
    }
    guard += 1;
  }
  advanceTo(state, ER.getDepartment(state).endTime);
  return { state, p, debrief: ER.getDebrief(state) };
}

test("科室配置：七个科室、病例池、床位和 ICU 名称", () => {
  const depts = DATA.DEPARTMENTS;
  assert.deepEqual(Object.keys(depts), ["emergency", "respiratory", "cardiology", "gastroenterology", "general_surgery", "infectious", "pccm"]);
  assert.equal(depts.emergency.casePool.length, 22);
  assert.equal(depts.respiratory.casePool.length, 16);
  assert.equal(depts.cardiology.casePool.length, 20);
  assert.equal(depts.gastroenterology.casePool.length, 18);
  assert.equal(depts.general_surgery.casePool.length, 18);
  assert.equal(depts.infectious.casePool.length, 18);
  assert.equal(depts.pccm.casePool.length, 18);
  assert.deepEqual(depts.emergency.casesPerShift, [3, 3, 2]);
  assert.deepEqual(depts.respiratory.casesPerShift, [2, 2, 2]);
  assert.deepEqual(depts.cardiology.casesPerShift, [2, 2, 2]);
  assert.deepEqual(depts.gastroenterology.casesPerShift, [2, 2, 2]);
  assert.deepEqual(depts.general_surgery.casesPerShift, [2, 2, 2]);
  assert.deepEqual(depts.infectious.casesPerShift, [2, 2, 2]);
  assert.deepEqual(depts.pccm.casesPerShift, [3, 3, 3]);
  assert.equal(depts.emergency.zones.icu.name, "EICU");
  assert.equal(depts.respiratory.zones.icu.name, "RICU");
  assert.equal(depts.cardiology.zones.icu.name, "CCU");
  assert.equal(depts.gastroenterology.zones.icu.name, "消化ICU");
  assert.equal(depts.general_surgery.zones.icu.name, "SICU");
  assert.equal(depts.infectious.zones.icu.name, "感染ICU");
  assert.equal(depts.pccm.zones.icu.name, "RICU");
  assert.equal(depts.pccm.zones.icu.capacity, 4);
  assert.equal(depts.pccm.difficulty, "高难");
  assert.equal(depts.respiratory.zones.clinic.capacity, 2);
  assert.equal(depts.cardiology.zones.observation.name, "胸痛留观");
  for (const dept of Object.values(depts)) {
    assert.equal(new Set(dept.casePool.map((c) => c.id)).size, dept.casePool.length, "case ids unique in " + dept.id);
    for (const c of dept.casePool) {
      assert.ok(DATA.DISEASES[c.disease], "missing disease " + c.disease);
      assert.ok(c.id && c.name && c.complaint, "case metadata incomplete");
    }
    for (const d of new Set(dept.casePool.map((c) => c.disease))) {
      const disease = DATA.DISEASES[d];
      assert.ok(disease.target && disease.history && disease.exam && disease.takeaway, "disease incomplete " + d);
      assert.ok(disease.hintOrder && disease.hintOrder.length > 0, "hintOrder missing " + d);
      assert.ok(disease.dispositionRules, "dispositionRules missing " + d);
      for (const actionId of Object.keys(disease.plan)) {
        assert.ok(DATA.ACTIONS[actionId], "unknown action " + actionId + " in " + d);
        assert.ok(DATA.ACTIONS[actionId].mechanism, "missing mechanism " + actionId);
      }
    }
  }
  assert.equal(Object.keys(DATA.ACTIONS).length, 104);
  assert.equal(Object.keys(DATA.DISEASES).length, 40);
  assert.equal(Object.values(depts).reduce((sum, d) => sum + d.casePool.length, 0), 130);
  const dkaState = ER.createState({ departmentId: "emergency", seed: 1, caseIds: ["er_dka_2"] });
  advanceTo(dkaState, dkaState.cases[0].arrival);
  assert.equal(ER.receivePatient(dkaState, "er_dka_2").ok, true);
  assert.match(ER.getPatient(dkaState, "er_dka_2").history, /胰岛素泵/);
  assert.match(ER.getPatient(dkaState, "er_dka_2").exam, /烂苹果味/);
});

test("随机刷新：每轮抽取数量、班次分布、紧急病例与到达时间", () => {
  const signatures = new Set();
  for (let seed = 1; seed <= 30; seed += 1) {
    for (const dept of Object.values(DATA.DEPARTMENTS)) {
      const state = ER.createState({ departmentId: dept.id, seed: seed });
      const total = dept.casesPerShift.reduce((a, b) => a + b, 0);
      assert.equal(state.cases.length, total, dept.id + " count");
      assert.equal(new Set(state.cases.map((c) => c.id)).size, total, "case ids unique");
      assert.equal(new Set(state.cases.map((c) => c.arrival)).size, total, "arrival times unique");
      assert.equal(state.cases.some((c) => c.triage <= 2), true, dept.id + " should include urgent case");
      const shifts = [0, 0, 0];
      for (const c of state.cases) {
        const s = dept.shifts[c.shift];
        assert.ok(c.arrival > s.start && c.arrival < s.end, "arrival within shift: " + c.id + " " + c.arrival);
        shifts[c.shift] += 1;
      }
      assert.deepEqual(shifts, dept.casesPerShift, dept.id + " shift distribution");
      signatures.add(dept.id + ":" + state.cases.map((c) => c.id).sort().join(","));
    }
  }
  assert.ok(signatures.size > 15, "random seeds should produce varied case sets");
  const a = ER.createState({ departmentId: "emergency", seed: 101 });
  const b = ER.createState({ departmentId: "emergency", seed: 101 });
  assert.deepEqual(a.cases, b.cases, "same seed is reproducible");
  const c = ER.createState({ departmentId: "emergency", seed: 102 });
  assert.notDeepEqual(a.cases, c.cases, "different seeds should differ");
});

test("全部 40 个病种都能在各自科室完成核心处置并进入终态", () => {
  for (const dept of Object.values(DATA.DEPARTMENTS)) {
    const seen = new Set();
    for (const caseDef of dept.casePool) {
      if (seen.has(caseDef.disease)) continue;
      seen.add(caseDef.disease);
      const { p, debrief } = solveCase(dept.id, caseDef);
      assert.ok(["admitted", "transferred", "discharged"].includes(p.status), dept.id + "/" + caseDef.disease + " ended as " + p.status);
      assert.deepEqual(debrief.patients[0].missedCore, [], dept.id + "/" + caseDef.disease + " missed core");
      assert.deepEqual(debrief.patients[0].avoidDone, [], dept.id + "/" + caseDef.disease + " avoid done");
      assert.ok(debrief.score > 0, dept.id + "/" + caseDef.disease + " score");
    }
  }
});

test("科室专属 ICU 名称和去向标签会进入处置反馈与结局", () => {
  const resp = DATA.DEPARTMENTS.respiratory;
  const aecopd = resp.casePool.find((c) => c.disease === "aecopd" && c.id === "resp_aecopd_2");
  const { p, state } = solveCase("respiratory", aecopd);
  assert.equal(ER.getActionTitle(state, "to_icu"), "转 RICU");
  assert.equal(ER.getActionTitle(state, "to_ward"), "收入呼吸病房");
  assert.ok(p.outcomeLabel.includes("呼吸病房") || p.outcomeLabel.includes("RICU"));
  const card = DATA.DEPARTMENTS.cardiology;
  assert.equal(card.actionLabels.to_icu, "转 CCU 监护");
  assert.equal(card.actionLabels.to_ward, "收入心内科病房");
  assert.equal(DATA.DEPARTMENTS.gastroenterology.actionLabels.to_icu, "转消化ICU");
  assert.equal(DATA.DEPARTMENTS.general_surgery.actionLabels.to_icu, "转 SICU");
  assert.equal(DATA.DEPARTMENTS.infectious.actionLabels.to_icu, "转感染ICU");
  assert.equal(DATA.DEPARTMENTS.pccm.actionLabels.to_icu, "转 RICU");
});

test("床位的同区域换床、占用拦截和跨区域拦截", () => {
  const state = ER.createState({ departmentId: "emergency", seed: 2, caseIds: ["p2", "p3"] });
  advanceTo(state, state.cases[0].arrival);
  const first = state.cases[0];
  assert.equal(ER.receivePatient(state, first.id).ok, true);
  const p = ER.getPatient(state, first.id);
  const otherClinicBed = p.bed === "clinic-1" ? "clinic-2" : "clinic-1";
  const moved = ER.moveBed(state, p.id, otherClinicBed);
  assert.equal(moved.ok, true, moved.message);
  assert.equal(p.bed, otherClinicBed);
  assert.match(p.timeline[p.timeline.length - 1].text, /调至/);
  const cross = ER.moveBed(state, p.id, "ward-1");
  assert.equal(cross.ok, false);
  assert.match(cross.message, /同一区域/);
  // 占用同一张床的第二位患者会被拦截
  advanceTo(state, state.cases[1].arrival);
  const second = state.cases[1];
  assert.equal(ER.receivePatient(state, second.id).ok, true);
  const p2 = ER.getPatient(state, second.id);
  const occupied = ER.moveBed(state, p2.id, p.bed);
  assert.equal(occupied.ok, false);
  assert.match(occupied.message, /已被占用/);
});

test("报告可视化：关键结果带 visual 字段，生成器可输出 SVG", () => {
  assert.ok(VISUALS.kinds.length >= 10);
  for (const kind of VISUALS.kinds) {
    const svg = VISUALS.render(kind, { pre: 58, post: 76 }, kind);
    assert.match(svg, /^<svg /);
    assert.match(svg, /<\/svg>$/);
    assert.ok(svg.length > 800, "visual should have real content: " + kind);
    assert.ok(!svg.includes("undefined"), "visual should not contain undefined: " + kind);
  }
  const state = ER.createState({ departmentId: "emergency", seed: 3, caseIds: ["p1"] });
  advanceTo(state, state.cases[0].arrival);
  ER.receivePatient(state, "p1");
  ER.performAction(state, "p1", "ecg12");
  const p = ER.getPatient(state, "p1");
  const known = ER.getKnownResults(state, p);
  const ecg = known.find((k) => k.actionId === "ecg12");
  assert.ok(ecg);
  assert.equal(ecg.result.visual, "ecg-stemi");
  assert.ok(ecg.result.visualTitle.includes("STEMI"));
});

test("特色操作与高难 PCCM 配置", () => {
  const pccm = DATA.DEPARTMENTS.pccm;
  assert.equal(pccm.difficulty, "高难");
  assert.equal(pccm.zones.icu.name, "RICU");
  assert.equal(pccm.zones.icu.capacity, 4);
  assert.equal(pccm.casePool.length, 18);
  assert.deepEqual(pccm.casesPerShift, [3, 3, 3]);
  const specialtyActions = [
    "intubation_ventilation", "prone_position", "bronchoscopy", "bronchial_artery_embolization",
    "systemic_thrombolysis", "ecmo_consult", "appendectomy", "cholecystectomy", "exploratory_laparotomy",
    "incision_drainage", "octreotide", "paracentesis", "lumbar_puncture", "isolation", "oseltamivir", "anti_tb"
  ];
  const used = new Set();
  for (const dept of Object.values(DATA.DEPARTMENTS)) {
    for (const c of dept.casePool) {
      for (const actionId of Object.keys(DATA.DISEASES[c.disease].plan)) used.add(actionId);
    }
  }
  for (const id of specialtyActions) {
    assert.ok(DATA.ACTIONS[id], "missing specialty action " + id);
    assert.ok(DATA.ACTIONS[id].mechanism.length > 10, "mechanism too short " + id);
    assert.ok(used.has(id), "specialty action not used in any plan: " + id);
  }
  assert.equal(VISUALS.kinds.length, 20);
});
