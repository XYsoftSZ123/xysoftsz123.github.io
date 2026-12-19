(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.ERData = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const START_TIME = 8 * 60;
  const END_TIME = 32 * 60;
  const TICK_MINUTES = 10;

  const SHIFTS = [
    {
      id: 0,
      name: "早班",
      short: "早",
      start: 8 * 60,
      end: 16 * 60,
      range: "08:00–16:00",
      motto: "抓住晨间高危胸痛，把第一棒接稳。"
    },
    {
      id: 1,
      name: "晚班",
      short: "晚",
      start: 16 * 60,
      end: 24 * 60,
      range: "16:00–00:00",
      motto: "傍晚的过敏与夜前的代谢急症，一个都不能漏。"
    },
    {
      id: 2,
      name: "夜班",
      short: "夜",
      start: 24 * 60,
      end: 32 * 60,
      range: "00:00–08:00",
      motto: "凌晨的喘息声，考验观察与复评。"
    }
  ];

  const ZONES = {
    clinic: {
      id: "clinic",
      name: "急诊诊室",
      shortName: "诊室",
      kind: "门诊",
      capacity: 3,
      description: "接诊、问诊与初步处置"
    },
    observation: {
      id: "observation",
      name: "留观区",
      shortName: "留观",
      kind: "留观",
      capacity: 4,
      description: "短时间观察、补液与复评"
    },
    ward: {
      id: "ward",
      name: "急诊病房",
      shortName: "病房",
      kind: "住院",
      capacity: 6,
      description: "需要住院继续治疗"
    },
    icu: {
      id: "icu",
      name: "EICU",
      shortName: "EICU",
      kind: "监护",
      capacity: 2,
      description: "重症监护与器官支持"
    }
  };

  const TRIAGE = {
    1: { label: "Ⅰ级 · 立即", short: "Ⅰ", desc: "濒危，需立即抢救", tone: "red" },
    2: { label: "Ⅱ级 · 紧急", short: "Ⅱ", desc: "病情危重，需尽快处理", tone: "orange" },
    3: { label: "Ⅲ级 · 急", short: "Ⅲ", desc: "急症，需优先评估", tone: "amber" },
    4: { label: "Ⅳ级 · 次急", short: "Ⅳ", desc: "病情较轻，可候诊", tone: "green" },
    5: { label: "Ⅴ级 · 非急", short: "Ⅴ", desc: "非急症", tone: "blue" }
  };

  const ACTION_GROUPS = {
    exam: { label: "检查评估", hint: "先确认诊断与危险分层，但不要让检查延误救命处置。" },
    treat: { label: "治疗处置", hint: "一次点击即执行；展开“机制”可看药物或操作的作用原理。" },
    consult: { label: "会诊协作", hint: "会诊意见需要时间回报，危急患者不应等待会诊才开始初始处置。" },
    disposition: { label: "去向决定", hint: "床位有限。把患者放到合适的区域，而不是最“安全”的区域。" }
  };

  const ROLE_LABELS = {
    core: "推荐处置",
    support: "合理处置",
    optional: "可选处置",
    avoid: "不推荐",
    result: "结果回报",
    consult: "会诊意见",
    event: "值班事件",
    blocked: "暂不可执行"
  };

  const ROLE_POINTS = { core: 10, support: 6, optional: 2, avoid: -5 };

  const ACTIONS = {
    ecg12: {
      id: "ecg12",
      group: "exam",
      kind: "exam",
      icon: "activity",
      title: "12 导联心电图",
      sub: "床旁完成 · 约 2 分钟",
      resolveIn: 0,
      mechanism: "记录心脏电活动。ST 段抬高提示急性透壁性心肌缺血；心电图也能快速发现心律失常和电解质紊乱。"
    },
    troponin: {
      id: "troponin",
      group: "exam",
      kind: "exam",
      icon: "heart",
      title: "高敏肌钙蛋白",
      sub: "静脉采血 · 约 20 分钟回报",
      resolveIn: 20,
      mechanism: "肌钙蛋白是心肌损伤标志物。升高提示心肌坏死，但早期可能尚未升高，单次阴性不能排除急性心梗。"
    },
    cxr: {
      id: "cxr",
      group: "exam",
      kind: "exam",
      icon: "scan",
      title: "床旁胸部 X 线",
      sub: "约 20 分钟回报",
      resolveIn: 20,
      mechanism: "观察肺野、心影和胸膜。肺炎常表现为局灶性实变或斑片状浸润；也能帮助排查肺水肿、气胸等其他病因。"
    },
    cbc_crp: {
      id: "cbc_crp",
      group: "exam",
      kind: "exam",
      icon: "flask",
      title: "血常规 + CRP",
      sub: "静脉采血 · 约 20 分钟回报",
      resolveIn: 20,
      mechanism: "白细胞、中性粒细胞和 CRP 帮助判断感染与炎症程度；但不能单独确定病原体或感染部位。"
    },
    blood_culture: {
      id: "blood_culture",
      group: "exam",
      kind: "exam",
      icon: "flask",
      title: "血培养（双侧）",
      sub: "抗菌药前留取 · 约 40 分钟回报",
      resolveIn: 40,
      mechanism: "在抗菌药使用前留取可提高病原体检出率，结果用于后续精准调整治疗；但留取培养不应延误首剂抗菌药。"
    },
    blood_gas: {
      id: "blood_gas",
      group: "exam",
      kind: "exam",
      icon: "droplet",
      title: "动脉血气 + 乳酸",
      sub: "约 15 分钟回报",
      resolveIn: 15,
      mechanism: "评估氧合、通气、酸碱平衡和组织灌注。DKA 常见高阴离子间隙代谢性酸中毒；乳酸升高提示组织低灌注。"
    },
    glucose_ketone: {
      id: "glucose_ketone",
      group: "exam",
      kind: "exam",
      icon: "droplet",
      title: "床旁血糖 + 血酮",
      sub: "约 5 分钟回报",
      resolveIn: 5,
      mechanism: "床旁快速识别低血糖、高血糖和酮症。高血糖伴血酮升高和酸中毒是 DKA 的关键诊断依据。"
    },
    electrolytes: {
      id: "electrolytes",
      group: "exam",
      kind: "exam",
      icon: "flask",
      title: "电解质 + 肾功能",
      sub: "约 20 分钟回报",
      resolveIn: 20,
      mechanism: "DKA 患者总体缺钾，但初始血钾可正常或偏高；胰岛素和补液会使血钾下降，因此治疗前及治疗中都要监测血钾。"
    },
    repeat_electrolytes: {
      id: "repeat_electrolytes",
      group: "exam",
      kind: "exam",
      icon: "flask",
      title: "复查电解质",
      sub: "约 15 分钟回报 · 可重复",
      resolveIn: 15,
      repeatable: true,
      mechanism: "启动胰岛素和补液后复查血钾，指导是否补钾，避免低钾导致心律失常。"
    },
    stool_routine: {
      id: "stool_routine",
      group: "exam",
      kind: "exam",
      icon: "flask",
      title: "粪便常规 + 隐血",
      sub: "约 20 分钟回报",
      resolveIn: 20,
      mechanism: "帮助区分侵袭性细菌性肠炎、炎症性肠病等。大多数急性水样泻无需常规检查，也不应常规使用抗菌药。"
    },
    peak_flow: {
      id: "peak_flow",
      group: "exam",
      kind: "exam",
      icon: "wind",
      title: "呼气峰流速（PEF）",
      sub: "床旁 · 约 5 分钟",
      resolveIn: 0,
      mechanism: "反映大气道阻塞程度。支气管舒张后 PEF 改善提示可逆性气流受限，有助于评估哮喘严重程度和疗效。"
    },
    oxygen: {
      id: "oxygen",
      group: "treat",
      kind: "treat",
      icon: "wind",
      title: "氧疗",
      sub: "鼻导管/面罩 · 目标 SpO₂ 94–98%",
      mechanism: "提高吸入氧浓度，改善低氧血症。SpO₂ 正常时常规吸氧没有明确获益；目标是维持合适氧合，而不是越高越好。"
    },
    aspirin: {
      id: "aspirin",
      group: "treat",
      kind: "treat",
      icon: "pill",
      title: "阿司匹林 300 mg 嚼服",
      sub: "负荷量 · 立即",
      mechanism: "不可逆抑制血小板 COX-1，减少血栓素 A₂ 生成，从而抑制血小板聚集。疑似 STEMI 应尽早给予负荷量（无禁忌时）。"
    },
    ticagrelor: {
      id: "ticagrelor",
      group: "treat",
      kind: "treat",
      icon: "pill",
      title: "替格瑞洛 180 mg 口服",
      sub: "P2Y12 抑制剂负荷量",
      mechanism: "可逆性阻断血小板 P2Y12 受体，抑制 ADP 介导的血小板活化。与阿司匹林联合用于急性冠脉综合征的抗血小板治疗。"
    },
    antibiotics_cap: {
      id: "antibiotics_cap",
      group: "treat",
      kind: "treat",
      icon: "pill",
      title: "头孢曲松 2 g + 阿奇霉素 500 mg 静滴",
      sub: "经验性抗感染 · 首剂尽快",
      mechanism: "头孢曲松抑制细菌细胞壁合成；阿奇霉素抑制细菌蛋白质合成并覆盖非典型病原体。方案需结合当地耐药情况和过敏史。"
    },
    fluids: {
      id: "fluids",
      group: "treat",
      kind: "treat",
      icon: "droplet",
      title: "静脉补液",
      sub: "0.9% 氯化钠 500 ml · 快速输注",
      mechanism: "补充血管内容量，改善组织灌注。过敏性休克和 DKA 常需快速补液；心功能不全患者需谨慎评估容量负荷。"
    },
    epinephrine: {
      id: "epinephrine",
      group: "treat",
      kind: "treat",
      icon: "syringe",
      title: "肾上腺素 0.5 mg 肌注",
      sub: "大腿外侧 · 立即",
      mechanism: "α₁ 受体收缩血管、升高血压；β₁ 受体增强心肌收缩；β₂ 受体舒张支气管并抑制肥大细胞脱颗粒。肌注起效快，是过敏性休克的一线用药。"
    },
    antihistamine: {
      id: "antihistamine",
      group: "treat",
      kind: "treat",
      icon: "pill",
      title: "苯海拉明 25 mg 静注",
      sub: "辅助用药",
      mechanism: "阻断 H₁ 受体，缓解瘙痒和荨麻疹，但不能纠正低血压或气道梗阻，不能替代肾上腺素。"
    },
    steroid_iv: {
      id: "steroid_iv",
      group: "treat",
      kind: "treat",
      icon: "syringe",
      title: "甲泼尼龙 40 mg 静注",
      sub: "辅助用药",
      mechanism: "抑制迟发相炎症反应，可能减少双相反应；起效慢，不能替代肾上腺素，证据有限，仅作辅助考虑。"
    },
    salbutamol: {
      id: "salbutamol",
      group: "treat",
      kind: "treat",
      icon: "wind",
      title: "沙丁胺醇 5 mg 雾化",
      sub: "短效 β₂ 受体激动剂",
      mechanism: "选择性激动支气管平滑肌 β₂ 受体，增加细胞内 cAMP，使支气管舒张；同时可能引起心悸、低钾和手抖。"
    },
    ipratropium: {
      id: "ipratropium",
      group: "treat",
      kind: "treat",
      icon: "wind",
      title: "异丙托溴铵 0.5 mg 雾化",
      sub: "短效抗胆碱能药",
      mechanism: "阻断气道 M₃ 受体，减少迷走神经介导的支气管收缩和黏液分泌。与沙丁胺醇联合可增强支气管舒张。"
    },
    prednisone: {
      id: "prednisone",
      group: "treat",
      kind: "treat",
      icon: "pill",
      title: "泼尼松 40 mg 口服",
      sub: "全身糖皮质激素",
      mechanism: "抑制气道炎症和嗜酸性粒细胞活化，减少迟发相反应；起效需数小时，用于中重度哮喘急性发作的后续控制。"
    },
    insulin: {
      id: "insulin",
      group: "treat",
      kind: "treat",
      icon: "syringe",
      title: "胰岛素 0.1 U/kg/h 静脉泵入",
      sub: "小剂量持续输注",
      mechanism: "抑制肝糖输出、促进葡萄糖利用并抑制酮体生成，是 DKA 的核心治疗。开始前需确认血钾；血钾 <3.3 mmol/L 时应先补钾再启动胰岛素。"
    },
    potassium: {
      id: "potassium",
      group: "treat",
      kind: "treat",
      icon: "flask",
      title: "静脉补钾",
      sub: "10% 氯化钾 15 ml 加入 500 ml 液体",
      mechanism: "DKA 患者总体缺钾；胰岛素和补液使钾向细胞内转移，血钾下降。血钾 <5.0 mmol/L 且有继续下降趋势时考虑补钾，并监测心电图和血钾。"
    },
    antiemetic: {
      id: "antiemetic",
      group: "treat",
      kind: "treat",
      icon: "pill",
      title: "昂丹司琼 4 mg 静注",
      sub: "止吐 · 辅助",
      mechanism: "阻断 5-HT₃ 受体，减少恶心呕吐，帮助患者耐受口服补液；不能替代液体和电解质补充。"
    },
    ors: {
      id: "ors",
      group: "treat",
      kind: "treat",
      icon: "droplet",
      title: "口服补液盐",
      sub: "少量多次口服",
      mechanism: "按比例补充水和电解质，利用肠道钠-葡萄糖协同转运促进水分吸收；轻中度脱水首选，呕吐明显时需先控制呕吐或静脉补液。"
    },
    antibiotics_generic: {
      id: "antibiotics_generic",
      group: "treat",
      kind: "treat",
      icon: "pill",
      title: "左氧氟沙星 0.5 g 静滴",
      sub: "经验性抗菌治疗",
      mechanism: "氟喹诺酮类抑制细菌 DNA 旋转酶。急性水样泻多为病毒或自限性，无脓毒症、血便或高危因素时不应常规使用，避免不良反应和耐药风险。"
    },
    consult_cardio: {
      id: "consult_cardio",
      group: "consult",
      kind: "consult",
      icon: "users",
      title: "心内科急会诊",
      sub: "电话联系 · 约 5 分钟回复",
      resolveIn: 5,
      mechanism: "心内科医生评估心电图和再灌注策略，协助启动导管室。会诊不是再灌注的替代，不应延误绿色通道。"
    },
    consult_resp: {
      id: "consult_resp",
      group: "consult",
      kind: "consult",
      icon: "users",
      title: "呼吸内科会诊",
      sub: "约 10 分钟回复",
      resolveIn: 10,
      mechanism: "评估肺炎严重程度、氧合和抗菌方案，或评估哮喘控制与收治去向。"
    },
    consult_endocrine: {
      id: "consult_endocrine",
      group: "consult",
      kind: "consult",
      icon: "users",
      title: "内分泌科会诊",
      sub: "约 10 分钟回复",
      resolveIn: 10,
      mechanism: "协助制定 DKA 的液体、胰岛素和补钾方案，并评估诱因和后续糖尿病管理。"
    },
    to_observation: {
      id: "to_observation",
      group: "disposition",
      kind: "disposition",
      icon: "bed",
      title: "转留观区",
      sub: "继续评估与治疗",
      mechanism: "留观用于需要短时间观察、补液或治疗后再次评估的患者。应设定观察目标和复评时间，避免无效占用床位。"
    },
    to_ward: {
      id: "to_ward",
      group: "disposition",
      kind: "disposition",
      icon: "bed",
      title: "收入急诊病房",
      sub: "住院继续治疗",
      mechanism: "病情需要住院治疗但尚未达到重症监护指征时，收入病房继续治疗。需确认床位和交班信息。"
    },
    to_icu: {
      id: "to_icu",
      group: "disposition",
      kind: "disposition",
      icon: "activity",
      title: "转 EICU 监护",
      sub: "重症监护床位",
      mechanism: "适用于需要密切监护或器官支持的高危患者，如过敏性休克、重度 DKA。EICU 资源有限，应把床位留给最需要的患者。"
    },
    activate_cath: {
      id: "activate_cath",
      group: "disposition",
      kind: "disposition",
      icon: "activity",
      title: "启动导管室并转心内科",
      sub: "再灌注 · 需心内科会诊",
      mechanism: "直接 PCI 是 STEMI 的首选再灌注策略。尽早开通梗死相关动脉，可挽救濒死心肌、降低死亡率和心衰风险。"
    },
    discharge: {
      id: "discharge",
      group: "disposition",
      kind: "disposition",
      icon: "home",
      title: "准予出院",
      sub: "需达到离院标准",
      mechanism: "离院前应确认症状缓解、生命体征稳定、能口服补液或用药，并完成患者教育及复诊安排。留观患者需达到观察时长和稳定标准。"
    }
  };

  function done(p, id) {
    return !!(p.flags && p.flags[id] && p.flags[id].status === "done");
  }

  function pending(p, id) {
    return !!(p.flags && p.flags[id] && p.flags[id].status === "pending");
  }

  function helpful(p, id) {
    return done(p, id) && p.flags[id].helpful !== false;
  }

  function clamp100(value) {
    return Math.max(0, Math.min(100, value));
  }

  function ev(role, points, why) {
    return { role: role, points: points, why: why };
  }

  function oxygenEval(p, ctx) {
    const spo2 = ctx.vitals.spo2;
    if (spo2 < 94) {
      return ev("support", 6, "SpO₂ " + spo2 + "% 低于 94%，氧疗可以改善氧合、减轻组织缺氧；同时要寻找并处理低氧的原因。");
    }
    return ev("avoid", -3, "当前 SpO₂ " + spo2 + "%，没有低氧血症。SpO₂ 正常时常规吸氧没有明确获益，目标应是维持合适氧合，而不是越高越好。");
  }

  function potassiumEval(p, ctx) {
    const k = ctx.labs ? ctx.labs.k : null;
    if (k === null) {
      return ev("avoid", -4, "尚未获得血钾结果，无法判断是否需要补钾。");
    }
    if (!done(p, "insulin")) {
      return ev("avoid", -4, "当前血钾 " + k + " mmol/L，尚未启动胰岛素，未提示需要补钾；盲目补钾可能造成高钾血症。");
    }
    if (k < 3.5) {
      return ev("core", 8, "血钾 " + k + " mmol/L，已低于 3.5 mmol/L。胰岛素和补液使钾向细胞内转移，需积极补钾并监测心电图。");
    }
    if (k <= 5.0) {
      return ev("support", 5, "血钾 " + k + " mmol/L，较前下降，可考虑补钾并继续监测；补钾速度和浓度需按规范执行。");
    }
    return ev("avoid", -4, "血钾仍为 " + k + " mmol/L，暂不需要补钾。继续补液和胰岛素治疗后复查，血钾下降时再评估。");
  }

  const DISEASES = {
    stemi: {
      id: "stemi",
      name: "急性 ST 段抬高型心肌梗死（前壁）",
      shortName: "STEMI",
      revealOn: ["ecg12"],
      initialSeverity: 52,
      approach: 1.0,
      target: function (p, ctx) {
        const t = Math.max(0, ctx.time - p.arrival);
        return clamp100(52 + 0.28 * t - (helpful(p, "aspirin") ? 12 : 0) - (helpful(p, "ticagrelor") ? 10 : 0));
      },
      history: "今晨 7:30 搬重物时出现胸骨后压榨性疼痛，向左肩及左臂放射，伴大汗、恶心，休息后未缓解。吸烟 30 年，每日约 20 支。否认高血压、糖尿病史。",
      allergy: "否认药物、食物过敏史。",
      exam: "神志清楚，痛苦貌，大汗。双肺呼吸音清，未闻及湿啰音。心音低钝，未闻及新发杂音。腹软，无压痛。双下肢无水肿。",
      vitalsProfile: {
        stable: { temp: 36.6, hr: 74, sbp: 132, dbp: 82, rr: 16, spo2: 98, pain: 0 },
        critical: { temp: 36.8, hr: 120, sbp: 86, dbp: 54, rr: 28, spo2: 90, pain: 10 }
      },
      mentalStages: [
        { below: 70, label: "清醒" },
        { below: 88, label: "烦躁" },
        { below: 101, label: "意识模糊" }
      ],
      plan: {
        ecg12: ev("core", 10, "胸痛患者应在到达后 10 分钟内完成 12 导联心电图，以尽早识别 STEMI。"),
        troponin: ev("support", 5, "肌钙蛋白可支持心肌损伤诊断和危险分层；但不能等待结果再决定是否再灌注。"),
        cxr: ev("optional", 1, "胸片可协助鉴别其他胸痛病因，但不应延误再灌注。"),
        aspirin: ev("core", 10, "疑似 STEMI 应尽早给予阿司匹林负荷量（无禁忌时），抑制血小板聚集。"),
        ticagrelor: ev("core", 10, "P2Y12 抑制剂负荷量与阿司匹林联合，是 STEMI 抗血小板治疗的重要组成部分。"),
        oxygen: oxygenEval,
        consult_cardio: ev("core", 8, "心内科急会诊可确认再灌注策略并协助启动导管室；先完成心电图再呼叫会诊。"),
        activate_cath: ev("core", 15, "直接 PCI 是 STEMI 的首选再灌注策略，应尽快启动导管室并转运。"),
        to_ward: ev("avoid", -5, "STEMI 的首选是尽快再灌注，而不是先收入普通病房。每延迟一分钟，都有更多心肌坏死。"),
        discharge: ev("avoid", -8, "胸痛伴 ST 段抬高的患者严禁离院，必须先完成再灌注评估与处置。")
      },
      hintOrder: ["ecg12", "aspirin", "ticagrelor", "consult_cardio", "activate_cath", "troponin", "cxr", "oxygen"],
      timing: {
        ecg12: [{ within: 10, points: 8, label: "到院 10 分钟内完成心电图" }],
        activate_cath: [
          { within: 60, points: 8, label: "到院 60 分钟内启动导管室" },
          { within: 90, points: 4, label: "到院 90 分钟内启动导管室" }
        ]
      },
      results: {
        ecg12: function () {
          return {
            summary: "V2–V5 导联 ST 段抬高 0.2–0.4 mV，伴高尖 T 波",
            detail: "窦性心律，前壁导联 ST 段弓背向上抬高；提示急性前壁心肌损伤，需立即再灌注评估。",
            critical: true
          };
        },
        troponin: function (p, ctx) {
          const h = Math.max(0, (ctx.time - p.arrival) / 60);
          const value = (0.18 + 0.55 * Math.min(h, 3)).toFixed(2);
          return {
            summary: "高敏肌钙蛋白 T " + value + " ng/mL（高于参考上限）",
            detail: "心肌损伤标志物升高支持心肌梗死诊断；但不能等待结果再启动再灌注。"
          };
        },
        cxr: function () {
          return {
            summary: "双肺野清晰，心影大小正常",
            detail: "未见肺水肿、气胸或明显实变；胸片正常不能排除急性冠脉综合征。"
          };
        },
        consult_cardio: function () {
          return {
            summary: "心内科会诊：心电图符合急性前壁 STEMI，建议立即启动导管室行直接 PCI，并给予双联抗血小板治疗。",
            detail: "会诊已回复。请确认双联抗血小板治疗并尽快启动导管室。"
          };
        }
      },
      takeaway: "高危胸痛：先做心电图，再尽快再灌注；“先收住院观察”不是 STEMI 的答案。",
      dischargeRule: null
    },

    cap: {
      id: "cap",
      name: "社区获得性肺炎（非重症）",
      shortName: "CAP",
      revealOn: ["cxr"],
      initialSeverity: 40,
      approach: 0.8,
      target: function (p, ctx) {
        const t = Math.max(0, ctx.time - p.arrival);
        return clamp100(
          40 + 0.055 * t -
          (helpful(p, "antibiotics_cap") ? 25 : 0) -
          (helpful(p, "oxygen") ? 6 : 0) -
          (helpful(p, "fluids") ? 4 : 0)
        );
      },
      history: "3 天前受凉后出现发热，最高 38.9℃，咳嗽、咳黄痰，自服感冒药无好转。半天来活动后气促。既往高血压 10 年，规律服药；2 型糖尿病，口服二甲双胍。",
      allergy: "否认药物过敏史。",
      exam: "神志清楚，口唇无发绀。右下肺可闻及湿啰音。心率齐，未闻及杂音。腹软，无压痛。双下肢无水肿。",
      vitalsProfile: {
        stable: { temp: 36.9, hr: 78, sbp: 128, dbp: 78, rr: 16, spo2: 97, pain: 0 },
        critical: { temp: 39.6, hr: 122, sbp: 92, dbp: 58, rr: 30, spo2: 86, pain: 4 }
      },
      mentalStages: [
        { below: 55, label: "清醒" },
        { below: 80, label: "精神差" },
        { below: 101, label: "嗜睡" }
      ],
      plan: {
        cxr: ev("core", 10, "胸片是判断肺炎部位、范围及并发症的基础检查；同时要评估氧合和严重程度。"),
        cbc_crp: ev("support", 5, "血常规和 CRP 支持感染与炎症判断，但需结合临床和影像，不能替代病原学。"),
        blood_culture: ev("optional", 2, "住院肺炎患者可在抗菌药前留取血培养，提高病原体检出率；留取不应延误首剂用药。"),
        oxygen: oxygenEval,
        antibiotics_cap: ev("core", 12, "及时给予覆盖典型和非典型病原体的经验性抗菌治疗；需结合当地耐药情况和过敏史。"),
        consult_resp: ev("optional", 2, "呼吸科会诊可协助严重程度判断和抗菌方案，但非重症患者不是必须等待会诊。"),
        to_ward: ev("core", 8, "老年、有糖尿病且存在低氧的肺炎患者，需要住院继续抗感染和氧合评估。"),
        to_icu: ev("avoid", -5, "目前没有休克或呼吸衰竭，不需要 EICU；把监护床位留给更需要的患者。"),
        discharge: ev("avoid", -8, "肺炎尚未完成治疗，且患者存在低氧和基础病，不符合出院标准。")
      },
      hintOrder: ["oxygen", "cxr", "cbc_crp", "blood_culture", "antibiotics_cap", "consult_resp", "to_ward"],
      timing: {
        antibiotics_cap: [{ within: 60, points: 6, label: "到院 60 分钟内给予首剂抗菌药" }]
      },
      results: {
        cxr: function () {
          return {
            summary: "右下肺斑片状实变影",
            detail: "右下肺野可见斑片状密度增高影，边界模糊；心影不大，双侧肋膈角锐利。符合社区获得性肺炎表现。",
            critical: false
          };
        },
        cbc_crp: function () {
          return {
            summary: "WBC 13.8×10⁹/L，中性粒细胞 84%，CRP 86 mg/L",
            detail: "白细胞和 CRP 升高，支持细菌性感染；需结合临床和影像判断。"
          };
        },
        blood_culture: function () {
          return {
            summary: "血培养已留取；需氧瓶暂未报告",
            detail: "最终结果通常需 24–48 小时；抗菌药前留取可提高检出率，但不影响首剂用药时机。"
          };
        },
        consult_resp: function () {
          return {
            summary: "呼吸内科会诊：考虑社区获得性肺炎，建议住院抗感染治疗，完善血培养后尽早首剂抗菌药；目前无重症肺炎表现。",
            detail: "会诊已回复。请结合氧合和基础病安排收治。"
          };
        }
      },
      takeaway: "肺炎不是“开点抗生素回家”：先看氧合、基础病和严重程度，再决定去向。",
      dischargeRule: null
    },

    gastro: {
      id: "gastro",
      name: "急性胃肠炎伴轻度脱水",
      shortName: "急性胃肠炎",
      revealOn: [],
      initialSeverity: 22,
      approach: 0.9,
      target: function (p, ctx) {
        const t = Math.max(0, ctx.time - p.arrival);
        return clamp100(
          22 + 0.02 * t -
          (helpful(p, "fluids") ? 14 : 0) -
          (helpful(p, "ors") ? 7 : 0) -
          (helpful(p, "antiemetic") ? 5 : 0)
        );
      },
      history: "昨日晚间进食外卖后出现恶心、呕吐 3 次，水样便 5 次，无发热、无血便。今日感口渴、乏力。否认药物过敏史。",
      allergy: "否认药物、食物过敏史。",
      exam: "神志清楚，轻度口干，皮肤弹性稍差。腹软，脐周轻压痛，无反跳痛，肠鸣音活跃。",
      vitalsProfile: {
        stable: { temp: 36.8, hr: 76, sbp: 118, dbp: 76, rr: 16, spo2: 98, pain: 0 },
        critical: { temp: 37.2, hr: 116, sbp: 92, dbp: 60, rr: 22, spo2: 96, pain: 5 }
      },
      mentalStages: [{ below: 101, label: "清醒" }],
      plan: {
        stool_routine: ev("optional", 2, "患者为急性水样泻、无血便和发热，粪便常规并非必需；如出现血便、高热或病程迁延再考虑。"),
        electrolytes: ev("optional", 2, "呕吐明显时可评估电解质；本患者轻度脱水，可经口服补液盐纠正，非必需。"),
        fluids: ev("core", 10, "患者呕吐明显、口渴且皮肤弹性稍差，静脉补液可尽快恢复有效循环容量。"),
        antiemetic: ev("support", 5, "止吐治疗可减少呕吐，帮助患者耐受口服补液；同时仍需补足液体和电解质。"),
        ors: ev("support", 5, "口服补液盐利用肠道钠-葡萄糖协同转运促进水分吸收，是轻中度脱水的基础治疗。"),
        antibiotics_generic: ev("avoid", -6, "急性水样泻多为病毒或自限性，无脓毒症、血便或高危因素时不应常规使用抗菌药；不必要的抗菌药会带来不良反应和耐药风险。"),
        to_observation: ev("core", 6, "留观补液并复评：症状轻、病情稳定，不需要住院或 EICU。"),
        discharge: ev("core", 6, "达到留观时长、补液后症状缓解且能口服补液时，可准予出院并做患者教育。"),
        to_ward: ev("avoid", -4, "急性胃肠炎伴轻度脱水无需住院；留观补液后复评即可。"),
        to_icu: ev("avoid", -5, "生命体征稳定，不需要 EICU 监护；把资源留给真正危重的患者。")
      },
      hintOrder: ["fluids", "antiemetic", "ors", "to_observation", "discharge", "stool_routine", "electrolytes"],
      timing: {
        fluids: [{ within: 30, points: 4, label: "到院 30 分钟内开始补液" }]
      },
      results: {
        stool_routine: function () {
          return {
            summary: "粪便白细胞 0–2/HP，红细胞阴性，隐血阴性",
            detail: "不支持侵袭性细菌性肠炎；急性水样泻多为病毒或自限性，不常规使用抗菌药。"
          };
        },
        electrolytes: function () {
          return {
            summary: "K⁺ 3.6 mmol/L，Na⁺ 136 mmol/L，Cl⁻ 101 mmol/L",
            detail: "轻度低钾，与呕吐、腹泻丢失有关；可经口服补液盐和食物补充，必要时复查。"
          };
        }
      },
      takeaway: "轻症腹泻的重点是补液和复评，不是抗菌药；留观也要有明确的离院标准。",
      dischargeRule: {
        location: "observation",
        observeMinutes: 20,
        requires: ["fluids"],
        severityMax: 25,
        timingMessage: "留观补液至少 20 分钟并复评，确认能口服补液、症状缓解后方可离院。"
      }
    },

    anaphylaxis: {
      id: "anaphylaxis",
      name: "过敏性休克",
      shortName: "过敏性休克",
      revealOn: [],
      initialSeverity: 68,
      approach: 1.6,
      target: function (p, ctx) {
        const t = Math.max(0, ctx.time - p.arrival);
        return clamp100(
          68 + 0.85 * t -
          (helpful(p, "epinephrine") ? 56 : 0) -
          (helpful(p, "fluids") ? 10 : 0) -
          (helpful(p, "oxygen") ? 4 : 0) -
          (helpful(p, "salbutamol") ? 3 : 0) -
          (helpful(p, "antihistamine") ? 1 : 0) -
          (helpful(p, "steroid_iv") ? 2 : 0)
        );
      },
      history: "15 分钟前聚餐进食虾类后突发全身瘙痒、大片风团，伴胸闷、气促、头晕、恶心。既往有过敏性鼻炎，曾疑“海鲜过敏”但未系统就诊。",
      allergy: "否认已知药物过敏；疑海鲜过敏，未系统评估。",
      exam: "神志清，焦虑，全身大片风团。口唇轻度肿胀，双肺可闻及散在哮鸣音。四肢湿冷，毛细血管再充盈 3 秒。",
      vitalsProfile: {
        stable: { temp: 36.6, hr: 78, sbp: 116, dbp: 72, rr: 16, spo2: 98, pain: 1 },
        critical: { temp: 36.8, hr: 142, sbp: 66, dbp: 38, rr: 34, spo2: 88, pain: 5 }
      },
      mentalStages: [
        { below: 60, label: "清醒" },
        { below: 82, label: "焦虑" },
        { below: 101, label: "意识模糊" }
      ],
      plan: {
        epinephrine: ev("core", 15, "肾上腺素是过敏性休克的一线用药，应立即大腿外侧肌注；不要等待静脉通路或抗组胺药。"),
        oxygen: oxygenEval,
        fluids: ev("core", 8, "快速静脉补液可恢复有效循环容量，纠正分布性休克；必要时重复评估。"),
        salbutamol: ev("support", 4, "患者有哮鸣音，雾化沙丁胺醇可缓解支气管痉挛；但它不能替代肾上腺素。"),
        antihistamine: ev("optional", 2, "抗组胺药可缓解瘙痒和荨麻疹，但不能纠正休克或气道梗阻，只能作为肾上腺素后的辅助。"),
        steroid_iv: ev("optional", 1, "糖皮质激素可能减轻迟发相炎症，但起效慢、证据有限，不能替代肾上腺素。"),
        to_icu: ev("core", 8, "休克患者需要 EICU 密切监护，警惕双相反应和气道水肿；转运前先完成初步稳定。"),
        to_observation: ev("optional", 3, "若肾上腺素后迅速稳定，可留观继续监测双相反应；留观至少 60 分钟并复评。"),
        discharge: ev("support", 4, "留观满 60 分钟、症状消失且生命体征稳定后，可出院并交代过敏原回避和肾上腺素笔使用。")
      },
      hintOrder: ["epinephrine", "oxygen", "fluids", "salbutamol", "to_icu", "to_observation", "discharge", "antihistamine", "steroid_iv"],
      timing: {
        epinephrine: [
          { within: 10, points: 10, label: "到院 10 分钟内肌注肾上腺素" },
          { within: 20, points: 5, label: "到院 20 分钟内肌注肾上腺素" }
        ]
      },
      results: {},
      takeaway: "过敏性休克：肾上腺素肌注是第一动作；抗组胺药和激素都不是一线抢救药。",
      dischargeRule: {
        location: "observation",
        observeMinutes: 60,
        requires: ["epinephrine"],
        severityMax: 20,
        timingMessage: "过敏性休克留观至少 60 分钟并复评，警惕双相反应。"
      }
    },

    dka: {
      id: "dka",
      name: "糖尿病酮症酸中毒（DKA）",
      shortName: "DKA",
      revealOn: ["glucose_ketone"],
      initialSeverity: 58,
      approach: 0.9,
      target: function (p, ctx) {
        const t = Math.max(0, ctx.time - p.arrival);
        return clamp100(
          58 + 0.085 * t -
          (helpful(p, "fluids") ? 20 : 0) -
          (helpful(p, "insulin") ? 26 : 0) -
          (helpful(p, "potassium") ? 4 : 0)
        );
      },
      history: "3 天前出现明显口渴、多尿，饮水量增多；1 天来乏力、恶心、呕吐 2 次，今晨起精神萎靡。既往 2 型糖尿病 5 年，近 1 周自行停用二甲双胍，未监测血糖。",
      allergy: "否认药物过敏史。",
      exam: "神志清楚，精神萎靡，口唇干燥。呼吸深大，可闻及烂苹果味。腹软，无压痛。皮肤弹性差。",
      vitalsProfile: {
        stable: { temp: 36.8, hr: 78, sbp: 122, dbp: 78, rr: 16, spo2: 98, pain: 0 },
        critical: { temp: 37.2, hr: 132, sbp: 86, dbp: 54, rr: 34, spo2: 95, pain: 3 }
      },
      mentalStages: [
        { below: 75, label: "清醒（精神差）" },
        { below: 90, label: "嗜睡" },
        { below: 101, label: "意识模糊" }
      ],
      plan: {
        glucose_ketone: ev("core", 10, "床旁血糖和血酮可快速确认高血糖与酮症；这是启动后续 DKA 处置的前提。"),
        electrolytes: ev("core", 8, "开始胰岛素前必须知道血钾：初始血钾可正常或偏高，但总体缺钾；血钾 <3.3 mmol/L 时应先补钾。"),
        blood_gas: ev("support", 5, "血气分析判断酸中毒程度和乳酸；pH、HCO₃⁻ 与阴离子间隙指导严重程度评估和复评。"),
        repeat_electrolytes: ev("support", 4, "启动胰岛素和补液后血钾会下降，复查电解质可及时发现低钾并指导补钾。"),
        fluids: ev("core", 10, "0.9% 氯化钠快速补液恢复有效循环容量，改善组织灌注，是 DKA 的基础治疗。"),
        insulin: ev("core", 14, "小剂量胰岛素持续静脉输注抑制酮体生成、降低血糖，是 DKA 的核心治疗；开始前确认血钾。"),
        potassium: potassiumEval,
        oxygen: oxygenEval,
        consult_endocrine: ev("support", 4, "内分泌科会诊协助制定补液、胰岛素和补钾方案，并评估诱因和后续糖尿病管理。"),
        to_icu: ev("core", 8, "DKA 患者需要密切监测血糖、血钾、酸碱状态和意识，EICU 是合适的收治去向。"),
        to_ward: ev("support", 5, "若经过初步补液和胰岛素后病情稳定，可收入急诊病房继续治疗；不稳定时应选择 EICU。"),
        discharge: ev("avoid", -8, "DKA 需要住院治疗和持续监测，不能离院。")
      },
      hintOrder: ["glucose_ketone", "electrolytes", "fluids", "insulin", "blood_gas", "repeat_electrolytes", "potassium", "consult_endocrine", "to_icu", "to_ward"],
      timing: {
        fluids: [{ within: 20, points: 5, label: "到院 20 分钟内开始补液" }],
        insulin: [{ within: 40, points: 5, label: "到院 40 分钟内启动胰岛素" }]
      },
      results: {
        glucose_ketone: function (p, ctx) {
          return {
            summary: "床旁血糖 " + ctx.labs.glucose + " mmol/L，血酮 " + ctx.labs.ketone + " mmol/L（显著升高）",
            detail: "高血糖伴血酮显著升高，符合糖尿病酮症；需结合血气分析判断酸中毒程度。",
            critical: true
          };
        },
        electrolytes: function (p, ctx) {
          return {
            summary: "K⁺ " + ctx.labs.k + " mmol/L，Na⁺ 132 mmol/L，肌酐 118 μmol/L",
            detail: "初始血钾可正常或偏高，但总体缺钾；胰岛素和补液会使血钾下降，治疗中需复查。"
          };
        },
        blood_gas: function (p, ctx) {
          return {
            summary: "pH " + ctx.labs.ph + "，HCO₃⁻ " + ctx.labs.hco3 + " mmol/L，乳酸 " + ctx.labs.lactate + " mmol/L",
            detail: "高阴离子间隙代谢性酸中毒，符合 DKA；乳酸轻度升高提示组织低灌注。"
          };
        },
        repeat_electrolytes: function (p, ctx) {
          const k = ctx.labs.k;
          const critical = k < 3.5;
          let detail = "血钾仍 ≥5.0 mmol/L，暂不补钾，继续监测。";
          if (k < 3.5) detail = "血钾已低于 3.5 mmol/L，需积极补钾并监测心电图。";
          else if (k < 5.0) detail = "血钾较前下降，可考虑补钾并继续监测。";
          return { summary: "复查血钾 K⁺ " + k + " mmol/L", detail: detail, critical: critical };
        },
        consult_endocrine: function () {
          return {
            summary: "内分泌科会诊：符合 DKA，建议继续 0.9% 氯化钠补液和小剂量胰岛素静脉输注，监测血钾、血糖和血气；血糖降至约 11.1 mmol/L 时可考虑加用含糖液体。",
            detail: "会诊已回复。请按病情变化动态调整液体和胰岛素，并安排合适去向。"
          };
        }
      },
      takeaway: "DKA 的两大核心是补液和胰岛素；开始胰岛素前先看血钾，治疗中还要复查血钾。",
      dischargeRule: null
    },

    asthma: {
      id: "asthma",
      name: "支气管哮喘急性发作（中度）",
      shortName: "哮喘急性发作",
      revealOn: [],
      initialSeverity: 48,
      approach: 0.9,
      target: function (p, ctx) {
        const t = Math.max(0, ctx.time - p.arrival);
        return clamp100(
          48 + 0.035 * t -
          (helpful(p, "salbutamol") ? 20 : 0) -
          (helpful(p, "ipratropium") ? 9 : 0) -
          (helpful(p, "prednisone") ? 10 : 0) -
          (helpful(p, "oxygen") ? 4 : 0)
        );
      },
      history: "6 小时前接触冷空气后出现喘息、胸闷，夜间逐渐加重，不能平卧。既往哮喘 10 年，规律使用吸入激素，2 天前因感冒自行停药。",
      allergy: "否认药物过敏史。",
      exam: "神志清，焦虑，端坐呼吸，说话成句。双肺可闻及弥漫性哮鸣音，呼气相延长，无明显三凹征。",
      vitalsProfile: {
        stable: { temp: 36.7, hr: 78, sbp: 132, dbp: 84, rr: 16, spo2: 98, pain: 0 },
        critical: { temp: 36.9, hr: 132, sbp: 100, dbp: 62, rr: 38, spo2: 86, pain: 3 }
      },
      mentalStages: [
        { below: 65, label: "清醒" },
        { below: 85, label: "焦虑" },
        { below: 101, label: "嗜睡" }
      ],
      plan: {
        peak_flow: ev("support", 4, "PEF 可客观评估气道阻塞程度和支气管舒张反应，帮助判断严重程度和疗效。"),
        cxr: ev("optional", 1, "胸片用于排查肺炎、气胸等并发症；单纯哮喘急性发作不是常规必需。"),
        blood_gas: ev("optional", 2, "中度发作可暂不查血气；若出现重度低氧、意识改变或呼吸肌疲劳，应及时评估。"),
        salbutamol: ev("core", 12, "短效 β₂ 受体激动剂雾化是急性发作的一线支气管舒张治疗，应尽早给予。"),
        ipratropium: ev("support", 6, "联合异丙托溴铵可增强支气管舒张，尤其适用于中重度发作。"),
        oxygen: oxygenEval,
        prednisone: ev("core", 8, "中重度哮喘急性发作应尽早给予全身糖皮质激素，减少气道炎症和复发；口服泼尼松是合适选择。"),
        consult_resp: ev("optional", 2, "呼吸科会诊可协助评估严重程度和收治去向，但不应延误初始支气管舒张和激素治疗。"),
        to_observation: ev("core", 6, "留观继续雾化、评估治疗反应；病情稳定后可在留观区复评是否出院。"),
        to_ward: ev("support", 5, "若初始治疗后反应不佳或仍有低氧，可收入急诊病房继续治疗。"),
        to_icu: ev("avoid", -5, "目前没有意识改变、衰竭或严重低氧，不需要 EICU；把监护床位留给更需要的患者。"),
        discharge: ev("core", 6, "留观至少 30 分钟、症状明显缓解且能维持 SpO₂ 后，可出院并安排随访和吸入治疗。")
      },
      hintOrder: ["salbutamol", "ipratropium", "oxygen", "prednisone", "peak_flow", "consult_resp", "to_observation", "discharge", "blood_gas", "cxr"],
      timing: {
        salbutamol: [{ within: 20, points: 5, label: "到院 20 分钟内给予支气管舒张剂" }]
      },
      results: {
        peak_flow: function () {
          return {
            summary: "PEF 预计值的 58%，支气管舒张后改善 18%",
            detail: "提示可逆性气流受限和中度气道阻塞；需结合临床严重程度判断。"
          };
        },
        cxr: function () {
          return {
            summary: "双肺透亮度增加，未见实变或气胸",
            detail: "胸片主要用于排查肺炎、气胸等并发症；单纯哮喘急性发作胸片可正常或过度充气。"
          };
        },
        blood_gas: function () {
          return {
            summary: "pH 7.43，PaCO₂ 32 mmHg，PaO₂ 78 mmHg",
            detail: "轻度低氧和过度通气，暂无 CO₂ 潴留；若 PaCO₂ 正常化或升高，需警惕呼吸肌疲劳。"
          };
        },
        consult_resp: function () {
          return {
            summary: "呼吸内科会诊：哮喘急性发作，继续雾化支气管舒张剂和全身激素，留观复评；若改善不佳或出现危重征象，收入院或 EICU。",
            detail: "会诊已回复。请结合治疗反应选择留观或收治。"
          };
        }
      },
      takeaway: "哮喘急性发作：先支气管舒张和激素，再评估反应；留观时长和离院标准同样重要。",
      dischargeRule: {
        location: "observation",
        observeMinutes: 30,
        requires: ["salbutamol", "prednisone"],
        severityMax: 25,
        timingMessage: "留观至少 30 分钟并复评，确认症状缓解、能维持氧合后方可离院。"
      }
    }
  };

  const CASES = [
    {
      id: "p1",
      disease: "stemi",
      name: "王建国",
      age: 58,
      sex: "男",
      arrival: 8 * 60 + 10,
      triage: 2,
      complaint: "胸痛 40 分钟"
    },
    {
      id: "p2",
      disease: "cap",
      name: "李秀兰",
      age: 72,
      sex: "女",
      arrival: 10 * 60 + 20,
      triage: 3,
      complaint: "发热、咳嗽 3 天，气促半天"
    },
    {
      id: "p3",
      disease: "gastro",
      name: "赵敏",
      age: 19,
      sex: "女",
      arrival: 13 * 60 + 30,
      triage: 4,
      complaint: "恶心、呕吐、腹泻 1 天"
    },
    {
      id: "p4",
      disease: "anaphylaxis",
      name: "陈晓",
      age: 24,
      sex: "女",
      arrival: 16 * 60 + 30,
      triage: 1,
      complaint: "进食虾后全身风团、胸闷 15 分钟"
    },
    {
      id: "p5",
      disease: "dka",
      name: "刘志强",
      age: 46,
      sex: "男",
      arrival: 19 * 60 + 40,
      triage: 2,
      complaint: "口渴、多尿 3 天，乏力、恶心 1 天"
    },
    {
      id: "p6",
      disease: "asthma",
      name: "周雨桐",
      age: 27,
      sex: "女",
      arrival: 26 * 60 + 10,
      triage: 3,
      complaint: "喘息、胸闷 6 小时，加重 1 小时"
    }
  ];

  // 由自动化校准：理想路径 356 分，仅做核心路径约 293 分。
  const GRADE_THRESHOLDS = { S: 330, A: 270, B: 190 };

  return {
    START_TIME: START_TIME,
    END_TIME: END_TIME,
    TICK_MINUTES: TICK_MINUTES,
    SHIFTS: SHIFTS,
    ZONES: ZONES,
    TRIAGE: TRIAGE,
    ACTION_GROUPS: ACTION_GROUPS,
    ROLE_LABELS: ROLE_LABELS,
    ROLE_POINTS: ROLE_POINTS,
    ACTIONS: ACTIONS,
    DISEASES: DISEASES,
    CASES: CASES,
    GRADE_THRESHOLDS: GRADE_THRESHOLDS,
    helpers: { done: done, pending: pending, helpful: helpful }
  };
});
