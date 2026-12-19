(function (root, factory) {
  const DATA = typeof module === "object" && module.exports ? require("./data.js") : root.ERData;
  const api = factory(DATA);
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.ERDepartments = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function (DATA) {
  "use strict";

  const { done, pending, helpful } = DATA.helpers;
  const ACTIONS = DATA.ACTIONS;
  const DISEASES = DATA.DISEASES;

  function ev(role, points, why) {
    return { role: role, points: points, why: why };
  }

  function clamp100(value) {
    return Math.max(0, Math.min(100, value));
  }

  function oxygenEval(p, ctx) {
    const spo2 = ctx.vitals.spo2;
    if (spo2 < 94) return ev("support", 6, "SpO₂ " + spo2 + "% 低于 94%，氧疗可以改善氧合、减轻组织缺氧；同时要寻找并处理低氧的原因。");
    return ev("avoid", -3, "当前 SpO₂ " + spo2 + "%，没有低氧血症。SpO₂ 正常时常规吸氧没有明确获益，目标应是维持合适氧合，而不是越高越好。");
  }

  function copdOxygenEval(p, ctx) {
    const spo2 = ctx.vitals.spo2;
    if (spo2 < 88) return ev("support", 6, "SpO₂ " + spo2 + "% 低于 88%，给予控制性氧疗，目标 SpO₂ 88–92%；避免高浓度吸氧导致 CO₂ 潴留加重。");
    if (spo2 <= 92) return ev("optional", 2, "当前 SpO₂ " + spo2 + "% 已在 COPD 目标范围（88–92%）附近，继续监测即可，不需要额外提高吸氧浓度。");
    return ev("avoid", -2, "当前 SpO₂ " + spo2 + "%，高于 COPD 目标范围；高氧可能加重通气/血流比例失调和 CO₂ 潴留，应下调氧流量并复查血气。");
  }

  function vasodilatorEval(p, ctx) {
    if (ctx.vitals.sbp >= 100) return ev("support", 8, "收缩压 " + ctx.vitals.sbp + " mmHg，血压允许时静脉硝酸甘油可降低前负荷、减轻肺淤血；需持续监测血压。");
    return ev("avoid", -4, "当前收缩压 " + ctx.vitals.sbp + " mmHg，硝酸甘油可能进一步降低血压、影响灌注，暂不推荐。");
  }

  function wrapVisual(diseaseId, actionId, visual, visualTitle) {
    const disease = DISEASES[diseaseId];
    const original = disease.results[actionId];
    disease.results[actionId] = function (p, ctx) {
      return Object.assign({}, original(p, ctx), { visual: visual, visualTitle: visualTitle });
    };
  }

  function wrapRows(diseaseId, actionId, rowsFn) {
    const disease = DISEASES[diseaseId];
    const original = disease.results[actionId];
    disease.results[actionId] = function (p, ctx) {
      return Object.assign({}, original(p, ctx), { rows: rowsFn(p, ctx) });
    };
  }

  // ---------------------------------------------------------------------------
  // generic action wording and new actions
  // ---------------------------------------------------------------------------

  ACTIONS.to_icu.title = "转重症监护室";
  ACTIONS.to_icu.sub = "重症监护床位";

  Object.assign(ACTIONS, {
    ct_head: {
      id: "ct_head", group: "exam", kind: "exam", icon: "scan",
      title: "头颅 CT 平扫", sub: "约 20 分钟回报", resolveIn: 20,
      mechanism: "快速排除脑出血。急性缺血性卒中早期 CT 可无明显低密度灶，但 CT 正常不能排除卒中，也不能替代时间窗评估。"
    },
    consult_neuro: {
      id: "consult_neuro", group: "consult", kind: "consult", icon: "users",
      title: "神经内科急会诊", sub: "约 10 分钟回复", resolveIn: 10,
      mechanism: "评估卒中模拟症、梗死范围和再灌注治疗指征，协助决定溶栓、取栓或收治去向。"
    },
    thrombolysis: {
      id: "thrombolysis", group: "treat", kind: "treat", icon: "syringe",
      title: "阿替普酶静脉溶栓", sub: "0.9 mg/kg · 需排除禁忌",
      mechanism: "重组组织型纤溶酶原激活剂（rt-PA）将纤溶酶原转化为纤溶酶，溶解纤维蛋白血栓。发病 4.5 小时内、排除出血等禁忌后使用。"
    },
    type_screen: {
      id: "type_screen", group: "exam", kind: "exam", icon: "flask",
      title: "血型鉴定 + 交叉配血", sub: "约 15 分钟回报", resolveIn: 15,
      mechanism: "为可能需要输血的患者提前准备同型血；同时评估血常规、凝血和肝肾功能。"
    },
    ppi_iv: {
      id: "ppi_iv", group: "treat", kind: "treat", icon: "pill",
      title: "艾司奥美拉唑 80 mg 静推 + 维持", sub: "静脉质子泵抑制剂",
      mechanism: "抑制胃壁细胞 H⁺/K⁺-ATP 酶，提高胃内 pH，稳定血凝块；是上消化道出血的重要药物治疗。"
    },
    endoscopy_consult: {
      id: "endoscopy_consult", group: "consult", kind: "consult", icon: "users",
      title: "急诊胃镜会诊", sub: "约 15 分钟回复", resolveIn: 15,
      mechanism: "急诊内镜可明确出血部位并进行止血；应在血流动力学稳定后尽早完成，高危患者需先复苏。"
    },
    transfusion: {
      id: "transfusion", group: "treat", kind: "treat", icon: "droplet",
      title: "红细胞悬液输注", sub: "按交叉配血结果",
      mechanism: "补充红细胞、恢复携氧能力；活动性出血时输血目标需结合血流动力学和合并症，避免过度输血。"
    },
    dextrose_iv: {
      id: "dextrose_iv", group: "treat", kind: "treat", icon: "droplet",
      title: "50% 葡萄糖 40 ml 静推", sub: "立即",
      mechanism: "迅速提高血糖，纠正神经性低血糖；随后应进食或静脉维持葡萄糖，查找低血糖原因并调整降糖方案。"
    },
    repeat_glucose: {
      id: "repeat_glucose", group: "exam", kind: "exam", icon: "droplet",
      title: "复测床旁血糖", sub: "约 5 分钟回报 · 可重复", resolveIn: 5, repeatable: true,
      mechanism: "低血糖纠正后复测，确认血糖回升并评估是否需要持续葡萄糖输注。"
    },
    d_dimer: {
      id: "d_dimer", group: "exam", kind: "exam", icon: "flask",
      title: "D-二聚体", sub: "约 20 分钟回报", resolveIn: 20,
      mechanism: "交联纤维蛋白降解产物；阴性有助于排除低或中度临床可能性的肺栓塞，阳性缺乏特异性。"
    },
    ctpa: {
      id: "ctpa", group: "exam", kind: "exam", icon: "scan",
      title: "CT 肺动脉造影（CTPA）", sub: "约 30 分钟回报", resolveIn: 30,
      mechanism: "静脉注射对比剂后行肺动脉期 CT，直接显示肺动脉内充盈缺损，是确诊肺栓塞的重要影像检查。"
    },
    chest_ultrasound: {
      id: "chest_ultrasound", group: "exam", kind: "exam", icon: "scan",
      title: "床旁胸腔超声", sub: "约 10 分钟回报", resolveIn: 10,
      mechanism: "无创、快速识别胸腔积液、气胸和肺实变；可定位穿刺点，评估积液量和分隔。"
    },
    thoracentesis: {
      id: "thoracentesis", group: "treat", kind: "treat", icon: "syringe",
      title: "胸腔穿刺抽液", sub: "诊断 + 治疗 · 床旁",
      mechanism: "抽取胸腔积液缓解压迫并送检（外观、蛋白、细胞、微生物）；注意无菌操作和复张性肺水肿风险。"
    },
    needle_decompression: {
      id: "needle_decompression", group: "treat", kind: "treat", icon: "syringe",
      title: "胸腔穿刺减压 + 闭式引流", sub: "张力性气胸 · 立即",
      mechanism: "张力性气胸时立即用粗针穿刺减压，随后放置胸腔闭式引流；单纯小量气胸可观察吸氧。"
    },
    anticoag_lmwh: {
      id: "anticoag_lmwh", group: "treat", kind: "treat", icon: "syringe",
      title: "低分子肝素抗凝", sub: "依诺肝素 1 mg/kg 皮下",
      mechanism: "增强抗凝血酶Ⅲ活性，抑制 Xa 因子；用于肺栓塞、急性冠脉综合征等血栓性疾病，需评估出血风险。"
    },
    niv: {
      id: "niv", group: "treat", kind: "treat", icon: "wind",
      title: "无创正压通气（NIV）", sub: "双水平正压通气",
      mechanism: "通过面罩提供吸气相和呼气相正压，减少呼吸做功、改善通气；适用于意识清楚、能配合的急性呼吸衰竭患者。"
    },
    bnp: {
      id: "bnp", group: "exam", kind: "exam", icon: "flask",
      title: "NT-proBNP", sub: "约 20 分钟回报", resolveIn: 20,
      mechanism: "心室壁张力增加时释放，升高支持心力衰竭诊断，也可评估严重程度；需结合临床和影像。"
    },
    echo: {
      id: "echo", group: "exam", kind: "exam", icon: "scan",
      title: "床旁超声心动图", sub: "约 15 分钟回报", resolveIn: 15,
      mechanism: "评估心室收缩功能、瓣膜、心包积液和容量状态；是急性心衰、休克和胸痛鉴别的重要床旁影像。"
    },
    diuretic_iv: {
      id: "diuretic_iv", group: "treat", kind: "treat", icon: "syringe",
      title: "呋塞米 40 mg 静推", sub: "袢利尿剂",
      mechanism: "抑制髓袢升支粗段 Na⁺-K⁺-2Cl⁻ 共转运体，促进水钠排泄、减轻肺淤血；需监测尿量、电解质和血压。"
    },
    vasodilator_iv: {
      id: "vasodilator_iv", group: "treat", kind: "treat", icon: "syringe",
      title: "硝酸甘油静脉泵入", sub: "扩血管 · 监测血压",
      mechanism: "释放 NO 扩张静脉和冠状动脉，降低前负荷、减轻肺淤血和心肌缺血；低血压、右室梗死等情况慎用。"
    },
    rate_control: {
      id: "rate_control", group: "treat", kind: "treat", icon: "pill",
      title: "心率控制（美托洛尔/地尔硫䓬）", sub: "目标心室率 <110 次/分",
      mechanism: "β 受体阻滞剂或非二氢吡啶类钙通道阻滞剂减慢房室结传导，控制房颤心室率；需评估心功能和低血压。"
    },
    antihypertensive_iv: {
      id: "antihypertensive_iv", group: "treat", kind: "treat", icon: "syringe",
      title: "静脉降压（尼卡地平）", sub: "高血压急症 · 逐步降压",
      mechanism: "二氢吡啶类钙通道阻滞剂扩张小动脉，快速、可控地降低血压；高血压急症应逐步降压，避免灌注不足。"
    },
    nsaid_colchicine: {
      id: "nsaid_colchicine", group: "treat", kind: "treat", icon: "pill",
      title: "布洛芬 + 秋水仙碱", sub: "抗炎 · 急性心包炎",
      mechanism: "NSAID 抑制前列腺素合成、缓解心包炎症；秋水仙碱抑制微管聚合和中性粒细胞趋化，减少复发。"
    },
    consult_senior: {
      id: "consult_senior", group: "consult", kind: "consult", icon: "users",
      title: "上级医师会诊", sub: "约 10 分钟回复", resolveIn: 10,
      mechanism: "高年资医师协助评估诊断、危险分层和收治决策；会诊意见需要结合床旁情况执行。"
    }
  });

  // ---------------------------------------------------------------------------
  // existing diseases: generic prerequisites, disposition rules and visual reports
  // ---------------------------------------------------------------------------

  const stemi = DISEASES.stemi;
  stemi.requires = {
    consult_cardio: ["ecg12"],
    activate_cath: ["ecg12", "consult_cardio"]
  };
  stemi.requireMessages = {
    consult_cardio: { ecg12: "先完成 12 导联心电图并判读，再请心内科会诊。" },
    activate_cath: {
      ecg12: "先完成并判读 12 导联心电图。",
      consult_cardio: "请先完成心内科急会诊，由会诊医生确认再灌注策略并启动导管室。"
    }
  };
  stemi.dispositionRules = {
    activate_cath: {},
    to_ward: { blocked: true, blockedMessage: "STEMI 应直接启动再灌注治疗，不应先收入普通病房。" },
    discharge: { blocked: true, blockedMessage: "胸痛伴 ST 段抬高的患者严禁离院，必须先完成再灌注评估与处置。" }
  };

  const cap = DISEASES.cap;
  cap.plan.to_icu.why = "目前没有休克或呼吸衰竭，不需要重症监护；把监护床位留给更需要的患者。";
  cap.dispositionRules = {
    to_ward: {},
    to_icu: { blocked: true, blockedMessage: "目前没有休克或呼吸衰竭，不需要重症监护；把监护床位留给更需要的患者。" },
    discharge: { blocked: true, blockedMessage: "肺炎尚未完成治疗，且患者存在低氧和基础病，不符合出院标准。" }
  };

  const gastro = DISEASES.gastro;
  gastro.dispositionRules = {
    to_observation: {},
    discharge: {
      requires: ["fluids"],
      observeMinutes: 20,
      severityMax: 25,
      requireMessages: { fluids: "尚未完成静脉补液，先补液并复评。" },
      severityMessage: "病情指数仍为 X，未达到离院标准（需 ≤25）。继续治疗并复评。"
    },
    to_ward: { blocked: true, blockedMessage: "急性胃肠炎伴轻度脱水不需要住院，留观补液并复评即可。" },
    to_icu: { blocked: true, blockedMessage: "生命体征稳定，不需要重症监护；把资源留给真正危重的患者。" }
  };

  const anaphylaxis = DISEASES.anaphylaxis;
  anaphylaxis.dispositionRules = {
    to_icu: {
      requires: ["epinephrine"],
      requireMessages: { epinephrine: "先肌注肾上腺素；转运应在初步稳定后进行。" }
    },
    to_observation: {
      requires: ["epinephrine"],
      severityMax: 35,
      requireMessages: { epinephrine: "先肌注肾上腺素稳定病情，再考虑留观。" },
      severityMessage: "病情仍不稳定（病情指数 X），不适合留观；先完成复苏并考虑重症监护。"
    },
    discharge: {
      requires: ["epinephrine"],
      observeMinutes: 60,
      severityMax: 20,
      requireMessages: { epinephrine: "必须先肌注肾上腺素；留观不能替代一线抢救。" },
      severityMessage: "病情指数仍为 X，未达到离院标准（需 ≤20）。继续治疗并复评。"
    }
  };

  const dka = DISEASES.dka;
  dka.requires = {
    insulin: ["glucose_ketone", "electrolytes"],
    repeat_electrolytes: ["insulin"],
    potassium: ["electrolytes"]
  };
  dka.requireMessages = {
    insulin: {
      glucose_ketone: "先完成床旁血糖 + 血酮，确认 DKA。",
      electrolytes: "先查电解质和血钾；血钾 <3.3 mmol/L 时需先补钾再启动胰岛素。"
    },
    repeat_electrolytes: { insulin: "尚未启动胰岛素，当前电解质结果已足够；开始胰岛素和补液后再复查。" },
    potassium: { electrolytes: "先查血钾，再决定是否补钾。" }
  };
  dka.precondition = function (p, ctx, actionId) {
    if (actionId === "insulin" && ctx.labs && ctx.labs.k < 3.3) {
      return { ok: false, message: "当前血钾 " + ctx.labs.k + " mmol/L（<3.3），先补钾并复查后再启动胰岛素。" };
    }
    return { ok: true };
  };
  dka.dispositionRules = {
    to_icu: {
      requires: ["fluids", "insulin"],
      requireMessages: {
        fluids: "先启动静脉补液，再转运重症监护。",
        insulin: "先启动小剂量胰岛素，再转运重症监护继续监护。"
      }
    },
    to_ward: {
      requires: ["fluids", "insulin"],
      severityMax: 35,
      requireMessages: {
        fluids: "先启动补液和小剂量胰岛素，再决定收治去向。",
        insulin: "先启动补液和小剂量胰岛素，再决定收治去向。"
      },
      severityMessage: "病情仍不稳定（病情指数 X），需重症监护而非普通病房。"
    },
    discharge: { blocked: true, blockedMessage: "DKA 需要住院治疗和持续监测，不能离院。" }
  };

  const asthma = DISEASES.asthma;
  asthma.plan.to_icu.why = "目前没有意识改变、衰竭或严重低氧，不需要重症监护；把监护床位留给更需要的患者。";
  asthma.results.consult_resp = function () {
    return {
      summary: "呼吸内科会诊：哮喘急性发作，继续雾化支气管舒张剂和全身激素，留观复评；若改善不佳或出现危重征象，收入院或重症监护。",
      detail: "会诊已回复。请结合治疗反应选择留观或收治。"
    };
  };
  asthma.dispositionRules = {
    to_observation: {
      requires: ["salbutamol"],
      requireMessages: { salbutamol: "先给予沙丁胺醇雾化，再转留观继续评估。" }
    },
    to_ward: {
      requires: ["salbutamol", "prednisone"],
      requireMessages: { salbutamol: "先完成支气管舒张和全身激素治疗，再评估是否收入病房。" }
    },
    to_icu: { blocked: true, blockedMessage: "目前没有意识改变、衰竭或严重低氧，不需要重症监护；把监护床位留给更需要的患者。" },
    discharge: {
      requires: ["salbutamol", "prednisone"],
      observeMinutes: 30,
      severityMax: 25,
      severityMessage: "病情指数仍为 X，未达到离院标准（需 ≤25）。继续治疗并复评。"
    }
  };

  wrapVisual("stemi", "ecg12", "ecg-stemi", "心电图 · 前壁 STEMI");
  wrapVisual("cap", "cxr", "cxr-pneumonia", "胸片 · 右下肺实变");
  wrapVisual("asthma", "peak_flow", "peak-flow", "呼气峰流速（PEF）");
  const peakFlowOriginal = asthma.results.peak_flow;
  asthma.results.peak_flow = function (p, ctx) {
    return Object.assign({}, peakFlowOriginal(p, ctx), { visual: "peak-flow", visualTitle: "呼气峰流速（PEF）", visualData: { pre: 58, post: 76 } });
  };

  wrapRows("cap", "cbc_crp", function () {
    return [
      { label: "WBC", value: "13.8", unit: "×10⁹/L", flag: "↑", ref: "3.5–9.5" },
      { label: "中性粒细胞", value: "84", unit: "%", flag: "↑", ref: "40–75" },
      { label: "CRP", value: "86", unit: "mg/L", flag: "↑", ref: "<10" }
    ];
  });
  wrapRows("dka", "glucose_ketone", function (p, ctx) {
    return [
      { label: "血糖", value: String(ctx.labs.glucose), unit: "mmol/L", flag: ctx.labs.glucose > 11.1 ? "↑" : "", ref: "3.9–11.1" },
      { label: "血酮", value: String(ctx.labs.ketone), unit: "mmol/L", flag: ctx.labs.ketone > 1.0 ? "↑" : "", ref: "<0.6" }
    ];
  });
  wrapRows("dka", "electrolytes", function (p, ctx) {
    return [
      { label: "K⁺", value: String(ctx.labs.k), unit: "mmol/L", flag: ctx.labs.k > 5.0 ? "↑" : ctx.labs.k < 3.5 ? "↓" : "", ref: "3.5–5.0" },
      { label: "Na⁺", value: "132", unit: "mmol/L", flag: "↓", ref: "137–145" },
      { label: "肌酐", value: "118", unit: "μmol/L", flag: "↑", ref: "57–97" }
    ];
  });
  wrapRows("dka", "blood_gas", function (p, ctx) {
    return [
      { label: "pH", value: String(ctx.labs.ph), flag: ctx.labs.ph < 7.35 ? "↓" : "", ref: "7.35–7.45" },
      { label: "HCO₃⁻", value: String(ctx.labs.hco3), unit: "mmol/L", flag: ctx.labs.hco3 < 22 ? "↓" : "", ref: "22–26" },
      { label: "乳酸", value: String(ctx.labs.lactate), unit: "mmol/L", flag: ctx.labs.lactate > 2.0 ? "↑" : "", ref: "0.5–2.0" }
    ];
  });
  wrapRows("dka", "repeat_electrolytes", function (p, ctx) {
    return [
      { label: "K⁺", value: String(ctx.labs.k), unit: "mmol/L", flag: ctx.labs.k < 3.5 ? "↓" : ctx.labs.k > 5.0 ? "↑" : "", ref: "3.5–5.0" }
    ];
  });

  // ---------------------------------------------------------------------------
  // emergency department: additional diseases
  // ---------------------------------------------------------------------------

  Object.assign(DISEASES, {
    ugib: {
      id: "ugib",
      name: "上消化道出血（消化性溃疡可能）",
      shortName: "上消化道出血",
      revealOn: [],
      initialSeverity: 55,
      approach: 0.9,
      target: function (p, ctx) {
        const t = Math.max(0, ctx.time - p.arrival);
        return clamp100(58 + 0.1 * t - (helpful(p, "ppi_iv") ? 18 : 0) - (helpful(p, "fluids") ? 12 : 0) - (helpful(p, "transfusion") ? 10 : 0));
      },
      history: "今晨呕咖啡色胃内容物 2 次，约 300 ml，随后排柏油样黑便 1 次，伴头晕、心悸。既往长期服用布洛芬止痛，否认肝病、饮酒史。",
      allergy: "否认药物、食物过敏史。",
      exam: "神志清楚，面色苍白，四肢湿冷。心率快，血压偏低。腹软，上腹部轻压痛，无反跳痛，肠鸣音活跃。",
      vitalsProfile: {
        stable: { temp: 36.6, hr: 78, sbp: 122, dbp: 76, rr: 16, spo2: 98, pain: 2 },
        critical: { temp: 36.8, hr: 132, sbp: 82, dbp: 50, rr: 26, spo2: 92, pain: 5 }
      },
      mentalStages: [{ below: 60, label: "清醒" }, { below: 82, label: "烦躁" }, { below: 101, label: "意识模糊" }],
      requires: {
        transfusion: ["type_screen"],
        endoscopy_consult: ["fluids"],
        to_ward: ["fluids"],
        to_icu: ["fluids"]
      },
      requireMessages: {
        transfusion: { type_screen: "先完成血型鉴定和交叉配血，再输注红细胞。" },
        endoscopy_consult: { fluids: "先开始补液复苏，再联系急诊胃镜。" },
        to_ward: { fluids: "先开始静脉补液复苏，再决定收治。" },
        to_icu: { fluids: "先开始静脉补液复苏，再转运重症监护。" }
      },
      plan: {
        cbc_crp: ev("core", 8, "血常规评估失血程度，并为输血和内镜决策提供依据。"),
        type_screen: ev("core", 8, "活动性上消化道出血应尽早备血、交叉配血，以便需要时输血。"),
        blood_gas: ev("support", 4, "乳酸和血气可评估组织灌注和休克程度，指导复苏。"),
        ppi_iv: ev("core", 12, "静脉质子泵抑制剂提高胃内 pH、稳定血凝块，是上消化道出血的重要药物治疗。"),
        fluids: ev("core", 10, "快速补液恢复有效循环容量，是出血性休克复苏的第一步。"),
        transfusion: ev("support", 6, "活动性出血伴血流动力学不稳定或血红蛋白明显下降时，输注红细胞恢复携氧能力。"),
        oxygen: oxygenEval,
        endoscopy_consult: ev("support", 6, "血流动力学稳定后尽早急诊胃镜，明确出血部位并内镜下止血。"),
        consult_senior: ev("optional", 2, "上级医师协助评估出血严重程度、输血策略和内镜时机。"),
        to_ward: ev("core", 8, "上消化道出血需要住院监测再出血、完成内镜和病因评估。"),
        to_icu: ev("support", 5, "若持续低血压或需要密切复苏，可转重症监护。"),
        discharge: ev("avoid", -8, "上消化道出血需要住院评估和内镜止血，不能离院。")
      },
      hintOrder: ["fluids", "ppi_iv", "type_screen", "cbc_crp", "transfusion", "endoscopy_consult", "to_ward", "blood_gas", "to_icu"],
      timing: {
        fluids: [{ within: 30, points: 4, label: "到院 30 分钟内开始补液复苏" }],
        ppi_iv: [{ within: 30, points: 4, label: "到院 30 分钟内给予静脉 PPI" }]
      },
      results: {
        cbc_crp: function () {
          return {
            summary: "Hb 82 g/L，WBC 10.2×10⁹/L，CRP 12 mg/L",
            detail: "血红蛋白下降，结合呕血和黑便提示显著失血；需动态复查。",
            critical: true,
            rows: [
              { label: "Hb", value: "82", unit: "g/L", flag: "↓", ref: "130–175" },
              { label: "WBC", value: "10.2", unit: "×10⁹/L", flag: "↑", ref: "3.5–9.5" },
              { label: "CRP", value: "12", unit: "mg/L", flag: "↑", ref: "<10" }
            ]
          };
        },
        type_screen: function () {
          return { summary: "血型 O 型，Rh 阳性；交叉配血 2 U 备用", detail: "备血完成，需要时可按血流动力学和血红蛋白水平输注。" };
        },
        blood_gas: function () {
          return {
            summary: "pH 7.34，乳酸 3.6 mmol/L，HCO₃⁻ 19 mmol/L",
            detail: "乳酸升高提示组织低灌注，支持失血性休克早期；复苏后复查乳酸。",
            critical: true,
            rows: [
              { label: "pH", value: "7.34", flag: "↓", ref: "7.35–7.45" },
              { label: "乳酸", value: "3.6", unit: "mmol/L", flag: "↑", ref: "0.5–2.0" },
              { label: "HCO₃⁻", value: "19", unit: "mmol/L", flag: "↓", ref: "22–26" }
            ]
          };
        },
        endoscopy_consult: function () {
          return { summary: "消化内科会诊：建议复苏后 24 小时内急诊胃镜，必要时内镜下止血；目前先静脉 PPI 和补液。", detail: "会诊已回复。请先稳定血流动力学，再安排内镜。" };
        },
        consult_senior: function () {
          return { summary: "上级医师会诊：上消化道出血，建议补液复苏、备血、静脉 PPI，稳定后急诊胃镜并收入病房。", detail: "会诊已回复。" };
        }
      },
      takeaway: "上消化道出血先复苏、备血和静脉 PPI；内镜时机要建立在血流动力学稳定之上。",
      dischargeRule: null
    },

    stroke: {
      id: "stroke",
      name: "急性缺血性脑卒中（右侧大脑中动脉区）",
      shortName: "急性缺血性脑卒中",
      revealOn: ["ct_head"],
      initialSeverity: 60,
      approach: 0.9,
      target: function (p, ctx) {
        const t = Math.max(0, ctx.time - p.arrival);
        return clamp100(60 + 0.1 * t - (helpful(p, "thrombolysis") ? 32 : 0) - (helpful(p, "consult_neuro") ? 4 : 0));
      },
      history: "今晨 7:20 被家属发现右侧肢体无力、言语含糊，最后正常时间约 6:30。既往高血压 10 年，房颤 3 年，未规律抗凝。",
      allergy: "否认药物过敏史。",
      exam: "神志清楚，言语含糊，右侧鼻唇沟变浅，右上肢肌力 2 级、右下肢肌力 3 级，右侧巴氏征阳性。心律绝对不齐。",
      vitalsProfile: {
        stable: { temp: 36.6, hr: 82, sbp: 148, dbp: 86, rr: 16, spo2: 97, pain: 0 },
        critical: { temp: 37.0, hr: 118, sbp: 108, dbp: 66, rr: 24, spo2: 92, pain: 2 }
      },
      mentalStages: [{ below: 60, label: "清醒" }, { below: 80, label: "嗜睡" }, { below: 101, label: "昏迷" }],
      requires: {
        thrombolysis: ["ct_head", "glucose_ketone", "consult_neuro"],
        to_ward: ["ct_head", "consult_neuro"],
        to_icu: ["ct_head", "consult_neuro"]
      },
      requireMessages: {
        thrombolysis: {
          ct_head: "先完成头颅 CT 排除脑出血。",
          glucose_ketone: "先完成床旁血糖，排除低血糖等卒中模拟症。",
          consult_neuro: "请先完成神经内科急会诊，评估溶栓指征和禁忌证。"
        },
        to_ward: { ct_head: "先完成头颅 CT 和神经内科会诊，再决定收治。", consult_neuro: "请先完成神经内科急会诊，再决定收治。" },
        to_icu: { ct_head: "先完成头颅 CT 和神经内科会诊，再决定收治。", consult_neuro: "请先完成神经内科急会诊，再决定收治。" }
      },
      plan: {
        glucose_ketone: ev("core", 8, "床旁血糖排除低血糖等卒中模拟症，是溶栓前必查项目。"),
        ct_head: ev("core", 12, "头颅 CT 首先排除脑出血；缺血性卒中早期 CT 可能正常，但不能因此排除卒中。"),
        ecg12: ev("support", 4, "心电图筛查房颤和心肌缺血；房颤提示心源性栓塞可能。"),
        consult_neuro: ev("core", 8, "神经内科急会诊评估溶栓/取栓指征和禁忌证。"),
        thrombolysis: ev("core", 15, "发病 4.5 小时内、排除出血等禁忌后，阿替普酶静脉溶栓可改善神经功能预后。"),
        oxygen: oxygenEval,
        to_ward: ev("core", 8, "卒中患者需要收入卒中单元/病房，监测神经功能和并发症。"),
        to_icu: ev("support", 5, "大面积梗死或意识障碍患者需要重症监护。"),
        discharge: ev("avoid", -8, "急性缺血性卒中需住院评估和二级预防，不能离院。")
      },
      hintOrder: ["glucose_ketone", "ct_head", "consult_neuro", "thrombolysis", "to_ward", "ecg12", "oxygen"],
      timing: {
        ct_head: [{ within: 25, points: 6, label: "到院 25 分钟内完成头颅 CT" }],
        thrombolysis: [
          { within: 60, points: 10, label: "到院 60 分钟内启动静脉溶栓" },
          { within: 90, points: 5, label: "到院 90 分钟内启动静脉溶栓" }
        ]
      },
      results: {
        glucose_ketone: function () {
          return { summary: "床旁血糖 6.8 mmol/L，血酮 0.2 mmol/L", detail: "血糖正常，血酮不高；排除低血糖，但需结合病史判断卒中模拟症。" };
        },
        ct_head: function () {
          return { summary: "头颅 CT 未见出血，未见明显低密度灶", detail: "排除脑出血；超早期缺血性卒中 CT 可无低密度灶，不能因此排除卒中。", visual: "ct-head-normal", visualTitle: "头颅 CT 平扫 · 未见出血" };
        },
        ecg12: function () {
          return { summary: "心房颤动，心室率 96 次/分", detail: "心律绝对不齐，未见 P 波；提示心源性栓塞可能，需评估抗凝时机。" };
        },
        consult_neuro: function () {
          return { summary: "神经内科会诊：符合急性缺血性卒中，发病在 4.5 小时内，头颅 CT 无出血，建议静脉溶栓并收入卒中单元。", detail: "会诊已回复。请确认血糖、血压和溶栓禁忌证后尽快执行。" };
        }
      },
      takeaway: "卒中救治先排除出血、确认时间窗；不要因为早期 CT 正常而延误再灌注评估。",
      dischargeRule: null
    },

    hypoglycemia: {
      id: "hypoglycemia",
      name: "低血糖症（2 型糖尿病，胰岛素过量可能）",
      shortName: "低血糖",
      revealOn: ["glucose_ketone"],
      initialSeverity: 46,
      approach: 1.5,
      target: function (p, ctx) {
        const t = Math.max(0, ctx.time - p.arrival);
        return clamp100(48 + 0.6 * t - (helpful(p, "dextrose_iv") ? 50 : 0));
      },
      history: "今晨注射胰岛素后未进食，1 小时前出现大汗、心悸、手抖，随后意识模糊、答非所问。既往 2 型糖尿病 8 年，使用预混胰岛素。家属诉今晨胰岛素剂量可能加倍。",
      allergy: "否认药物过敏史。",
      exam: "神志模糊，呼之能应，大汗，面色苍白。双肺呼吸音清，心率快，律齐。腹软，无压痛。",
      vitalsProfile: {
        stable: { temp: 36.5, hr: 78, sbp: 122, dbp: 78, rr: 16, spo2: 98, pain: 0 },
        critical: { temp: 36.4, hr: 128, sbp: 98, dbp: 60, rr: 22, spo2: 95, pain: 0 }
      },
      mentalStages: [{ below: 40, label: "清醒" }, { below: 70, label: "嗜睡" }, { below: 90, label: "意识模糊" }, { below: 101, label: "昏迷" }],
      requires: {
        repeat_glucose: ["dextrose_iv"],
        to_observation: ["dextrose_iv"],
        to_ward: ["dextrose_iv", "repeat_glucose"],
        to_icu: ["dextrose_iv"]
      },
      requireMessages: {
        repeat_glucose: { dextrose_iv: "先推注葡萄糖，再复测血糖。" },
        to_observation: { dextrose_iv: "先推注葡萄糖纠正低血糖，再转留观复测。" },
        to_ward: { dextrose_iv: "先推注葡萄糖纠正低血糖。", repeat_glucose: "先复测血糖确认回升，再决定收治。" },
        to_icu: { dextrose_iv: "先推注葡萄糖纠正低血糖，再评估是否需要重症监护。" }
      },
      plan: {
        glucose_ketone: ev("core", 10, "床旁血糖是低血糖诊断的关键；同时测血酮排除酮症。"),
        dextrose_iv: ev("core", 15, "立即静脉推注葡萄糖纠正神经性低血糖；不要因为等待检查而延误补糖。"),
        oxygen: oxygenEval,
        repeat_glucose: ev("support", 6, "补糖后复测血糖，确认回升并评估是否需要持续葡萄糖输注。"),
        to_observation: ev("core", 8, "低血糖纠正后需要留观复测，查找诱因并调整降糖方案。"),
        discharge: ev("core", 6, "留观满 30 分钟、血糖稳定回升、能进食且病因明确后，可出院并做患者教育。"),
        to_ward: ev("support", 4, "反复低血糖或意识恢复不佳时可收入病房进一步评估。"),
        to_icu: ev("avoid", -5, "血糖纠正后生命体征稳定，不需要重症监护；留观复测并查找诱因。")
      },
      hintOrder: ["glucose_ketone", "dextrose_iv", "repeat_glucose", "to_observation", "discharge", "to_ward", "oxygen"],
      timing: {
        dextrose_iv: [{ within: 15, points: 8, label: "到院 15 分钟内推注葡萄糖" }]
      },
      results: {
        glucose_ketone: function () {
          return {
            summary: "床旁血糖 1.9 mmol/L，血酮 0.2 mmol/L",
            detail: "严重低血糖；血酮不高，不支持 DKA。",
            critical: true,
            rows: [
              { label: "血糖", value: "1.9", unit: "mmol/L", flag: "↓", ref: "3.9–11.1" },
              { label: "血酮", value: "0.2", unit: "mmol/L", flag: "", ref: "<0.6" }
            ]
          };
        },
        repeat_glucose: function () {
          return {
            summary: "复测血糖 6.4 mmol/L",
            detail: "血糖已回升；仍需进食并观察是否再次下降，查找低血糖诱因。",
            rows: [{ label: "血糖", value: "6.4", unit: "mmol/L", flag: "", ref: "3.9–11.1" }]
          };
        }
      },
      takeaway: "低血糖是时间敏感的可逆性昏迷原因：先床旁血糖，立即补糖，再复测和找诱因。",
      dischargeRule: null
    }
  });

  // ---------------------------------------------------------------------------
  // respiratory department: new diseases
  // ---------------------------------------------------------------------------

  Object.assign(DISEASES, {
    aecopd: {
      id: "aecopd",
      name: "慢性阻塞性肺疾病急性加重（AECOPD）",
      shortName: "AECOPD",
      revealOn: [],
      initialSeverity: 48,
      approach: 0.9,
      target: function (p, ctx) {
        const t = Math.max(0, ctx.time - p.arrival);
        return clamp100(
          48 + 0.05 * t -
          (helpful(p, "salbutamol") ? 10 : 0) -
          (helpful(p, "ipratropium") ? 8 : 0) -
          (helpful(p, "prednisone") ? 10 : 0) -
          (helpful(p, "antibiotics_cap") ? 8 : 0) -
          (helpful(p, "niv") ? 10 : 0) -
          (helpful(p, "oxygen") ? 4 : 0)
        );
      },
      history: "反复咳嗽、咳痰 10 年，活动后气促 3 年。3 天前受凉后咳痰增多、变黄，气促明显加重，夜间不能平卧。吸烟 40 年，每日 1 包。",
      allergy: "否认药物过敏史。",
      exam: "神志清，桶状胸，呼吸费力，口唇轻度发绀。双肺呼吸音低，可闻及散在干啰音及痰鸣音。",
      vitalsProfile: {
        stable: { temp: 36.8, hr: 82, sbp: 132, dbp: 78, rr: 16, spo2: 96, pain: 0 },
        critical: { temp: 38.2, hr: 124, sbp: 104, dbp: 62, rr: 32, spo2: 82, pain: 2 }
      },
      mentalStages: [{ below: 60, label: "清醒" }, { below: 80, label: "烦躁" }, { below: 101, label: "嗜睡" }],
      requires: { niv: ["blood_gas"], to_icu: ["niv"] },
      requireMessages: {
        niv: { blood_gas: "先完成血气分析，评估无创通气指征和 CO₂ 潴留。" },
        to_icu: { niv: "先评估无创通气并完成初始治疗；病情仍不稳定时再转重症监护。" }
      },
      plan: {
        cxr: ev("core", 8, "胸片排除肺炎、气胸、胸腔积液等并发症，评估肺过度充气和心影。"),
        blood_gas: ev("core", 8, "血气评估低氧、CO₂ 潴留和酸碱状态；决定是否需要无创通气。"),
        cbc_crp: ev("support", 5, "白细胞和 CRP 帮助判断感染诱因；结合痰量、痰色决定是否使用抗菌药。"),
        oxygen: copdOxygenEval,
        salbutamol: ev("core", 10, "短效 β₂ 受体激动剂雾化是 AECOPD 支气管舒张治疗的基础。"),
        ipratropium: ev("support", 6, "联合异丙托溴铵可增强支气管舒张，减少气流受限。"),
        prednisone: ev("core", 8, "全身糖皮质激素可缩短恢复时间、改善肺功能，通常疗程 5 天左右。"),
        antibiotics_cap: ev("support", 6, "痰量增多、变黄且气促加重，提示感染诱因，可给予经验性抗菌药；并非所有 AECOPD 都需要。"),
        niv: ev("support", 6, "Ⅱ型呼吸衰竭伴呼吸性酸中毒时，无创正压通气可减少插管率和死亡率。"),
        consult_senior: ev("optional", 2, "上级医师协助评估无创通气反应和收治去向。"),
        to_observation: ev("optional", 3, "轻度加重且治疗后迅速改善者可留观；本患者有Ⅱ型呼吸衰竭，不建议仅留观。"),
        to_ward: ev("core", 8, "AECOPD 合并Ⅱ型呼吸衰竭需要住院继续氧疗、雾化、激素和无创通气。"),
        to_icu: ev("support", 5, "无创通气失败或意识改变、血流动力学不稳定时转重症监护。"),
        discharge: ev("avoid", -8, "AECOPD 需要住院继续支气管舒张、激素和氧疗，不能离院。")
      },
      hintOrder: ["oxygen", "salbutamol", "ipratropium", "prednisone", "blood_gas", "niv", "to_ward", "cxr", "cbc_crp", "antibiotics_cap", "consult_senior", "to_icu"],
      timing: {
        salbutamol: [{ within: 30, points: 5, label: "到院 30 分钟内给予支气管舒张剂" }],
        oxygen: [{ within: 30, points: 4, label: "到院 30 分钟内开始控制性氧疗" }]
      },
      results: {
        cxr: function () {
          return { summary: "双肺透亮度增加，膈肌低平，未见实变或气胸", detail: "肺过度充气，符合 COPD；未见肺炎、气胸等并发症。", visual: "cxr-copd", visualTitle: "胸片 · 肺过度充气" };
        },
        blood_gas: function () {
          return {
            summary: "pH 7.32，PaCO₂ 58 mmHg，PaO₂ 56 mmHg，HCO₃⁻ 29 mmol/L",
            detail: "Ⅱ型呼吸衰竭伴呼吸性酸中毒；考虑无创通气并复查血气。",
            critical: true,
            rows: [
              { label: "pH", value: "7.32", flag: "↓", ref: "7.35–7.45" },
              { label: "PaCO₂", value: "58", unit: "mmHg", flag: "↑", ref: "35–45" },
              { label: "PaO₂", value: "56", unit: "mmHg", flag: "↓", ref: "80–100" },
              { label: "HCO₃⁻", value: "29", unit: "mmol/L", flag: "↑", ref: "22–26" }
            ]
          };
        },
        cbc_crp: function () {
          return {
            summary: "WBC 11.2×10⁹/L，中性粒细胞 82%，CRP 42 mg/L",
            detail: "提示感染诱因；结合痰量增多、变黄，可考虑抗菌药。",
            rows: [
              { label: "WBC", value: "11.2", unit: "×10⁹/L", flag: "↑", ref: "3.5–9.5" },
              { label: "中性粒细胞", value: "82", unit: "%", flag: "↑", ref: "40–75" },
              { label: "CRP", value: "42", unit: "mg/L", flag: "↑", ref: "<10" }
            ]
          };
        },
        consult_senior: function () {
          return { summary: "上级医师会诊：AECOPD 合并Ⅱ型呼吸衰竭，建议控制性氧疗、支气管舒张剂、全身激素、无创通气，收入呼吸病房；若恶化转 RICU。", detail: "会诊已回复。" };
        }
      },
      takeaway: "AECOPD 的氧疗目标不是越高越好；评估 CO₂ 潴留和酸中毒，必要时尽早无创通气。",
      dischargeRule: null
    },

    pleural_effusion: {
      id: "pleural_effusion",
      name: "胸腔积液（中大量，待查因）",
      shortName: "胸腔积液",
      revealOn: ["chest_ultrasound"],
      initialSeverity: 44,
      approach: 0.8,
      target: function (p, ctx) {
        const t = Math.max(0, ctx.time - p.arrival);
        return clamp100(44 + 0.05 * t - (helpful(p, "thoracentesis") ? 22 : 0) - (helpful(p, "oxygen") ? 4 : 0) - (helpful(p, "antibiotics_cap") ? 4 : 0));
      },
      history: "咳嗽、活动后气促 2 周，右侧胸痛，平卧时加重。近 3 天发热，最高 38.2℃。既往高血压，否认结核、肿瘤史。",
      allergy: "否认药物过敏史。",
      exam: "神志清，呼吸稍促，右下肺叩诊浊音，呼吸音减弱。气管居中，双下肢无水肿。",
      vitalsProfile: {
        stable: { temp: 36.8, hr: 82, sbp: 128, dbp: 78, rr: 16, spo2: 97, pain: 0 },
        critical: { temp: 38.8, hr: 118, sbp: 98, dbp: 62, rr: 30, spo2: 88, pain: 4 }
      },
      mentalStages: [{ below: 60, label: "清醒" }, { below: 82, label: "烦躁" }, { below: 101, label: "嗜睡" }],
      requires: { thoracentesis: ["chest_ultrasound"], to_icu: ["thoracentesis"] },
      requireMessages: {
        thoracentesis: { chest_ultrasound: "先完成床旁胸腔超声，确认积液量和穿刺点。" },
        to_icu: { thoracentesis: "先完成胸腔穿刺减压并评估复张情况，再决定是否需要重症监护。" }
      },
      plan: {
        cxr: ev("core", 8, "胸片可发现中大量胸腔积液并评估纵隔移位；少量积液可能需要超声。"),
        chest_ultrasound: ev("core", 8, "床旁超声确认积液量、分隔和最佳穿刺点，并可快速排除气胸。"),
        cbc_crp: ev("support", 4, "白细胞和 CRP 帮助判断感染或肺炎旁积液。"),
        oxygen: oxygenEval,
        thoracentesis: ev("core", 12, "诊断性胸腔穿刺抽液送检，同时缓解大量积液造成的呼吸困难；需无菌操作并观察复张性肺水肿。"),
        antibiotics_cap: ev("support", 5, "发热、白细胞升高时考虑肺炎旁积液，经验性抗菌药覆盖。"),
        consult_senior: ev("optional", 2, "上级医师协助判断积液性质、穿刺风险和收治去向。"),
        to_observation: ev("optional", 3, "少量、稳定且病因明确者可留观；本患者中大量积液建议住院。"),
        to_ward: ev("core", 8, "中大量胸腔积液需要住院明确病因并继续处理。"),
        to_icu: ev("support", 5, "大量积液伴呼吸衰竭或血流动力学不稳定时转重症监护。"),
        discharge: ev("avoid", -8, "中大量胸腔积液需要住院明确病因并继续处理，不能离院。")
      },
      hintOrder: ["oxygen", "cxr", "chest_ultrasound", "thoracentesis", "to_ward", "cbc_crp", "antibiotics_cap", "consult_senior", "to_icu"],
      timing: {
        chest_ultrasound: [{ within: 30, points: 4, label: "到院 30 分钟内完成胸腔超声" }],
        thoracentesis: [{ within: 60, points: 5, label: "到院 60 分钟内完成胸腔穿刺" }]
      },
      results: {
        cxr: function () {
          return { summary: "右侧胸腔中大量积液，右侧肋膈角消失，纵隔轻度左移", detail: "右下肺野均匀致密影，上缘呈外高内低弧形；提示右侧中大量胸腔积液。", visual: "cxr-effusion", visualTitle: "胸片 · 右侧中大量胸腔积液", critical: true };
        },
        chest_ultrasound: function () {
          return { summary: "右侧胸腔大量无回声区，可见分隔，肺组织受压膨胀不全", detail: "估计积液量约 800 ml，可见分隔；已定位穿刺点。", visual: "ultrasound-effusion", visualTitle: "胸腔超声 · 右侧大量积液", critical: true };
        },
        cbc_crp: function () {
          return {
            summary: "WBC 9.6×10⁹/L，中性粒细胞 78%，CRP 58 mg/L",
            detail: "炎症指标升高，结合发热需考虑肺炎旁积液或感染性病因。",
            rows: [
              { label: "WBC", value: "9.6", unit: "×10⁹/L", flag: "", ref: "3.5–9.5" },
              { label: "中性粒细胞", value: "78", unit: "%", flag: "↑", ref: "40–75" },
              { label: "CRP", value: "58", unit: "mg/L", flag: "↑", ref: "<10" }
            ]
          };
        },
        thoracentesis: function () {
          return { summary: "抽出草黄色浑浊液体 600 ml，送检中", detail: "外观提示渗出液可能；细胞学、生化、微生物和结核检查待回报。抽液后患者气促缓解，需观察复张性肺水肿。", critical: false };
        },
        consult_senior: function () {
          return { summary: "上级医师会诊：右侧中大量胸腔积液，建议诊断性穿刺并送检，收入呼吸病房明确病因。", detail: "会诊已回复。" };
        }
      },
      takeaway: "胸腔积液先确认量和位置，再决定穿刺；穿刺既是诊断也是治疗，但要警惕复张性肺水肿。",
      dischargeRule: null
    },

    pe: {
      id: "pe",
      name: "急性肺栓塞（中高危）",
      shortName: "肺栓塞",
      revealOn: ["ctpa"],
      initialSeverity: 58,
      approach: 1.0,
      target: function (p, ctx) {
        const t = Math.max(0, ctx.time - p.arrival);
        return clamp100(56 + 0.1 * t - (helpful(p, "anticoag_lmwh") ? 22 : 0) - (helpful(p, "oxygen") ? 4 : 0));
      },
      history: "突发呼吸困难、胸痛 3 小时，伴心悸、晕厥一次。1 周前因膝关节手术卧床。既往否认 COPD、哮喘。",
      allergy: "否认药物过敏史。",
      exam: "神志清，呼吸急促，口唇轻度发绀。双肺呼吸音清，未闻及明显干湿啰音。心率快，P2 亢进。右下肢轻度肿胀、压痛。",
      vitalsProfile: {
        stable: { temp: 36.8, hr: 84, sbp: 122, dbp: 76, rr: 16, spo2: 97, pain: 0 },
        critical: { temp: 37.0, hr: 138, sbp: 84, dbp: 52, rr: 34, spo2: 84, pain: 5 }
      },
      mentalStages: [{ below: 55, label: "清醒" }, { below: 75, label: "焦虑" }, { below: 90, label: "嗜睡" }, { below: 101, label: "意识模糊" }],
      requires: { to_icu: ["anticoag_lmwh"] },
      requireMessages: { to_icu: { anticoag_lmwh: "先启动抗凝并评估血流动力学，再决定是否需要重症监护。" } },
      plan: {
        ecg12: ev("support", 4, "心电图可表现为窦性心动过速、SⅠQⅢTⅢ 或右心负荷征象，也可用于鉴别其他胸痛病因。"),
        d_dimer: ev("core", 8, "D-二聚体阴性有助于排除低/中度临床可能的肺栓塞；阳性需进一步影像确认。"),
        ctpa: ev("core", 12, "CTPA 是确诊肺栓塞的关键影像检查；需评估肾功能和对比剂过敏。"),
        blood_gas: ev("support", 5, "血气评估低氧、过度通气和乳酸，帮助判断严重程度。"),
        troponin: ev("optional", 2, "肌钙蛋白和 BNP 可辅助危险分层，但不是诊断所必需。"),
        bnp: ev("optional", 2, "BNP 升高提示右心负荷增加，可辅助危险分层。"),
        oxygen: oxygenEval,
        anticoag_lmwh: ev("core", 14, "无禁忌时尽早抗凝；中高危肺栓塞需住院监测，必要时升级治疗。"),
        consult_senior: ev("support", 4, "上级医师协助危险分层和再灌注治疗决策。"),
        to_ward: ev("core", 8, "急性肺栓塞需要住院抗凝和监测血流动力学。"),
        to_icu: ev("support", 6, "低血压、休克或右心功能不全时转重症监护。"),
        discharge: ev("avoid", -8, "急性肺栓塞需要住院抗凝和监测，不能离院。")
      },
      hintOrder: ["oxygen", "ctpa", "anticoag_lmwh", "to_ward", "ecg12", "d_dimer", "blood_gas", "consult_senior", "to_icu"],
      timing: {
        ctpa: [{ within: 60, points: 6, label: "到院 60 分钟内完成 CTPA" }],
        anticoag_lmwh: [{ within: 60, points: 6, label: "到院 60 分钟内启动抗凝" }]
      },
      results: {
        ecg12: function () {
          return { summary: "窦性心动过速，SⅠQⅢTⅢ 征，V1–V4 T 波倒置", detail: "提示右心负荷增加；需结合影像排除肺栓塞。" };
        },
        d_dimer: function () {
          return {
            summary: "D-二聚体 3.8 mg/L FEU（升高）",
            detail: "阳性缺乏特异性，需结合临床可能性和影像；阴性对低/中度可能患者有排除价值。",
            rows: [{ label: "D-二聚体", value: "3.8", unit: "mg/L FEU", flag: "↑", ref: "<0.5" }]
          };
        },
        ctpa: function () {
          return { summary: "肺动脉主干及右下肺动脉可见充盈缺损，符合急性肺栓塞", detail: "右下肺动脉分支闭塞，右心室轻度扩大；提示中高危肺栓塞。", visual: "ctpa-pe", visualTitle: "CTPA · 急性肺栓塞", critical: true };
        },
        blood_gas: function () {
          return {
            summary: "pH 7.46，PaCO₂ 28 mmHg，PaO₂ 62 mmHg，乳酸 2.6 mmol/L",
            detail: "低氧和过度通气；乳酸升高提示组织低灌注，需评估右心功能。",
            critical: true,
            rows: [
              { label: "pH", value: "7.46", flag: "↑", ref: "7.35–7.45" },
              { label: "PaCO₂", value: "28", unit: "mmHg", flag: "↓", ref: "35–45" },
              { label: "PaO₂", value: "62", unit: "mmHg", flag: "↓", ref: "80–100" },
              { label: "乳酸", value: "2.6", unit: "mmol/L", flag: "↑", ref: "0.5–2.0" }
            ]
          };
        },
        consult_senior: function () {
          return { summary: "上级医师会诊：急性中高危肺栓塞，建议住院抗凝、监测血流动力学和右心功能；如低血压或休克转 RICU。", detail: "会诊已回复。" };
        }
      },
      takeaway: "肺栓塞的诊断靠临床可能性 + 影像；抗凝要尽早，但先评估出血风险和血流动力学。",
      dischargeRule: null
    },

    pneumothorax: {
      id: "pneumothorax",
      name: "自发性气胸（右侧，中大量）",
      shortName: "气胸",
      revealOn: ["cxr"],
      initialSeverity: 42,
      approach: 0.8,
      target: function (p, ctx) {
        const t = Math.max(0, ctx.time - p.arrival);
        return clamp100(42 + 0.06 * t - (helpful(p, "needle_decompression") ? 26 : 0) - (helpful(p, "oxygen") ? 6 : 0));
      },
      history: "突发右侧胸痛、气促 4 小时，深呼吸时加重。体型瘦高，吸烟 10 年。否认外伤史、肺部基础疾病。",
      allergy: "否认药物过敏史。",
      exam: "神志清，呼吸促，右侧胸廓饱满，呼吸运动减弱，叩诊鼓音，呼吸音消失。气管略向左偏。",
      vitalsProfile: {
        stable: { temp: 36.7, hr: 82, sbp: 124, dbp: 78, rr: 16, spo2: 97, pain: 0 },
        critical: { temp: 36.8, hr: 132, sbp: 88, dbp: 56, rr: 34, spo2: 86, pain: 7 }
      },
      mentalStages: [{ below: 60, label: "清醒" }, { below: 80, label: "焦虑" }, { below: 101, label: "意识模糊" }],
      requires: { needle_decompression: ["cxr"], to_ward: ["needle_decompression"], to_icu: ["needle_decompression"] },
      requireMessages: {
        needle_decompression: { cxr: "先完成胸片确认气胸和肺压缩程度；如为张力性气胸应立即穿刺减压，不应等待影像。" },
        to_ward: { needle_decompression: "先完成胸腔穿刺减压/闭式引流，再收入病房。" },
        to_icu: { needle_decompression: "先完成胸腔穿刺减压/闭式引流，再决定是否需要重症监护。" }
      },
      plan: {
        cxr: ev("core", 10, "胸片可见脏层胸膜线、外周无肺纹理区，明确气胸诊断并评估肺压缩程度。"),
        chest_ultrasound: ev("optional", 2, "床旁超声可快速筛查气胸，但不能替代胸片评估压缩程度。"),
        oxygen: oxygenEval,
        needle_decompression: ev("core", 14, "中大量气胸需胸腔穿刺减压或闭式引流；张力性气胸应立即穿刺减压。"),
        consult_senior: ev("optional", 2, "上级医师协助判断引流方式和收治去向。"),
        to_observation: ev("support", 4, "小量稳定气胸可留观吸氧并复查；本患者中大量气胸需减压后住院。"),
        to_ward: ev("core", 8, "气胸经闭式引流后需要住院观察复张和漏气情况。"),
        to_icu: ev("support", 5, "张力性气胸、呼吸循环不稳定或需机械通气时转重症监护。"),
        discharge: ev("avoid", -8, "中大量气胸需要胸腔减压和住院观察，不能离院。")
      },
      hintOrder: ["oxygen", "cxr", "needle_decompression", "to_ward", "consult_senior", "chest_ultrasound", "to_icu"],
      timing: {
        cxr: [{ within: 20, points: 5, label: "到院 20 分钟内完成胸片" }],
        needle_decompression: [{ within: 45, points: 8, label: "到院 45 分钟内完成胸腔减压" }]
      },
      results: {
        cxr: function () {
          return { summary: "右侧肺野外带无肺纹理，可见脏层胸膜线，右肺压缩约 40%，纵隔略左移", detail: "右侧中大量气胸，气管和纵隔轻度左移；需胸腔减压。", visual: "cxr-pneumothorax", visualTitle: "胸片 · 右侧气胸", critical: true };
        },
        chest_ultrasound: function () {
          return { summary: "右侧胸膜线消失，肺滑动征阴性，可见肺点", detail: "床旁超声支持气胸；可作为快速筛查，但不能替代胸片评估压缩程度。" };
        },
        consult_senior: function () {
          return { summary: "上级医师会诊：右侧中大量自发性气胸，建议胸腔闭式引流后收入呼吸病房，观察复张和漏气。", detail: "会诊已回复。" };
        }
      },
      takeaway: "气胸先看是否张力性和呼吸循环状态；中大量气胸需要胸腔减压，小量可观察。",
      dischargeRule: null
    }
  });

  // ---------------------------------------------------------------------------
  // cardiology department: new diseases
  // ---------------------------------------------------------------------------

  Object.assign(DISEASES, {
    nstemi: {
      id: "nstemi",
      name: "非 ST 段抬高型急性冠脉综合征（NSTEMI）",
      shortName: "NSTEMI",
      revealOn: ["troponin"],
      initialSeverity: 48,
      approach: 0.8,
      target: function (p, ctx) {
        const t = Math.max(0, ctx.time - p.arrival);
        return clamp100(
          48 + 0.06 * t -
          (helpful(p, "aspirin") ? 8 : 0) -
          (helpful(p, "ticagrelor") ? 8 : 0) -
          (helpful(p, "anticoag_lmwh") ? 6 : 0)
        );
      },
      history: "间断胸闷、胸痛 2 天，每次持续 10–20 分钟，休息或含服硝酸甘油可缓解。今日胸痛加重、持续 30 分钟未完全缓解。既往高血压、高脂血症，吸烟 20 年。",
      allergy: "否认药物过敏史。",
      exam: "神志清，痛苦貌，双肺呼吸音清，未闻及湿啰音。心率 88 次/分，律齐，未闻及新发杂音。腹软，无压痛。",
      vitalsProfile: {
        stable: { temp: 36.6, hr: 76, sbp: 134, dbp: 82, rr: 16, spo2: 97, pain: 0 },
        critical: { temp: 36.8, hr: 118, sbp: 96, dbp: 62, rr: 26, spo2: 91, pain: 8 }
      },
      mentalStages: [{ below: 70, label: "清醒" }, { below: 88, label: "烦躁" }, { below: 101, label: "意识模糊" }],
      requires: {
        activate_cath: ["ecg12", "troponin", "consult_senior"],
        to_ward: ["ecg12", "troponin", "consult_senior"],
        to_icu: ["ecg12", "troponin", "consult_senior"]
      },
      requireMessages: {
        activate_cath: { ecg12: "先完成 12 导联心电图。", troponin: "先获得肌钙蛋白结果并完成风险分层。", consult_senior: "请先完成上级医师会诊，再决定侵入性策略。" },
        to_ward: { ecg12: "先完成 12 导联心电图。", troponin: "先获得肌钙蛋白结果并完成风险分层。", consult_senior: "请先完成上级医师会诊，再决定收治。" },
        to_icu: { ecg12: "先完成 12 导联心电图。", troponin: "先获得肌钙蛋白结果并完成风险分层。", consult_senior: "请先完成上级医师会诊，再决定收治。" }
      },
      plan: {
        ecg12: ev("core", 10, "胸痛患者应尽早完成 12 导联心电图；NSTEMI 可表现为 ST 段压低或 T 波倒置，也可正常。"),
        troponin: ev("core", 10, "高敏肌钙蛋白升高支持心肌损伤，需动态复查；不能等待结果再决定初始抗血小板治疗。"),
        cbc_crp: ev("optional", 2, "基线血常规和炎症指标有助于评估贫血、感染和出血风险。"),
        aspirin: ev("core", 10, "疑似急性冠脉综合征应尽早给予阿司匹林负荷量（无禁忌时）。"),
        ticagrelor: ev("core", 10, "P2Y12 抑制剂与阿司匹林联合，是 NSTEMI 抗血小板治疗的重要组成部分。"),
        anticoag_lmwh: ev("core", 8, "抗凝治疗可减少血栓进展和缺血事件；需结合出血风险评估。"),
        oxygen: oxygenEval,
        consult_senior: ev("support", 6, "上级医师协助风险分层、抗栓方案和侵入性策略时机。"),
        activate_cath: ev("support", 8, "高危 NSTEMI 可考虑早期侵入性策略；需结合症状、肌钙蛋白和风险评分。"),
        to_ward: ev("core", 8, "NSTEMI 需要收入心内科病房或 CCU 继续抗栓和风险分层。"),
        to_icu: ev("support", 5, "血流动力学不稳定或持续缺血时转 CCU。"),
        discharge: ev("avoid", -8, "NSTEMI 需要住院评估和抗栓治疗，不能离院。")
      },
      hintOrder: ["ecg12", "aspirin", "troponin", "ticagrelor", "anticoag_lmwh", "consult_senior", "to_ward", "activate_cath", "oxygen", "cbc_crp", "to_icu"],
      timing: {
        ecg12: [{ within: 10, points: 6, label: "到院 10 分钟内完成心电图" }],
        aspirin: [{ within: 20, points: 3, label: "到院 20 分钟内给予阿司匹林" }]
      },
      results: {
        ecg12: function () {
          return { summary: "V2–V5 导联 ST 段压低 0.1–0.2 mV，T 波倒置", detail: "提示心肌缺血；无 ST 段抬高，不能按 STEMI 直接启动溶栓。", visual: "ecg-nstemi", visualTitle: "心电图 · NSTEMI 缺血改变" };
        },
        troponin: function () {
          return {
            summary: "高敏肌钙蛋白 T 0.32 ng/mL（升高）",
            detail: "支持急性心肌损伤；需动态复查并计算风险评分。",
            critical: true,
            rows: [{ label: "hs-cTnT", value: "0.32", unit: "ng/mL", flag: "↑", ref: "<0.014" }]
          };
        },
        cbc_crp: function () {
          return {
            summary: "Hb 134 g/L，WBC 8.6×10⁹/L，CRP 8 mg/L",
            detail: "基线结果无明显异常，可作为后续抗栓治疗和出血风险评估的参考。",
            rows: [
              { label: "Hb", value: "134", unit: "g/L", flag: "", ref: "130–175" },
              { label: "WBC", value: "8.6", unit: "×10⁹/L", flag: "", ref: "3.5–9.5" },
              { label: "CRP", value: "8", unit: "mg/L", flag: "", ref: "<10" }
            ]
          };
        },
        consult_senior: function () {
          return { summary: "上级医师会诊：NSTEMI，建议双联抗血小板、抗凝、早期侵入性策略评估，收入 CCU/心内科病房。", detail: "会诊已回复。请结合出血风险和患者意愿选择策略。" };
        }
      },
      takeaway: "NSTEMI 与 STEMI 的处理不同：先抗栓和风险分层，再决定侵入性策略；不要因为心电图没有 ST 段抬高就放走患者。",
      dischargeRule: null
    },

    ahf: {
      id: "ahf",
      name: "急性左心衰竭（心源性肺水肿）",
      shortName: "急性心衰",
      revealOn: ["bnp"],
      initialSeverity: 62,
      approach: 1.2,
      target: function (p, ctx) {
        const t = Math.max(0, ctx.time - p.arrival);
        return clamp100(
          60 + 0.1 * t -
          (helpful(p, "diuretic_iv") ? 18 : 0) -
          (helpful(p, "vasodilator_iv") ? 14 : 0) -
          (helpful(p, "niv") ? 10 : 0) -
          (helpful(p, "oxygen") ? 4 : 0)
        );
      },
      history: "夜间突发呼吸困难、不能平卧 2 小时，咳粉红色泡沫痰。既往高血压、冠心病 10 年，近 1 周停药。",
      allergy: "否认药物过敏史。",
      exam: "神志清，端坐呼吸，大汗，口唇发绀。双肺满布湿啰音及哮鸣音。心率快，心尖区可闻及舒张期奔马律。双下肢轻度水肿。",
      vitalsProfile: {
        stable: { temp: 36.7, hr: 82, sbp: 140, dbp: 86, rr: 16, spo2: 96, pain: 0 },
        critical: { temp: 36.9, hr: 132, sbp: 88, dbp: 56, rr: 36, spo2: 82, pain: 4 }
      },
      mentalStages: [{ below: 55, label: "清醒" }, { below: 75, label: "焦虑" }, { below: 90, label: "嗜睡" }, { below: 101, label: "意识模糊" }],
      requires: { to_icu: ["diuretic_iv"], to_ward: ["diuretic_iv"] },
      requireMessages: {
        to_icu: { diuretic_iv: "先给予静脉利尿并评估呼吸、氧合和血压，再决定转运 CCU。" },
        to_ward: { diuretic_iv: "先给予静脉利尿并评估呼吸、氧合和血压，再决定收治。" }
      },
      plan: {
        bnp: ev("core", 10, "NT-proBNP 升高支持心力衰竭诊断，并有助于评估严重程度。"),
        ecg12: ev("support", 4, "心电图筛查心肌缺血、心律失常和左室肥厚等诱因。"),
        cxr: ev("support", 6, "胸片可显示肺淤血、肺水肿和心影增大；但不应延误初始氧疗和利尿。"),
        echo: ev("support", 6, "床旁超声评估左室射血分数、瓣膜和心包，指导病因和容量管理。"),
        blood_gas: ev("support", 4, "血气评估氧合、CO₂ 潴留和酸碱状态；呼吸窘迫时考虑无创通气。"),
        oxygen: oxygenEval,
        niv: ev("support", 5, "急性肺水肿伴呼吸窘迫、能配合的患者，无创正压通气可改善氧合、减少插管。"),
        diuretic_iv: ev("core", 14, "静脉袢利尿剂减轻容量负荷和肺淤血，是急性肺水肿的基础治疗；需监测尿量、电解质和血压。"),
        vasodilator_iv: vasodilatorEval,
        consult_senior: ev("support", 4, "上级医师协助判断诱因、血压管理和收治去向。"),
        to_icu: ev("core", 8, "急性肺水肿需要 CCU 密切监测呼吸、血压、尿量和心功能。"),
        to_ward: ev("support", 5, "经初始治疗迅速稳定、无持续呼吸窘迫者可收入心内科病房。"),
        discharge: ev("avoid", -8, "急性心衰需要住院继续利尿、扩血管和病因评估，不能离院。")
      },
      hintOrder: ["oxygen", "diuretic_iv", "vasodilator_iv", "niv", "bnp", "cxr", "blood_gas", "echo", "ecg12", "consult_senior", "to_icu", "to_ward"],
      timing: {
        diuretic_iv: [{ within: 30, points: 6, label: "到院 30 分钟内给予静脉利尿剂" }],
        oxygen: [{ within: 20, points: 4, label: "到院 20 分钟内开始氧疗" }]
      },
      results: {
        bnp: function () {
          return {
            summary: "NT-proBNP 4280 pg/mL（显著升高）",
            detail: "支持心力衰竭；需结合临床和超声。",
            critical: true,
            rows: [{ label: "NT-proBNP", value: "4280", unit: "pg/mL", flag: "↑", ref: "<300" }]
          };
        },
        cxr: function () {
          return { summary: "双肺门周围蝶翼状渗出影，心影增大，双侧少量胸腔积液", detail: "符合急性肺水肿；需与重症肺炎、ARDS 鉴别。", visual: "cxr-edema", visualTitle: "胸片 · 急性肺水肿", critical: true };
        },
        echo: function () {
          return { summary: "左室射血分数 32%，左室扩大，室壁运动弥漫性减弱，少量心包积液", detail: "提示射血分数降低的心衰；未见明显机械并发症。", visual: "echo-low-ef", visualTitle: "超声心动图 · LVEF 32%", critical: true };
        },
        blood_gas: function () {
          return {
            summary: "pH 7.30，PaO₂ 58 mmHg，PaCO₂ 46 mmHg，乳酸 3.1 mmol/L",
            detail: "低氧伴呼吸性酸中毒，提示呼吸肌疲劳风险；考虑无创通气并复查。",
            critical: true,
            rows: [
              { label: "pH", value: "7.30", flag: "↓", ref: "7.35–7.45" },
              { label: "PaO₂", value: "58", unit: "mmHg", flag: "↓", ref: "80–100" },
              { label: "PaCO₂", value: "46", unit: "mmHg", flag: "↑", ref: "35–45" },
              { label: "乳酸", value: "3.1", unit: "mmol/L", flag: "↑", ref: "0.5–2.0" }
            ]
          };
        },
        consult_senior: function () {
          return { summary: "上级医师会诊：急性左心衰并肺水肿，建议坐位、氧疗、静脉利尿、血压允许时扩血管，必要时无创通气，收入 CCU。", detail: "会诊已回复。" };
        }
      },
      takeaway: "急性肺水肿先坐位、氧疗和静脉利尿；血压允许时扩血管，呼吸窘迫尽早无创通气，并寻找诱因。",
      dischargeRule: null
    },

    af_rvr: {
      id: "af_rvr",
      name: "心房颤动伴快速心室率",
      shortName: "房颤伴快速心室率",
      revealOn: ["ecg12"],
      initialSeverity: 42,
      approach: 0.7,
      target: function (p, ctx) {
        const t = Math.max(0, ctx.time - p.arrival);
        return clamp100(42 + 0.05 * t - (helpful(p, "rate_control") ? 18 : 0) - (helpful(p, "anticoag_lmwh") ? 4 : 0) - (helpful(p, "oxygen") ? 2 : 0));
      },
      history: "心悸、胸闷 1 天，活动后气促。既往高血压 8 年，间断饮酒。否认甲亢、风湿性心脏病史。",
      allergy: "否认药物过敏史。",
      exam: "神志清，呼吸稍促。心律绝对不齐，心率快，未闻及明显杂音。双肺呼吸音清，双下肢无水肿。",
      vitalsProfile: {
        stable: { temp: 36.7, hr: 78, sbp: 132, dbp: 82, rr: 16, spo2: 97, pain: 0 },
        critical: { temp: 36.9, hr: 168, sbp: 96, dbp: 62, rr: 28, spo2: 91, pain: 3 }
      },
      mentalStages: [{ below: 60, label: "清醒" }, { below: 82, label: "焦虑" }, { below: 101, label: "嗜睡" }],
      requires: { to_observation: ["rate_control"], to_ward: ["rate_control"], to_icu: ["rate_control"] },
      requireMessages: {
        to_observation: { rate_control: "先控制心室率并评估血流动力学，再考虑留观。" },
        to_ward: { rate_control: "先控制心室率并评估血流动力学，再收入病房。" },
        to_icu: { rate_control: "先控制心室率并评估血流动力学，再决定是否转 CCU。" }
      },
      plan: {
        ecg12: ev("core", 12, "心电图确认房颤（P 波消失、RR 间期绝对不齐）并评估心室率和有无缺血。"),
        electrolytes: ev("support", 4, "评估钾、镁等电解质，纠正可逆诱因；低钾可增加心律失常风险。"),
        bnp: ev("optional", 2, "评估是否合并心衰，并指导心率控制和抗凝决策。"),
        echo: ev("support", 4, "评估心房大小、左室功能和瓣膜，指导抗凝和节律控制策略。"),
        oxygen: oxygenEval,
        rate_control: ev("core", 14, "控制心室率是首要症状处理；根据心功能、血压选择 β 受体阻滞剂或非二氢吡啶类钙拮抗剂。"),
        anticoag_lmwh: ev("support", 5, "房颤抗凝需按风险评分和出血风险决定；住院期间评估是否启动抗凝。"),
        consult_senior: ev("optional", 2, "上级医师协助评估节律控制、抗凝和收治去向。"),
        to_observation: ev("optional", 3, "心室率控制且症状明显缓解者可留观；新发房颤通常需要住院评估。"),
        to_ward: ev("core", 8, "新发房颤伴快速心室率需要住院评估诱因、心室率控制和抗凝策略。"),
        to_icu: ev("support", 5, "低血压、心衰或心肌缺血等血流动力学不稳定时转 CCU。"),
        discharge: ev("avoid", -8, "新发房颤伴快速心室率需要住院评估诱因和抗凝策略，不能离院。")
      },
      hintOrder: ["ecg12", "rate_control", "electrolytes", "to_ward", "echo", "anticoag_lmwh", "bnp", "consult_senior", "oxygen", "to_observation", "to_icu"],
      timing: {
        ecg12: [{ within: 10, points: 5, label: "到院 10 分钟内完成心电图" }],
        rate_control: [{ within: 30, points: 6, label: "到院 30 分钟内开始控制心室率" }]
      },
      results: {
        ecg12: function () {
          return { summary: "心房颤动，心室率 142 次/分，ST-T 改变", detail: "P 波消失，RR 间期绝对不齐；快速心室率可导致心肌缺血和心衰。", visual: "ecg-af", visualTitle: "心电图 · 心房颤动伴快速心室率", critical: true };
        },
        electrolytes: function () {
          return {
            summary: "K⁺ 3.4 mmol/L，Mg²⁺ 0.72 mmol/L",
            detail: "轻度低钾、低镁，可能诱发或加重心律失常，需纠正。",
            rows: [
              { label: "K⁺", value: "3.4", unit: "mmol/L", flag: "↓", ref: "3.5–5.0" },
              { label: "Mg²⁺", value: "0.72", unit: "mmol/L", flag: "↓", ref: "0.75–1.02" }
            ]
          };
        },
        bnp: function () {
          return {
            summary: "NT-proBNP 680 pg/mL",
            detail: "轻度升高，需结合临床和超声评估心衰。",
            rows: [{ label: "NT-proBNP", value: "680", unit: "pg/mL", flag: "↑", ref: "<300" }]
          };
        },
        echo: function () {
          return { summary: "左房扩大，左室射血分数 52%，未见明显瓣膜病变", detail: "左房扩大支持房颤机制；心功能尚可。", visual: "echo-preserved", visualTitle: "超声心动图 · LVEF 52%" };
        },
        consult_senior: function () {
          return { summary: "上级医师会诊：快速房颤，建议控制心室率、纠正电解质、评估抗凝和诱因，收入心内科病房。", detail: "会诊已回复。" };
        }
      },
      takeaway: "房颤伴快速心室率先看血流动力学是否稳定；不稳定需同步电复律，稳定则控制心室率并评估抗凝。",
      dischargeRule: null
    },

    htn_emergency: {
      id: "htn_emergency",
      name: "高血压急症（3 级，伴急性靶器官损害）",
      shortName: "高血压急症",
      revealOn: [],
      initialSeverity: 52,
      approach: 0.9,
      target: function (p, ctx) {
        const t = Math.max(0, ctx.time - p.arrival);
        return clamp100(52 + 0.08 * t - (helpful(p, "antihypertensive_iv") ? 28 : 0));
      },
      history: "头痛、头晕、视物模糊 1 天，恶心、呕吐 2 次。既往高血压 10 年，近 1 周自行停药。否认糖尿病、肾病。",
      allergy: "否认药物过敏史。",
      exam: "神志清，痛苦貌。血压显著升高，双肺呼吸音清，心律齐。腹软，双下肢无水肿。眼底检查见火焰状出血、视盘水肿。",
      vitalsProfile: {
        stable: { temp: 36.7, hr: 78, sbp: 150, dbp: 92, rr: 16, spo2: 97, pain: 0 },
        critical: { temp: 36.8, hr: 108, sbp: 240, dbp: 140, rr: 24, spo2: 93, pain: 8 }
      },
      mentalStages: [{ below: 60, label: "清醒" }, { below: 82, label: "头痛烦躁" }, { below: 101, label: "意识模糊" }],
      requires: { to_icu: ["antihypertensive_iv"], to_ward: ["antihypertensive_iv"] },
      requireMessages: {
        to_icu: { antihypertensive_iv: "先启动可控静脉降压并监测血压，再转运 CCU。" },
        to_ward: { antihypertensive_iv: "先启动可控静脉降压并监测血压，再决定收治。" }
      },
      plan: {
        ecg12: ev("support", 4, "心电图评估左室肥厚、心肌缺血和心律失常。"),
        electrolytes: ev("support", 4, "评估肌酐、血钾和肾功能，指导降压药选择和监测。"),
        oxygen: oxygenEval,
        antihypertensive_iv: ev("core", 15, "高血压急症需在监护下逐步静脉降压，避免过快导致脑、心、肾灌注不足；尼卡地平是常用选择。"),
        consult_senior: ev("support", 6, "上级医师协助评估靶器官损害和降压目标，决定收治 CCU 或病房。"),
        to_icu: ev("core", 8, "高血压急症伴靶器官损害需要 CCU 监护和静脉降压。"),
        to_ward: ev("support", 5, "经静脉降压后迅速稳定、无持续靶器官损害者可收入心内科病房。"),
        discharge: ev("avoid", -8, "高血压急症伴靶器官损害需要住院监护和口服降压方案调整，不能离院。")
      },
      hintOrder: ["antihypertensive_iv", "consult_senior", "to_icu", "ecg12", "electrolytes", "to_ward", "oxygen"],
      timing: {
        antihypertensive_iv: [{ within: 30, points: 6, label: "到院 30 分钟内启动静脉降压" }]
      },
      results: {
        ecg12: function () {
          return { summary: "窦性心律，左心室高电压，V5–V6 ST 段轻度压低", detail: "提示左室肥厚伴劳损；需结合心肌损伤标志物评估。" };
        },
        electrolytes: function () {
          return {
            summary: "肌酐 168 μmol/L，K⁺ 4.1 mmol/L，Na⁺ 138 mmol/L",
            detail: "肌酐升高提示急性肾损伤可能；降压时需监测尿量和肾功能。",
            critical: true,
            rows: [
              { label: "肌酐", value: "168", unit: "μmol/L", flag: "↑", ref: "57–97" },
              { label: "K⁺", value: "4.1", unit: "mmol/L", flag: "", ref: "3.5–5.0" },
              { label: "Na⁺", value: "138", unit: "mmol/L", flag: "", ref: "137–145" }
            ]
          };
        },
        consult_senior: function () {
          return { summary: "上级医师会诊：高血压急症伴眼底出血和急性肾损伤，建议监护下静脉降压，避免过快，收入 CCU。", detail: "会诊已回复。" };
        }
      },
      takeaway: "高血压急症不等于单纯血压高：先看有无急性靶器官损害，再决定静脉降压和收治去向。",
      dischargeRule: null
    },

    pericarditis: {
      id: "pericarditis",
      name: "急性心包炎",
      shortName: "急性心包炎",
      revealOn: ["ecg12"],
      initialSeverity: 28,
      approach: 0.5,
      target: function (p, ctx) {
        const t = Math.max(0, ctx.time - p.arrival);
        return clamp100(28 + 0.02 * t - (helpful(p, "nsaid_colchicine") ? 12 : 0));
      },
      history: "发热、胸痛 2 天，胸痛呈锐痛，深呼吸和仰卧时加重，坐位前倾时缓解。既往上呼吸道感染 1 周。",
      allergy: "否认药物过敏史。",
      exam: "神志清，体温 37.8℃。双肺呼吸音清，未闻及湿啰音。心音遥远，可闻及心包摩擦音。腹软，双下肢无水肿。",
      vitalsProfile: {
        stable: { temp: 36.8, hr: 76, sbp: 122, dbp: 76, rr: 16, spo2: 98, pain: 0 },
        critical: { temp: 38.2, hr: 108, sbp: 104, dbp: 64, rr: 22, spo2: 95, pain: 6 }
      },
      mentalStages: [{ below: 60, label: "清醒" }, { below: 82, label: "焦虑" }, { below: 101, label: "嗜睡" }],
      requires: { discharge: ["ecg12", "nsaid_colchicine"] },
      requireMessages: { discharge: { ecg12: "先完成心电图并排除 STEMI。", nsaid_colchicine: "先开始 NSAID + 秋水仙碱抗炎治疗，再评估出院。" } },
      plan: {
        ecg12: ev("core", 12, "心电图可见广泛导联 ST 段抬高、PR 段压低，是急性心包炎的重要线索；需与 STEMI 鉴别。"),
        troponin: ev("support", 5, "心包炎可伴轻度肌钙蛋白升高；需结合心电图和临床判断，避免误诊为心梗。"),
        cbc_crp: ev("support", 5, "评估炎症程度和感染线索。"),
        echo: ev("support", 4, "评估有无心包积液和填塞征象；对典型急性心包炎并非必需。"),
        nsaid_colchicine: ev("core", 14, "NSAID 联合秋水仙碱是急性心包炎的一线抗炎治疗，可缓解症状并减少复发。"),
        consult_senior: ev("optional", 2, "上级医师协助排除高危病因和决定留观/收治。"),
        to_observation: ev("core", 6, "留观评估抗炎治疗反应，排除高危特征后再决定出院。"),
        to_ward: ev("support", 5, "高热、明显心包积液或肌钙蛋白升高者需要住院进一步评估。"),
        to_icu: ev("avoid", -5, "目前没有心包填塞或血流动力学不稳定，不需要 CCU 监护。"),
        discharge: ev("support", 5, "留观满 60 分钟、症状缓解、无高危特征且能口服药物时，可出院并随访。")
      },
      hintOrder: ["ecg12", "nsaid_colchicine", "to_observation", "discharge", "troponin", "cbc_crp", "echo", "consult_senior", "to_ward"],
      timing: {
        ecg12: [{ within: 15, points: 5, label: "到院 15 分钟内完成心电图" }],
        nsaid_colchicine: [{ within: 60, points: 4, label: "到院 60 分钟内开始抗炎治疗" }]
      },
      results: {
        ecg12: function () {
          return { summary: "广泛导联 ST 段凹面向上抬高，PR 段压低，aVR 导联 ST 段压低", detail: "符合急性心包炎心电图表现；需与 STEMI 的定位性 ST 段抬高和对应导联压低鉴别。", visual: "ecg-pericarditis", visualTitle: "心电图 · 急性心包炎" };
        },
        troponin: function () {
          return {
            summary: "高敏肌钙蛋白 T 0.08 ng/mL（轻度升高）",
            detail: "心包炎可伴轻度心肌损伤；需结合心电图和超声排除心肌炎或心梗。",
            rows: [{ label: "hs-cTnT", value: "0.08", unit: "ng/mL", flag: "↑", ref: "<0.014" }]
          };
        },
        cbc_crp: function () {
          return {
            summary: "WBC 9.8×10⁹/L，CRP 38 mg/L",
            detail: "炎症指标升高，支持急性心包炎；结合发热需评估感染性病因。",
            rows: [
              { label: "WBC", value: "9.8", unit: "×10⁹/L", flag: "↑", ref: "3.5–9.5" },
              { label: "CRP", value: "38", unit: "mg/L", flag: "↑", ref: "<10" }
            ]
          };
        },
        echo: function () {
          return { summary: "少量心包积液，未见心包填塞，左室射血分数 60%", detail: "无填塞征象，心功能正常；支持低危急性心包炎。", visual: "echo-small-effusion", visualTitle: "超声心动图 · 少量心包积液" };
        },
        consult_senior: function () {
          return { summary: "上级医师会诊：考虑急性心包炎，建议 NSAID + 秋水仙碱，留观复评；如有高危特征收入院。", detail: "会诊已回复。" };
        }
      },
      takeaway: "急性心包炎的胸痛和 ST 段抬高容易与 STEMI 混淆；看导联分布、PR 段和临床症状，治疗以 NSAID + 秋水仙碱为主。",
      dischargeRule: null
    }
  });

  // Disposition rules for the new diseases. Existing diseases were configured above.
  Object.assign(DISEASES.ugib, {
    dispositionRules: {
      to_ward: { requires: ["fluids"], requireMessages: { fluids: "先开始静脉补液复苏，再决定收治。" } },
      to_icu: { requires: ["fluids"], requireMessages: { fluids: "先开始静脉补液复苏，再转运重症监护。" } },
      discharge: { blocked: true, blockedMessage: "上消化道出血需要住院评估和内镜止血，不能离院。" }
    }
  });
  Object.assign(DISEASES.stroke, {
    dispositionRules: {
      to_ward: { requires: ["ct_head", "consult_neuro"], requireMessages: { ct_head: "先完成头颅 CT 和神经内科会诊，再决定收治。", consult_neuro: "请先完成神经内科急会诊，再决定收治。" } },
      to_icu: { requires: ["ct_head", "consult_neuro"], requireMessages: { ct_head: "先完成头颅 CT 和神经内科会诊，再决定收治。", consult_neuro: "请先完成神经内科急会诊，再决定收治。" } },
      discharge: { blocked: true, blockedMessage: "急性缺血性卒中需住院评估和二级预防，不能离院。" }
    }
  });
  Object.assign(DISEASES.hypoglycemia, {
    dispositionRules: {
      to_observation: { requires: ["dextrose_iv"], requireMessages: { dextrose_iv: "先推注葡萄糖纠正低血糖，再转留观复测。" } },
      discharge: {
        requires: ["dextrose_iv", "repeat_glucose"],
        observeMinutes: 30,
        severityMax: 25,
        requireMessages: { dextrose_iv: "先推注葡萄糖纠正低血糖。", repeat_glucose: "先复测血糖确认回升，再评估出院。" },
        severityMessage: "病情指数仍为 X，未达到离院标准（需 ≤25）。继续观察并复评。"
      },
      to_ward: { requires: ["dextrose_iv", "repeat_glucose"], requireMessages: { dextrose_iv: "先推注葡萄糖纠正低血糖。", repeat_glucose: "先复测血糖确认回升，再决定收治。" } },
      to_icu: { blocked: true, blockedMessage: "血糖纠正后生命体征稳定，不需要重症监护；留观复测并查找诱因。" }
    }
  });
  Object.assign(DISEASES.aecopd, {
    dispositionRules: {
      to_observation: { requires: ["salbutamol"], requireMessages: { salbutamol: "先给予支气管舒张剂，再考虑留观。" } },
      to_ward: {},
      to_icu: { requires: ["niv"], requireMessages: { niv: "先评估无创通气并完成初始治疗；病情仍不稳定时再转重症监护。" } },
      discharge: { blocked: true, blockedMessage: "AECOPD 需要住院继续支气管舒张、激素和氧疗，不能离院。" }
    }
  });
  Object.assign(DISEASES.pleural_effusion, {
    dispositionRules: {
      to_observation: {},
      to_ward: {},
      to_icu: { requires: ["thoracentesis"], requireMessages: { thoracentesis: "先完成胸腔穿刺减压并评估复张情况，再决定是否需要重症监护。" } },
      discharge: { blocked: true, blockedMessage: "中大量胸腔积液需要住院明确病因并继续处理，不能离院。" }
    }
  });
  Object.assign(DISEASES.pe, {
    dispositionRules: {
      to_ward: {},
      to_icu: { requires: ["anticoag_lmwh"], requireMessages: { anticoag_lmwh: "先启动抗凝并评估血流动力学，再决定是否需要重症监护。" } },
      discharge: { blocked: true, blockedMessage: "急性肺栓塞需要住院抗凝和监测，不能离院。" }
    }
  });
  Object.assign(DISEASES.pneumothorax, {
    dispositionRules: {
      to_observation: {},
      to_ward: { requires: ["needle_decompression"], requireMessages: { needle_decompression: "先完成胸腔穿刺减压/闭式引流，再收入病房。" } },
      to_icu: { requires: ["needle_decompression"], requireMessages: { needle_decompression: "先完成胸腔穿刺减压/闭式引流，再决定是否需要重症监护。" } },
      discharge: { blocked: true, blockedMessage: "中大量气胸需要胸腔减压和住院观察，不能离院。" }
    }
  });
  Object.assign(DISEASES.nstemi, {
    dispositionRules: {
      to_ward: { requires: ["ecg12", "troponin", "consult_senior"] },
      activate_cath: { requires: ["ecg12", "troponin", "consult_senior"] },
      to_icu: { requires: ["ecg12", "troponin", "consult_senior"] },
      discharge: { blocked: true, blockedMessage: "NSTEMI 需要住院评估和抗栓治疗，不能离院。" }
    }
  });
  Object.assign(DISEASES.ahf, {
    dispositionRules: {
      to_icu: { requires: ["diuretic_iv"], requireMessages: { diuretic_iv: "先给予静脉利尿并评估呼吸、氧合和血压，再决定转运 CCU。" } },
      to_ward: { requires: ["diuretic_iv"], severityMax: 45, requireMessages: { diuretic_iv: "先给予静脉利尿并评估呼吸、氧合和血压，再决定收治。" }, severityMessage: "病情仍不稳定（病情指数 X），需 CCU 监护而非普通病房。" },
      discharge: { blocked: true, blockedMessage: "急性心衰需要住院继续利尿、扩血管和病因评估，不能离院。" }
    }
  });
  Object.assign(DISEASES.af_rvr, {
    dispositionRules: {
      to_observation: { requires: ["rate_control"], requireMessages: { rate_control: "先控制心室率并评估血流动力学，再考虑留观。" } },
      to_ward: { requires: ["rate_control"], requireMessages: { rate_control: "先控制心室率并评估血流动力学，再收入病房。" } },
      to_icu: { requires: ["rate_control"], requireMessages: { rate_control: "先控制心室率并评估血流动力学，再决定是否转 CCU。" } },
      discharge: { blocked: true, blockedMessage: "新发房颤伴快速心室率需要住院评估诱因和抗凝策略，不能离院。" }
    }
  });
  Object.assign(DISEASES.htn_emergency, {
    dispositionRules: {
      to_icu: { requires: ["antihypertensive_iv"], requireMessages: { antihypertensive_iv: "先启动可控静脉降压并监测血压，再转运 CCU。" } },
      to_ward: { requires: ["antihypertensive_iv"], severityMax: 45, requireMessages: { antihypertensive_iv: "先启动可控静脉降压并监测血压，再决定收治。" }, severityMessage: "血压和病情仍不稳定（病情指数 X），需 CCU 监护。" },
      discharge: { blocked: true, blockedMessage: "高血压急症伴靶器官损害需要住院监护和口服降压方案调整，不能离院。" }
    }
  });
  Object.assign(DISEASES.pericarditis, {
    dispositionRules: {
      to_observation: {},
      to_ward: {},
      to_icu: { blocked: true, blockedMessage: "目前没有心包填塞或血流动力学不稳定，不需要 CCU 监护。" },
      discharge: {
        requires: ["ecg12", "nsaid_colchicine"],
        observeMinutes: 60,
        severityMax: 20,
        requireMessages: { ecg12: "先完成心电图并排除 STEMI。", nsaid_colchicine: "先开始 NSAID + 秋水仙碱抗炎治疗，再评估出院。" },
        severityMessage: "病情指数仍为 X，未达到离院标准（需 ≤20）。继续观察并复评。"
      }
    }
  });

  // ---------------------------------------------------------------------------
  // case pools and departments
  // ---------------------------------------------------------------------------

  const originalShift = { p1: 0, p2: 0, p3: 0, p4: 1, p5: 1, p6: 2 };
  const originalPool = DATA.CASES.map(function (c) {
    return Object.assign({}, c, { shift: originalShift[c.id], preferredArrival: c.arrival });
  });

  const emergencyExtraPool = [
    { id: "er_ugib_1", disease: "ugib", name: "王卫东", age: 61, sex: "男", triage: 2, complaint: "呕咖啡色液体、黑便 1 天", shift: 0 },
    { id: "er_ugib_2", disease: "ugib", name: "孙桂芳", age: 68, sex: "女", triage: 2, complaint: "黑便 2 天，头晕 1 小时", shift: 1 },
    { id: "er_stroke_1", disease: "stroke", name: "李桂兰", age: 67, sex: "女", triage: 2, complaint: "突发右侧肢体无力、言语含糊 1 小时", shift: 0 },
    { id: "er_stroke_2", disease: "stroke", name: "张德明", age: 72, sex: "男", triage: 2, complaint: "突发左侧肢体无力 2 小时", shift: 1, severity: 64 },
    { id: "er_hypo_1", disease: "hypoglycemia", name: "周建华", age: 55, sex: "男", triage: 2, complaint: "大汗、意识模糊 1 小时", shift: 1 },
    { id: "er_hypo_2", disease: "hypoglycemia", name: "吴秀英", age: 63, sex: "女", triage: 2, complaint: "心慌、手抖、意识模糊 30 分钟", shift: 2 },
    { id: "er_cap_n2", disease: "cap", name: "陈玉兰", age: 68, sex: "女", triage: 3, complaint: "发热、咳嗽 4 天，气促 1 天", shift: 2 },
    { id: "er_ugib_n2", disease: "ugib", name: "黄国庆", age: 57, sex: "男", triage: 2, complaint: "黑便 2 天，头晕、心慌 2 小时", shift: 2 }
  ];

  const respiratoryPool = [
    { id: "resp_cap_1", disease: "cap", name: "周桂兰", age: 71, sex: "女", triage: 3, complaint: "发热、咳嗽 3 天，气促半天", shift: 0 },
    { id: "resp_aecopd_1", disease: "aecopd", name: "李长顺", age: 68, sex: "男", triage: 3, complaint: "咳痰、气促加重 3 天", shift: 0 },
    { id: "resp_pneumo_1", disease: "pneumothorax", name: "林浩然", age: 24, sex: "男", triage: 2, complaint: "突发右侧胸痛、气促 4 小时", shift: 0 },
    { id: "resp_effusion_1", disease: "pleural_effusion", name: "张丽华", age: 58, sex: "女", triage: 3, complaint: "咳嗽、气促 2 周，右侧胸痛 3 天", shift: 1 },
    { id: "resp_pe_1", disease: "pe", name: "陈美玲", age: 62, sex: "女", triage: 2, complaint: "突发呼吸困难、胸痛 3 小时", shift: 1 },
    { id: "resp_asthma_1", disease: "asthma", name: "吴晓雯", age: 28, sex: "女", triage: 3, complaint: "喘息、胸闷 6 小时，加重 1 小时", shift: 1 },
    { id: "resp_aecopd_2", disease: "aecopd", name: "王秀珍", age: 74, sex: "女", triage: 2, complaint: "气促、嗜睡 1 天", shift: 2, severity: 55 },
    { id: "resp_pe_2", disease: "pe", name: "赵国强", age: 57, sex: "男", triage: 2, complaint: "气促、晕厥 1 小时", shift: 2, severity: 64 },
    { id: "resp_cap_2", disease: "cap", name: "孙国平", age: 66, sex: "男", triage: 3, complaint: "发热、咳嗽 5 天，气促 1 天", shift: 2 }
  ];

  const cardiologyPool = [
    { id: "card_stemi_1", disease: "stemi", name: "王建国", age: 58, sex: "男", triage: 2, complaint: "胸痛 40 分钟", shift: 0 },
    { id: "card_nstemi_1", disease: "nstemi", name: "赵建军", age: 64, sex: "男", triage: 2, complaint: "间断胸痛 2 天，加重 30 分钟", shift: 0 },
    { id: "card_af_1", disease: "af_rvr", name: "周丽娟", age: 66, sex: "女", triage: 3, complaint: "心悸、胸闷 1 天", shift: 0 },
    { id: "card_htn_2", disease: "htn_emergency", name: "何秀兰", age: 61, sex: "女", triage: 2, complaint: "头晕、恶心、血压升高 1 天", shift: 0 },
    { id: "card_peri_2", disease: "pericarditis", name: "许静", age: 29, sex: "女", triage: 4, complaint: "胸痛 1 天，坐位前倾缓解", shift: 0 },
    { id: "card_nstemi_2", disease: "nstemi", name: "钱淑芬", age: 70, sex: "女", triage: 2, complaint: "胸闷、气促 1 天", shift: 1 },
    { id: "card_ahf_1", disease: "ahf", name: "孙志远", age: 72, sex: "男", triage: 2, complaint: "夜间突发呼吸困难、不能平卧 2 小时", shift: 1 },
    { id: "card_af_2", disease: "af_rvr", name: "马建平", age: 59, sex: "男", triage: 2, complaint: "心悸、气促 6 小时", shift: 1, severity: 52 },
    { id: "card_peri_1", disease: "pericarditis", name: "徐明", age: 33, sex: "男", triage: 3, complaint: "发热、胸痛 2 天，深呼吸加重", shift: 1 },
    { id: "card_ahf_2", disease: "ahf", name: "刘桂英", age: 76, sex: "女", triage: 2, complaint: "气促、咳粉红色泡沫痰 1 小时", shift: 2, severity: 68 },
    { id: "card_htn_1", disease: "htn_emergency", name: "高峰", age: 54, sex: "男", triage: 2, complaint: "头痛、视物模糊 1 天", shift: 2 },
    { id: "card_stemi_2", disease: "stemi", name: "张秀英", age: 65, sex: "女", triage: 2, complaint: "胸痛 1 小时，伴大汗", shift: 2 },
    { id: "card_af_n2", disease: "af_rvr", name: "胡志刚", age: 68, sex: "男", triage: 3, complaint: "心悸、乏力 1 天", shift: 2 }
  ];

  const emergencyZones = {
    clinic: { id: "clinic", name: "急诊诊室", shortName: "诊室", kind: "门诊", capacity: 3, description: "接诊、问诊与初步处置" },
    observation: { id: "observation", name: "留观区", shortName: "留观", kind: "留观", capacity: 4, description: "短时间观察、补液与复评" },
    ward: { id: "ward", name: "急诊病房", shortName: "病房", kind: "住院", capacity: 6, description: "需要住院继续治疗" },
    icu: { id: "icu", name: "EICU", shortName: "EICU", kind: "监护", capacity: 2, description: "重症监护与器官支持" }
  };

  const respiratoryZones = {
    clinic: { id: "clinic", name: "呼吸门诊", shortName: "门诊", kind: "门诊", capacity: 2, description: "接诊、问诊与初步处置" },
    observation: { id: "observation", name: "呼吸留观", shortName: "留观", kind: "留观", capacity: 3, description: "短时间观察、雾化与复评" },
    ward: { id: "ward", name: "呼吸病房", shortName: "病房", kind: "住院", capacity: 6, description: "住院继续氧疗、雾化与抗感染" },
    icu: { id: "icu", name: "RICU", shortName: "RICU", kind: "监护", capacity: 2, description: "呼吸重症监护与通气支持" }
  };

  const cardiologyZones = {
    clinic: { id: "clinic", name: "心内科门诊", shortName: "门诊", kind: "门诊", capacity: 2, description: "接诊、问诊与初步处置" },
    observation: { id: "observation", name: "胸痛留观", shortName: "留观", kind: "留观", capacity: 3, description: "胸痛观察、心电图复评与等待结果" },
    ward: { id: "ward", name: "心内科病房", shortName: "病房", kind: "住院", capacity: 6, description: "住院继续抗栓、利尿与病因评估" },
    icu: { id: "icu", name: "CCU", shortName: "CCU", kind: "监护", capacity: 2, description: "冠心病重症监护与血流动力学支持" }
  };

  const DEPARTMENTS = {
    emergency: {
      id: "emergency",
      order: 1,
      name: "急诊医学科",
      shortName: "急诊科",
      station: "第一站",
      kicker: "急诊科 · 第一站",
      titleLines: ["急诊科，", "第一站。"],
      tagline: "先救命，再治病。",
      description: "从分诊、抢救到留观和交接，把 24 小时急诊的轻重缓急走一遍。",
      difficulty: "入门",
      duration: "约 20–30 分钟",
      startTime: DATA.START_TIME,
      endTime: DATA.END_TIME,
      tickMinutes: DATA.TICK_MINUTES,
      shifts: DATA.SHIFTS,
      zones: emergencyZones,
      zoneOrder: ["clinic", "observation", "ward", "icu"],
      actionLabels: {
        to_observation: "转留观区",
        to_ward: "收入急诊病房",
        to_icu: "转 EICU 监护",
        activate_cath: "启动导管室并转心内科",
        discharge: "准予出院",
        consult_cardio: "心内科急会诊",
        consult_resp: "呼吸内科会诊"
      },
      arrivalSlots: { 0: [500, 620, 810], 1: [990, 1180, 1320], 2: [1500, 1570, 1770] },
      casesPerShift: [3, 3, 2],
      casePool: originalPool.concat(emergencyExtraPool),
      requireUrgent: true,
      gradeThresholds: { S: 440, A: 350, B: 240 }
    },
    respiratory: {
      id: "respiratory",
      order: 2,
      name: "呼吸内科",
      shortName: "呼吸内科",
      station: "第二站",
      kicker: "呼吸内科 · 第二站",
      titleLines: ["呼吸内科，", "把气顺过来。"],
      tagline: "从气促、咳嗽和低氧里找病因。",
      description: "门诊、留观、呼吸病房和 RICU：看血气、读影像、决定氧疗与通气。",
      difficulty: "进阶",
      duration: "约 15–25 分钟",
      startTime: DATA.START_TIME,
      endTime: DATA.END_TIME,
      tickMinutes: DATA.TICK_MINUTES,
      shifts: DATA.SHIFTS,
      zones: respiratoryZones,
      zoneOrder: ["clinic", "observation", "ward", "icu"],
      actionLabels: {
        to_observation: "转呼吸留观",
        to_ward: "收入呼吸病房",
        to_icu: "转 RICU",
        discharge: "准予出院",
        consult_resp: "呼吸内科二线会诊",
        consult_senior: "上级医师会诊"
      },
      arrivalSlots: { 0: [520, 640, 820], 1: [1000, 1160, 1300], 2: [1500, 1620, 1760] },
      casesPerShift: [2, 2, 2],
      casePool: respiratoryPool,
      requireUrgent: true,
      gradeThresholds: { S: 330, A: 260, B: 180 }
    },
    cardiology: {
      id: "cardiology",
      order: 3,
      name: "心内科",
      shortName: "心内科",
      station: "第三站",
      kicker: "心内科 · 第三站",
      titleLines: ["心内科，", "先看心电图。"],
      tagline: "胸痛、心衰、房颤和高血压急症。",
      description: "门诊、胸痛留观、心内科病房和 CCU：在 24 小时里完成风险分层和收治。",
      difficulty: "进阶",
      duration: "约 15–25 分钟",
      startTime: DATA.START_TIME,
      endTime: DATA.END_TIME,
      tickMinutes: DATA.TICK_MINUTES,
      shifts: DATA.SHIFTS,
      zones: cardiologyZones,
      zoneOrder: ["clinic", "observation", "ward", "icu"],
      actionLabels: {
        to_observation: "转胸痛留观",
        to_ward: "收入心内科病房",
        to_icu: "转 CCU 监护",
        activate_cath: "启动导管室并转心内科",
        discharge: "准予出院",
        consult_cardio: "心内科二线急会诊",
        consult_senior: "上级医师会诊"
      },
      arrivalSlots: { 0: [500, 640, 830], 1: [1000, 1180, 1320], 2: [1500, 1620, 1770] },
      casesPerShift: [2, 2, 2],
      casePool: cardiologyPool,
      requireUrgent: true,
      gradeThresholds: { S: 340, A: 270, B: 190 }
    }
  };

  DATA.DEPARTMENTS = DEPARTMENTS;
  DATA.CASES = DEPARTMENTS.emergency.casePool;

  return DEPARTMENTS;
});
