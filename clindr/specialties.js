(function (root, factory) {
  const DATA = typeof module === "object" && module.exports ? require("./data.js") : root.ERData;
  if (typeof module === "object" && module.exports) {
    require("./departments.js");
    factory(DATA);
  } else {
    factory(DATA);
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function (DATA) {
  "use strict";

  const { helpful } = DATA.helpers;
  const ACTIONS = DATA.ACTIONS;
  const DISEASES = DATA.DISEASES;

  function ev(role, points, why) {
    return { role: role, points: points, why: why };
  }

  function clamp100(value) {
    return Math.max(0, Math.min(100, value));
  }

  function vp(temp, hr, sbp, dbp, rr, spo2, pain) {
    return { temp: temp, hr: hr, sbp: sbp, dbp: dbp, rr: rr, spo2: spo2, pain: pain };
  }

  function out(summary, detail, extra) {
    return Object.assign({ summary: summary, detail: detail }, extra || {});
  }

  function oxygenEval(p, ctx) {
    const spo2 = ctx.vitals.spo2;
    if (spo2 < 94) return ev("support", 6, "SpO₂ " + spo2 + "% 低于 94%，氧疗可以改善氧合、减轻组织缺氧；同时要寻找并处理低氧的原因。");
    return ev("avoid", -3, "当前 SpO₂ " + spo2 + "%，没有低氧血症。SpO₂ 正常时常规吸氧没有明确获益，目标应是维持合适氧合，而不是越高越好。");
  }

  const MENTAL_ALERT = [{ below: 60, label: "清醒" }, { below: 80, label: "焦虑" }, { below: 101, label: "意识模糊" }];
  const MENTAL_SEPSIS = [{ below: 55, label: "清醒" }, { below: 75, label: "嗜睡" }, { below: 90, label: "意识模糊" }, { below: 101, label: "昏迷" }];
  const MENTAL_CALM = [{ below: 65, label: "清醒" }, { below: 85, label: "嗜睡" }, { below: 101, label: "意识模糊" }];

  // ---------------------------------------------------------------------------
  // specialty actions
  // ---------------------------------------------------------------------------

  Object.assign(ACTIONS, {
    abdominal_ultrasound: {
      id: "abdominal_ultrasound", group: "exam", kind: "exam", icon: "scan",
      title: "腹部超声", sub: "约 15 分钟回报", resolveIn: 15,
      mechanism: "无创、快速评估肝胆胰脾、胆囊壁、胆管扩张、腹腔积液和部分肠管病变；受肠气影响，必要时需 CT 补充。"
    },
    abdominal_ct: {
      id: "abdominal_ct", group: "exam", kind: "exam", icon: "scan",
      title: "腹部 CT（平扫/增强）", sub: "约 25 分钟回报", resolveIn: 25,
      mechanism: "断层显示腹腔脏器、肠壁、胰周渗出、游离气体、积液和血管；增强 CT 可评估缺血、坏死和感染灶。"
    },
    abdominal_xray: {
      id: "abdominal_xray", group: "exam", kind: "exam", icon: "scan",
      title: "立位腹平片 / 胸片", sub: "约 15 分钟回报", resolveIn: 15,
      mechanism: "立位片可显示气液平、肠管扩张和膈下游离气体；对肠梗阻和消化道穿孔有重要提示，但敏感度有限。"
    },
    lipase: {
      id: "lipase", group: "exam", kind: "exam", icon: "flask",
      title: "血脂肪酶 + 淀粉酶", sub: "约 20 分钟回报", resolveIn: 20,
      mechanism: "脂肪酶升高超过正常上限 3 倍支持急性胰腺炎诊断；升高程度与病情严重程度不总是平行。"
    },
    coagulation: {
      id: "coagulation", group: "exam", kind: "exam", icon: "flask",
      title: "凝血功能 + 血氨", sub: "约 20 分钟回报", resolveIn: 20,
      mechanism: "肝硬化患者凝血功能反映合成功能；血氨升高支持肝性脑病，但血氨水平与脑病程度不完全相关。"
    },
    analgesia: {
      id: "analgesia", group: "treat", kind: "treat", icon: "pill",
      title: "镇痛（对乙酰氨基酚/吗啡按需）", sub: "评估疼痛与禁忌",
      mechanism: "通过不同机制减轻疼痛和应激反应；需评估呼吸、血压、意识、过敏史和肝肾功能，避免掩盖病情变化。"
    },
    npo: {
      id: "npo", group: "treat", kind: "treat", icon: "alert",
      title: "禁食 + 静脉维持", sub: "NPO",
      mechanism: "让胃肠道休息、减少消化液分泌和误吸风险，并为可能的手术或内镜做准备；同时需静脉补液维持容量和电解质。"
    },
    octreotide: {
      id: "octreotide", group: "treat", kind: "treat", icon: "syringe",
      title: "奥曲肽 50 μg 静推 + 维持", sub: "降低门脉压力",
      mechanism: "生长抑素类似物，收缩内脏血管、减少门静脉血流，降低曲张静脉压力；是食管胃底静脉曲张出血的一线药物。"
    },
    lactulose: {
      id: "lactulose", group: "treat", kind: "treat", icon: "pill",
      title: "乳果糖 30 ml 口服/灌肠", sub: "降血氨",
      mechanism: "在结肠被细菌分解为有机酸，降低肠道 pH，使 NH₃ 转化为不易吸收的 NH₄⁺ 并促进排泄；是肝性脑病的基础治疗。"
    },
    rifaximin: {
      id: "rifaximin", group: "treat", kind: "treat", icon: "pill",
      title: "利福昔明 400 mg 口服", sub: "肠道抗菌 · 肝性脑病",
      mechanism: "几乎不被吸收的利福霉素类抗菌药，减少肠道产氨细菌，常与乳果糖联合用于肝性脑病的治疗和二级预防。"
    },
    paracentesis: {
      id: "paracentesis", group: "treat", kind: "treat", icon: "syringe",
      title: "诊断性腹腔穿刺", sub: "床旁 · 送检腹水",
      mechanism: "抽取腹水进行细胞计数、蛋白、培养和细胞学检查；自发性细菌性腹膜炎的诊断依赖腹水多形核白细胞计数。"
    },
    albumin_iv: {
      id: "albumin_iv", group: "treat", kind: "treat", icon: "droplet",
      title: "人血白蛋白 20 g 静滴", sub: "肝硬化腹水/自发性腹膜炎",
      mechanism: "提高胶体渗透压、扩充有效循环容量；自发性细菌性腹膜炎时联合白蛋白可降低肾损伤风险。"
    },
    ercp_consult: {
      id: "ercp_consult", group: "consult", kind: "consult", icon: "users",
      title: "ERCP 会诊", sub: "约 15 分钟回复", resolveIn: 15,
      mechanism: "内镜逆行胰胆管造影可解除胆道梗阻并进行引流；急性胆管炎应在抗感染和复苏的同时尽早评估 ERCP。"
    },
    antibiotics_biliary: {
      id: "antibiotics_biliary", group: "treat", kind: "treat", icon: "pill",
      title: "头孢曲松 2 g + 甲硝唑 500 mg 静滴", sub: "胆道感染经验性方案",
      mechanism: "头孢曲松覆盖肠杆菌等革兰阴性菌，甲硝唑覆盖厌氧菌；急性胆管炎需覆盖胆道常见病原体并及时引流。"
    },
    ceftriaxone_iv: {
      id: "ceftriaxone_iv", group: "treat", kind: "treat", icon: "pill",
      title: "头孢曲松 2 g 静滴", sub: "自发性腹膜炎 / 出血预防",
      mechanism: "第三代头孢菌素，抑制细菌细胞壁合成；用于自发性细菌性腹膜炎，以及肝硬化上消化道出血的感染预防。"
    },
    surgical_consult: {
      id: "surgical_consult", group: "consult", kind: "consult", icon: "users",
      title: "普外科急会诊", sub: "约 10 分钟回复", resolveIn: 10,
      mechanism: "外科医师评估急腹症、手术指征、时机和术前准备；会诊不等于手术，但不应延误必要的急诊手术。"
    },
    appendectomy: {
      id: "appendectomy", group: "treat", kind: "treat", icon: "activity",
      title: "腹腔镜阑尾切除术", sub: "手术室 · 需术前准备",
      mechanism: "切除发炎阑尾，是急性阑尾炎的确定性治疗；术前需禁食、补液、抗感染并评估穿孔和手术风险。"
    },
    cholecystectomy: {
      id: "cholecystectomy", group: "treat", kind: "treat", icon: "activity",
      title: "腹腔镜胆囊切除术", sub: "手术室 · 需术前准备",
      mechanism: "切除病变胆囊，解除胆绞痛和感染源；早期腹腔镜手术可缩短住院时间，需评估胆管情况和手术风险。"
    },
    ng_tube: {
      id: "ng_tube", group: "treat", kind: "treat", icon: "syringe",
      title: "胃肠减压", sub: "留置胃管",
      mechanism: "引流胃内气体和液体，降低肠腔内压力、减少误吸和腹胀；是机械性肠梗阻的重要基础治疗。"
    },
    incision_drainage: {
      id: "incision_drainage", group: "treat", kind: "treat", icon: "syringe",
      title: "脓肿切开引流", sub: "床旁手术",
      mechanism: "切开脓腔、排出脓液并留置引流，是肛周脓肿的主要治疗；单纯抗菌药不能替代充分引流。"
    },
    hernia_repair: {
      id: "hernia_repair", group: "treat", kind: "treat", icon: "activity",
      title: "嵌顿疝复位 + 修补术", sub: "急诊手术",
      mechanism: "解除疝环嵌顿、评估肠管活力并修补疝环；嵌顿时间越长，肠绞窄和坏死风险越高。"
    },
    exploratory_laparotomy: {
      id: "exploratory_laparotomy", group: "treat", kind: "treat", icon: "activity",
      title: "急诊剖腹探查", sub: "手术室 · 立即",
      mechanism: "探查腹腔、控制感染源并修补穿孔；消化道穿孔一旦确诊，应尽快手术并联合抗感染和复苏。"
    },
    antibiotics_broad: {
      id: "antibiotics_broad", group: "treat", kind: "treat", icon: "pill",
      title: "哌拉西林他唑巴坦 4.5 g 静滴", sub: "广谱抗感染 · 脓毒症/腹腔感染",
      mechanism: "β-内酰胺类/β-内酰胺酶抑制剂复方，覆盖革兰阴性菌、阳性菌和部分厌氧菌；脓毒症和腹腔感染需尽早经验性使用。"
    },
    procalcitonin: {
      id: "procalcitonin", group: "exam", kind: "exam", icon: "flask",
      title: "降钙素原（PCT）", sub: "约 20 分钟回报", resolveIn: 20,
      mechanism: "细菌感染和脓毒症时升高，动态变化可辅助评估感染严重程度和抗菌治疗反应；不能单独替代临床判断。"
    },
    influenza_pcr: {
      id: "influenza_pcr", group: "exam", kind: "exam", icon: "flask",
      title: "流感病毒核酸检测", sub: "约 30 分钟回报", resolveIn: 30,
      mechanism: "核酸检测敏感度和特异度高于快速抗原检测，可区分甲型/乙型流感，指导抗病毒治疗和隔离。"
    },
    sputum_xpert: {
      id: "sputum_xpert", group: "exam", kind: "exam", icon: "flask",
      title: "痰涂片 + Xpert MTB/RIF", sub: "约 30 分钟回报", resolveIn: 30,
      mechanism: "痰涂片找抗酸杆菌，Xpert 可同时检测结核分枝杆菌和利福平耐药；是肺结核快速诊断的重要工具。"
    },
    hiv_test: {
      id: "hiv_test", group: "exam", kind: "exam", icon: "flask",
      title: "HIV 抗原/抗体 + CD4", sub: "约 30 分钟回报", resolveIn: 30,
      mechanism: "筛查 HIV 感染并评估免疫状态；CD4 计数降低提示免疫抑制，机会性感染风险增加。"
    },
    lumbar_puncture: {
      id: "lumbar_puncture", group: "exam", kind: "exam", icon: "syringe",
      title: "腰椎穿刺 + 脑脊液检查", sub: "床旁 · 约 15 分钟回报", resolveIn: 15,
      mechanism: "测量脑脊液压力并送检细胞、蛋白、糖和病原学；疑似细菌性脑膜炎时应在抗菌药前留取，但不应因此延误治疗。"
    },
    isolation: {
      id: "isolation", group: "treat", kind: "treat", icon: "shield",
      title: "飞沫 / 接触隔离", sub: "单间 + 防护",
      mechanism: "通过单间、口罩、手套和手卫生阻断传播；流感、肺结核、细菌性脑膜炎等需按传播途径采取相应隔离。"
    },
    oseltamivir: {
      id: "oseltamivir", group: "treat", kind: "treat", icon: "pill",
      title: "奥司他韦 75 mg 口服", sub: "流感 · 尽早",
      mechanism: "神经氨酸酶抑制剂，阻止流感病毒从感染细胞释放；重症流感应尽早使用，不必等待核酸结果。"
    },
    anti_tb: {
      id: "anti_tb", group: "treat", kind: "treat", icon: "pill",
      title: "异烟肼 + 利福平 + 吡嗪酰胺 + 乙胺丁醇", sub: "抗结核四联",
      mechanism: "多机制联合杀菌，降低耐药风险；治疗需足量、足疗程并监测肝功能，不能随意停药或单药治疗。"
    },
    tmp_smx: {
      id: "tmp_smx", group: "treat", kind: "treat", icon: "pill",
      title: "复方磺胺甲噁唑（TMP-SMX）", sub: "肺孢子菌肺炎",
      mechanism: "抑制细菌和肺孢子菌的叶酸合成；是肺孢子菌肺炎的首选治疗，需监测肾功能、血钾和过敏反应。"
    },
    dexamethasone_iv: {
      id: "dexamethasone_iv", group: "treat", kind: "treat", icon: "syringe",
      title: "地塞米松 10 mg 静推", sub: "细菌性脑膜炎辅助",
      mechanism: "减轻脑膜炎症和脑水肿；细菌性脑膜炎时应在首剂抗菌药前后尽早给予，但不应延误抗菌药。"
    },
    antibiotics_meningitis: {
      id: "antibiotics_meningitis", group: "treat", kind: "treat", icon: "pill",
      title: "头孢曲松 2 g + 万古霉素 1 g 静滴", sub: "细菌性脑膜炎经验性",
      mechanism: "头孢曲松覆盖肺炎链球菌、脑膜炎奈瑟菌等，万古霉素覆盖耐药肺炎链球菌；需根据年龄、免疫状态和当地耐药调整。"
    },
    antibiotics_endocarditis: {
      id: "antibiotics_endocarditis", group: "treat", kind: "treat", icon: "pill",
      title: "万古霉素 + 头孢曲松 静滴", sub: "感染性心内膜炎经验性",
      mechanism: "覆盖革兰阳性球菌和部分革兰阴性菌；感染性心内膜炎需在血培养后尽早经验性治疗，并根据病原学调整。"
    },
    vasopressor: {
      id: "vasopressor", group: "treat", kind: "treat", icon: "syringe",
      title: "去甲肾上腺素静脉泵入", sub: "脓毒性休克 · 目标 MAP ≥65 mmHg",
      mechanism: "α1 受体为主激动剂，收缩血管、升高平均动脉压；液体复苏后仍低血压时应尽早使用，并监测灌注和心律失常。"
    },
    intubation_ventilation: {
      id: "intubation_ventilation", group: "treat", kind: "treat", icon: "wind",
      title: "气管插管 + 有创机械通气", sub: "气道保护 · 呼吸机支持",
      mechanism: "建立人工气道并给予正压通气，适用于意识障碍、呼吸衰竭或气道保护失败；需镇静镇痛并采用肺保护性通气策略。"
    },
    prone_position: {
      id: "prone_position", group: "treat", kind: "treat", icon: "bed",
      title: "俯卧位通气", sub: "中重度 ARDS · ≥12 h/日",
      mechanism: "改善背侧肺复张和通气/血流比例，减少呼吸机相关肺损伤；中重度 ARDS 应尽早实施并保证每日足够时长。"
    },
    sedation_analgesia: {
      id: "sedation_analgesia", group: "treat", kind: "treat", icon: "syringe",
      title: "镇静镇痛（丙泊酚 + 瑞芬太尼）", sub: "机械通气 · 目标 RASS −2～0",
      mechanism: "减轻疼痛、焦虑和人机对抗，降低氧耗；需每日评估镇静深度，避免过度镇静和谵妄。"
    },
    magnesium_sulfate: {
      id: "magnesium_sulfate", group: "treat", kind: "treat", icon: "syringe",
      title: "硫酸镁 2 g 静滴", sub: "重症哮喘 · 辅助支气管舒张",
      mechanism: "镁离子抑制平滑肌钙内流、促进支气管舒张；用于重度哮喘对初始吸入治疗反应不佳时，需监测血压和腱反射。"
    },
    bronchoscopy: {
      id: "bronchoscopy", group: "treat", kind: "treat", icon: "scan",
      title: "支气管镜检查 + 局部止血", sub: "大咯血 · 气道评估",
      mechanism: "清理气道血块、明确出血部位并尝试局部止血（冰盐水、凝血酶等）；大咯血时需同时保证气道通畅和患侧卧位。"
    },
    lateral_position: {
      id: "lateral_position", group: "treat", kind: "treat", icon: "bed",
      title: "患侧卧位 + 气道保护", sub: "大咯血 · 防误吸",
      mechanism: "让出血侧朝下，减少血液流入健侧肺，保护健侧通气；同时准备吸引、氧疗和气管插管等气道保护措施。"
    },
    bronchial_artery_embolization: {
      id: "bronchial_artery_embolization", group: "treat", kind: "treat", icon: "activity",
      title: "支气管动脉栓塞术", sub: "介入科 · 大咯血",
      mechanism: "经导管栓塞出血的支气管动脉分支，是内科治疗无效或不能手术的大咯血的重要止血方法；需评估脊髓动脉风险。"
    },
    systemic_thrombolysis: {
      id: "systemic_thrombolysis", group: "treat", kind: "treat", icon: "syringe",
      title: "阿替普酶 100 mg 静脉溶栓（高危 PE）", sub: "高危肺栓塞 · 需评估出血",
      mechanism: "重组组织型纤溶酶原激活剂溶解肺动脉内纤维蛋白血栓，快速降低肺动脉压力；用于伴休克或持续低血压的高危肺栓塞，需严格评估出血禁忌。"
    },
    ecmo_consult: {
      id: "ecmo_consult", group: "consult", kind: "consult", icon: "users",
      title: "ECMO 会诊", sub: "约 15 分钟回复", resolveIn: 15,
      mechanism: "评估静脉-静脉或静脉-动脉体外膜氧合指征、禁忌和转运条件；用于常规机械通气或循环支持仍无法维持氧合/灌注的危重患者。"
    }
  });

  // ---------------------------------------------------------------------------
  // gastroenterology
  // ---------------------------------------------------------------------------

  Object.assign(DISEASES, {
    pancreatitis: {
      id: "pancreatitis",
      name: "急性胰腺炎（中重度）",
      shortName: "急性胰腺炎",
      revealOn: ["lipase"],
      initialSeverity: 50,
      approach: 0.9,
      target: function (p, ctx) {
        const t = Math.max(0, ctx.time - p.arrival);
        return clamp100(52 + 0.06 * t - (helpful(p, "fluids") ? 14 : 0) - (helpful(p, "analgesia") ? 4 : 0) - (helpful(p, "npo") ? 4 : 0));
      },
      history: "饱餐并饮酒后出现持续性上腹剧痛，向腰背部放射，伴恶心、呕吐。既往有胆石症病史。",
      allergy: "否认药物过敏史。",
      exam: "神志清，痛苦貌，上腹部压痛，轻度肌紧张，肠鸣音减弱。双肺呼吸音清。",
      vitalsProfile: { stable: vp(36.9, 78, 128, 80, 16, 97, 0), critical: vp(38.2, 128, 88, 56, 28, 90, 9) },
      mentalStages: MENTAL_ALERT,
      requires: { to_icu: ["fluids"] },
      requireMessages: { to_icu: { fluids: "先开始静脉补液复苏，再决定是否需要重症监护。" } },
      dispositionRules: {
        to_ward: {},
        to_icu: { requires: ["fluids"], requireMessages: { fluids: "先开始静脉补液复苏，再决定是否需要重症监护。" } },
        discharge: { blocked: true, blockedMessage: "急性胰腺炎需要住院评估严重程度、补液和镇痛，不能离院。" }
      },
      plan: {
        lipase: ev("core", 10, "血脂肪酶升高超过正常上限 3 倍支持急性胰腺炎诊断；同时评估胆石症等病因。"),
        abdominal_ct: ev("core", 8, "腹部 CT 评估胰腺肿胀、胰周渗出和坏死，是严重程度分层和并发症判断的重要检查。"),
        cbc_crp: ev("support", 4, "白细胞和 CRP 帮助评估炎症程度和感染风险。"),
        blood_gas: ev("support", 4, "血气、乳酸和肾功能可辅助评估器官功能障碍和严重程度。"),
        fluids: ev("core", 12, "早期目标导向的液体复苏是急性胰腺炎的基础治疗，可改善胰腺微循环和器官灌注。"),
        analgesia: ev("support", 6, "充分镇痛可减轻应激反应；需评估呼吸、血压和意识，避免掩盖病情变化。"),
        antiemetic: ev("support", 4, "控制恶心呕吐，改善患者耐受性。"),
        npo: ev("core", 6, "急性期禁食可减少胰液分泌和胃肠道刺激，为可能的内镜或手术做准备。"),
        oxygen: oxygenEval,
        consult_senior: ev("optional", 2, "上级医师协助评估严重程度和收治去向。"),
        to_ward: ev("core", 8, "中重度急性胰腺炎需要住院禁食、补液、镇痛和器官功能监测。"),
        to_icu: ev("support", 5, "出现持续器官功能障碍或休克时转重症监护。"),
        discharge: ev("avoid", -8, "急性胰腺炎需要住院治疗，不能离院。")
      },
      hintOrder: ["fluids", "analgesia", "npo", "lipase", "abdominal_ct", "to_ward", "cbc_crp", "blood_gas", "antiemetic", "oxygen", "consult_senior", "to_icu"],
      timing: { fluids: [{ within: 30, points: 4, label: "到院 30 分钟内开始静脉补液" }] },
      results: {
        lipase: function () {
          return out("血脂肪酶 680 U/L（>3× 正常上限）", "脂肪酶显著升高支持急性胰腺炎；结合典型上腹痛和影像可明确诊断。", {
            critical: true,
            rows: [{ label: "脂肪酶", value: "680", unit: "U/L", flag: "↑", ref: "<60" }]
          });
        },
        abdominal_ct: function () {
          return out("胰腺肿胀，胰周渗出，未见坏死或游离气体", "符合急性间质水肿性胰腺炎；需结合临床和实验室指标评估严重程度。");
        },
        cbc_crp: function () {
          return out("WBC 13.2×10⁹/L，CRP 78 mg/L", "炎症指标升高，需动态复查以评估严重程度和感染并发症。", {
            rows: [
              { label: "WBC", value: "13.2", unit: "×10⁹/L", flag: "↑", ref: "3.5–9.5" },
              { label: "CRP", value: "78", unit: "mg/L", flag: "↑", ref: "<10" }
            ]
          });
        },
        blood_gas: function () {
          return out("乳酸 2.2 mmol/L，pH 7.38", "乳酸轻度升高提示组织灌注不足，需评估液体复苏反应。", {
            rows: [{ label: "乳酸", value: "2.2", unit: "mmol/L", flag: "↑", ref: "0.5–2.0" }]
          });
        },
        consult_senior: function () {
          return out("上级医师会诊：中重度急性胰腺炎，建议早期补液、镇痛、禁食，动态评估器官功能，收入消化病房。", "会诊已回复。");
        }
      },
      takeaway: "急性胰腺炎先补液、镇痛和禁食，评估严重程度；不要盲目使用抗菌药。",
      dischargeRule: null
    },

    cholangitis: {
      id: "cholangitis",
      name: "急性胆管炎（梗阻性）",
      shortName: "急性胆管炎",
      revealOn: ["abdominal_ultrasound"],
      initialSeverity: 58,
      approach: 1.0,
      target: function (p, ctx) {
        const t = Math.max(0, ctx.time - p.arrival);
        return clamp100(58 + 0.09 * t - (helpful(p, "fluids") ? 12 : 0) - (helpful(p, "antibiotics_biliary") ? 18 : 0));
      },
      history: "右上腹绞痛 1 天，伴寒战、高热、恶心，随后出现皮肤巩膜黄染。既往胆囊结石病史。",
      allergy: "否认药物过敏史。",
      exam: "神志清，皮肤巩膜黄染，右上腹压痛、肌紧张，Murphy 征阳性。心率快，血压偏低。",
      vitalsProfile: { stable: vp(37.2, 86, 124, 78, 18, 97, 2), critical: vp(39.2, 132, 84, 50, 28, 92, 7) },
      mentalStages: MENTAL_ALERT,
      requires: {
        ercp_consult: ["fluids"],
        to_ward: ["fluids", "antibiotics_biliary"],
        to_icu: ["fluids", "antibiotics_biliary"]
      },
      requireMessages: {
        ercp_consult: { fluids: "先开始补液并评估血流动力学，再联系 ERCP 会诊。" },
        to_ward: { fluids: "先开始补液和抗感染，再决定收治。", antibiotics_biliary: "先给予覆盖胆道病原体的经验性抗菌药。" },
        to_icu: { fluids: "先开始补液和抗感染，再决定是否转重症监护。", antibiotics_biliary: "先给予覆盖胆道病原体的经验性抗菌药。" }
      },
      dispositionRules: {
        to_ward: { requires: ["fluids", "antibiotics_biliary"] },
        to_icu: { requires: ["fluids", "antibiotics_biliary"] },
        discharge: { blocked: true, blockedMessage: "急性胆管炎需要住院抗感染并解除胆道梗阻，不能离院。" }
      },
      plan: {
        cbc_crp: ev("core", 6, "血常规和 CRP 评估感染和炎症程度。"),
        blood_culture: ev("core", 8, "抗菌药前留取血培养可提高病原体检出率；结果用于后续精准调整，但不延误首剂用药。"),
        electrolytes: ev("support", 4, "评估肾功能、电解质和乳酸，指导复苏。"),
        abdominal_ultrasound: ev("core", 8, "超声可发现胆管扩张、胆结石和胆囊病变，是胆道梗阻的首选初筛。"),
        abdominal_ct: ev("optional", 3, "CT 可进一步评估胆道梗阻部位、胰腺和腹腔并发症。"),
        blood_gas: ev("optional", 2, "乳酸和血气可评估组织灌注和脓毒症严重程度。"),
        antibiotics_biliary: ev("core", 14, "急性胆管炎需覆盖肠杆菌和厌氧菌的经验性抗菌治疗，并尽快解除胆道梗阻。"),
        fluids: ev("core", 12, "补液复苏改善组织灌注，是脓毒症和胆道感染的基础治疗。"),
        analgesia: ev("support", 4, "控制疼痛和应激，需评估血压和意识。"),
        ercp_consult: ev("core", 10, "急性胆管炎应在抗感染和复苏的同时尽早 ERCP 引流，解除梗阻是治疗关键。"),
        oxygen: oxygenEval,
        consult_senior: ev("support", 4, "上级医师协助评估严重程度、ERCP 时机和收治去向。"),
        to_ward: ev("core", 8, "急性胆管炎需要住院抗感染、监测和胆道引流。"),
        to_icu: ev("support", 6, "休克或器官功能障碍时转重症监护。"),
        discharge: ev("avoid", -8, "急性胆管炎需要住院抗感染并解除梗阻，不能离院。")
      },
      hintOrder: ["fluids", "antibiotics_biliary", "abdominal_ultrasound", "cbc_crp", "blood_culture", "ercp_consult", "to_ward", "electrolytes", "blood_gas", "analgesia", "consult_senior", "to_icu"],
      timing: {
        fluids: [{ within: 30, points: 4, label: "到院 30 分钟内开始补液" }],
        antibiotics_biliary: [{ within: 60, points: 6, label: "到院 60 分钟内给予经验性抗菌药" }]
      },
      results: {
        cbc_crp: function () {
          return out("WBC 17.6×10⁹/L，中性粒细胞 89%，CRP 142 mg/L", "显著炎症反应，结合 Charcot 三联征高度提示急性胆管炎。", {
            critical: true,
            rows: [
              { label: "WBC", value: "17.6", unit: "×10⁹/L", flag: "↑", ref: "3.5–9.5" },
              { label: "中性粒细胞", value: "89", unit: "%", flag: "↑", ref: "40–75" },
              { label: "CRP", value: "142", unit: "mg/L", flag: "↑", ref: "<10" }
            ]
          });
        },
        abdominal_ultrasound: function () {
          return out("肝内外胆管扩张，胆总管下段结石可能，胆囊壁增厚", "提示胆道梗阻，符合急性胆管炎；需尽早 ERCP 引流。", { critical: true });
        },
        blood_culture: function () {
          return out("血培养已留取；需氧瓶暂未报告", "最终结果需 24–48 小时；抗菌药前留取可提高检出率，不影响首剂时机。");
        },
        ercp_consult: function () {
          return out("ERCP 会诊：急性胆管炎，建议抗感染和复苏后急诊 ERCP 胆道引流；如休克先稳定生命体征。", "会诊已回复。请确认补液和抗菌药已启动。");
        },
        consult_senior: function () {
          return out("上级医师会诊：急性胆管炎，建议抗感染、补液、尽早 ERCP 引流，收入消化病房或重症监护。", "会诊已回复。");
        }
      },
      takeaway: "急性胆管炎 = 感染 + 梗阻：抗感染、补液和胆道引流缺一不可；休克时按脓毒症处理。",
      dischargeRule: null
    },

    variceal_bleed: {
      id: "variceal_bleed",
      name: "食管胃底静脉曲张破裂出血",
      shortName: "静脉曲张出血",
      revealOn: [],
      initialSeverity: 60,
      approach: 1.0,
      target: function (p, ctx) {
        const t = Math.max(0, ctx.time - p.arrival);
        return clamp100(62 + 0.1 * t - (helpful(p, "octreotide") ? 16 : 0) - (helpful(p, "ceftriaxone_iv") ? 8 : 0) - (helpful(p, "fluids") ? 12 : 0) - (helpful(p, "transfusion") ? 10 : 0));
      },
      history: "乙肝肝硬化病史 8 年，突发呕鲜血 2 次，伴头晕、心悸、黑便。近期腹胀、腹水加重。",
      allergy: "否认药物过敏史。",
      exam: "神志清，面色苍白，四肢湿冷。巩膜黄染，肝掌，腹膨隆，脾大，移动性浊音阳性。",
      vitalsProfile: { stable: vp(36.7, 82, 118, 74, 16, 97, 2), critical: vp(36.9, 136, 78, 46, 28, 90, 5) },
      mentalStages: MENTAL_ALERT,
      requires: {
        transfusion: ["type_screen"],
        endoscopy_consult: ["fluids"],
        to_icu: ["fluids", "octreotide"],
        to_ward: ["fluids", "octreotide"]
      },
      requireMessages: {
        transfusion: { type_screen: "先完成血型鉴定和交叉配血，再输注红细胞。" },
        endoscopy_consult: { fluids: "先开始补液复苏，再联系急诊胃镜。" },
        to_icu: { fluids: "先开始补液复苏和降门脉压力治疗，再决定转重症监护。", octreotide: "先给予奥曲肽降低门脉压力。" },
        to_ward: { fluids: "先开始补液复苏和降门脉压力治疗，再决定收治。", octreotide: "先给予奥曲肽降低门脉压力。" }
      },
      dispositionRules: {
        to_ward: { requires: ["fluids", "octreotide"] },
        to_icu: { requires: ["fluids", "octreotide"] },
        discharge: { blocked: true, blockedMessage: "静脉曲张破裂出血需要住院复苏、内镜止血和二级预防，不能离院。" }
      },
      plan: {
        cbc_crp: ev("core", 8, "血常规评估失血程度，并为输血和内镜决策提供依据。"),
        type_screen: ev("core", 8, "活动性出血应尽早备血、交叉配血。"),
        coagulation: ev("core", 6, "肝硬化患者凝血功能差，需评估出血风险和纠正凝血异常。"),
        blood_gas: ev("support", 4, "乳酸和血气评估组织灌注和休克程度。"),
        octreotide: ev("core", 14, "奥曲肽收缩内脏血管、降低门脉压力，是静脉曲张出血的一线药物。"),
        ceftriaxone_iv: ev("core", 8, "肝硬化上消化道出血应短期使用头孢曲松预防感染，可降低再出血和死亡率。"),
        fluids: ev("core", 12, "快速补液恢复有效循环容量，但避免过度输血和容量过负荷。"),
        transfusion: ev("support", 8, "活动性出血伴血流动力学不稳定或血红蛋白明显下降时输注红细胞。"),
        oxygen: oxygenEval,
        endoscopy_consult: ev("core", 8, "血流动力学稳定后尽早急诊胃镜，行套扎、硬化剂或组织胶止血。"),
        consult_senior: ev("optional", 2, "上级医师协助评估复苏、内镜时机和收治去向。"),
        to_ward: ev("support", 6, "出血控制后需要住院监测再出血和二级预防。"),
        to_icu: ev("core", 8, "静脉曲张出血伴休克需要重症监护和密切复苏。"),
        discharge: ev("avoid", -8, "静脉曲张破裂出血需要住院治疗，不能离院。")
      },
      hintOrder: ["fluids", "octreotide", "ceftriaxone_iv", "type_screen", "cbc_crp", "coagulation", "transfusion", "endoscopy_consult", "to_icu", "to_ward", "blood_gas", "consult_senior", "oxygen"],
      timing: {
        fluids: [{ within: 30, points: 4, label: "到院 30 分钟内开始补液复苏" }],
        octreotide: [{ within: 30, points: 5, label: "到院 30 分钟内给予奥曲肽" }]
      },
      results: {
        cbc_crp: function () {
          return out("Hb 74 g/L，WBC 8.8×10⁹/L，血小板 68×10⁹/L", "血红蛋白明显下降，结合呕血和肝硬化病史提示静脉曲张破裂出血。", {
            critical: true,
            rows: [
              { label: "Hb", value: "74", unit: "g/L", flag: "↓", ref: "130–175" },
              { label: "血小板", value: "68", unit: "×10⁹/L", flag: "↓", ref: "125–350" }
            ]
          });
        },
        type_screen: function () {
          return out("血型 B 型，Rh 阳性；交叉配血 2 U 备用", "备血完成，需要时可按血流动力学和血红蛋白水平输注。");
        },
        coagulation: function () {
          return out("PT 18.6 s，INR 1.7，白蛋白 28 g/L，血氨 62 μmol/L", "凝血功能异常和低白蛋白提示肝硬化合成功能减退。", { critical: true });
        },
        blood_gas: function () {
          return out("乳酸 4.0 mmol/L，pH 7.32", "乳酸升高提示组织低灌注，需积极复苏并复查。", { critical: true });
        },
        endoscopy_consult: function () {
          return out("消化内镜会诊：考虑食管胃底静脉曲张破裂出血，建议复苏后 12 小时内急诊胃镜，行套扎/组织胶止血。", "会诊已回复。请确认奥曲肽和头孢曲松已使用。");
        },
        consult_senior: function () {
          return out("上级医师会诊：肝硬化静脉曲张出血，建议补液、奥曲肽、头孢曲松、限制性输血，稳定后急诊胃镜，收入消化重症监护。", "会诊已回复。");
        }
      },
      takeaway: "静脉曲张出血：液体复苏 + 奥曲肽 + 抗生素预防 + 急诊内镜；不要只补液不止血。",
      dischargeRule: null
    },

    sbp: {
      id: "sbp",
      name: "自发性细菌性腹膜炎",
      shortName: "自发性腹膜炎",
      revealOn: ["paracentesis"],
      initialSeverity: 48,
      approach: 0.8,
      target: function (p, ctx) {
        const t = Math.max(0, ctx.time - p.arrival);
        return clamp100(50 + 0.05 * t - (helpful(p, "ceftriaxone_iv") ? 18 : 0) - (helpful(p, "albumin_iv") ? 8 : 0));
      },
      history: "乙肝肝硬化腹水病史，近 3 天腹胀加重、发热、腹痛，伴恶心、尿量减少。",
      allergy: "否认药物过敏史。",
      exam: "神志清，皮肤巩膜黄染，腹部膨隆，移动性浊音阳性，全腹压痛、反跳痛，肠鸣音减弱。",
      vitalsProfile: { stable: vp(37.4, 86, 112, 70, 18, 97, 2), critical: vp(39.0, 128, 86, 54, 26, 92, 6) },
      mentalStages: MENTAL_ALERT,
      requires: { to_icu: ["ceftriaxone_iv", "albumin_iv"] },
      requireMessages: { to_icu: { ceftriaxone_iv: "先给予经验性头孢曲松抗感染。", albumin_iv: "先给予白蛋白并评估循环和肾功能。" } },
      dispositionRules: {
        to_ward: {},
        to_icu: { requires: ["ceftriaxone_iv", "albumin_iv"] },
        discharge: { blocked: true, blockedMessage: "自发性细菌性腹膜炎需要住院抗感染和监测肾功能，不能离院。" }
      },
      plan: {
        cbc_crp: ev("support", 4, "白细胞和 CRP 帮助评估感染和炎症程度。"),
        blood_culture: ev("core", 6, "抗菌药前留取血培养，提高病原体检出率。"),
        paracentesis: ev("core", 12, "诊断性腹腔穿刺是诊断 SBP 的关键，需送腹水细胞计数、蛋白、培养和细胞学。"),
        abdominal_ultrasound: ev("optional", 3, "评估腹水量、分隔和有无脓肿等并发症。"),
        ceftriaxone_iv: ev("core", 14, "自发性细菌性腹膜炎应尽早给予覆盖肠杆菌的第三代头孢菌素，如头孢曲松。"),
        albumin_iv: ev("support", 6, "联合白蛋白可降低 SBP 相关肾损伤和死亡风险，尤其适用于肾功能不全或明显腹水患者。"),
        lactulose: ev("optional", 2, "若合并肝性脑病可使用乳果糖；本患者需评估意识状态和血氨。"),
        oxygen: oxygenEval,
        consult_senior: ev("optional", 2, "上级医师协助评估感染严重程度、肾功能和收治去向。"),
        to_ward: ev("core", 8, "SBP 需要住院抗感染、监测肾功能和腹水变化。"),
        to_icu: ev("support", 5, "感染性休克或急性肾损伤时转重症监护。"),
        discharge: ev("avoid", -8, "自发性细菌性腹膜炎需要住院抗感染，不能离院。")
      },
      hintOrder: ["paracentesis", "ceftriaxone_iv", "albumin_iv", "blood_culture", "to_ward", "cbc_crp", "abdominal_ultrasound", "lactulose", "oxygen", "consult_senior", "to_icu"],
      timing: {
        paracentesis: [{ within: 60, points: 4, label: "到院 60 分钟内完成诊断性腹腔穿刺" }],
        ceftriaxone_iv: [{ within: 60, points: 5, label: "到院 60 分钟内给予头孢曲松" }]
      },
      results: {
        paracentesis: function () {
          return out("腹水外观浑浊，多形核白细胞 480/mm³，培养待回报", "腹水 PMN ≥250/mm³ 支持自发性细菌性腹膜炎；需立即抗感染并送培养。", {
            critical: true,
            rows: [
              { label: "腹水 PMN", value: "480", unit: "/mm³", flag: "↑", ref: "<250" },
              { label: "腹水蛋白", value: "18", unit: "g/L", flag: "↓", ref: "—" }
            ]
          });
        },
        cbc_crp: function () {
          return out("WBC 12.8×10⁹/L，CRP 96 mg/L", "炎症指标升高，结合腹水检查支持 SBP。", {
            rows: [
              { label: "WBC", value: "12.8", unit: "×10⁹/L", flag: "↑", ref: "3.5–9.5" },
              { label: "CRP", value: "96", unit: "mg/L", flag: "↑", ref: "<10" }
            ]
          });
        },
        blood_culture: function () {
          return out("血培养已留取；需氧瓶暂未报告", "最终结果需 24–48 小时；抗菌药前留取可提高检出率。");
        },
        abdominal_ultrasound: function () {
          return out("大量腹水，未见分隔或脓肿", "腹水明显，需结合腹水检查判断 SBP；必要时超声引导下穿刺。");
        },
        consult_senior: function () {
          return out("上级医师会诊：肝硬化合并 SBP，建议头孢曲松 + 白蛋白，监测肾功能和血钾，收入消化病房。", "会诊已回复。");
        }
      },
      takeaway: "肝硬化腹水发热/腹痛：诊断性腹腔穿刺是关键，PMN≥250/mm³ 支持 SBP；及时头孢曲松 + 白蛋白。",
      dischargeRule: null
    },

    hepatic_encephalopathy: {
      id: "hepatic_encephalopathy",
      name: "肝性脑病（肝硬化相关）",
      shortName: "肝性脑病",
      revealOn: ["coagulation"],
      initialSeverity: 52,
      approach: 1.0,
      target: function (p, ctx) {
        const t = Math.max(0, ctx.time - p.arrival);
        return clamp100(54 + 0.08 * t - (helpful(p, "lactulose") ? 14 : 0) - (helpful(p, "rifaximin") ? 8 : 0));
      },
      history: "肝硬化病史，近 2 天便秘并进食较多高蛋白食物后出现嗜睡、言语混乱、行为异常。家属诉其反应迟钝。",
      allergy: "否认药物过敏史。",
      exam: "嗜睡，定向力障碍，计算力下降，扑翼样震颤阳性。巩膜黄染，腹膨隆，移动性浊音阳性。",
      vitalsProfile: { stable: vp(36.8, 78, 118, 74, 16, 97, 0), critical: vp(37.0, 110, 96, 60, 24, 92, 2) },
      mentalStages: MENTAL_CALM,
      requires: { to_icu: ["lactulose"] },
      requireMessages: { to_icu: { lactulose: "先给予乳果糖降血氨，并评估意识、气道和诱因。" } },
      dispositionRules: {
        to_ward: {},
        to_icu: { requires: ["lactulose"], requireMessages: { lactulose: "先给予乳果糖降血氨，并评估意识、气道和诱因。" } },
        discharge: { blocked: true, blockedMessage: "肝性脑病需要住院纠正诱因、降血氨和监测意识，不能离院。" }
      },
      plan: {
        glucose_ketone: ev("support", 4, "床旁血糖排除低血糖等可逆性意识障碍原因。"),
        coagulation: ev("core", 8, "血氨和凝血功能帮助评估肝性脑病和肝合成功能。"),
        electrolytes: ev("support", 4, "低钾、低钠和碱中毒可诱发或加重肝性脑病，需及时纠正。"),
        lactulose: ev("core", 14, "乳果糖降低肠道 pH、减少氨吸收并促进排泄，是肝性脑病的基础治疗。"),
        rifaximin: ev("support", 8, "利福昔明减少肠道产氨细菌，常与乳果糖联合用于肝性脑病的治疗和二级预防。"),
        oxygen: oxygenEval,
        consult_senior: ev("optional", 2, "上级医师协助寻找诱因、评估气道保护和收治去向。"),
        to_ward: ev("core", 8, "肝性脑病需要住院寻找诱因（感染、出血、便秘、电解质紊乱等）并治疗。"),
        to_icu: ev("support", 6, "意识障碍加重、气道保护失败或血流动力学不稳定时转重症监护。"),
        discharge: ev("avoid", -8, "肝性脑病需要住院治疗和监测意识，不能离院。")
      },
      hintOrder: ["lactulose", "coagulation", "glucose_ketone", "electrolytes", "rifaximin", "to_ward", "consult_senior", "oxygen", "to_icu"],
      timing: { lactulose: [{ within: 60, points: 4, label: "到院 60 分钟内给予乳果糖" }] },
      results: {
        coagulation: function () {
          return out("血氨 112 μmol/L，INR 1.8，白蛋白 27 g/L", "血氨升高、凝血功能异常和低白蛋白支持肝硬化相关肝性脑病。", {
            critical: true,
            rows: [
              { label: "血氨", value: "112", unit: "μmol/L", flag: "↑", ref: "11–32" },
              { label: "INR", value: "1.8", flag: "↑", ref: "0.8–1.2" },
              { label: "白蛋白", value: "27", unit: "g/L", flag: "↓", ref: "40–55" }
            ]
          });
        },
        glucose_ketone: function () {
          return out("床旁血糖 6.2 mmol/L，血酮 0.3 mmol/L", "血糖正常，不支持低血糖；需继续寻找肝性脑病诱因。");
        },
        electrolytes: function () {
          return out("K⁺ 3.2 mmol/L，Na⁺ 131 mmol/L", "低钾和低钠可诱发肝性脑病，需纠正。", {
            rows: [
              { label: "K⁺", value: "3.2", unit: "mmol/L", flag: "↓", ref: "3.5–5.0" },
              { label: "Na⁺", value: "131", unit: "mmol/L", flag: "↓", ref: "137–145" }
            ]
          });
        },
        consult_senior: function () {
          return out("上级医师会诊：肝性脑病，建议乳果糖 ± 利福昔明，纠正低钾和便秘，寻找感染/出血等诱因，收入消化病房。", "会诊已回复。");
        }
      },
      takeaway: "肝性脑病先找诱因（感染、消化道出血、便秘、低钾等），乳果糖是基础；利福昔明可减少复发。",
      dischargeRule: null
    }
  });

  // ---------------------------------------------------------------------------
  // general surgery
  // ---------------------------------------------------------------------------

  Object.assign(DISEASES, {
    appendicitis: {
      id: "appendicitis",
      name: "急性阑尾炎（单纯性）",
      shortName: "急性阑尾炎",
      revealOn: ["abdominal_ultrasound"],
      initialSeverity: 42,
      approach: 0.8,
      target: function (p, ctx) {
        const t = Math.max(0, ctx.time - p.arrival);
        return clamp100(44 + 0.05 * t - (helpful(p, "antibiotics_broad") ? 8 : 0) - (helpful(p, "appendectomy") ? 30 : 0) - (helpful(p, "fluids") ? 4 : 0));
      },
      history: "1 天前脐周隐痛，数小时后转移至右下腹，呈持续性，伴恶心、低热、食欲减退。",
      allergy: "否认药物过敏史。",
      exam: "神志清，右下腹麦氏点压痛、反跳痛，轻度肌紧张，肠鸣音减弱。",
      vitalsProfile: { stable: vp(37.2, 82, 124, 78, 16, 97, 0), critical: vp(38.8, 126, 88, 56, 26, 92, 8) },
      mentalStages: MENTAL_ALERT,
      requires: { appendectomy: ["surgical_consult", "npo"], to_ward: ["surgical_consult"], to_icu: ["surgical_consult"] },
      requireMessages: {
        appendectomy: { surgical_consult: "请先完成普外科急会诊，评估手术指征和术前准备。", npo: "术前需禁食并静脉补液。" },
        to_ward: { surgical_consult: "请先完成普外科急会诊，再决定收治。" },
        to_icu: { surgical_consult: "请先完成普外科急会诊，再决定收治。" }
      },
      dispositionRules: {
        to_observation: { requires: ["surgical_consult"] },
        to_ward: { requires: ["surgical_consult"] },
        to_icu: { requires: ["surgical_consult"] },
        discharge: { blocked: true, blockedMessage: "急性阑尾炎需要外科评估和手术治疗，不能离院。" }
      },
      plan: {
        cbc_crp: ev("core", 6, "血常规和 CRP 支持感染和炎症判断，并评估严重程度。"),
        abdominal_ultrasound: ev("core", 8, "超声可见阑尾增粗、周围渗出，是急性阑尾炎的首选初筛；阴性不能完全排除。"),
        abdominal_ct: ev("optional", 4, "CT 对成人阑尾炎敏感度和特异度更高，尤其适用于超声不明确或怀疑穿孔者。"),
        fluids: ev("support", 6, "静脉补液纠正术前容量不足，维持电解质平衡。"),
        analgesia: ev("support", 4, "适当镇痛可减轻应激，但需评估腹部体征和呼吸循环。"),
        npo: ev("core", 4, "术前禁食，减少误吸风险并为麻醉和手术做准备。"),
        antibiotics_broad: ev("support", 6, "围手术期覆盖肠道革兰阴性菌和厌氧菌的预防性抗菌药。"),
        surgical_consult: ev("core", 8, "普外科急会诊评估手术指征、时机和术前准备。"),
        appendectomy: ev("core", 14, "腹腔镜阑尾切除术是急性阑尾炎的确定性治疗。"),
        oxygen: oxygenEval,
        to_ward: ev("core", 8, "术后或术前观察需要收入外科病房。"),
        to_icu: ev("support", 5, "穿孔、脓毒症或术后循环不稳定时转重症监护。"),
        discharge: ev("avoid", -8, "急性阑尾炎需要外科治疗，不能离院。")
      },
      hintOrder: ["cbc_crp", "abdominal_ultrasound", "npo", "surgical_consult", "fluids", "analgesia", "antibiotics_broad", "appendectomy", "to_ward", "oxygen", "to_icu", "abdominal_ct"],
      timing: {
        surgical_consult: [{ within: 60, points: 4, label: "到院 60 分钟内完成外科会诊" }],
        appendectomy: [{ within: 120, points: 5, label: "到院 120 分钟内完成阑尾切除" }]
      },
      results: {
        cbc_crp: function () {
          return out("WBC 14.2×10⁹/L，中性粒细胞 86%，CRP 46 mg/L", "白细胞和 CRP 升高，支持急性细菌性炎症。", {
            critical: true,
            rows: [
              { label: "WBC", value: "14.2", unit: "×10⁹/L", flag: "↑", ref: "3.5–9.5" },
              { label: "中性粒细胞", value: "86", unit: "%", flag: "↑", ref: "40–75" },
              { label: "CRP", value: "46", unit: "mg/L", flag: "↑", ref: "<10" }
            ]
          });
        },
        abdominal_ultrasound: function () {
          return out("右下腹盲管样结构，直径 9 mm，周围脂肪回声增强，考虑急性阑尾炎", "超声表现支持急性阑尾炎，未见明确脓肿或游离气体。", { critical: true });
        },
        abdominal_ct: function () {
          return out("阑尾增粗、壁增厚，周围脂肪间隙模糊，未见穿孔或脓肿", "CT 支持急性单纯性阑尾炎。");
        }
      },
      takeaway: "急性阑尾炎：先评估有无穿孔/腹膜炎，禁食、补液、抗感染并尽早外科评估；不要只开止痛药放走。",
      dischargeRule: null
    },

    cholecystitis: {
      id: "cholecystitis",
      name: "急性胆囊炎（结石性）",
      shortName: "急性胆囊炎",
      revealOn: ["abdominal_ultrasound"],
      initialSeverity: 44,
      approach: 0.8,
      target: function (p, ctx) {
        const t = Math.max(0, ctx.time - p.arrival);
        return clamp100(46 + 0.05 * t - (helpful(p, "antibiotics_biliary") ? 10 : 0) - (helpful(p, "cholecystectomy") ? 30 : 0) - (helpful(p, "fluids") ? 4 : 0));
      },
      history: "进食油腻食物后出现右上腹持续性绞痛 8 小时，向右肩背部放射，伴恶心、呕吐、发热。既往胆囊结石病史。",
      allergy: "否认药物过敏史。",
      exam: "神志清，右上腹压痛、肌紧张，Murphy 征阳性，未触及明显包块。",
      vitalsProfile: { stable: vp(37.5, 86, 126, 78, 18, 97, 2), critical: vp(39.0, 128, 88, 56, 26, 92, 8) },
      mentalStages: MENTAL_ALERT,
      requires: { cholecystectomy: ["surgical_consult", "npo"], to_ward: ["surgical_consult"], to_icu: ["surgical_consult"] },
      requireMessages: {
        cholecystectomy: { surgical_consult: "请先完成普外科急会诊，评估手术时机。", npo: "术前需禁食并静脉补液。" },
        to_ward: { surgical_consult: "请先完成普外科急会诊，再决定收治。" },
        to_icu: { surgical_consult: "请先完成普外科急会诊，再决定收治。" }
      },
      dispositionRules: {
        to_observation: { requires: ["surgical_consult"] },
        to_ward: { requires: ["surgical_consult"] },
        to_icu: { requires: ["surgical_consult"] },
        discharge: { blocked: true, blockedMessage: "急性胆囊炎需要外科评估和抗感染治疗，不能离院。" }
      },
      plan: {
        cbc_crp: ev("core", 6, "血常规和 CRP 评估感染和炎症程度。"),
        abdominal_ultrasound: ev("core", 10, "超声可见胆囊增大、壁增厚、结石和超声 Murphy 征，是急性胆囊炎的首选影像。"),
        abdominal_ct: ev("optional", 3, "CT 可评估胆囊周围炎症、穿孔、脓肿和胆管扩张。"),
        electrolytes: ev("support", 3, "评估电解质和肾功能，指导补液。"),
        fluids: ev("support", 6, "补液纠正呕吐和禁食造成的容量不足。"),
        analgesia: ev("support", 4, "控制疼痛和应激，需评估呼吸、血压和意识。"),
        npo: ev("core", 4, "禁食、静脉补液，为可能的手术做准备。"),
        antibiotics_biliary: ev("support", 8, "覆盖肠道革兰阴性菌和厌氧菌的经验性抗菌药。"),
        surgical_consult: ev("core", 8, "普外科急会诊评估早期腹腔镜胆囊切除的时机。"),
        cholecystectomy: ev("core", 14, "早期腹腔镜胆囊切除术是急性胆囊炎的确定性治疗。"),
        oxygen: oxygenEval,
        to_ward: ev("core", 8, "需要收入外科病房进行抗感染、镇痛和手术评估。"),
        to_icu: ev("support", 5, "脓毒症、穿孔或术后不稳定时转重症监护。"),
        discharge: ev("avoid", -8, "急性胆囊炎需要外科治疗，不能离院。")
      },
      hintOrder: ["abdominal_ultrasound", "npo", "surgical_consult", "fluids", "analgesia", "antibiotics_biliary", "cbc_crp", "cholecystectomy", "to_ward", "oxygen", "electrolytes", "to_icu"],
      timing: {
        surgical_consult: [{ within: 60, points: 4, label: "到院 60 分钟内完成外科会诊" }],
        cholecystectomy: [{ within: 180, points: 5, label: "到院 180 分钟内完成胆囊切除" }]
      },
      results: {
        cbc_crp: function () {
          return out("WBC 12.6×10⁹/L，中性粒细胞 84%，CRP 58 mg/L", "炎症指标升高，支持急性胆囊炎。", {
            rows: [
              { label: "WBC", value: "12.6", unit: "×10⁹/L", flag: "↑", ref: "3.5–9.5" },
              { label: "CRP", value: "58", unit: "mg/L", flag: "↑", ref: "<10" }
            ]
          });
        },
        abdominal_ultrasound: function () {
          return out("胆囊增大，壁厚 5 mm，胆囊结石，超声 Murphy 征阳性，胆总管未见明显扩张", "符合急性结石性胆囊炎，未见明显胆管扩张。", { critical: true });
        },
        abdominal_ct: function () {
          return out("胆囊壁增厚、周围脂肪间隙模糊，未见穿孔或脓肿", "CT 支持急性胆囊炎，未见穿孔。");
        }
      },
      takeaway: "急性胆囊炎：超声是首选影像；禁食、补液、镇痛、抗感染，尽早外科评估手术时机。",
      dischargeRule: null
    },

    bowel_obstruction: {
      id: "bowel_obstruction",
      name: "机械性小肠梗阻",
      shortName: "肠梗阻",
      revealOn: ["abdominal_xray"],
      initialSeverity: 50,
      approach: 0.9,
      target: function (p, ctx) {
        const t = Math.max(0, ctx.time - p.arrival);
        return clamp100(52 + 0.06 * t - (helpful(p, "ng_tube") ? 18 : 0) - (helpful(p, "fluids") ? 14 : 0) - (helpful(p, "npo") ? 4 : 0));
      },
      history: "腹胀、呕吐、停止排气排便 2 天。既往阑尾切除术后 5 年，近年反复腹胀。",
      allergy: "否认药物过敏史。",
      exam: "神志清，腹胀明显，可见肠型，腹部轻压痛，无反跳痛，肠鸣音亢进、可闻及气过水声。",
      vitalsProfile: { stable: vp(36.9, 82, 122, 76, 16, 97, 2), critical: vp(37.8, 126, 90, 58, 26, 92, 8) },
      mentalStages: MENTAL_ALERT,
      requires: { to_ward: ["surgical_consult"], to_icu: ["surgical_consult"] },
      requireMessages: {
        to_ward: { surgical_consult: "请先完成普外科急会诊，评估梗阻原因和手术指征。" },
        to_icu: { surgical_consult: "请先完成普外科急会诊，评估梗阻原因和手术指征。" }
      },
      dispositionRules: {
        to_observation: { requires: ["surgical_consult"] },
        to_ward: { requires: ["surgical_consult"] },
        to_icu: { requires: ["surgical_consult"] },
        discharge: { blocked: true, blockedMessage: "机械性肠梗阻需要住院胃肠减压、补液和外科评估，不能离院。" }
      },
      plan: {
        cbc_crp: ev("support", 4, "评估感染、炎症和血液浓缩。"),
        electrolytes: ev("core", 6, "呕吐和禁食常导致低钾、低氯和代谢性碱中毒，需及时纠正。"),
        abdominal_xray: ev("core", 8, "立位腹平片可见肠管扩张和气液平，是肠梗阻的初筛检查。"),
        abdominal_ct: ev("core", 8, "CT 可明确梗阻部位、移行带、原因和有无缺血/绞窄。"),
        fluids: ev("core", 12, "静脉补液纠正呕吐和第三间隙丢失造成的容量不足。"),
        ng_tube: ev("core", 12, "胃肠减压降低肠腔压力，减少误吸和腹胀。"),
        npo: ev("core", 4, "禁食，让胃肠道休息并为可能的手术做准备。"),
        analgesia: ev("support", 4, "适当镇痛，需评估腹部体征和呼吸循环。"),
        antiemetic: ev("optional", 2, "控制恶心呕吐，减少误吸风险。"),
        surgical_consult: ev("core", 8, "普外科急会诊评估梗阻原因、有无绞窄和手术时机。"),
        oxygen: oxygenEval,
        to_ward: ev("core", 8, "肠梗阻需要住院禁食、胃肠减压、补液和外科评估。"),
        to_icu: ev("support", 5, "绞窄、穿孔或休克时转重症监护。"),
        discharge: ev("avoid", -8, "机械性肠梗阻需要住院治疗，不能离院。")
      },
      hintOrder: ["npo", "fluids", "ng_tube", "abdominal_xray", "abdominal_ct", "surgical_consult", "to_ward", "electrolytes", "cbc_crp", "analgesia", "antiemetic", "oxygen", "to_icu"],
      timing: {
        fluids: [{ within: 30, points: 4, label: "到院 30 分钟内开始补液" }],
        ng_tube: [{ within: 60, points: 5, label: "到院 60 分钟内完成胃肠减压" }]
      },
      results: {
        abdominal_xray: function () {
          return out("中腹部多发扩张小肠袢，可见多个气液平", "提示机械性小肠梗阻，需进一步 CT 明确原因和有无绞窄。", { critical: true });
        },
        abdominal_ct: function () {
          return out("小肠扩张，移行带位于回肠，未见穿孔或明显肠壁缺血", "支持粘连性小肠梗阻，未见明确绞窄征象；需动态评估。", { critical: true });
        },
        electrolytes: function () {
          return out("K⁺ 3.1 mmol/L，Na⁺ 133 mmol/L，Cl⁻ 92 mmol/L", "低钾、低氯，符合呕吐和胃肠液丢失；需静脉补充并复查。", {
            rows: [
              { label: "K⁺", value: "3.1", unit: "mmol/L", flag: "↓", ref: "3.5–5.0" },
              { label: "Cl⁻", value: "92", unit: "mmol/L", flag: "↓", ref: "98–106" }
            ]
          });
        },
        cbc_crp: function () {
          return out("Hb 168 g/L，WBC 10.8×10⁹/L，CRP 12 mg/L", "血红蛋白偏高提示血液浓缩，需积极补液。", {
            rows: [{ label: "Hb", value: "168", unit: "g/L", flag: "↑", ref: "130–175" }]
          });
        }
      },
      takeaway: "肠梗阻：先判断有无绞窄/穿孔，禁食、胃肠减压、补液和纠正电解质，尽早外科会诊。",
      dischargeRule: null
    },

    perforated_viscus: {
      id: "perforated_viscus",
      name: "消化道穿孔（消化性溃疡）",
      shortName: "消化道穿孔",
      revealOn: ["abdominal_xray"],
      initialSeverity: 66,
      approach: 1.2,
      target: function (p, ctx) {
        const t = Math.max(0, ctx.time - p.arrival);
        return clamp100(66 + 0.1 * t - (helpful(p, "antibiotics_broad") ? 12 : 0) - (helpful(p, "exploratory_laparotomy") ? 36 : 0) - (helpful(p, "fluids") ? 12 : 0));
      },
      history: "突发上腹部刀割样剧痛 4 小时，迅速波及全腹，伴恶心、呕吐。既往反复上腹痛，未规律治疗。",
      allergy: "否认药物过敏史。",
      exam: "神志清，痛苦貌，全腹压痛、反跳痛、肌紧张呈板状腹，肝浊音界缩小，肠鸣音消失。",
      vitalsProfile: { stable: vp(37.0, 94, 118, 70, 20, 96, 4), critical: vp(38.6, 138, 84, 50, 30, 90, 10) },
      mentalStages: MENTAL_SEPSIS,
      requires: {
        exploratory_laparotomy: ["surgical_consult", "fluids", "antibiotics_broad"],
        to_ward: ["exploratory_laparotomy"],
        to_icu: ["exploratory_laparotomy"]
      },
      requireMessages: {
        exploratory_laparotomy: {
          surgical_consult: "请先完成普外科急会诊，确认急诊手术指征。",
          fluids: "先开始静脉补液复苏，再行急诊手术。",
          antibiotics_broad: "先给予广谱抗菌药，再行急诊手术。"
        },
        to_ward: { exploratory_laparotomy: "先完成急诊剖腹探查，再决定术后收治。" },
        to_icu: { exploratory_laparotomy: "先完成急诊剖腹探查，再决定术后收治。" }
      },
      dispositionRules: {
        to_icu: { requires: ["exploratory_laparotomy"], requireMessages: { exploratory_laparotomy: "先完成急诊剖腹探查，再决定术后收治。" } },
        to_ward: { requires: ["exploratory_laparotomy"], requireMessages: { exploratory_laparotomy: "先完成急诊剖腹探查，再决定术后收治。" } },
        discharge: { blocked: true, blockedMessage: "消化道穿孔是外科急症，必须急诊手术，不能离院。" }
      },
      plan: {
        cbc_crp: ev("support", 4, "评估感染和炎症程度，作为术前基线。"),
        blood_gas: ev("core", 6, "乳酸和血气评估组织灌注和脓毒症严重程度。"),
        abdominal_xray: ev("core", 8, "立位胸腹片可见膈下游离气体，是消化道穿孔的重要征象。"),
        abdominal_ct: ev("core", 8, "CT 可显示游离气体、穿孔部位和腹腔积液，帮助制定手术方案。"),
        fluids: ev("core", 12, "快速补液复苏，纠正脓毒症导致的容量不足。"),
        antibiotics_broad: ev("core", 12, "覆盖肠道革兰阴性菌和厌氧菌的广谱抗菌药，应尽早使用。"),
        analgesia: ev("support", 4, "适当镇痛，需评估呼吸和意识。"),
        npo: ev("core", 4, "禁食，为急诊手术做准备。"),
        surgical_consult: ev("core", 10, "普外科急会诊，确认急诊剖腹探查指征。"),
        exploratory_laparotomy: ev("core", 16, "急诊剖腹探查、修补穿孔和控制腹腔感染，是确定性治疗。"),
        oxygen: oxygenEval,
        to_icu: ev("core", 8, "术后脓毒症或休克需要重症监护。"),
        to_ward: ev("support", 5, "术后血流动力学稳定者可收入外科病房。"),
        discharge: ev("avoid", -8, "消化道穿孔必须急诊手术，不能离院。")
      },
      hintOrder: ["npo", "fluids", "antibiotics_broad", "abdominal_xray", "abdominal_ct", "blood_gas", "surgical_consult", "exploratory_laparotomy", "to_icu", "cbc_crp", "analgesia", "oxygen", "to_ward"],
      timing: {
        fluids: [{ within: 30, points: 4, label: "到院 30 分钟内开始补液复苏" }],
        antibiotics_broad: [{ within: 60, points: 5, label: "到院 60 分钟内给予广谱抗菌药" }],
        exploratory_laparotomy: [{ within: 120, points: 6, label: "到院 120 分钟内完成急诊剖腹探查" }]
      },
      results: {
        abdominal_xray: function () {
          return out("双侧膈下可见游离气体", "膈下游离气体高度提示消化道穿孔，需急诊外科手术。", { critical: true });
        },
        abdominal_ct: function () {
          return out("腹腔游离气体，胃窦前壁局部缺损，腹腔积液", "提示胃十二指肠穿孔，需急诊剖腹探查修补。", { critical: true });
        },
        blood_gas: function () {
          return out("pH 7.29，乳酸 4.6 mmol/L，HCO₃⁻ 18 mmol/L", "乳酸升高和代谢性酸中毒提示脓毒症和组织低灌注。", { critical: true });
        },
        cbc_crp: function () {
          return out("WBC 18.4×10⁹/L，CRP 168 mg/L", "显著炎症反应，符合消化道穿孔继发腹膜炎。", { critical: true });
        }
      },
      takeaway: "消化道穿孔是外科急症：禁食、补液、抗感染，尽早剖腹探查；不要等待所有检查结果。",
      dischargeRule: null
    },

    incarcerated_hernia: {
      id: "incarcerated_hernia",
      name: "腹股沟嵌顿疝",
      shortName: "嵌顿疝",
      revealOn: ["abdominal_ultrasound"],
      initialSeverity: 50,
      approach: 0.9,
      target: function (p, ctx) {
        const t = Math.max(0, ctx.time - p.arrival);
        return clamp100(52 + 0.06 * t - (helpful(p, "hernia_repair") ? 34 : 0) - (helpful(p, "fluids") ? 8 : 0) - (helpful(p, "analgesia") ? 4 : 0));
      },
      history: "右侧腹股沟区可复性肿块 3 年，6 小时前肿块突出后不能回纳，伴腹痛、恶心、呕吐。",
      allergy: "否认药物过敏史。",
      exam: "神志清，右侧腹股沟区见一约 5 cm 压痛性包块，质韧，不能回纳，局部皮肤无红肿。腹稍胀，肠鸣音亢进。",
      vitalsProfile: { stable: vp(36.9, 86, 122, 76, 18, 97, 2), critical: vp(38.0, 128, 90, 56, 26, 92, 8) },
      mentalStages: MENTAL_ALERT,
      requires: {
        hernia_repair: ["surgical_consult", "npo"],
        to_ward: ["surgical_consult"],
        to_icu: ["surgical_consult"]
      },
      requireMessages: {
        hernia_repair: { surgical_consult: "请先完成普外科急会诊，评估嵌顿和手术时机。", npo: "术前需禁食并静脉补液。" },
        to_ward: { surgical_consult: "请先完成普外科急会诊，再决定收治。" },
        to_icu: { surgical_consult: "请先完成普外科急会诊，再决定收治。" }
      },
      dispositionRules: {
        to_ward: { requires: ["surgical_consult"] },
        to_icu: { requires: ["surgical_consult"] },
        discharge: { blocked: true, blockedMessage: "嵌顿疝需要急诊外科评估和手术，不能离院。" }
      },
      plan: {
        abdominal_ultrasound: ev("optional", 3, "超声可确认疝内容物、有无积液和肠管扩张，但不能替代外科评估。"),
        abdominal_xray: ev("support", 4, "立位腹平片可筛查合并肠梗阻。"),
        cbc_crp: ev("support", 3, "评估感染、炎症和血液浓缩。"),
        fluids: ev("support", 6, "禁食和呕吐可导致容量不足，需静脉补液。"),
        analgesia: ev("support", 4, "适当镇痛，避免掩盖肠绞窄征象。"),
        npo: ev("core", 4, "禁食，为急诊手术做准备。"),
        surgical_consult: ev("core", 8, "普外科急会诊，评估嵌顿疝和急诊手术指征。"),
        hernia_repair: ev("core", 14, "嵌顿疝应尽快手术解除嵌顿、评估肠管活力并修补。"),
        oxygen: oxygenEval,
        to_ward: ev("core", 8, "嵌顿疝需要收入外科病房进行急诊手术。"),
        to_icu: ev("support", 5, "肠绞窄、穿孔或休克时转重症监护。"),
        discharge: ev("avoid", -8, "嵌顿疝需要急诊手术，不能离院。")
      },
      hintOrder: ["npo", "surgical_consult", "fluids", "analgesia", "hernia_repair", "to_ward", "abdominal_ultrasound", "abdominal_xray", "cbc_crp", "oxygen", "to_icu"],
      timing: {
        surgical_consult: [{ within: 45, points: 4, label: "到院 45 分钟内完成外科会诊" }],
        hernia_repair: [{ within: 120, points: 5, label: "到院 120 分钟内完成嵌顿疝手术" }]
      },
      results: {
        abdominal_ultrasound: function () {
          return out("右侧腹股沟区疝内容物为小肠，不能回纳，局部肠管扩张", "支持右侧腹股沟嵌顿疝，需警惕肠绞窄。", { critical: true });
        },
        abdominal_xray: function () {
          return out("中腹部少量扩张小肠袢，未见明确气液平", "需警惕嵌顿疝合并早期肠梗阻。");
        },
        cbc_crp: function () {
          return out("WBC 11.8×10⁹/L，CRP 18 mg/L", "轻度炎症反应，需结合查体和手术所见判断肠管活力。");
        }
      },
      takeaway: "嵌顿疝不要强行手法复位；禁食、补液、镇痛并尽快外科手术，警惕肠绞窄。",
      dischargeRule: null
    },

    perianal_abscess: {
      id: "perianal_abscess",
      name: "肛周脓肿",
      shortName: "肛周脓肿",
      revealOn: [],
      initialSeverity: 28,
      approach: 0.6,
      target: function (p, ctx) {
        const t = Math.max(0, ctx.time - p.arrival);
        return clamp100(30 + 0.03 * t - (helpful(p, "incision_drainage") ? 20 : 0) - (helpful(p, "antibiotics_broad") ? 4 : 0));
      },
      history: "肛周疼痛、肿胀 3 天，坐卧不安，伴低热，无排便困难及便血。",
      allergy: "否认药物过敏史。",
      exam: "神志清，肛周右侧见约 3 cm 红肿区，压痛明显，可触及波动感，局部皮温升高。",
      vitalsProfile: { stable: vp(37.3, 80, 122, 76, 16, 98, 3), critical: vp(38.2, 104, 108, 66, 20, 96, 7) },
      mentalStages: MENTAL_ALERT,
      requires: { discharge: ["incision_drainage"] },
      requireMessages: { discharge: { incision_drainage: "先完成脓肿切开引流，再评估出院。" } },
      dispositionRules: {
        to_observation: {},
        to_ward: {},
        to_icu: { blocked: true, blockedMessage: "目前没有脓毒症或坏死性软组织感染，不需要重症监护。" },
        discharge: {
          requires: ["incision_drainage"],
          observeMinutes: 30,
          severityMax: 20,
          requireMessages: { incision_drainage: "先完成脓肿切开引流，再评估出院。" },
          severityMessage: "病情指数仍为 X，未达到离院标准（需 ≤20）。继续观察并复评。"
        }
      },
      plan: {
        cbc_crp: ev("optional", 3, "评估炎症程度；小范围脓肿不一定需要常规血检。"),
        incision_drainage: ev("core", 14, "切开引流是肛周脓肿的主要治疗，单纯抗菌药不能替代充分引流。"),
        antibiotics_broad: ev("optional", 4, "存在周围蜂窝织炎、免疫抑制或全身感染时考虑抗菌药；小范围脓肿引流后可不用。"),
        analgesia: ev("support", 4, "控制疼痛，改善患者舒适度。"),
        to_observation: ev("core", 6, "切开引流后留观，评估出血、疼痛和排尿情况。"),
        discharge: ev("core", 6, "留观满 30 分钟、疼痛可控、无出血且能自行护理伤口时可出院。"),
        to_ward: ev("support", 4, "范围大、全身感染或需要复杂手术者收入外科病房。"),
        to_icu: ev("avoid", -5, "目前没有脓毒症或坏死性软组织感染，不需要重症监护。")
      },
      hintOrder: ["incision_drainage", "analgesia", "to_observation", "discharge", "cbc_crp", "antibiotics_broad", "to_ward"],
      timing: { incision_drainage: [{ within: 120, points: 4, label: "到院 120 分钟内完成切开引流" }] },
      results: {
        incision_drainage: function () {
          return out("切开后引出脓液约 15 ml，留置引流条，送培养", "脓液已引流，疼痛明显缓解；需保持引流通畅并坐浴换药。");
        },
        cbc_crp: function () {
          return out("WBC 9.6×10⁹/L，CRP 22 mg/L", "轻度炎症反应，无全身脓毒症表现。");
        }
      },
      takeaway: "肛周脓肿以切开引流为主，抗菌药不是替代；小手术也能解决大问题。",
      dischargeRule: null
    }
  });

  // ---------------------------------------------------------------------------
  // infectious diseases
  // ---------------------------------------------------------------------------

  Object.assign(DISEASES, {
    sepsis: {
      id: "sepsis",
      name: "脓毒症（社区获得性，来源待查）",
      shortName: "脓毒症",
      revealOn: [],
      initialSeverity: 70,
      approach: 1.4,
      target: function (p, ctx) {
        const t = Math.max(0, ctx.time - p.arrival);
        return clamp100(70 + 0.12 * t - (helpful(p, "antibiotics_broad") ? 22 : 0) - (helpful(p, "fluids") ? 18 : 0) - (helpful(p, "vasopressor") ? 16 : 0) - (helpful(p, "oxygen") ? 4 : 0));
      },
      history: "发热、寒战 2 天，尿频尿痛 3 天，1 天来意识模糊、尿量减少。既往 2 型糖尿病。",
      allergy: "否认药物过敏史。",
      exam: "神志模糊，呼吸急促，皮肤可见花斑，四肢湿冷，毛细血管再充盈 4 秒。双肺呼吸音清，腹软，双肾区叩击痛可疑阳性。",
      vitalsProfile: { stable: vp(37.2, 88, 118, 72, 18, 96, 0), critical: vp(39.2, 142, 76, 44, 34, 88, 3) },
      mentalStages: MENTAL_SEPSIS,
      requires: { vasopressor: ["fluids"], to_icu: ["fluids", "antibiotics_broad"], to_ward: ["fluids", "antibiotics_broad"] },
      requireMessages: {
        vasopressor: { fluids: "先快速补液复苏，若血压仍低再启动去甲肾上腺素。" },
        to_icu: { fluids: "先开始液体复苏并给予广谱抗菌药，再决定转运重症监护。", antibiotics_broad: "先给予广谱抗菌药，再决定转运重症监护。" },
        to_ward: { fluids: "先开始液体复苏并给予广谱抗菌药，再决定收治。", antibiotics_broad: "先给予广谱抗菌药，再决定收治。" }
      },
      dispositionRules: {
        to_ward: { requires: ["fluids", "antibiotics_broad"], severityMax: 40, severityMessage: "病情仍不稳定（病情指数 X），需重症监护而非普通病房。" },
        to_icu: { requires: ["fluids", "antibiotics_broad"] },
        discharge: { blocked: true, blockedMessage: "脓毒症需要住院抗感染和器官功能监测，不能离院。" }
      },
      plan: {
        blood_culture: ev("core", 8, "抗菌药前留取双侧血培养，提高病原体检出率；不应因此延误首剂抗菌药。"),
        blood_gas: ev("core", 8, "乳酸和血气评估组织灌注、酸碱状态和休克严重程度。"),
        procalcitonin: ev("support", 5, "PCT 辅助评估细菌感染和脓毒症严重程度，动态变化可指导抗菌治疗。"),
        cbc_crp: ev("support", 4, "白细胞、血红蛋白和 CRP 评估感染和炎症程度。"),
        oxygen: oxygenEval,
        fluids: ev("core", 12, "脓毒症低血压首选晶体液快速复苏，恢复有效循环容量。"),
        antibiotics_broad: ev("core", 14, "1 小时内给予覆盖可疑感染灶的广谱抗菌药，是脓毒症救治的核心。"),
        vasopressor: ev("core", 12, "液体复苏后仍低血压时应尽早使用去甲肾上腺素，维持 MAP ≥65 mmHg。"),
        consult_senior: ev("optional", 2, "上级医师协助判断感染源、液体反应和收治去向。"),
        to_icu: ev("core", 8, "脓毒性休克需要重症监护，持续监测血压、灌注、乳酸和器官功能。"),
        to_ward: ev("support", 5, "经复苏迅速稳定、无器官功能障碍者可收入感染病房。"),
        discharge: ev("avoid", -8, "脓毒症需要住院抗感染和监测，不能离院。")
      },
      hintOrder: ["blood_culture", "blood_gas", "fluids", "antibiotics_broad", "vasopressor", "to_icu", "procalcitonin", "cbc_crp", "oxygen", "consult_senior", "to_ward"],
      timing: {
        blood_culture: [{ within: 30, points: 4, label: "到院 30 分钟内留取血培养" }],
        fluids: [{ within: 30, points: 5, label: "到院 30 分钟内开始液体复苏" }],
        antibiotics_broad: [{ within: 60, points: 8, label: "到院 60 分钟内给予广谱抗菌药" }],
        vasopressor: [{ within: 60, points: 5, label: "到院 60 分钟内启动血管活性药" }]
      },
      results: {
        blood_culture: function () {
          return out("双侧血培养已留取；需氧瓶暂未报告", "最终结果需 24–48 小时；抗菌药前留取可提高检出率，不影响首剂时机。");
        },
        blood_gas: function () {
          return out("pH 7.28，乳酸 5.2 mmol/L，HCO₃⁻ 17 mmol/L", "乳酸明显升高和代谢性酸中毒提示组织低灌注，符合脓毒性休克。", {
            critical: true,
            rows: [
              { label: "pH", value: "7.28", flag: "↓", ref: "7.35–7.45" },
              { label: "乳酸", value: "5.2", unit: "mmol/L", flag: "↑", ref: "0.5–2.0" },
              { label: "HCO₃⁻", value: "17", unit: "mmol/L", flag: "↓", ref: "22–26" }
            ]
          });
        },
        procalcitonin: function () {
          return out("PCT 18.6 ng/mL（显著升高）", "支持细菌感染和脓毒症，需结合临床动态评估。", {
            critical: true,
            rows: [{ label: "PCT", value: "18.6", unit: "ng/mL", flag: "↑", ref: "<0.5" }]
          });
        },
        cbc_crp: function () {
          return out("WBC 19.2×10⁹/L，中性粒细胞 90%，CRP 182 mg/L", "显著炎症反应，符合严重细菌感染。", {
            critical: true,
            rows: [
              { label: "WBC", value: "19.2", unit: "×10⁹/L", flag: "↑", ref: "3.5–9.5" },
              { label: "CRP", value: "182", unit: "mg/L", flag: "↑", ref: "<10" }
            ]
          });
        },
        consult_senior: function () {
          return out("上级医师会诊：脓毒性休克，建议 1 小时内完成血培养、乳酸、广谱抗菌药和液体复苏，去甲肾上腺素维持灌注，收入感染 ICU。", "会诊已回复。");
        }
      },
      takeaway: "脓毒症：1 小时内完成血培养、乳酸、广谱抗生素和液体复苏；低血压持续时尽早去甲肾上腺素，并寻找感染源。",
      dischargeRule: null
    },

    severe_influenza: {
      id: "severe_influenza",
      name: "重症流行性感冒（甲型）",
      shortName: "重症流感",
      revealOn: ["influenza_pcr"],
      initialSeverity: 52,
      approach: 0.9,
      target: function (p, ctx) {
        const t = Math.max(0, ctx.time - p.arrival);
        return clamp100(54 + 0.08 * t - (helpful(p, "oseltamivir") ? 16 : 0) - (helpful(p, "oxygen") ? 6 : 0) - (helpful(p, "antibiotics_broad") ? 4 : 0) - (helpful(p, "fluids") ? 4 : 0));
      },
      history: "高热、咳嗽、咽痛、全身肌肉酸痛 3 天，1 天来气促、胸闷。同事近期有流感样症状。",
      allergy: "否认药物过敏史。",
      exam: "神志清，发热貌，呼吸促，口唇轻度发绀。双肺可闻及散在湿啰音，心率快，律齐。",
      vitalsProfile: { stable: vp(37.0, 82, 126, 78, 16, 97, 0), critical: vp(39.4, 128, 92, 58, 30, 88, 3) },
      mentalStages: MENTAL_ALERT,
      requires: { to_icu: ["oseltamivir"] },
      requireMessages: { to_icu: { oseltamivir: "先尽早给予抗病毒治疗，再评估收治去向。" } },
      dispositionRules: {
        to_ward: {},
        to_icu: { requires: ["oseltamivir"] },
        discharge: { blocked: true, blockedMessage: "重症流感需要住院抗病毒、氧疗和监测，不能离院。" }
      },
      plan: {
        influenza_pcr: ev("core", 10, "流感核酸检测可确认甲型/乙型流感，指导抗病毒和隔离；重症不应等待结果再开始经验性抗病毒。"),
        cxr: ev("core", 6, "胸片评估病毒性肺炎、继发细菌感染和其他低氧原因。"),
        blood_gas: ev("support", 5, "血气评估氧合、通气和酸碱状态，指导氧疗和呼吸支持。"),
        cbc_crp: ev("support", 4, "白细胞、淋巴细胞和 CRP 辅助判断感染和炎症。"),
        isolation: ev("core", 6, "流感主要经飞沫传播，应尽早采取飞沫隔离和手卫生，防止院内传播。"),
        oxygen: oxygenEval,
        oseltamivir: ev("core", 14, "神经氨酸酶抑制剂，重症流感应尽早使用，可降低死亡率和住院时间。"),
        antibiotics_broad: ev("support", 5, "流感本身不需要抗菌药；出现继发细菌感染证据时经验性使用。"),
        fluids: ev("support", 4, "补液维持容量，尤其发热、进食差或呕吐患者。"),
        consult_senior: ev("optional", 2, "上级医师协助评估重症流感和收治去向。"),
        to_ward: ev("core", 8, "重症流感需要住院抗病毒、氧疗、隔离和监测。"),
        to_icu: ev("support", 6, "呼吸衰竭、休克或意识改变时转感染 ICU。"),
        discharge: ev("avoid", -8, "重症流感需要住院治疗，不能离院。")
      },
      hintOrder: ["isolation", "oxygen", "oseltamivir", "influenza_pcr", "cxr", "to_ward", "blood_gas", "cbc_crp", "fluids", "antibiotics_broad", "consult_senior", "to_icu"],
      timing: {
        isolation: [{ within: 30, points: 4, label: "到院 30 分钟内采取隔离措施" }],
        oseltamivir: [{ within: 60, points: 6, label: "到院 60 分钟内给予抗病毒治疗" }]
      },
      results: {
        influenza_pcr: function () {
          return out("甲型流感病毒核酸阳性", "确诊甲型流感；重症患者应尽早抗病毒并采取飞沫隔离。", { critical: true });
        },
        cxr: function () {
          return out("双肺多发斑片状、磨玻璃样渗出影，以双下肺为著", "提示病毒性肺炎可能，需结合氧合和继发细菌感染证据判断。", { critical: true });
        },
        blood_gas: function () {
          return out("pH 7.44，PaO₂ 58 mmHg，PaCO₂ 32 mmHg", "低氧血症伴过度通气，需氧疗并评估呼吸支持。", {
            critical: true,
            rows: [
              { label: "pH", value: "7.44", flag: "↑", ref: "7.35–7.45" },
              { label: "PaO₂", value: "58", unit: "mmHg", flag: "↓", ref: "80–100" },
              { label: "PaCO₂", value: "32", unit: "mmHg", flag: "↓", ref: "35–45" }
            ]
          });
        },
        cbc_crp: function () {
          return out("WBC 4.2×10⁹/L，淋巴细胞 0.6×10⁹/L，CRP 28 mg/L", "淋巴细胞减少常见于流感；CRP 升高需警惕继发细菌感染。", {
            rows: [{ label: "淋巴细胞", value: "0.6", unit: "×10⁹/L", flag: "↓", ref: "1.1–3.2" }]
          });
        },
        consult_senior: function () {
          return out("上级医师会诊：重症甲型流感，建议尽早奥司他韦、飞沫隔离、氧疗和支持治疗，收入感染病房。", "会诊已回复。");
        }
      },
      takeaway: "重症流感：尽早抗病毒、隔离、氧疗和支持治疗；继发细菌感染时才经验性加抗菌药。",
      dischargeRule: null
    },

    pulmonary_tb: {
      id: "pulmonary_tb",
      name: "继发性肺结核（痰菌阳性）",
      shortName: "肺结核",
      revealOn: ["sputum_xpert"],
      initialSeverity: 38,
      approach: 0.5,
      target: function (p, ctx) {
        const t = Math.max(0, ctx.time - p.arrival);
        return clamp100(40 + 0.04 * t - (helpful(p, "anti_tb") ? 18 : 0) - (helpful(p, "isolation") ? 4 : 0) - (helpful(p, "oxygen") ? 4 : 0));
      },
      history: "咳嗽、咳痰 3 周，午后低热、盗汗、乏力，体重下降约 4 kg。今晨痰中带血 1 次。",
      allergy: "否认药物过敏史。",
      exam: "神志清，消瘦，体温 37.8℃，右上肺呼吸音稍低，可闻及少量湿啰音。心率稍快，律齐。",
      vitalsProfile: { stable: vp(37.2, 82, 122, 76, 16, 97, 0), critical: vp(38.4, 116, 100, 62, 26, 91, 3) },
      mentalStages: MENTAL_ALERT,
      requires: {
        anti_tb: ["sputum_xpert"],
        to_ward: ["isolation", "anti_tb"],
        to_icu: ["isolation", "anti_tb"]
      },
      requireMessages: {
        anti_tb: { sputum_xpert: "先完成痰涂片和 Xpert MTB/RIF，确认肺结核并评估耐药。" },
        to_ward: { isolation: "先采取呼吸道隔离，再收入病房。", anti_tb: "先启动规范抗结核治疗，再决定收治。" },
        to_icu: { isolation: "先采取呼吸道隔离，再决定转运。", anti_tb: "先启动规范抗结核治疗，再决定转运。" }
      },
      dispositionRules: {
        to_ward: { requires: ["isolation", "anti_tb"] },
        to_icu: { requires: ["isolation", "anti_tb"] },
        discharge: { blocked: true, blockedMessage: "痰菌阳性肺结核需要住院隔离和规范抗结核治疗，不能离院。" }
      },
      plan: {
        sputum_xpert: ev("core", 12, "痰涂片和 Xpert MTB/RIF 是肺结核快速诊断和耐药筛查的关键，需尽快完成。"),
        cxr: ev("core", 10, "胸片可见上叶斑片、结节、纤维空洞等，是肺结核的重要影像线索。"),
        cbc_crp: ev("support", 4, "评估贫血、炎症和基线状态。"),
        blood_gas: ev("optional", 2, "评估氧合和通气，尤其咳嗽、气促明显时。"),
        isolation: ev("core", 6, "肺结核主要经空气传播，应尽早采取空气隔离（负压病房/N95）。"),
        anti_tb: ev("core", 14, "确诊后启动规范四联抗结核治疗，需足量、足疗程并监测肝功能。"),
        oxygen: oxygenEval,
        consult_senior: ev("optional", 2, "上级医师或结核专科协助制定抗结核方案和隔离措施。"),
        to_ward: ev("core", 8, "痰菌阳性肺结核需要住院隔离和规范抗结核治疗。"),
        to_icu: ev("support", 5, "大咯血、呼吸衰竭或严重药物不良反应时转感染 ICU。"),
        discharge: ev("avoid", -8, "痰菌阳性肺结核需要住院隔离和治疗，不能离院。")
      },
      hintOrder: ["isolation", "sputum_xpert", "cxr", "anti_tb", "to_ward", "cbc_crp", "blood_gas", "oxygen", "consult_senior", "to_icu"],
      timing: {
        isolation: [{ within: 30, points: 4, label: "到院 30 分钟内采取空气隔离" }],
        sputum_xpert: [{ within: 60, points: 4, label: "到院 60 分钟内留取痰标本" }]
      },
      results: {
        sputum_xpert: function () {
          return out("痰 Xpert MTB/RIF 阳性，未检测到利福平耐药", "确诊肺结核，未检测到利福平耐药；仍需结合培养和药敏。", { critical: true });
        },
        cxr: function () {
          return out("右上肺斑片、结节及厚壁空洞影，伴周围卫星灶", "符合继发性肺结核表现；需呼吸道隔离并尽快抗结核。", { visual: "cxr-tb", visualTitle: "胸片 · 右上肺空洞性病变", critical: true });
        },
        cbc_crp: function () {
          return out("Hb 108 g/L，WBC 8.2×10⁹/L，CRP 28 mg/L", "轻度贫血和炎症反应，符合慢性感染。", {
            rows: [{ label: "Hb", value: "108", unit: "g/L", flag: "↓", ref: "130–175" }]
          });
        },
        blood_gas: function () {
          return out("pH 7.42，PaO₂ 72 mmHg，PaCO₂ 36 mmHg", "轻度低氧，需结合临床评估氧疗。");
        },
        consult_senior: function () {
          return out("上级医师会诊：痰菌阳性肺结核，建议空气隔离、规范四联抗结核、监测肝功能和痰菌转阴，收入感染病房。", "会诊已回复。");
        }
      },
      takeaway: "肺结核：呼吸道隔离、痰病原学（Xpert）和影像；确诊后规范四联抗结核，不要单药或随意停药。",
      dischargeRule: null
    },

    hiv_pcp: {
      id: "hiv_pcp",
      name: "艾滋病合并肺孢子菌肺炎（PCP）",
      shortName: "HIV 合并 PCP",
      revealOn: ["hiv_test"],
      initialSeverity: 56,
      approach: 1.0,
      target: function (p, ctx) {
        const t = Math.max(0, ctx.time - p.arrival);
        return clamp100(58 + 0.08 * t - (helpful(p, "tmp_smx") ? 20 : 0) - (helpful(p, "steroid_iv") ? 8 : 0) - (helpful(p, "oxygen") ? 6 : 0));
      },
      history: "男，38 岁，干咳、活动后气促 2 周，伴发热、盗汗、体重下降 6 kg。既往未系统体检，否认慢性病。",
      allergy: "否认药物过敏史。",
      exam: "神志清，消瘦，口唇轻度发绀，呼吸促。双肺呼吸音粗，未闻及明显湿啰音。口腔可见鹅口疮。",
      vitalsProfile: { stable: vp(37.2, 86, 122, 76, 18, 96, 0), critical: vp(38.6, 128, 94, 58, 32, 86, 2) },
      mentalStages: MENTAL_ALERT,
      requires: {
        to_ward: ["tmp_smx", "hiv_test"],
        to_icu: ["tmp_smx"]
      },
      requireMessages: {
        to_ward: { tmp_smx: "先启动针对肺孢子菌的治疗。", hiv_test: "先完成 HIV 检测和 CD4 评估，明确免疫状态。" },
        to_icu: { tmp_smx: "先启动针对肺孢子菌的治疗，再决定转运重症监护。" }
      },
      dispositionRules: {
        to_ward: { requires: ["tmp_smx", "hiv_test"] },
        to_icu: { requires: ["tmp_smx"] },
        discharge: { blocked: true, blockedMessage: "艾滋病合并 PCP 需要住院抗感染、氧疗和免疫重建评估，不能离院。" }
      },
      plan: {
        hiv_test: ev("core", 10, "HIV 抗原/抗体和 CD4 计数明确免疫状态；CD4 明显降低支持机会性感染。"),
        cxr: ev("core", 8, "胸片可显示双肺弥漫性间质或磨玻璃样改变，是 PCP 的重要线索。"),
        blood_gas: ev("support", 6, "血气评估氧合和肺泡-动脉氧分压差，指导氧疗和激素使用。"),
        oxygen: oxygenEval,
        tmp_smx: ev("core", 14, "复方磺胺甲噁唑是肺孢子菌肺炎的首选治疗，需足量并监测不良反应。"),
        steroid_iv: ev("support", 8, "中重度 PCP 伴低氧时加用糖皮质激素，可降低死亡率和呼吸衰竭风险。"),
        consult_senior: ev("optional", 2, "上级医师协助评估 PCP 严重程度、激素指征和收治去向。"),
        to_ward: ev("core", 8, "PCP 需要住院抗感染、氧疗和免疫重建评估。"),
        to_icu: ev("support", 6, "呼吸衰竭需要机械通气时转感染 ICU。"),
        discharge: ev("avoid", -8, "PCP 需要住院治疗，不能离院。")
      },
      hintOrder: ["oxygen", "hiv_test", "cxr", "tmp_smx", "blood_gas", "steroid_iv", "to_ward", "consult_senior", "to_icu"],
      timing: {
        hiv_test: [{ within: 60, points: 4, label: "到院 60 分钟内完成 HIV 检测" }],
        tmp_smx: [{ within: 60, points: 6, label: "到院 60 分钟内启动 TMP-SMX" }]
      },
      results: {
        hiv_test: function () {
          return out("HIV 抗原/抗体阳性，CD4 48 cells/μL", "确诊 HIV 感染且免疫抑制明显，机会性感染风险高。", {
            critical: true,
            rows: [{ label: "CD4", value: "48", unit: "cells/μL", flag: "↓", ref: "500–1500" }]
          });
        },
        cxr: function () {
          return out("双肺弥漫性磨玻璃样、细网状渗出影，以肺门周围为著", "符合 PCP 的影像表现，需结合 HIV 检测和血气。", { visual: "cxr-viral", visualTitle: "胸片 · 双肺弥漫性磨玻璃影", critical: true });
        },
        blood_gas: function () {
          return out("pH 7.47，PaO₂ 54 mmHg，PaCO₂ 28 mmHg，肺泡-动脉氧分压差明显增大", "明显低氧，符合中重度 PCP；考虑氧疗和糖皮质激素辅助。", {
            critical: true,
            rows: [
              { label: "pH", value: "7.47", flag: "↑", ref: "7.35–7.45" },
              { label: "PaO₂", value: "54", unit: "mmHg", flag: "↓", ref: "80–100" }
            ]
          });
        },
        consult_senior: function () {
          return out("上级医师会诊：HIV 合并 PCP，建议 TMP-SMX + 糖皮质激素（低氧明显时），氧疗，收入感染病房；警惕气胸和药物不良反应。", "会诊已回复。");
        }
      },
      takeaway: "PCP：HIV 检测 + 影像 + 血气；TMP-SMX 是首选，低氧明显时加糖皮质激素；注意药物不良反应。",
      dischargeRule: null
    },

    infective_endocarditis: {
      id: "infective_endocarditis",
      name: "感染性心内膜炎（亚急性）",
      shortName: "感染性心内膜炎",
      revealOn: ["echo"],
      initialSeverity: 46,
      approach: 0.8,
      target: function (p, ctx) {
        const t = Math.max(0, ctx.time - p.arrival);
        return clamp100(48 + 0.05 * t - (helpful(p, "antibiotics_endocarditis") ? 20 : 0));
      },
      history: "发热 2 周，伴乏力、食欲下降、盗汗。1 个月前曾行牙科治疗。既往有二尖瓣脱垂。",
      allergy: "否认药物过敏史。",
      exam: "体温 38.5℃，心率 96 次/分，心尖区可闻及新出现收缩期杂音。皮肤可见瘀点，脾肋下可触及。",
      vitalsProfile: { stable: vp(37.4, 84, 122, 76, 16, 97, 0), critical: vp(39.2, 124, 94, 58, 26, 92, 3) },
      mentalStages: MENTAL_ALERT,
      requires: { to_icu: ["antibiotics_endocarditis"] },
      requireMessages: { to_icu: { antibiotics_endocarditis: "先给予经验性抗感染治疗，再评估是否需重症监护。" } },
      dispositionRules: {
        to_ward: {},
        to_icu: { requires: ["antibiotics_endocarditis"] },
        discharge: { blocked: true, blockedMessage: "感染性心内膜炎需要住院长程抗感染和评估手术指征，不能离院。" }
      },
      plan: {
        blood_culture: ev("core", 10, "抗菌药前留取多组血培养是感染性心内膜炎诊断和病原学治疗的关键；不应因此延误经验性治疗。"),
        echo: ev("core", 10, "超声心动图可发现瓣膜赘生物、反流和并发症，是诊断和手术决策的核心影像。"),
        cbc_crp: ev("support", 4, "评估贫血、炎症和基线状态。"),
        ecg12: ev("support", 4, "心电图筛查传导阻滞和心肌受累；新发房室传导阻滞提示瓣周并发症。"),
        antibiotics_endocarditis: ev("core", 14, "在血培养留取后尽早经验性抗感染，后续根据病原学调整，疗程通常较长。"),
        consult_senior: ev("support", 4, "上级医师或心内科/感染科协助评估手术指征和抗菌方案。"),
        surgical_consult: ev("optional", 2, "合并瓣膜功能不全、脓肿或栓塞风险时评估外科手术。"),
        to_ward: ev("core", 8, "感染性心内膜炎需要住院长程抗感染、血培养随访和心功能监测。"),
        to_icu: ev("support", 6, "心力衰竭、休克或严重瓣膜并发症时转重症监护。"),
        discharge: ev("avoid", -8, "感染性心内膜炎需要住院抗感染，不能离院。")
      },
      hintOrder: ["blood_culture", "echo", "antibiotics_endocarditis", "to_ward", "ecg12", "cbc_crp", "consult_senior", "surgical_consult", "to_icu"],
      timing: {
        blood_culture: [{ within: 30, points: 5, label: "到院 30 分钟内留取血培养" }],
        antibiotics_endocarditis: [{ within: 60, points: 5, label: "到院 60 分钟内给予经验性抗菌药" }]
      },
      results: {
        blood_culture: function () {
          return out("血培养（双侧）需氧瓶报警：草绿色链球菌", "血培养阳性支持感染性心内膜炎；需根据药敏调整抗菌方案。", { critical: true });
        },
        echo: function () {
          return out("主动脉瓣赘生物 12 mm，重度反流，左室射血分数 55%", "赘生物和重度瓣膜反流支持感染性心内膜炎，需评估手术指征。", { visual: "echo-vegetation", visualTitle: "超声心动图 · 主动脉瓣赘生物", critical: true });
        },
        cbc_crp: function () {
          return out("Hb 98 g/L，WBC 11.8×10⁹/L，CRP 92 mg/L", "贫血和炎症指标升高，符合慢性感染。", {
            rows: [
              { label: "Hb", value: "98", unit: "g/L", flag: "↓", ref: "130–175" },
              { label: "CRP", value: "92", unit: "mg/L", flag: "↑", ref: "<10" }
            ]
          });
        },
        ecg12: function () {
          return out("窦性心动过速，未见明显房室传导阻滞", "需动态复查心电图，警惕瓣周脓肿导致的传导异常。");
        },
        consult_senior: function () {
          return out("上级医师会诊：感染性心内膜炎，建议根据血培养调整抗菌方案，评估瓣膜手术指征，收入感染病房。", "会诊已回复。");
        }
      },
      takeaway: "感染性心内膜炎：抗菌药前留取多组血培养，超声心动图找赘生物；不要等培养结果才开始经验性治疗。",
      dischargeRule: null
    },

    bacterial_meningitis: {
      id: "bacterial_meningitis",
      name: "急性细菌性脑膜炎",
      shortName: "细菌性脑膜炎",
      revealOn: ["lumbar_puncture"],
      initialSeverity: 66,
      approach: 1.2,
      target: function (p, ctx) {
        const t = Math.max(0, ctx.time - p.arrival);
        return clamp100(66 + 0.1 * t - (helpful(p, "antibiotics_meningitis") ? 24 : 0) - (helpful(p, "dexamethasone_iv") ? 8 : 0) - (helpful(p, "fluids") ? 4 : 0));
      },
      history: "高热、剧烈头痛、呕吐 1 天，伴意识模糊、颈部僵硬。同事诉其今日精神差、言语混乱。",
      allergy: "否认药物过敏史。",
      exam: "嗜睡，颈项强直，Kernig 征、Brudzinski 征阳性。体温 39.2℃，心率快，血压偏低。",
      vitalsProfile: { stable: vp(37.8, 96, 118, 72, 20, 96, 2), critical: vp(39.6, 136, 86, 52, 30, 90, 6) },
      mentalStages: MENTAL_SEPSIS,
      requires: { to_icu: ["antibiotics_meningitis", "dexamethasone_iv"], to_ward: ["antibiotics_meningitis"] },
      requireMessages: {
        to_icu: { antibiotics_meningitis: "先给予经验性抗菌药，再决定转运重症监护。", dexamethasone_iv: "先给予地塞米松辅助治疗，再决定转运。" },
        to_ward: { antibiotics_meningitis: "先给予经验性抗菌药，再决定收治。" }
      },
      dispositionRules: {
        to_ward: { requires: ["antibiotics_meningitis"] },
        to_icu: { requires: ["antibiotics_meningitis", "dexamethasone_iv"] },
        discharge: { blocked: true, blockedMessage: "细菌性脑膜炎需要住院抗感染和监测，不能离院。" }
      },
      plan: {
        lumbar_puncture: ev("core", 12, "脑脊液检查是细菌性脑膜炎诊断的关键；疑似患者应在抗菌药前留取，但不应因此延误治疗。"),
        blood_culture: ev("core", 8, "抗菌药前留取血培养，提高病原体检出率。"),
        cbc_crp: ev("support", 4, "评估感染和炎症程度。"),
        blood_gas: ev("support", 4, "评估乳酸、灌注和酸碱状态。"),
        isolation: ev("core", 6, "细菌性脑膜炎（尤其脑膜炎奈瑟菌）需飞沫隔离，直至有效抗菌治疗 24 小时。"),
        dexamethasone_iv: ev("core", 8, "地塞米松可降低肺炎链球菌脑膜炎的死亡率和神经后遗症，应在首剂抗菌药前后尽早给予。"),
        antibiotics_meningitis: ev("core", 14, "经验性抗菌药应覆盖肺炎链球菌、脑膜炎奈瑟菌和耐药菌，尽早静脉给药。"),
        fluids: ev("support", 6, "补液维持循环和脑灌注，避免低血压。"),
        oxygen: oxygenEval,
        consult_senior: ev("optional", 2, "上级医师协助评估病原学、隔离和收治去向。"),
        to_ward: ev("support", 6, "病情稳定后需要住院完成抗感染疗程。"),
        to_icu: ev("core", 8, "细菌性脑膜炎伴意识障碍或休克需要重症监护。"),
        discharge: ev("avoid", -8, "细菌性脑膜炎需要住院抗感染，不能离院。")
      },
      hintOrder: ["isolation", "blood_culture", "dexamethasone_iv", "antibiotics_meningitis", "lumbar_puncture", "to_icu", "blood_gas", "cbc_crp", "fluids", "oxygen", "consult_senior", "to_ward"],
      timing: {
        antibiotics_meningitis: [{ within: 60, points: 8, label: "到院 60 分钟内给予经验性抗菌药" }],
        dexamethasone_iv: [{ within: 60, points: 4, label: "到院 60 分钟内给予地塞米松" }]
      },
      results: {
        lumbar_puncture: function () {
          return out("脑脊液压力升高，外观浑浊，白细胞 3200/μL（中性 88%），蛋白 1.8 g/L，糖 1.4 mmol/L", "脑脊液呈化脓性改变，支持细菌性脑膜炎；需立即抗感染。", {
            critical: true,
            rows: [
              { label: "脑脊液白细胞", value: "3200", unit: "/μL", flag: "↑", ref: "0–5" },
              { label: "中性粒细胞", value: "88", unit: "%", flag: "↑", ref: "—" },
              { label: "蛋白", value: "1.8", unit: "g/L", flag: "↑", ref: "0.15–0.45" },
              { label: "糖", value: "1.4", unit: "mmol/L", flag: "↓", ref: "2.5–4.4" }
            ]
          });
        },
        blood_culture: function () {
          return out("血培养已留取；需氧瓶暂未报告", "最终结果需 24–48 小时；抗菌药前留取可提高检出率。");
        },
        cbc_crp: function () {
          return out("WBC 21.6×10⁹/L，中性粒细胞 92%，CRP 210 mg/L", "显著炎症反应，支持严重细菌感染。", {
            critical: true,
            rows: [
              { label: "WBC", value: "21.6", unit: "×10⁹/L", flag: "↑", ref: "3.5–9.5" },
              { label: "CRP", value: "210", unit: "mg/L", flag: "↑", ref: "<10" }
            ]
          });
        },
        blood_gas: function () {
          return out("乳酸 4.2 mmol/L，pH 7.30", "乳酸升高提示组织低灌注，需积极复苏。", {
            critical: true,
            rows: [{ label: "乳酸", value: "4.2", unit: "mmol/L", flag: "↑", ref: "0.5–2.0" }]
          });
        },
        consult_senior: function () {
          return out("上级医师会诊：细菌性脑膜炎，建议飞沫隔离、血培养后立即经验性抗菌药 + 地塞米松，收入感染 ICU。", "会诊已回复。");
        }
      },
      takeaway: "细菌性脑膜炎：血培养后立即经验性抗菌药 + 地塞米松，不要因为等待腰穿或影像而延误治疗；注意隔离。",
      dischargeRule: null
    }
  });

  // ---------------------------------------------------------------------------
  // pulmonary and critical care medicine (PCCM)
  // ---------------------------------------------------------------------------

  Object.assign(DISEASES, {
    severe_pneumonia: {
      id: "severe_pneumonia",
      name: "重症社区获得性肺炎伴脓毒性休克",
      shortName: "重症肺炎",
      revealOn: ["cxr"],
      initialSeverity: 72,
      approach: 1.4,
      target: function (p, ctx) {
        const t = Math.max(0, ctx.time - p.arrival);
        return clamp100(72 + 0.12 * t - (helpful(p, "antibiotics_broad") ? 24 : 0) - (helpful(p, "fluids") ? 18 : 0) - (helpful(p, "vasopressor") ? 16 : 0) - (helpful(p, "oxygen") ? 4 : 0) - (helpful(p, "intubation_ventilation") ? 10 : 0));
      },
      history: "高热、咳嗽、咳黄痰 3 天，气促 1 天，今晨意识模糊、尿少。既往 2 型糖尿病 10 年。",
      allergy: "否认药物过敏史。",
      exam: "神志模糊，呼吸窘迫，口唇发绀。双肺可闻及广泛湿啰音。四肢湿冷，毛细血管再充盈 4 秒。",
      vitalsProfile: { stable: vp(37.4, 92, 118, 72, 20, 95, 0), critical: vp(39.2, 148, 76, 44, 38, 82, 3) },
      mentalStages: MENTAL_SEPSIS,
      requires: {
        vasopressor: ["fluids"],
        niv: ["blood_gas"],
        intubation_ventilation: ["blood_gas"],
        to_icu: ["fluids", "antibiotics_broad", "vasopressor"]
      },
      requireMessages: {
        vasopressor: { fluids: "先快速补液复苏，若血压仍低再启动去甲肾上腺素。" },
        niv: { blood_gas: "先完成血气分析，评估呼吸衰竭类型和通气支持方式。" },
        intubation_ventilation: { blood_gas: "先完成血气分析，评估气管插管指征。" },
        to_icu: { fluids: "先开始液体复苏。", antibiotics_broad: "先给予广谱抗菌药。", vasopressor: "低血压持续时应先启动去甲肾上腺素，再转运 RICU。" }
      },
      dispositionRules: {
        to_icu: { requires: ["fluids", "antibiotics_broad", "vasopressor"] },
        to_ward: { requires: ["fluids", "antibiotics_broad"], severityMax: 40, severityMessage: "病情仍不稳定（病情指数 X），需 RICU 监护而非普通病房。" },
        discharge: { blocked: true, blockedMessage: "重症肺炎伴脓毒性休克需要 RICU 监护，不能离院。" }
      },
      plan: {
        blood_culture: ev("core", 8, "抗菌药前留取双侧血培养，提高病原体检出率；不应因此延误首剂抗菌药。"),
        blood_gas: ev("core", 8, "血气评估氧合、通气、乳酸和酸碱状态，指导呼吸支持和休克评估。"),
        procalcitonin: ev("support", 5, "PCT 辅助评估细菌感染和脓毒症严重程度。"),
        cxr: ev("core", 6, "胸片评估肺炎范围、肺水肿和气胸等并发症。"),
        oxygen: oxygenEval,
        fluids: ev("core", 12, "脓毒性休克首选晶体液快速复苏，恢复有效循环容量。"),
        antibiotics_broad: ev("core", 14, "1 小时内给予覆盖社区获得性肺炎病原体的广谱抗菌药，是救治核心。"),
        vasopressor: ev("core", 12, "液体复苏后仍低血压时尽早使用去甲肾上腺素，维持 MAP ≥65 mmHg。"),
        niv: ev("support", 5, "意识清楚、能配合的呼吸衰竭患者可尝试无创通气；需密切监测，避免延误插管。"),
        intubation_ventilation: ev("support", 8, "意识障碍、气道保护失败或严重低氧时行气管插管和有创机械通气。"),
        consult_senior: ev("optional", 2, "上级医师协助评估呼吸支持和收治去向。"),
        to_icu: ev("core", 8, "重症肺炎伴脓毒性休克需要 RICU 监护、机械通气和器官支持。"),
        to_ward: ev("support", 5, "经复苏迅速稳定、无器官功能障碍者可收入 PCCM 病房。"),
        discharge: ev("avoid", -8, "重症肺炎伴脓毒性休克需要住院治疗，不能离院。")
      },
      hintOrder: ["blood_culture", "blood_gas", "oxygen", "fluids", "antibiotics_broad", "vasopressor", "intubation_ventilation", "to_icu", "cxr", "procalcitonin", "niv", "consult_senior", "to_ward"],
      timing: {
        blood_culture: [{ within: 30, points: 4, label: "到院 30 分钟内留取血培养" }],
        fluids: [{ within: 30, points: 5, label: "到院 30 分钟内开始液体复苏" }],
        antibiotics_broad: [{ within: 60, points: 8, label: "到院 60 分钟内给予广谱抗菌药" }],
        vasopressor: [{ within: 60, points: 5, label: "到院 60 分钟内启动血管活性药" }]
      },
      results: {
        blood_gas: function () {
          return out("pH 7.24，PaO₂ 54 mmHg，PaCO₂ 38 mmHg，乳酸 5.8 mmol/L", "严重低氧、乳酸酸中毒，提示脓毒性休克和呼吸衰竭。", {
            critical: true,
            rows: [
              { label: "pH", value: "7.24", flag: "↓", ref: "7.35–7.45" },
              { label: "PaO₂", value: "54", unit: "mmHg", flag: "↓", ref: "80–100" },
              { label: "乳酸", value: "5.8", unit: "mmol/L", flag: "↑", ref: "0.5–2.0" }
            ]
          });
        },
        cxr: function () {
          return out("双肺多发斑片状实变，右下肺为著，未见气胸", "符合重症肺炎，需结合氧合和血流动力学评估严重程度。", { visual: "cxr-pneumonia", visualTitle: "胸片 · 重症肺炎", critical: true });
        },
        procalcitonin: function () {
          return out("PCT 22.4 ng/mL（显著升高）", "支持严重细菌感染和脓毒症。", { rows: [{ label: "PCT", value: "22.4", unit: "ng/mL", flag: "↑", ref: "<0.5" }] });
        },
        blood_culture: function () {
          return out("双侧血培养已留取；需氧瓶暂未报告", "最终结果需 24–48 小时；抗菌药前留取可提高检出率。");
        },
        consult_senior: function () {
          return out("上级医师会诊：重症肺炎并脓毒性休克，建议 1 小时内完成培养、广谱抗菌药和液体复苏，去甲肾上腺素维持灌注，必要时气管插管，收入 RICU。", "会诊已回复。");
        }
      },
      takeaway: "重症肺炎合并脓毒性休克：1 小时内留取培养、广谱抗生素、液体复苏；低血压持续时去甲肾上腺素，必要时机械通气，转入 RICU。",
      dischargeRule: null
    },

    ards: {
      id: "ards",
      name: "急性呼吸窘迫综合征（中重度 ARDS）",
      shortName: "ARDS",
      revealOn: ["blood_gas"],
      initialSeverity: 74,
      approach: 1.4,
      target: function (p, ctx) {
        const t = Math.max(0, ctx.time - p.arrival);
        return clamp100(74 + 0.12 * t - (helpful(p, "intubation_ventilation") ? 26 : 0) - (helpful(p, "prone_position") ? 14 : 0) - (helpful(p, "sedation_analgesia") ? 10 : 0));
      },
      history: "重症肺炎住院期间出现进行性呼吸困难，吸氧浓度不断增加仍低氧。既往无慢性肺病。",
      allergy: "否认药物过敏史。",
      exam: "镇静状态，气管插管，呼吸机辅助通气。双肺可闻及广泛湿啰音，SpO₂ 在 FiO₂ 0.8 下仍偏低。",
      vitalsProfile: { stable: vp(37.2, 86, 116, 70, 18, 95, 0), critical: vp(38.2, 132, 90, 56, 36, 82, 2) },
      mentalStages: MENTAL_SEPSIS,
      requires: {
        prone_position: ["intubation_ventilation"],
        sedation_analgesia: ["intubation_ventilation"],
        ecmo_consult: ["intubation_ventilation", "prone_position"],
        to_icu: ["intubation_ventilation"]
      },
      requireMessages: {
        prone_position: { intubation_ventilation: "俯卧位通气需要先建立人工气道和机械通气。" },
        sedation_analgesia: { intubation_ventilation: "先建立人工气道和机械通气，再实施镇静镇痛。" },
        ecmo_consult: { intubation_ventilation: "先完成气管插管和机械通气。", prone_position: "先实施俯卧位通气并评估氧合反应，再考虑 ECMO 会诊。" },
        to_icu: { intubation_ventilation: "先完成气管插管和机械通气，再转入 RICU。" }
      },
      dispositionRules: {
        to_icu: { requires: ["intubation_ventilation"] },
        discharge: { blocked: true, blockedMessage: "中重度 ARDS 需要 RICU 机械通气和器官支持，不能离院。" }
      },
      plan: {
        blood_gas: ev("core", 10, "血气计算 PaO₂/FiO₂ 和氧合指数，是 ARDS 严重程度分层和通气调整的核心。"),
        cxr: ev("core", 8, "胸片显示双肺弥漫性渗出且不能完全用心衰或积液解释，是 ARDS 诊断标准之一。"),
        procalcitonin: ev("optional", 2, "辅助判断是否合并细菌感染，指导抗菌治疗。"),
        ecg12: ev("optional", 2, "筛查心源性肺水肿和心律失常。"),
        oxygen: oxygenEval,
        intubation_ventilation: ev("core", 16, "中重度 ARDS 需要气管插管和有创机械通气，采用小潮气量、限制平台压的肺保护策略。"),
        prone_position: ev("core", 12, "俯卧位通气改善背侧肺复张和氧合，中重度 ARDS 应尽早实施并保证每日足够时长。"),
        sedation_analgesia: ev("support", 8, "镇静镇痛减少人机对抗和氧耗，需每日评估镇静深度。"),
        ecmo_consult: ev("optional", 3, "常规机械通气和俯卧位仍无法维持氧合或通气时，评估 ECMO 指征。"),
        consult_senior: ev("optional", 2, "上级医师协助评估肺保护通气、俯卧位和 ECMO 时机。"),
        to_icu: ev("core", 8, "中重度 ARDS 需要 RICU 机械通气、俯卧位和器官支持。"),
        discharge: ev("avoid", -8, "ARDS 需要重症监护和机械通气，不能离院。")
      },
      hintOrder: ["oxygen", "blood_gas", "intubation_ventilation", "cxr", "prone_position", "sedation_analgesia", "to_icu", "procalcitonin", "ecg12", "consult_senior", "ecmo_consult"],
      timing: {
        intubation_ventilation: [{ within: 60, points: 8, label: "到院 60 分钟内完成气管插管和机械通气" }],
        prone_position: [{ within: 120, points: 6, label: "到院 120 分钟内实施俯卧位通气" }]
      },
      results: {
        blood_gas: function () {
          return out("PaO₂/FiO₂ 110 mmHg，pH 7.28，PaCO₂ 52 mmHg", "氧合指数 ≤150 提示中重度 ARDS，需肺保护通气和俯卧位。", {
            critical: true,
            rows: [
              { label: "PaO₂/FiO₂", value: "110", unit: "mmHg", flag: "↓", ref: ">300" },
              { label: "pH", value: "7.28", flag: "↓", ref: "7.35–7.45" },
              { label: "PaCO₂", value: "52", unit: "mmHg", flag: "↑", ref: "35–45" }
            ]
          });
        },
        cxr: function () {
          return out("双肺弥漫性渗出，呈白肺样改变，未见明显心影增大", "双肺弥漫性渗出，结合氧合指数支持 ARDS。", { visual: "cxr-ards", visualTitle: "胸片 · ARDS 白肺样改变", critical: true });
        },
        procalcitonin: function () {
          return out("PCT 8.6 ng/mL（升高）", "提示可能合并细菌感染，需结合培养和临床。", { rows: [{ label: "PCT", value: "8.6", unit: "ng/mL", flag: "↑", ref: "<0.5" }] });
        },
        consult_senior: function () {
          return out("上级医师会诊：中重度 ARDS，建议肺保护性通气、俯卧位通气、镇静镇痛和病因治疗；必要时评估 ECMO。", "会诊已回复。");
        }
      },
      takeaway: "中重度 ARDS：小潮气量保护性通气、俯卧位、镇静镇痛和病因治疗；不要只调高吸氧浓度。",
      dischargeRule: null
    },

    severe_asthma: {
      id: "severe_asthma",
      name: "重症支气管哮喘急性发作",
      shortName: "重症哮喘",
      revealOn: [],
      initialSeverity: 72,
      approach: 1.5,
      target: function (p, ctx) {
        const t = Math.max(0, ctx.time - p.arrival);
        return clamp100(72 + 0.12 * t - (helpful(p, "salbutamol") ? 20 : 0) - (helpful(p, "ipratropium") ? 10 : 0) - (helpful(p, "magnesium_sulfate") ? 12 : 0) - (helpful(p, "prednisone") ? 10 : 0) - (helpful(p, "oxygen") ? 6 : 0) - (helpful(p, "intubation_ventilation") ? 20 : 0) - (helpful(p, "niv") ? 8 : 0));
      },
      history: "支气管哮喘 15 年，近 2 天感冒后喘息加重，今晚不能平卧、说话只能单字。规律吸入激素不规律。",
      allergy: "否认药物过敏史。",
      exam: "端坐呼吸，大汗，三凹征明显，说话单字。双肺可闻及弥漫哮鸣音，呼气相明显延长。",
      vitalsProfile: { stable: vp(37.0, 90, 128, 78, 18, 96, 0), critical: vp(37.2, 148, 96, 60, 42, 82, 3) },
      mentalStages: [{ below: 60, label: "清醒" }, { below: 78, label: "焦虑" }, { below: 92, label: "嗜睡" }, { below: 101, label: "意识模糊" }],
      requires: {
        to_icu: ["salbutamol", "prednisone"],
        to_ward: ["salbutamol", "prednisone"]
      },
      requireMessages: {
        to_icu: { salbutamol: "先给予支气管舒张剂，再决定转运 RICU。", prednisone: "先给予全身糖皮质激素，再决定转运 RICU。" },
        to_ward: { salbutamol: "先给予支气管舒张剂，再决定收治。", prednisone: "先给予全身糖皮质激素，再决定收治。" }
      },
      dispositionRules: {
        to_icu: { requires: ["salbutamol", "prednisone"] },
        to_ward: { requires: ["salbutamol", "prednisone"], severityMax: 45, severityMessage: "病情仍不稳定（病情指数 X），需 RICU 监护而非普通病房。" },
        discharge: { blocked: true, blockedMessage: "重症哮喘需要住院持续雾化、激素和监测，不能离院。" }
      },
      plan: {
        blood_gas: ev("core", 8, "血气评估低氧、CO₂ 潴留和酸碱状态；PaCO₂ 正常化或升高需警惕呼吸肌疲劳。"),
        peak_flow: ev("optional", 3, "PEF 可评估气道阻塞程度，但重症患者可能无法配合。"),
        cxr: ev("optional", 2, "胸片排除气胸、肺炎等并发症；不延误初始治疗。"),
        oxygen: oxygenEval,
        salbutamol: ev("core", 14, "短效 β₂ 受体激动剂雾化是急性发作的一线支气管舒张治疗，重症应反复给予。"),
        ipratropium: ev("support", 8, "联合异丙托溴铵可增强支气管舒张，适用于中重度发作。"),
        magnesium_sulfate: ev("core", 10, "硫酸镁可舒张支气管平滑肌，用于重度哮喘对初始吸入治疗反应不佳时。"),
        prednisone: ev("core", 10, "全身糖皮质激素是重症哮喘的基础治疗，应尽早给予。"),
        niv: ev("support", 6, "无创正压通气可减轻呼吸做功，适用于意识清楚、能配合的患者；无效时及时插管。"),
        intubation_ventilation: ev("support", 10, "意识障碍、呼吸肌疲劳或严重低氧时行气管插管和有创机械通气。"),
        consult_senior: ev("optional", 2, "上级医师协助评估重症哮喘和呼吸支持时机。"),
        to_icu: ev("core", 8, "重症哮喘需要 RICU 持续雾化、静脉激素、硫酸镁和呼吸支持。"),
        to_ward: ev("support", 5, "经初始治疗迅速稳定者可收入 PCCM 病房。"),
        discharge: ev("avoid", -8, "重症哮喘需要住院治疗，不能离院。")
      },
      hintOrder: ["oxygen", "salbutamol", "ipratropium", "prednisone", "magnesium_sulfate", "blood_gas", "to_icu", "niv", "intubation_ventilation", "peak_flow", "cxr", "consult_senior", "to_ward"],
      timing: {
        salbutamol: [{ within: 15, points: 6, label: "到院 15 分钟内给予支气管舒张剂" }],
        prednisone: [{ within: 60, points: 4, label: "到院 60 分钟内给予全身激素" }],
        magnesium_sulfate: [{ within: 60, points: 5, label: "到院 60 分钟内给予硫酸镁" }]
      },
      results: {
        blood_gas: function () {
          return out("pH 7.25，PaCO₂ 58 mmHg，PaO₂ 62 mmHg", "呼吸性酸中毒伴 CO₂ 潴留，提示呼吸肌疲劳风险，需密切评估通气支持。", {
            critical: true,
            rows: [
              { label: "pH", value: "7.25", flag: "↓", ref: "7.35–7.45" },
              { label: "PaCO₂", value: "58", unit: "mmHg", flag: "↑", ref: "35–45" },
              { label: "PaO₂", value: "62", unit: "mmHg", flag: "↓", ref: "80–100" }
            ]
          });
        },
        peak_flow: function () {
          return out("PEF 预计值的 25%，支气管舒张后改善不明显", "提示重度气道阻塞；患者可能无法配合，需以临床和血气评估为主。", { visual: "peak-flow", visualTitle: "呼气峰流速 · 重症哮喘", visualData: { pre: 25, post: 38 } });
        },
        cxr: function () {
          return out("双肺透亮度增加，未见实变或气胸", "肺过度充气，未见明显并发症。");
        },
        consult_senior: function () {
          return out("上级医师会诊：重症哮喘，建议连续雾化支气管舒张剂、全身激素、硫酸镁，评估无创通气，必要时气管插管，收入 RICU。", "会诊已回复。");
        }
      },
      takeaway: "重症哮喘：连续雾化支气管舒张剂 + 全身激素 + 硫酸镁，警惕沉默胸和 CO₂ 潴留；必要时无创/有创通气。",
      dischargeRule: null
    },

    massive_hemoptysis: {
      id: "massive_hemoptysis",
      name: "大咯血（支气管扩张）",
      shortName: "大咯血",
      revealOn: [],
      initialSeverity: 68,
      approach: 1.2,
      target: function (p, ctx) {
        const t = Math.max(0, ctx.time - p.arrival);
        return clamp100(68 + 0.12 * t - (helpful(p, "lateral_position") ? 4 : 0) - (helpful(p, "bronchoscopy") ? 16 : 0) - (helpful(p, "bronchial_artery_embolization") ? 20 : 0) - (helpful(p, "transfusion") ? 10 : 0) - (helpful(p, "oxygen") ? 4 : 0));
      },
      history: "支气管扩张病史 10 年，反复咳嗽、咳脓痰。今日突发咯鲜血 3 次，每次约 200–300 ml，伴气促、头晕。",
      allergy: "否认药物过敏史。",
      exam: "神志清，紧张，口鼻可见血迹，呼吸促，口唇轻度发绀。右下肺可闻及湿啰音，心率快。",
      vitalsProfile: { stable: vp(37.0, 94, 116, 70, 20, 95, 2), critical: vp(37.2, 142, 82, 50, 34, 84, 5) },
      mentalStages: MENTAL_ALERT,
      requires: {
        transfusion: ["type_screen"],
        bronchial_artery_embolization: ["bronchoscopy"],
        to_icu: ["lateral_position", "type_screen"],
        to_ward: ["lateral_position", "type_screen"]
      },
      requireMessages: {
        transfusion: { type_screen: "先完成血型鉴定和交叉配血，再输注红细胞。" },
        bronchial_artery_embolization: { bronchoscopy: "先完成支气管镜检查定位出血部位并评估气道，再联系介入栓塞。" },
        to_icu: { lateral_position: "先采取患侧卧位和气道保护，再决定转运 RICU。", type_screen: "先完成血型鉴定和交叉配血，备好输血。" },
        to_ward: { lateral_position: "先采取患侧卧位和气道保护，再决定收治。", type_screen: "先完成血型鉴定和交叉配血，备好输血。" }
      },
      dispositionRules: {
        to_icu: { requires: ["lateral_position", "type_screen"] },
        to_ward: { requires: ["lateral_position", "type_screen"], severityMax: 40, severityMessage: "病情仍不稳定（病情指数 X），需 RICU 监护。" },
        discharge: { blocked: true, blockedMessage: "大咯血需要住院气道管理、止血和病因评估，不能离院。" }
      },
      plan: {
        type_screen: ev("core", 8, "大咯血需紧急备血、交叉配血，以便血流动力学不稳定时输血。"),
        blood_gas: ev("core", 6, "评估氧合、通气和酸碱状态，判断气道阻塞和呼吸衰竭风险。"),
        cxr: ev("support", 6, "胸片帮助定位出血侧和发现支气管扩张、肿块、肺炎等病因；不延误气道保护。"),
        coagulation: ev("support", 4, "评估凝血功能和血小板，纠正可逆的出血因素。"),
        lateral_position: ev("core", 6, "患侧卧位可减少血液流入健侧肺，保护健侧通气；同时准备吸引和气道保护。"),
        oxygen: oxygenEval,
        transfusion: ev("support", 8, "活动性大出血伴贫血或血流动力学不稳定时输注红细胞。"),
        bronchoscopy: ev("core", 14, "支气管镜可清理气道血块、定位出血部位并尝试局部止血，是大咯血的重要诊疗手段。"),
        bronchial_artery_embolization: ev("core", 12, "支气管动脉栓塞是内科治疗无效或不能手术的大咯血的重要止血方法。"),
        consult_senior: ev("optional", 2, "上级医师协助评估气道管理、支气管镜和介入栓塞时机。"),
        to_icu: ev("core", 8, "大咯血需要 RICU 气道保护、吸引、输血和紧急止血。"),
        to_ward: ev("support", 5, "出血停止且气道稳定后可收入 PCCM 病房进一步病因治疗。"),
        discharge: ev("avoid", -8, "大咯血需要住院治疗和病因评估，不能离院。")
      },
      hintOrder: ["lateral_position", "oxygen", "type_screen", "blood_gas", "transfusion", "bronchoscopy", "bronchial_artery_embolization", "to_icu", "cxr", "coagulation", "consult_senior", "to_ward"],
      timing: {
        lateral_position: [{ within: 15, points: 4, label: "到院 15 分钟内采取患侧卧位" }],
        type_screen: [{ within: 30, points: 4, label: "到院 30 分钟内完成备血" }],
        bronchoscopy: [{ within: 60, points: 5, label: "到院 60 分钟内完成支气管镜" }],
        bronchial_artery_embolization: [{ within: 120, points: 5, label: "到院 120 分钟内完成支气管动脉栓塞" }]
      },
      results: {
        type_screen: function () {
          return out("血型 A 型，Rh 阳性；交叉配血 2 U 备用", "备血完成，需根据出血量和血流动力学决定输血。");
        },
        blood_gas: function () {
          return out("pH 7.38，PaO₂ 62 mmHg，PaCO₂ 40 mmHg", "低氧血症，需氧疗和气道保护，警惕血块阻塞气道。", {
            critical: true,
            rows: [{ label: "PaO₂", value: "62", unit: "mmHg", flag: "↓", ref: "80–100" }]
          });
        },
        cxr: function () {
          return out("右下肺支气管扩张伴斑片影，未见明显气胸", "提示支气管扩张为咯血基础病因，出血可能来自右下肺。", { visual: "cxr-pneumonia", visualTitle: "胸片 · 右下肺支气管扩张伴渗出", critical: true });
        },
        coagulation: function () {
          return out("PT 12.8 s，INR 1.05，血小板 196×10⁹/L", "凝血功能基本正常，不支持凝血病导致的出血。");
        },
        bronchoscopy: function () {
          return out("支气管镜下见右肺下叶活动性出血，予冰盐水及凝血酶局部止血", "镜下明确出血部位并局部止血，需继续监测再出血。", { critical: true });
        },
        bronchial_artery_embolization: function () {
          return out("支气管动脉造影见右下肺异常血管团，栓塞后出血停止", "介入栓塞止血成功，需监测再出血和脊髓缺血等并发症。");
        },
        consult_senior: function () {
          return out("上级医师会诊：大咯血，建议患侧卧位、气道保护、备血，急诊支气管镜定位止血，必要时支气管动脉栓塞，收入 RICU。", "会诊已回复。");
        }
      },
      takeaway: "大咯血先保气道和患侧卧位，备血；支气管镜定位止血，必要时支气管动脉栓塞或手术。",
      dischargeRule: null
    },

    high_risk_pe: {
      id: "high_risk_pe",
      name: "高危肺栓塞（伴休克）",
      shortName: "高危肺栓塞",
      revealOn: ["ctpa"],
      initialSeverity: 78,
      approach: 1.5,
      target: function (p, ctx) {
        const t = Math.max(0, ctx.time - p.arrival);
        return clamp100(78 + 0.12 * t - (helpful(p, "systemic_thrombolysis") ? 34 : 0) - (helpful(p, "anticoag_lmwh") ? 10 : 0) - (helpful(p, "vasopressor") ? 14 : 0) - (helpful(p, "oxygen") ? 4 : 0));
      },
      history: "髋部骨折术后卧床 2 周，突发呼吸困难、胸痛、晕厥 1 次。既往无慢性肺病。",
      allergy: "否认药物过敏史。",
      exam: "神志模糊，呼吸急促，口唇发绀，四肢湿冷。颈静脉怒张，P2 亢进，双肺呼吸音清。",
      vitalsProfile: { stable: vp(37.0, 96, 112, 68, 20, 94, 2), critical: vp(37.2, 146, 70, 42, 38, 82, 5) },
      mentalStages: MENTAL_SEPSIS,
      requires: {
        systemic_thrombolysis: ["ctpa"],
        to_icu: ["anticoag_lmwh", "systemic_thrombolysis"]
      },
      requireMessages: {
        systemic_thrombolysis: { ctpa: "先完成 CTPA 确认高危肺栓塞并评估出血风险。" },
        to_icu: { anticoag_lmwh: "先启动抗凝治疗。", systemic_thrombolysis: "高危肺栓塞伴休克应尽快再灌注（系统溶栓），再转运 RICU。" }
      },
      dispositionRules: {
        to_icu: { requires: ["anticoag_lmwh", "systemic_thrombolysis"] },
        discharge: { blocked: true, blockedMessage: "高危肺栓塞需要 RICU 监护和再灌注治疗，不能离院。" }
      },
      plan: {
        ecg12: ev("support", 4, "心电图可见右心负荷征象（SⅠQⅢTⅢ、V1–V4 T 波倒置）和窦性心动过速。"),
        blood_gas: ev("support", 4, "血气评估低氧、乳酸和组织灌注，辅助危险分层。"),
        ctpa: ev("core", 10, "CTPA 确诊肺栓塞并评估血栓负荷和右心功能，是高危患者再灌注决策的重要依据。"),
        troponin: ev("optional", 2, "肌钙蛋白和 BNP 辅助危险分层。"),
        bnp: ev("optional", 2, "BNP 升高提示右心负荷增加。"),
        oxygen: oxygenEval,
        fluids: ev("support", 4, "谨慎补液维持前负荷，避免过量导致右心扩张和低血压加重。"),
        anticoag_lmwh: ev("core", 10, "无禁忌时立即抗凝；高危患者需同时评估再灌注治疗。"),
        systemic_thrombolysis: ev("core", 16, "高危肺栓塞伴休克或持续低血压应尽快系统溶栓，降低死亡率和右心衰竭。"),
        vasopressor: ev("support", 8, "低血压时使用去甲肾上腺素维持灌注；避免过度液体负荷。"),
        consult_senior: ev("optional", 2, "上级医师协助评估再灌注策略和出血风险。"),
        ecmo_consult: ev("optional", 3, "难治性休克或心脏骤停时评估 ECMO 支持。"),
        to_icu: ev("core", 8, "高危肺栓塞需要 RICU 监护、再灌注和血流动力学支持。"),
        discharge: ev("avoid", -8, "高危肺栓塞需要住院再灌注和监护，不能离院。")
      },
      hintOrder: ["oxygen", "blood_gas", "ctpa", "anticoag_lmwh", "systemic_thrombolysis", "vasopressor", "to_icu", "ecg12", "fluids", "consult_senior", "troponin", "bnp", "ecmo_consult"],
      timing: {
        ctpa: [{ within: 45, points: 5, label: "到院 45 分钟内完成 CTPA" }],
        anticoag_lmwh: [{ within: 30, points: 4, label: "到院 30 分钟内启动抗凝" }],
        systemic_thrombolysis: [{ within: 60, points: 8, label: "到院 60 分钟内启动系统溶栓" }]
      },
      results: {
        ecg12: function () {
          return out("窦性心动过速，SⅠQⅢTⅢ 征，V1–V4 T 波倒置", "提示右心负荷增加，需结合 CTPA 评估高危肺栓塞。", { visual: "ecg-nstemi", visualTitle: "心电图 · 右心负荷增加（示意）" });
        },
        blood_gas: function () {
          return out("pH 7.28，PaO₂ 55 mmHg，PaCO₂ 30 mmHg，乳酸 4.2 mmol/L", "低氧、乳酸升高提示组织低灌注，符合高危肺栓塞。", {
            critical: true,
            rows: [
              { label: "pH", value: "7.28", flag: "↓", ref: "7.35–7.45" },
              { label: "PaO₂", value: "55", unit: "mmHg", flag: "↓", ref: "80–100" },
              { label: "乳酸", value: "4.2", unit: "mmol/L", flag: "↑", ref: "0.5–2.0" }
            ]
          });
        },
        ctpa: function () {
          return out("肺动脉主干骑跨栓，右下肺动脉闭塞，右心室扩大", "高危肺栓塞伴右心功能不全，需紧急再灌注。", { visual: "ctpa-pe", visualTitle: "CTPA · 骑跨型肺栓塞", critical: true });
        },
        troponin: function () {
          return out("高敏肌钙蛋白 T 0.42 ng/mL（升高）", "提示右心室心肌损伤，支持中高危/高危分层。", { rows: [{ label: "hs-cTnT", value: "0.42", unit: "ng/mL", flag: "↑", ref: "<0.014" }] });
        },
        bnp: function () {
          return out("NT-proBNP 2860 pg/mL（升高）", "提示右心室负荷增加，支持高危分层。", { rows: [{ label: "NT-proBNP", value: "2860", unit: "pg/mL", flag: "↑", ref: "<300" }] });
        },
        consult_senior: function () {
          return out("上级医师会诊：高危肺栓塞伴休克，建议立即抗凝并系统溶栓，去甲肾上腺素维持灌注，收入 RICU；密切监测出血。", "会诊已回复。");
        }
      },
      takeaway: "高危肺栓塞伴休克：尽快抗凝并考虑系统溶栓；同时氧疗、谨慎补液和血管活性药，转入 RICU。",
      dischargeRule: null
    }
  });

  // ---------------------------------------------------------------------------
  // case pools and departments
  // ---------------------------------------------------------------------------

  const giPool = [
    { id: "gi_ugib_1", disease: "ugib", name: "周国强", age: 58, sex: "男", triage: 2, complaint: "呕咖啡色液体、黑便 1 天", shift: 0 },
    { id: "gi_ugib_2", disease: "ugib", name: "吴桂英", age: 66, sex: "女", triage: 2, complaint: "黑便 2 天，头晕、心慌 2 小时", shift: 1 },
    { id: "gi_pancreatitis_1", disease: "pancreatitis", name: "郑海涛", age: 45, sex: "男", triage: 2, complaint: "持续上腹痛 1 天，向背部放射", shift: 0 },
    { id: "gi_pancreatitis_2", disease: "pancreatitis", name: "何丽娟", age: 52, sex: "女", triage: 2, complaint: "上腹痛、呕吐 1 天", shift: 1 },
    { id: "gi_cholangitis_1", disease: "cholangitis", name: "陈国华", age: 69, sex: "男", triage: 2, complaint: "右上腹痛、寒战高热、黄疸 1 天", shift: 0 },
    { id: "gi_cholangitis_2", disease: "cholangitis", name: "黄秀梅", age: 72, sex: "女", triage: 2, complaint: "腹痛、高热、皮肤黄染 2 天", shift: 2 },
    { id: "gi_variceal_1", disease: "variceal_bleed", name: "李建国", age: 56, sex: "男", triage: 2, complaint: "呕鲜血 2 次，头晕、心悸 1 小时", shift: 1 },
    { id: "gi_variceal_2", disease: "variceal_bleed", name: "王桂兰", age: 62, sex: "女", triage: 1, complaint: "突发呕血、黑便，意识模糊 30 分钟", shift: 2 },
    { id: "gi_sbp_1", disease: "sbp", name: "张德福", age: 60, sex: "男", triage: 2, complaint: "肝硬化腹水，发热、腹痛 2 天", shift: 0 },
    { id: "gi_sbp_2", disease: "sbp", name: "刘玉珍", age: 65, sex: "女", triage: 2, complaint: "腹胀、发热、尿少 1 天", shift: 2 },
    { id: "gi_hepatic_1", disease: "hepatic_encephalopathy", name: "赵春生", age: 58, sex: "男", triage: 2, complaint: "嗜睡、行为异常 1 天", shift: 1 },
    { id: "gi_hepatic_2", disease: "hepatic_encephalopathy", name: "孙丽华", age: 64, sex: "女", triage: 2, complaint: "意识模糊、言语混乱 6 小时", shift: 2 }
  ];

  const surgeryPool = [
    { id: "surg_append_1", disease: "appendicitis", name: "刘鹏", age: 26, sex: "男", triage: 3, complaint: "转移性右下腹痛 1 天", shift: 0 },
    { id: "surg_append_2", disease: "appendicitis", name: "王小雨", age: 19, sex: "女", triage: 3, complaint: "右下腹痛、恶心 1 天", shift: 1 },
    { id: "surg_chole_1", disease: "cholecystitis", name: "张秀兰", age: 54, sex: "女", triage: 3, complaint: "右上腹痛 8 小时，伴发热", shift: 0 },
    { id: "surg_chole_2", disease: "cholecystitis", name: "陈志强", age: 61, sex: "男", triage: 3, complaint: "右上腹绞痛、呕吐 1 天", shift: 1 },
    { id: "surg_perf_1", disease: "perforated_viscus", name: "李国庆", age: 63, sex: "男", triage: 2, complaint: "突发上腹剧痛 4 小时", shift: 0 },
    { id: "surg_perf_2", disease: "perforated_viscus", name: "赵德海", age: 70, sex: "男", triage: 2, complaint: "全腹剧痛、板状腹 3 小时", shift: 2 },
    { id: "surg_bowel_1", disease: "bowel_obstruction", name: "周玉梅", age: 57, sex: "女", triage: 2, complaint: "腹胀、呕吐、停止排便 2 天", shift: 1 },
    { id: "surg_bowel_2", disease: "bowel_obstruction", name: "孙建军", age: 48, sex: "男", triage: 2, complaint: "腹胀、呕吐 3 天", shift: 2 },
    { id: "surg_hernia_1", disease: "incarcerated_hernia", name: "何志明", age: 66, sex: "男", triage: 2, complaint: "右腹股沟肿块不能回纳 6 小时", shift: 1 },
    { id: "surg_hernia_2", disease: "incarcerated_hernia", name: "吴大伟", age: 58, sex: "男", triage: 2, complaint: "腹股沟肿块嵌顿、腹痛 4 小时", shift: 2 },
    { id: "surg_perianal_1", disease: "perianal_abscess", name: "徐涛", age: 32, sex: "男", triage: 4, complaint: "肛周肿痛 3 天", shift: 0 },
    { id: "surg_perianal_2", disease: "perianal_abscess", name: "冯丽", age: 29, sex: "女", triage: 4, complaint: "肛周红肿、疼痛 2 天", shift: 2 }
  ];

  const infectiousPool = [
    { id: "inf_sepsis_1", disease: "sepsis", name: "王德明", age: 67, sex: "男", triage: 2, complaint: "发热、意识模糊、尿少 1 天", shift: 0 },
    { id: "inf_sepsis_2", disease: "sepsis", name: "李桂芳", age: 72, sex: "女", triage: 2, complaint: "发热、寒战、低血压 1 天", shift: 1 },
    { id: "inf_flu_1", disease: "severe_influenza", name: "陈晓东", age: 34, sex: "男", triage: 2, complaint: "高热、咳嗽、气促 3 天", shift: 0 },
    { id: "inf_flu_2", disease: "severe_influenza", name: "周敏", age: 41, sex: "女", triage: 2, complaint: "发热、肌肉酸痛、气促 2 天", shift: 1 },
    { id: "inf_tb_1", disease: "pulmonary_tb", name: "张建华", age: 39, sex: "男", triage: 3, complaint: "咳嗽、低热、盗汗 3 周", shift: 0 },
    { id: "inf_tb_2", disease: "pulmonary_tb", name: "刘玉兰", age: 52, sex: "女", triage: 3, complaint: "咳嗽、痰中带血 1 个月", shift: 2 },
    { id: "inf_pcp_1", disease: "hiv_pcp", name: "林志远", age: 38, sex: "男", triage: 2, complaint: "干咳、活动后气促 2 周", shift: 0 },
    { id: "inf_pcp_2", disease: "hiv_pcp", name: "黄志明", age: 45, sex: "男", triage: 2, complaint: "消瘦、发热、气促 3 周", shift: 2 },
    { id: "inf_ie_1", disease: "infective_endocarditis", name: "赵美玲", age: 46, sex: "女", triage: 3, complaint: "发热 2 周，新发心脏杂音", shift: 1 },
    { id: "inf_ie_2", disease: "infective_endocarditis", name: "王建国", age: 55, sex: "男", triage: 3, complaint: "反复发热、乏力 3 周", shift: 2 },
    { id: "inf_meningitis_1", disease: "bacterial_meningitis", name: "孙晓峰", age: 22, sex: "男", triage: 2, complaint: "高热、头痛、颈项强直 1 天", shift: 1 },
    { id: "inf_meningitis_2", disease: "bacterial_meningitis", name: "陈雨欣", age: 17, sex: "女", triage: 2, complaint: "发热、头痛、呕吐、意识模糊 1 天", shift: 2 }
  ];

  const pccmPool = [
    { id: "pccm_severe_pneumonia_1", disease: "severe_pneumonia", name: "王志成", age: 68, sex: "男", triage: 1, complaint: "高热、气促、意识模糊 1 天", shift: 0 },
    { id: "pccm_severe_pneumonia_2", disease: "severe_pneumonia", name: "李秀英", age: 73, sex: "女", triage: 1, complaint: "咳嗽、气促、低血压 2 天", shift: 1 },
    { id: "pccm_ards_1", disease: "ards", name: "张伟", age: 55, sex: "男", triage: 1, complaint: "重症肺炎后呼吸困难加重 1 天", shift: 0 },
    { id: "pccm_ards_2", disease: "ards", name: "刘芳", age: 49, sex: "女", triage: 1, complaint: "脓毒症后低氧血症进行性加重 1 天", shift: 1 },
    { id: "pccm_asthma_1", disease: "severe_asthma", name: "吴晓东", age: 31, sex: "男", triage: 2, complaint: "喘息、不能平卧 4 小时", shift: 0 },
    { id: "pccm_asthma_2", disease: "severe_asthma", name: "周婷", age: 27, sex: "女", triage: 2, complaint: "喘息、说话单字 2 小时", shift: 2 },
    { id: "pccm_hemoptysis_1", disease: "massive_hemoptysis", name: "赵国强", age: 62, sex: "男", triage: 2, complaint: "大咯血 3 次，气促 2 小时", shift: 1 },
    { id: "pccm_hemoptysis_2", disease: "massive_hemoptysis", name: "陈桂兰", age: 58, sex: "女", triage: 2, complaint: "反复咯血 1 天，头晕", shift: 2 },
    { id: "pccm_highrisk_pe_1", disease: "high_risk_pe", name: "孙建军", age: 64, sex: "男", triage: 1, complaint: "突发呼吸困难、晕厥、低血压 1 小时", shift: 1 },
    { id: "pccm_highrisk_pe_2", disease: "high_risk_pe", name: "何丽华", age: 60, sex: "女", triage: 1, complaint: "术后突发胸痛、气促、休克 1 小时", shift: 2 },
    { id: "pccm_aecopd_1", disease: "aecopd", name: "李长海", age: 70, sex: "男", triage: 2, complaint: "咳痰、气促加重 3 天，嗜睡 1 天", shift: 0, severity: 58 },
    { id: "pccm_aecopd_2", disease: "aecopd", name: "王秀兰", age: 76, sex: "女", triage: 1, complaint: "气促、意识模糊 1 天", shift: 2, severity: 64 }
  ];

  const giZones = {
    clinic: { id: "clinic", name: "消化门诊", shortName: "门诊", kind: "门诊", capacity: 2, description: "接诊、问诊与初步处置" },
    observation: { id: "observation", name: "消化留观", shortName: "留观", kind: "留观", capacity: 3, description: "短时间观察、补液与复评" },
    ward: { id: "ward", name: "消化病房", shortName: "病房", kind: "住院", capacity: 6, description: "住院继续补液、抑酸和病因治疗" },
    icu: { id: "icu", name: "消化ICU", shortName: "消化ICU", kind: "监护", capacity: 2, description: "消化道大出血、重症胰腺炎和肝衰竭监护" }
  };
  const surgeryZones = {
    clinic: { id: "clinic", name: "外科门诊", shortName: "门诊", kind: "门诊", capacity: 2, description: "接诊、问诊与初步处置" },
    observation: { id: "observation", name: "外科留观", shortName: "留观", kind: "留观", capacity: 3, description: "术前观察、补液与复评" },
    ward: { id: "ward", name: "外科病房", shortName: "病房", kind: "住院", capacity: 6, description: "围手术期治疗和术后观察" },
    icu: { id: "icu", name: "SICU", shortName: "SICU", kind: "监护", capacity: 2, description: "外科重症监护与术后器官支持" }
  };
  const infectiousZones = {
    clinic: { id: "clinic", name: "感染门诊", shortName: "门诊", kind: "门诊", capacity: 2, description: "接诊、问诊与初步处置" },
    observation: { id: "observation", name: "隔离留观", shortName: "留观", kind: "留观", capacity: 3, description: "隔离观察、补液与复评" },
    ward: { id: "ward", name: "感染病房", shortName: "病房", kind: "住院", capacity: 6, description: "住院抗感染、隔离与支持治疗" },
    icu: { id: "icu", name: "感染ICU", shortName: "感染ICU", kind: "监护", capacity: 2, description: "感染性休克、呼吸衰竭和中枢感染监护" }
  };
  const pccmZones = {
    clinic: { id: "clinic", name: "PCCM门诊", shortName: "门诊", kind: "门诊", capacity: 2, description: "接诊、问诊与初步处置" },
    observation: { id: "observation", name: "呼吸重症留观", shortName: "留观", kind: "留观", capacity: 3, description: "重症呼吸患者留观与复评" },
    ward: { id: "ward", name: "PCCM病房", shortName: "病房", kind: "住院", capacity: 6, description: "住院呼吸支持、抗感染与康复" },
    icu: { id: "icu", name: "RICU", shortName: "RICU", kind: "监护", capacity: 4, description: "呼吸重症监护、机械通气与器官支持" }
  };

  Object.assign(DATA.DEPARTMENTS, {
    gastroenterology: {
      id: "gastroenterology",
      order: 4,
      name: "消化内科",
      shortName: "消化内科",
      station: "第四站",
      kicker: "消化内科 · 第四站",
      titleLines: ["消化内科，", "先稳住再找因。"],
      tagline: "从呕血、腹痛到肝性脑病。",
      description: "消化道出血、急性胰腺炎、胆管炎、肝硬化并发症：补液、内镜、感染和脑病一起管。",
      difficulty: "进阶",
      duration: "约 20–30 分钟",
      startTime: DATA.START_TIME,
      endTime: DATA.END_TIME,
      tickMinutes: DATA.TICK_MINUTES,
      shifts: DATA.SHIFTS,
      zones: giZones,
      zoneOrder: ["clinic", "observation", "ward", "icu"],
      actionLabels: {
        to_observation: "转消化留观",
        to_ward: "收入消化病房",
        to_icu: "转消化ICU",
        discharge: "准予出院",
        endoscopy_consult: "急诊胃镜会诊",
        consult_senior: "上级医师会诊"
      },
      arrivalSlots: { 0: [500, 640, 810], 1: [1000, 1160, 1300], 2: [1500, 1620, 1770] },
      casesPerShift: [2, 2, 2],
      casePool: giPool,
      requireUrgent: true,
      gradeThresholds: { S: 430, A: 340, B: 230 }
    },
    general_surgery: {
      id: "general_surgery",
      order: 5,
      name: "普通外科",
      shortName: "普外科",
      station: "第五站",
      kicker: "普通外科 · 第五站",
      titleLines: ["普通外科，", "先看要不要开刀。"],
      tagline: "急腹症、嵌顿疝、穿孔和脓肿。",
      description: "从床旁切开引流到急诊剖腹探查：评估手术指征、时机和围手术期管理。",
      difficulty: "进阶",
      duration: "约 20–30 分钟",
      startTime: DATA.START_TIME,
      endTime: DATA.END_TIME,
      tickMinutes: DATA.TICK_MINUTES,
      shifts: DATA.SHIFTS,
      zones: surgeryZones,
      zoneOrder: ["clinic", "observation", "ward", "icu"],
      actionLabels: {
        to_observation: "转外科留观",
        to_ward: "收入外科病房",
        to_icu: "转 SICU",
        discharge: "准予出院",
        surgical_consult: "普外科急会诊",
        consult_senior: "上级医师会诊"
      },
      arrivalSlots: { 0: [500, 640, 820], 1: [1000, 1160, 1300], 2: [1500, 1620, 1770] },
      casesPerShift: [2, 2, 2],
      casePool: surgeryPool,
      requireUrgent: true,
      gradeThresholds: { S: 440, A: 350, B: 240 }
    },
    infectious: {
      id: "infectious",
      order: 6,
      name: "感染科",
      shortName: "感染科",
      station: "第六站",
      kicker: "感染科 · 第六站",
      titleLines: ["感染科，", "先隔离，再找病原。"],
      tagline: "脓毒症、流感、结核和机会性感染。",
      description: "隔离、血培养、抗感染和器官支持：在传染病与重症感染之间做判断。",
      difficulty: "进阶",
      duration: "约 20–30 分钟",
      startTime: DATA.START_TIME,
      endTime: DATA.END_TIME,
      tickMinutes: DATA.TICK_MINUTES,
      shifts: DATA.SHIFTS,
      zones: infectiousZones,
      zoneOrder: ["clinic", "observation", "ward", "icu"],
      actionLabels: {
        to_observation: "转隔离留观",
        to_ward: "收入感染病房",
        to_icu: "转感染ICU",
        discharge: "准予出院",
        consult_senior: "上级医师会诊"
      },
      arrivalSlots: { 0: [500, 640, 820], 1: [1000, 1160, 1300], 2: [1500, 1620, 1770] },
      casesPerShift: [2, 2, 2],
      casePool: infectiousPool,
      requireUrgent: true,
      gradeThresholds: { S: 460, A: 360, B: 250 }
    },
    pccm: {
      id: "pccm",
      order: 7,
      name: "呼吸与危重症医学科",
      shortName: "PCCM",
      station: "第七站 · 高难",
      kicker: "PCCM · 高难",
      titleLines: ["呼吸与危重症，", "把最重的那口气抢回来。"],
      tagline: "RICU、机械通气、俯卧位、支气管镜、ECMO 会诊。",
      description: "9 位患者、4 张 RICU 床位、更多高难度操作：为准备挑战的人设计。",
      difficulty: "高难",
      duration: "约 30–40 分钟",
      startTime: DATA.START_TIME,
      endTime: DATA.END_TIME,
      tickMinutes: DATA.TICK_MINUTES,
      shifts: DATA.SHIFTS,
      zones: pccmZones,
      zoneOrder: ["clinic", "observation", "ward", "icu"],
      actionLabels: {
        to_observation: "转呼吸重症留观",
        to_ward: "收入 PCCM 病房",
        to_icu: "转 RICU",
        discharge: "准予出院",
        consult_resp: "呼吸科二线会诊",
        consult_senior: "上级医师会诊"
      },
      arrivalSlots: { 0: [500, 620, 810, 930], 1: [1000, 1140, 1280, 1380], 2: [1500, 1620, 1750, 1840] },
      casesPerShift: [3, 3, 3],
      casePool: pccmPool,
      requireUrgent: true,
      gradeThresholds: { S: 820, A: 650, B: 450 }
    }
  });
});
