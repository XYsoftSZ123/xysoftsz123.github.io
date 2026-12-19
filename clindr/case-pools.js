(function (root, factory) {
  const DATA = typeof module === "object" && module.exports ? require("./data.js") : root.ERData;
  if (typeof module === "object" && module.exports) {
    require("./departments.js");
    require("./specialties.js");
  }
  const additions = factory(DATA);
  if (typeof module === "object" && module.exports) module.exports = additions;
})(typeof globalThis !== "undefined" ? globalThis : this, function (DATA) {
  "use strict";

  const additions = {
    emergency: [
      {
        id: "er_stemi_2", disease: "stemi", name: "刘志刚", age: 66, sex: "男", triage: 2,
        complaint: "胸痛 1 小时，伴大汗、恶心", shift: 0, severity: 56,
        history: "1 小时前搬重物时出现胸骨后压榨性疼痛，伴大汗、恶心，含服硝酸甘油未完全缓解。高血压 10 年，吸烟 30 年。",
        exam: "神志清，痛苦貌，大汗。双肺呼吸音清，心音低钝，未闻及杂音。"
      },
      {
        id: "er_dka_2", disease: "dka", name: "林晓梅", age: 32, sex: "女", triage: 2,
        complaint: "恶心、呕吐、呼吸深大 1 天", shift: 0, severity: 60,
        history: "1 型糖尿病 10 年，近 2 天胰岛素泵故障未规律用药，出现恶心、呕吐、呼吸深大。",
        exam: "神志清，精神萎靡，口唇干燥，呼吸深大，可闻及烂苹果味。皮肤弹性差。"
      },
      {
        id: "er_gastro_2", disease: "gastro", name: "赵宇", age: 35, sex: "男", triage: 4,
        complaint: "腹泻、呕吐 1 天，轻度乏力", shift: 0, severity: 18,
        history: "昨日聚餐后出现腹泻 6 次、呕吐 2 次，水样便，无发热、无血便。",
        exam: "神志清，轻度口干，腹软，脐周轻压痛，无反跳痛，肠鸣音活跃。"
      },
      {
        id: "er_anaph_2", disease: "anaphylaxis", name: "孙志强", age: 40, sex: "男", triage: 1,
        complaint: "进食坚果后全身风团、呼吸困难 10 分钟", shift: 1, severity: 72,
        history: "10 分钟前进食坚果后突发全身风团、喉头发紧、呼吸困难。既往有过敏性鼻炎。",
        exam: "神志清，焦虑，全身大片风团，口唇肿胀，双肺可闻及哮鸣音，四肢湿冷。"
      },
      {
        id: "er_ugib_v3", disease: "ugib", name: "钱秀珍", age: 70, sex: "女", triage: 2,
        complaint: "黑便 1 天，头晕、乏力 3 小时", shift: 1, severity: 52,
        history: "1 天前出现黑便 2 次，3 小时前起身时头晕、乏力。长期服用阿司匹林。",
        exam: "神志清，面色苍白，上腹轻压痛，肠鸣音活跃。"
      },
      {
        id: "er_stroke_3", disease: "stroke", name: "周立新", age: 59, sex: "男", triage: 2,
        complaint: "突发左侧肢体无力、口角歪斜 1.5 小时", shift: 1, severity: 62,
        history: "1.5 小时前突发左侧肢体无力、口角歪斜，最后正常时间明确。既往房颤，未规律抗凝。",
        exam: "神志清，言语含糊，左侧鼻唇沟变浅，左上肢肌力 2 级，左下肢肌力 3 级，心律绝对不齐。"
      },
      {
        id: "er_cap_n3", disease: "cap", name: "何长海", age: 75, sex: "男", triage: 3,
        complaint: "发热、咳嗽 4 天，气促 1 天", shift: 2, severity: 46,
        history: "4 天前受凉后发热、咳嗽、咳黄痰，1 天来气促。既往 COPD、高血压。",
        exam: "神志清，呼吸促，右下肺可闻及湿啰音。"
      },
      {
        id: "er_asthma_n2", disease: "asthma", name: "吴雨欣", age: 23, sex: "女", triage: 3,
        complaint: "夜间突发喘息、胸闷 3 小时", shift: 2, severity: 44,
        history: "哮喘病史 5 年，2 天前感冒后夜间喘息加重。",
        exam: "神志清，呼吸促，双肺可闻及弥漫性哮鸣音，呼气相延长。"
      }
    ],
    respiratory: [
      {
        id: "resp_asthma_2", disease: "asthma", name: "周悦", age: 34, sex: "女", triage: 3,
        complaint: "喘息、胸闷 1 天，夜间加重", shift: 0, severity: 46,
        history: "哮喘 8 年，接触冷空气后喘息、胸闷 1 天，夜间加重。",
        exam: "端坐呼吸，双肺哮鸣音，呼气相延长。"
      },
      {
        id: "resp_effusion_2", disease: "pleural_effusion", name: "郑长明", age: 70, sex: "男", triage: 2,
        complaint: "活动后气促 2 周，右侧胸痛 5 天", shift: 0, severity: 50,
        history: "2 周前出现活动后气促，5 天来右侧胸痛，伴低热。既往高血压。",
        exam: "右下肺叩诊浊音，呼吸音减弱，气管略左偏。"
      },
      {
        id: "resp_cap_3", disease: "cap", name: "李秀芳", age: 63, sex: "女", triage: 3,
        complaint: "发热、咳嗽 5 天，咳黄痰", shift: 1, severity: 42,
        history: "5 天前受凉后发热、咳嗽，咳黄痰，自服感冒药无好转。2 型糖尿病。",
        exam: "体温 38.2℃，右下肺湿啰音。"
      },
      {
        id: "resp_pneumo_2", disease: "pneumothorax", name: "高远", age: 35, sex: "男", triage: 2,
        complaint: "突发左侧胸痛、气促 3 小时", shift: 1, severity: 48,
        history: "3 小时前搬重物后突发左侧胸痛、气促。体型瘦高，吸烟 15 年。",
        exam: "左侧胸廓饱满，呼吸运动减弱，叩诊鼓音，呼吸音消失。"
      },
      {
        id: "resp_aecopd_3", disease: "aecopd", name: "孙德海", age: 72, sex: "男", triage: 2,
        complaint: "咳痰、气促加重 4 天，嗜睡 1 天", shift: 2, severity: 58,
        history: "COPD 15 年，近 4 天咳痰增多、变黄，气促加重，1 天来嗜睡。",
        exam: "神志嗜睡，桶状胸，双肺干湿啰音，呼吸促。"
      },
      {
        id: "resp_effusion_3", disease: "pleural_effusion", name: "赵丽华", age: 66, sex: "女", triage: 2,
        complaint: "气促、不能平卧 1 周，发热 3 天", shift: 2, severity: 56,
        history: "1 周来活动后气促，不能平卧，3 天来发热。",
        exam: "右下肺叩诊浊音，呼吸音减弱，气管左偏。"
      },
      {
        id: "resp_asthma_3", disease: "asthma", name: "林凯", age: 28, sex: "男", triage: 2,
        complaint: "喘息、说话断续 4 小时", shift: 2, severity: 56,
        history: "哮喘 10 年，4 小时前接触粉尘后喘息加重，说话断续。",
        exam: "端坐呼吸，大汗，三凹征，双肺弥漫哮鸣音。"
      }
    ],
    cardiology: [
      {
        id: "card_stemi_3", disease: "stemi", name: "周建平", age: 62, sex: "男", triage: 1,
        complaint: "胸痛 30 分钟，伴大汗、晕厥 1 次", shift: 0, severity: 60,
        history: "30 分钟前突发胸骨后压榨性疼痛，伴大汗、晕厥 1 次。高血压、吸烟史。",
        exam: "神志清，痛苦貌，大汗，血压偏低，心音低钝。"
      },
      {
        id: "card_peri_3", disease: "pericarditis", name: "孙浩", age: 24, sex: "男", triage: 4,
        complaint: "胸痛 2 天，深呼吸加重", shift: 0, severity: 26,
        history: "2 天前感冒后出现胸痛，深呼吸和仰卧时加重，坐位前倾缓解。",
        exam: "体温 37.6℃，心音遥远，可闻及心包摩擦音。"
      },
      {
        id: "card_ahf_3", disease: "ahf", name: "张桂芳", age: 68, sex: "女", triage: 2,
        complaint: "夜间憋醒、不能平卧 3 小时", shift: 1, severity: 66,
        history: "夜间突发呼吸困难、不能平卧 3 小时，咳粉红色泡沫痰。冠心病史。",
        exam: "端坐呼吸，双肺湿啰音，心尖区舒张期奔马律。"
      },
      {
        id: "card_nstemi_3", disease: "nstemi", name: "赵明", age: 57, sex: "男", triage: 2,
        complaint: "胸闷、胸痛 1 天，持续 30 分钟", shift: 1, severity: 52,
        history: "1 天来反复胸闷、胸痛，今日持续 30 分钟不缓解。糖尿病、吸烟史。",
        exam: "痛苦貌，双肺呼吸音清，心音低钝，未闻及杂音。"
      },
      {
        id: "card_af_3", disease: "af_rvr", name: "王玉兰", age: 74, sex: "女", triage: 2,
        complaint: "心悸、气促 8 小时，不能平卧", shift: 2, severity: 58,
        history: "8 小时前出现心悸、气促，不能平卧。高血压、心衰病史。",
        exam: "心律绝对不齐，心室率快，双肺底湿啰音。"
      },
      {
        id: "card_htn_3", disease: "htn_emergency", name: "李强", age: 48, sex: "男", triage: 2,
        complaint: "头痛、恶心、血压 220/130 mmHg 4 小时", shift: 2, severity: 56,
        history: "高血压 5 年，近 1 周停药，4 小时前头痛、恶心、视物模糊。",
        exam: "血压显著升高，神志清，双肺呼吸音清，眼底可见出血。"
      },
      {
        id: "card_stemi_4", disease: "stemi", name: "刘淑珍", age: 70, sex: "女", triage: 1,
        complaint: "突发胸痛 2 小时，伴呼吸困难", shift: 2, severity: 64,
        history: "2 小时前突发胸骨后剧痛，伴呼吸困难、大汗。既往糖尿病、高血压。",
        exam: "痛苦貌，大汗，呼吸促，心音低钝，双肺底少量湿啰音。"
      }
    ],
    gastroenterology: [
      {
        id: "gi_pancreatitis_3", disease: "pancreatitis", name: "李娜", age: 38, sex: "女", triage: 2,
        complaint: "进食油腻后上腹痛 10 小时", shift: 0, severity: 46,
        history: "10 小时前聚餐后出现上腹持续疼痛，向背部放射，伴恶心呕吐。既往胆结石。",
        exam: "上腹压痛，轻度肌紧张，肠鸣音减弱。"
      },
      {
        id: "gi_ugib_3", disease: "ugib", name: "张强", age: 49, sex: "男", triage: 2,
        complaint: "黑便 2 天，呕血 1 次", shift: 0, severity: 58,
        history: "2 天来黑便，今晨呕血 1 次，量约 200 ml。长期饮酒、服用止痛药。",
        exam: "面色苍白，上腹轻压痛，肠鸣音活跃。"
      },
      {
        id: "gi_cholangitis_3", disease: "cholangitis", name: "王秀英", age: 76, sex: "女", triage: 2,
        complaint: "右上腹痛、高热、寒战 1 天", shift: 1, severity: 64,
        history: "1 天前出现右上腹痛、寒战高热，随后皮肤黄染。胆结石病史。",
        exam: "皮肤巩膜黄染，右上腹压痛，Murphy 征阳性，血压偏低。"
      },
      {
        id: "gi_sbp_3", disease: "sbp", name: "陈立", age: 55, sex: "男", triage: 2,
        complaint: "肝硬化腹水，腹胀、低热 3 天", shift: 1, severity: 46,
        history: "乙肝肝硬化腹水，3 天来腹胀加重、低热，尿量减少。",
        exam: "腹膨隆，移动性浊音阳性，全腹轻压痛。"
      },
      {
        id: "gi_variceal_3", disease: "variceal_bleed", name: "黄海", age: 64, sex: "男", triage: 1,
        complaint: "突发呕鲜血、黑便，血压偏低 1 小时", shift: 2, severity: 66,
        history: "肝硬化病史 10 年，1 小时前突发呕鲜血 2 次，伴黑便、头晕。",
        exam: "面色苍白，四肢湿冷，腹膨隆，脾大。"
      },
      {
        id: "gi_hepatic_3", disease: "hepatic_encephalopathy", name: "周兰", age: 60, sex: "女", triage: 2,
        complaint: "反应迟钝、嗜睡 1 天", shift: 2, severity: 54,
        history: "肝硬化病史，近 2 天便秘，1 天来反应迟钝、嗜睡。",
        exam: "嗜睡，定向力障碍，扑翼样震颤阳性，腹水征阳性。"
      }
    ],
    general_surgery: [
      {
        id: "surg_append_3", disease: "appendicitis", name: "陈静", age: 34, sex: "女", triage: 3,
        complaint: "转移性右下腹痛 1 天，伴低热", shift: 0, severity: 44,
        history: "1 天前脐周痛，后转移至右下腹，伴低热、恶心。",
        exam: "麦氏点压痛、反跳痛，轻度肌紧张。"
      },
      {
        id: "surg_hernia_3", disease: "incarcerated_hernia", name: "孙福", age: 72, sex: "男", triage: 2,
        complaint: "左侧腹股沟肿块不能回纳 4 小时", shift: 0, severity: 54,
        history: "左侧腹股沟可复性肿块 5 年，4 小时前突出后不能回纳，伴腹痛、呕吐。",
        exam: "左侧腹股沟压痛性包块，不能回纳，腹稍胀。"
      },
      {
        id: "surg_chole_3", disease: "cholecystitis", name: "赵敏", age: 47, sex: "女", triage: 3,
        complaint: "右上腹痛 1 天，进食油腻后加重", shift: 1, severity: 46,
        history: "1 天前进食油腻后右上腹持续疼痛，向右肩放射，伴恶心。",
        exam: "右上腹压痛，Murphy 征阳性。"
      },
      {
        id: "surg_perf_3", disease: "perforated_viscus", name: "周海", age: 58, sex: "男", triage: 2,
        complaint: "突发上腹剧痛 2 小时，板状腹", shift: 1, severity: 70,
        history: "2 小时前突发上腹刀割样剧痛，迅速波及全腹。溃疡病史。",
        exam: "全腹压痛、反跳痛、肌紧张，肝浊音界缩小。"
      },
      {
        id: "surg_bowel_3", disease: "bowel_obstruction", name: "李梅", age: 62, sex: "女", triage: 2,
        complaint: "腹胀、呕吐、停止排气排便 2 天", shift: 2, severity: 54,
        history: "2 天前出现腹胀、呕吐，停止排气排便。既往腹部手术史。",
        exam: "腹胀，肠鸣音亢进，可闻及气过水声。"
      },
      {
        id: "surg_perianal_3", disease: "perianal_abscess", name: "张勇", age: 41, sex: "男", triage: 4,
        complaint: "肛周肿痛 2 天，伴低热", shift: 2, severity: 30,
        history: "2 天前肛周出现红肿、疼痛，坐立不安，伴低热。",
        exam: "肛周红肿，压痛明显，可触及波动感。"
      }
    ],
    infectious: [
      {
        id: "inf_sepsis_3", disease: "sepsis", name: "周丽", age: 58, sex: "女", triage: 2,
        complaint: "高热、寒战、尿少 1 天", shift: 0, severity: 72,
        history: "高热寒战 2 天，1 天来尿少、意识模糊。近期皮肤疖肿。",
        exam: "神志模糊，皮肤花斑，四肢湿冷，血压低。"
      },
      {
        id: "inf_tb_3", disease: "pulmonary_tb", name: "王芳", age: 33, sex: "女", triage: 3,
        complaint: "咳嗽、低热、盗汗 4 周", shift: 0, severity: 38,
        history: "咳嗽、咳痰 4 周，午后低热、盗汗，体重下降。",
        exam: "右上肺呼吸音低，少量湿啰音。"
      },
      {
        id: "inf_pcp_3", disease: "hiv_pcp", name: "赵强", age: 52, sex: "男", triage: 2,
        complaint: "干咳、气促 3 周，发热 5 天", shift: 1, severity: 60,
        history: "干咳、活动后气促 3 周，5 天来发热。体重下降 8 kg。",
        exam: "口唇发绀，呼吸促，双肺呼吸音粗。"
      },
      {
        id: "inf_flu_3", disease: "severe_influenza", name: "孙桂兰", age: 66, sex: "女", triage: 2,
        complaint: "高热、咳嗽、气促 2 天", shift: 1, severity: 56,
        history: "2 天前出现高热、咳嗽、全身酸痛，1 天来气促。家中有人流感。",
        exam: "呼吸促，口唇轻度发绀，双肺湿啰音。"
      },
      {
        id: "inf_ie_3", disease: "infective_endocarditis", name: "李红", age: 58, sex: "女", triage: 2,
        complaint: "发热 3 周，乏力、气促 2 天", shift: 2, severity: 54,
        history: "发热 3 周，伴乏力、食欲差，2 天来气促。有牙科操作史。",
        exam: "体温 38.6℃，心尖区新发杂音，双肺底湿啰音。"
      },
      {
        id: "inf_meningitis_3", disease: "bacterial_meningitis", name: "王海", age: 45, sex: "男", triage: 2,
        complaint: "发热、头痛、呕吐 1 天，嗜睡", shift: 2, severity: 70,
        history: "1 天前高热、剧烈头痛、呕吐，随后嗜睡。",
        exam: "嗜睡，颈项强直，Kernig 征阳性，皮肤可见瘀点。"
      }
    ],
    pccm: [
      {
        id: "pccm_severe_pneumonia_3", disease: "severe_pneumonia", name: "张丽", age: 62, sex: "女", triage: 1,
        complaint: "高热、咳嗽、气促 2 天，血压低", shift: 0, severity: 76,
        history: "2 天前高热、咳嗽、咳黄痰，1 天来气促、血压低。糖尿病史。",
        exam: "呼吸窘迫，口唇发绀，双肺湿啰音，四肢湿冷。"
      },
      {
        id: "pccm_asthma_3", disease: "severe_asthma", name: "周强", age: 45, sex: "男", triage: 2,
        complaint: "喘息、不能平卧 3 小时，说话断续", shift: 0, severity: 70,
        history: "哮喘 20 年，3 小时前喘息加重，说话断续。",
        exam: "端坐呼吸，大汗，三凹征，双肺弥漫哮鸣音。"
      },
      {
        id: "pccm_ards_3", disease: "ards", name: "李兰", age: 60, sex: "女", triage: 1,
        complaint: "重症肺炎后呼吸困难加重 1 天", shift: 1, severity: 78,
        history: "重症肺炎住院，1 天来进行性呼吸困难，高浓度吸氧仍低氧。",
        exam: "气管插管，双肺广泛湿啰音，SpO₂ 低。"
      },
      {
        id: "pccm_hemoptysis_3", disease: "massive_hemoptysis", name: "赵海", age: 55, sex: "男", triage: 2,
        complaint: "咯血 2 次，每次约 300 ml，气促", shift: 1, severity: 72,
        history: "支气管扩张病史，今日咯血 2 次，每次约 300 ml，伴气促。",
        exam: "呼吸促，口唇发绀，右下肺湿啰音。"
      },
      {
        id: "pccm_highrisk_pe_3", disease: "high_risk_pe", name: "王梅", age: 68, sex: "女", triage: 1,
        complaint: "突发呼吸困难、胸痛、低血压 1 小时", shift: 2, severity: 80,
        history: "髋部骨折术后卧床 1 周，1 小时前突发呼吸困难、胸痛、晕厥。",
        exam: "神志模糊，呼吸促，四肢湿冷，颈静脉怒张，P2 亢进。"
      },
      {
        id: "pccm_aecopd_3", disease: "aecopd", name: "刘长顺", age: 66, sex: "男", triage: 2,
        complaint: "咳痰、气促加重 3 天，嗜睡", shift: 2, severity: 62,
        history: "COPD 10 年，3 天来咳痰、气促加重，1 天来嗜睡。",
        exam: "嗜睡，桶状胸，双肺干湿啰音，呼吸促。"
      }
    ]
  };

  Object.keys(additions).forEach(function (deptId) {
    const dept = DATA.DEPARTMENTS[deptId];
    if (!dept) throw new Error("Unknown department for case pool addition: " + deptId);
    additions[deptId].forEach(function (c) {
      if (dept.casePool.some(function (x) { return x.id === c.id; })) throw new Error("Duplicate case id: " + c.id);
      dept.casePool.push(c);
    });
  });

  DATA.CASE_POOL_ADDITIONS = additions;
  return additions;
});
