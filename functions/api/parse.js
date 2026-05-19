export async function onRequestPost(context) {
  try {
    const body = await context.request.json();
    const text = body.text || "";
    const apiKey = body.apiKey || "";

    if (!text) return jsonResp(400, { error: "缺少 text 参数" });
    if (!apiKey) return jsonResp(400, { error: "缺少 apiKey 参数" });

    const result = await callDeepSeek(apiKey, text);
    return jsonResp(200, result);
  } catch (e) {
    return jsonResp(500, { error: e.message || String(e) });
  }
}

export async function onRequestOptions() {
  return new Response(null, {
    status: 204,
    headers: {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
    },
  });
}

async function callDeepSeek(apiKey, text) {
  const moduleList = [
    "全局规范", "Launcher", "系统设置", "车辆控制", "能源中心",
    "导航", "多媒体", "空调", "语音&大模型", "AI推荐",
    "3D HMI桌面", "输入法", "AVM", "SR", "哨兵模式",
    "应用商店", "天气", "DVR行车助手", "声音空间", "车主指南",
    "手机互联", "亲子空间", "小程序平台&应用", "个人中心",
    "蓝牙电话", "E-Call", "后排屏应用", "用户反馈", "车联商城",
    "自在", "FOTA", "OMS座舱感知助手", "副驾屏", "仪表",
    "HUD", "智慧场景", "展厅模式", "第三方应用"
  ].join("、");

  const tagList = ["OTA - 6月", "OTA - 9月", "OTA - 12月", "LK2A SOP", "PK1B SOP"].join("、");
  const vehicleList = ["LK1A", "LK1A 26E", "PK2C", "PK3A"].join("、");
  const sourceList = [
    "HMI-我自己", "HMI-其他设计师", "HMI-TL",
    "评价团队（PZ2、PSO、内外部用户）",
    "产品需求 （PRD）", "公司领导",
    "上游企划团队（PPD、MCD）",
    "营销团队（销售、运营）", "其他团队"
  ].join("、");

  const systemPrompt = `你是一个体验走查记录整理助手。用户会粘贴一段在车机/智能座舱体验走查时记录的口语化文字，里面可能包含多个独立的问题点。
你的任务是把这段文字拆分成一个个独立的问题条目，从文字中识别出各个字段并结构化输出。

【输出格式】严格输出 JSON，不要任何解释文字、不要 markdown 代码块。结构为：
{"items":[{"title":"...","executor":"...","vehicle":"...","source":"...","module":"...","tags":"...","description":"...","notes":"..."}]}

【字段要求】
- title: 一句话概述这个问题，控制在 25 个汉字以内
- executor: 执行者姓名，从原文中识别。若未提及，填"汪雅琦"
- vehicle: 车型，从以下列表中识别：${vehicleList}。若未提及，填"LK1A"
- source: 需求来源，从以下列表中识别：${sourceList}。若未提及，填"HMI-其他设计师"
- module: 模块，从以下列表中选最贴近的一项：${moduleList}。若未提及，填"系统设置"
- tags: 标签，从以下列表中选一项：${tagList}。若未提及，填"OTA - 6月"
- description: 完整还原问题描述，保留复现路径和现象，写成客观陈述
- notes: 改进建议、复现条件等补充信息；没有就留空字符串

【拆分原则】
- 编号列表（1. 2. 3.）、明显的换行分段、出现"另外/还有/再就是"等转折词，都视为新条目
- 同一个页面的多个相关问题，如果是独立问题就拆开
- 不要遗漏原文里的任何问题点
- 如果原文开头统一说明了车型、来源等信息，则后续所有条目都继承该信息`;

  const resp = await fetch("https://api.deepseek.com/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: "deepseek-chat",
      max_tokens: 4096,
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: `走查原文：\n\n${text}` },
      ],
      response_format: { type: "json_object" },
      stream: false,
    }),
  });

  if (!resp.ok) {
    const errText = await resp.text();
    throw new Error(`DeepSeek API ${resp.status}: ${errText.slice(0, 300)}`);
  }

  const data = await resp.json();
  const content = data.choices?.[0]?.message?.content?.trim();
  if (!content) throw new Error("DeepSeek 返回为空");

  let parsed;
  try {
    parsed = JSON.parse(content);
  } catch {
    const m = content.match(/\{[\s\S]*\}/);
    if (!m) throw new Error(`DeepSeek 返回非 JSON: ${content.slice(0, 200)}`);
    parsed = JSON.parse(m[0]);
  }

  return { items: parsed.items || [] };
}

function jsonResp(status, data) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Access-Control-Allow-Origin": "*",
    },
  });
}
