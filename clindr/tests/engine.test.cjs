const test = require("node:test");
const assert = require("node:assert/strict");
const ER = require("../engine.js");
const DATA = require("../data.js");

function classicState() {
  return ER.createState({
    departmentId: "emergency",
    seed: 1,
    caseIds: ["p1", "p2", "p3", "p4", "p5", "p6"]
  });
}

function advanceTo(state, target) {
  let guard = 0;
  while (state.time < target && !state.ended && guard < 400) {
    const step = Math.min(10, target - state.time);
    const before = state.time;
    ER.advance(state, step);
    if (state.time === before) break;
    guard += 1;
  }
  return state;
}

function receive(state, id) {
  const result = ER.receivePatient(state, id);
  assert.equal(result.ok, true, "receive " + id + ": " + result.message);
  return result;
}

function act(state, id, actionId) {
  const result = ER.performAction(state, id, actionId);
  assert.equal(result.ok, true, "perform " + id + " / " + actionId + ": " + result.message);
  return result;
}

function idealPlaythrough() {
  const state = classicState();

  // p1: STEMI，先做心电图和双联抗血小板，呼叫会诊后立即启动导管室。
  advanceTo(state, 490);
  receive(state, "p1");
  act(state, "p1", "ecg12");
  act(state, "p1", "troponin");
  act(state, "p1", "cxr");
  act(state, "p1", "aspirin");
  act(state, "p1", "ticagrelor");
  act(state, "p1", "consult_cardio");
  advanceTo(state, 495);
  act(state, "p1", "activate_cath");

  // p2: CAP，氧疗、影像与化验、血培养、首剂抗菌药，结果回报后收住院。
  advanceTo(state, 620);
  receive(state, "p2");
  act(state, "p2", "oxygen");
  act(state, "p2", "cxr");
  act(state, "p2", "cbc_crp");
  act(state, "p2", "blood_culture");
  act(state, "p2", "antibiotics_cap");
  act(state, "p2", "consult_resp");
  advanceTo(state, 660);
  act(state, "p2", "to_ward");

  // p3: 急性胃肠炎，补液、止吐、口服补液盐，留观满 20 分钟后出院。
  advanceTo(state, 810);
  receive(state, "p3");
  act(state, "p3", "stool_routine");
  act(state, "p3", "electrolytes");
  act(state, "p3", "fluids");
  act(state, "p3", "antiemetic");
  act(state, "p3", "ors");
  act(state, "p3", "to_observation");
  advanceTo(state, 830);
  act(state, "p3", "discharge");

  // p4: 过敏性休克，肾上腺素肌注优先，补液、氧疗、雾化，转 EICU。
  advanceTo(state, 990);
  receive(state, "p4");
  act(state, "p4", "epinephrine");
  act(state, "p4", "oxygen");
  act(state, "p4", "fluids");
  act(state, "p4", "salbutamol");
  act(state, "p4", "antihistamine");
  act(state, "p4", "steroid_iv");
  act(state, "p4", "to_icu");

  // p5: DKA，先确认血糖/血酮和血钾，再补液、胰岛素，复查血钾后补钾，转 EICU。
  advanceTo(state, 1180);
  receive(state, "p5");
  act(state, "p5", "glucose_ketone");
  act(state, "p5", "electrolytes");
  act(state, "p5", "blood_gas");
  act(state, "p5", "fluids");
  act(state, "p5", "consult_endocrine");
  advanceTo(state, 1200);
  act(state, "p5", "insulin");
  act(state, "p5", "repeat_electrolytes");
  advanceTo(state, 1215);
  act(state, "p5", "potassium");
  act(state, "p5", "to_icu");

  // p6: 哮喘急性发作，支气管舒张剂 + 激素，留观满 30 分钟后出院。
  advanceTo(state, 1570);
  receive(state, "p6");
  act(state, "p6", "salbutamol");
  act(state, "p6", "ipratropium");
  act(state, "p6", "oxygen");
  act(state, "p6", "prednisone");
  act(state, "p6", "peak_flow");
  act(state, "p6", "cxr");
  act(state, "p6", "blood_gas");
  act(state, "p6", "consult_resp");
  act(state, "p6", "to_observation");
  advanceTo(state, 1600);
  act(state, "p6", "discharge");

  advanceTo(state, DATA.END_TIME);
  return state;
}

test("初始状态与首位患者到达", () => {
  const state = classicState();
  assert.equal(state.time, 480);
  assert.equal(state.ended, false);
  assert.equal(ER.getNextArrival(state).id, "p1");
  const result = ER.advance(state, 10);
  assert.equal(state.time, 490);
  assert.deepEqual(result.newArrivals, ["p1"]);
  const p1 = ER.getPatient(state, "p1");
  assert.equal(p1.status, "waiting");
  assert.equal(p1.triage, 2);
  const v = ER.getVitals(p1, state.time);
  assert.equal(v.hr, 98);
  assert.equal(v.spo2, 94);
  assert.equal(ER.getDiagnosisVisible(state, p1), false);
  assert.match(ER.getNextHint(state, "p1"), /立即接诊/);
});

test("理想路径：得分、时效与全部转归", () => {
  const state = idealPlaythrough();
  const debrief = ER.getDebrief(state);
  assert.equal(state.ended, true);
  assert.equal(state.time, DATA.END_TIME);
  assert.equal(debrief.unresolvedCount, 0);
  assert.equal(debrief.completedCount, 6);
  assert.equal(debrief.counts.avoid, 0);
  assert.equal(debrief.counts.blocked, 0);
  assert.equal(debrief.patients.find((p) => p.id === "p1").outcomeLabel, "启动导管室并转心内科");
  assert.equal(debrief.patients.find((p) => p.id === "p2").outcomeLabel, "收入急诊病房继续治疗");
  assert.equal(debrief.patients.find((p) => p.id === "p3").outcomeLabel, "准予出院");
  assert.equal(debrief.patients.find((p) => p.id === "p4").outcomeLabel, "收入 EICU 继续监护");
  assert.equal(debrief.patients.find((p) => p.id === "p5").outcomeLabel, "收入 EICU 继续监护");
  assert.equal(debrief.patients.find((p) => p.id === "p6").outcomeLabel, "准予出院");
  assert.ok(debrief.score >= 330, "ideal score should be high, got " + debrief.score);
  assert.equal(debrief.grade, "S");
  assert.equal(debrief.patients.every((p) => p.missedCore.length === 0), true);
  console.log("IDEAL", JSON.stringify({
    score: debrief.score,
    decision: debrief.decisionScore,
    timing: debrief.timingScore,
    counts: debrief.counts,
    perPatient: debrief.patients.map((p) => ({ id: p.id, points: p.points, outcome: p.outcomeLabel }))
  }));
});

test("只做核心处置也能完成演练，但得分低于理想路径", () => {
  const state = classicState();

  advanceTo(state, 490);
  receive(state, "p1");
  act(state, "p1", "ecg12");
  act(state, "p1", "aspirin");
  act(state, "p1", "ticagrelor");
  act(state, "p1", "consult_cardio");
  advanceTo(state, 495);
  act(state, "p1", "activate_cath");

  advanceTo(state, 620);
  receive(state, "p2");
  act(state, "p2", "oxygen");
  act(state, "p2", "cxr");
  act(state, "p2", "antibiotics_cap");
  act(state, "p2", "to_ward");

  advanceTo(state, 810);
  receive(state, "p3");
  act(state, "p3", "fluids");
  act(state, "p3", "to_observation");
  advanceTo(state, 830);
  act(state, "p3", "discharge");

  advanceTo(state, 990);
  receive(state, "p4");
  act(state, "p4", "epinephrine");
  act(state, "p4", "oxygen");
  act(state, "p4", "fluids");
  act(state, "p4", "to_icu");

  advanceTo(state, 1180);
  receive(state, "p5");
  act(state, "p5", "glucose_ketone");
  act(state, "p5", "electrolytes");
  act(state, "p5", "fluids");
  advanceTo(state, 1200);
  act(state, "p5", "insulin");
  act(state, "p5", "to_icu");

  advanceTo(state, 1570);
  receive(state, "p6");
  act(state, "p6", "salbutamol");
  act(state, "p6", "ipratropium");
  act(state, "p6", "oxygen");
  act(state, "p6", "prednisone");
  act(state, "p6", "to_observation");
  advanceTo(state, 1600);
  act(state, "p6", "discharge");

  advanceTo(state, DATA.END_TIME);
  const debrief = ER.getDebrief(state);
  console.log("CORE", JSON.stringify({
    score: debrief.score,
    decision: debrief.decisionScore,
    timing: debrief.timingScore,
    counts: debrief.counts,
    perPatient: debrief.patients.map((p) => ({ id: p.id, points: p.points }))
  }));
  assert.equal(debrief.completedCount, 6);
  assert.equal(debrief.counts.avoid, 0);
  assert.ok(debrief.score >= 220, "core-only score should be reasonable, got " + debrief.score);
  assert.ok(debrief.score < 356, "core-only score should be below ideal");
  assert.equal(debrief.grade, "A");
});

test("时间会在交班边界停下，之后可继续推进", () => {
  const state = classicState();
  let r = ER.advance(state, 500);
  assert.equal(state.time, 960);
  assert.equal(r.stoppedByShift, 0);
  assert.equal(ER.getShift(state, state.time).name, "晚班");
  r = ER.advance(state, 10);
  assert.equal(state.time, 970);
  assert.equal(r.stoppedByShift, null);
  r = ER.advance(state, 500);
  assert.equal(state.time, 1440);
  assert.equal(r.stoppedByShift, 1);
  assert.equal(ER.getShift(state, state.time).name, "夜班");
  r = ER.advance(state, 500);
  assert.equal(state.time, DATA.END_TIME);
  assert.equal(r.ended, true);
  assert.equal(state.ended, true);
});

test("不处理过敏性休克会迅速恶化，并触发抢救无效", () => {
  const state = classicState();
  advanceTo(state, 990);
  receive(state, "p4");
  advanceTo(state, 1060);
  const p4 = ER.getPatient(state, "p4");
  assert.equal(p4.status, "critical");
  assert.ok(p4.points <= -20);
  assert.equal(ER.getDebrief(state).patients.find((p) => p.id === "p4").outcomeLabel, "病情危重，抢救无效");
});

test("前置步骤与不安全去向会被拦截，且不扣处置分", () => {
  const state = classicState();
  advanceTo(state, 490);
  receive(state, "p1");
  const before = state.score;
  let r = ER.performAction(state, "p1", "consult_cardio");
  assert.equal(r.ok, false);
  assert.match(r.message, /心电图/);
  r = ER.performAction(state, "p1", "activate_cath");
  assert.equal(r.ok, false);
  r = ER.performAction(state, "p1", "discharge");
  assert.equal(r.ok, false);
  r = ER.performAction(state, "p1", "to_ward");
  assert.equal(r.ok, false);
  assert.equal(state.score, before);
  assert.ok(state.counts.blocked >= 3);

  advanceTo(state, 1180);
  receive(state, "p5");
  r = ER.performAction(state, "p5", "insulin");
  assert.equal(r.ok, false);
  assert.match(r.message, /血糖/);
  act(state, "p5", "glucose_ketone");
  advanceTo(state, 1185);
  r = ER.performAction(state, "p5", "insulin");
  assert.equal(r.ok, false);
  assert.match(r.message, /电解质|血钾/);
  act(state, "p5", "electrolytes");
  advanceTo(state, 1205);
  act(state, "p5", "insulin");
  r = ER.performAction(state, "p5", "to_ward");
  assert.equal(r.ok, false);
  assert.match(r.message, /补液|胰岛素|EICU|不稳定/);
});

test("不推荐处置会执行、扣分并进入复盘", () => {
  const state = classicState();
  advanceTo(state, 810);
  receive(state, "p3");
  const r = act(state, "p3", "antibiotics_generic");
  assert.equal(r.eval.role, "avoid");
  assert.ok(r.delta < 0);
  assert.equal(state.counts.avoid, 1);
  assert.equal(ER.getDebrief(state).patients.find((p) => p.id === "p3").avoidDone.length, 1);
});

test("DKA 血钾随治疗下降，补钾建议动态变化", () => {
  const state = classicState();
  advanceTo(state, 1180);
  receive(state, "p5");
  act(state, "p5", "glucose_ketone");
  act(state, "p5", "electrolytes");
  act(state, "p5", "fluids");
  advanceTo(state, 1200);
  act(state, "p5", "insulin");
  const p5 = ER.getPatient(state, "p5");
  advanceTo(state, 1210);
  let ev = ER.getEval(state, p5, "potassium");
  assert.equal(ev.role, "support");
  advanceTo(state, 1225);
  const labs = ER.getLabs(p5, state.time);
  assert.ok(labs.k < 4.5, "potassium should fall after insulin and fluids, got " + labs.k);
  ev = ER.getEval(state, p5, "potassium");
  assert.ok(ev.role === "support" || ev.role === "core");
  const r = act(state, "p5", "potassium");
  assert.ok(r.eval.role !== "avoid");
});

test("床位容量：诊室满员时不能继续接诊", () => {
  const state = classicState();
  advanceTo(state, 490);
  receive(state, "p1");
  // 用当前患者的克隆补足三位候诊者，避免测试等待期间首位患者自然恶化干扰容量验证。
  const p1 = ER.getPatient(state, "p1");
  for (let i = 2; i <= 4; i += 1) {
    const clone = JSON.parse(JSON.stringify(p1));
    clone.id = "clone" + i;
    clone.name = "测试患者" + i;
    clone.status = "waiting";
    clone.location = "waiting";
    clone.bed = null;
    clone.timeline = [];
    clone.decisions = [];
    clone.flags = {};
    clone.results = {};
    state.patients.push(clone);
  }
  receive(state, "clone2");
  receive(state, "clone3");
  let r = ER.receivePatient(state, "clone4");
  assert.equal(r.ok, false);
  assert.match(r.message, /诊室已满/);
  assert.equal(ER.getStats(state).beds.clinic.used, 3);
});

test("床位容量：两张 EICU 床占满后不再有空床", () => {
  const state = classicState();
  advanceTo(state, 990);
  receive(state, "p4");
  act(state, "p4", "epinephrine");
  act(state, "p4", "to_icu");
  advanceTo(state, 1180);
  receive(state, "p5");
  act(state, "p5", "glucose_ketone");
  act(state, "p5", "electrolytes");
  act(state, "p5", "fluids");
  advanceTo(state, 1200);
  act(state, "p5", "insulin");
  act(state, "p5", "to_icu");
  const icu = ER.getStats(state).beds.icu;
  assert.equal(icu.used, 2);
  assert.equal(ER.findFreeBed(state, "icu"), null);
});

test("下一个事件会停在下一批患者到达或交班时", () => {
  const state = classicState();
  let r = ER.advanceToNextEvent(state);
  assert.equal(state.time, 490);
  assert.deepEqual(r.newArrivals, ["p1"]);
  // 有在治/候诊患者时最多推进 20 分钟，避免长时间忽略病情。
  r = ER.advanceToNextEvent(state);
  assert.equal(state.time, 510);
  assert.equal(r.minutesAdvanced, 20);
});

test("结果会延迟回报，等待期间重复开立会被拦截", () => {
  const state = classicState();
  advanceTo(state, 620);
  receive(state, "p2");
  const r = act(state, "p2", "cxr");
  assert.equal(r.ok, true);
  const p2 = ER.getPatient(state, "p2");
  assert.equal(p2.flags.cxr.status, "pending");
  assert.equal(ER.getDiagnosisVisible(state, p2), false);
  const again = ER.performAction(state, "p2", "cxr");
  assert.equal(again.ok, false);
  assert.match(again.message, /等待回报/);
  advanceTo(state, 640);
  assert.equal(p2.flags.cxr.status, "done");
  assert.equal(ER.getDiagnosisVisible(state, p2), true);
  assert.match(p2.results.cxr.summary, /右下肺/);
});
