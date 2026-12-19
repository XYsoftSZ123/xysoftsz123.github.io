const ER = require("../engine.js");
const DATA = require("../data.js");

function advanceTo(state, target) {
  let guard = 0;
  while (state.time < target && !state.ended && guard < 2000) {
    const r = ER.advance(state, Math.min(10, target - state.time));
    if (r.minutesAdvanced === 0) break;
    guard += 1;
  }
}

function solveCase(deptId, caseDef) {
  const state = ER.createState({ departmentId: deptId, seed: 1, caseIds: [caseDef.id] });
  advanceTo(state, caseDef.preferredArrival || state.cases[0].arrival);
  const received = ER.receivePatient(state, caseDef.id);
  if (!received.ok) throw new Error(deptId + "/" + caseDef.id + " receive failed: " + received.message);
  const p = ER.getPatient(state, caseDef.id);
  const disease = ER.getDisease(p);
  let guard = 0;
  const usedOnce = new Set();
  while (p.status === "active" && guard < 240) {
    let acted = false;
    const hasPendingCore = disease.hintOrder.some((id) => p.flags[id] && p.flags[id].status === "pending" && ER.getEval(state, p, id).role === "core");
    for (const actionId of disease.hintOrder) {
      const st = ER.getActionStatus(state, p, actionId);
      if (st.state !== "available" && st.state !== "repeatable") continue;
      if (st.state === "repeatable" || usedOnce.has(actionId)) continue;
      if (hasPendingCore && ["to_observation", "to_ward", "to_icu", "activate_cath", "discharge"].includes(actionId)) continue;
      const ev = ER.getEval(state, p, actionId);
      if (!ev || ev.role === "avoid") continue;
      const result = ER.performAction(state, p.id, actionId);
      if (!result.ok) throw new Error(deptId + "/" + caseDef.id + "/" + actionId + " failed: " + result.message);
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
  const d = ER.getDebrief(state);
  return { deptId, caseId: caseDef.id, disease: caseDef.disease, outcome: p.outcomeLabel, status: p.status, points: Math.round(p.points), total: d.score, grade: d.grade, missed: d.patients[0].missedCore.map((x) => x.title), avoid: d.patients[0].avoidDone.map((x) => x.title) };
}

const summary = {};
for (const dept of Object.values(DATA.DEPARTMENTS)) {
  const seen = new Set();
  const rows = [];
  for (const c of dept.casePool) {
    if (seen.has(c.disease)) continue;
    seen.add(c.disease);
    rows.push(solveCase(dept.id, c));
  }
  console.log("\n== " + dept.id + " ==");
  for (const r of rows) console.log(JSON.stringify(r));
  summary[dept.id] = rows;
}
