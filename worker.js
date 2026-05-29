// Cloudflare Worker: 体验走查记录整理工具
// 同时提供静态页面 + DeepSeek API 代理

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const path = url.pathname;
    const method = request.method;

    // API 代理
    if (path === "/api/parse" && method === "POST") {
      return handleParse(request);
    }
    if (path === "/api/parse" && method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: {
          "Access-Control-Allow-Origin": "*",
          "Access-Control-Allow-Methods": "POST, OPTIONS",
          "Access-Control-Allow-Headers": "Content-Type",
        },
      });
    }

    // 静态文件
    if (path === "/" || path === "/index.html") {
      return new Response(INDEX_HTML, {
        headers: { "Content-Type": "text/html; charset=utf-8" },
      });
    }
    if (path === "/app.js") {
      return new Response(APP_JS, {
        headers: { "Content-Type": "application/javascript; charset=utf-8" },
      });
    }

    return new Response("Not Found", { status: 404 });
  },
};

// ========== API 处理 ==========
async function handleParse(request) {
  try {
    const body = await request.json();
    const text = body.text || "";
    const apiKey = body.apiKey || "";

    if (!text) return json(400, { error: "缺少 text 参数" });
    if (!apiKey) return json(400, { error: "缺少 apiKey 参数" });

    const result = await callDeepSeek(apiKey, text);
    return json(200, result);
  } catch (e) {
    return json(500, { error: e.message || String(e) });
  }
}

async function callDeepSeek(apiKey, text) {
  const moduleList = "全局规范、Launcher、系统设置、车辆控制、能源中心、导航、多媒体、空调、语音&大模型、AI推荐、3D HMI桌面、输入法、AVM、SR、哨兵模式、应用商店、天气、DVR行车助手、声音空间、车主指南、手机互联、亲子空间、小程序平台&应用、个人中心、蓝牙电话、E-Call、后排屏应用、用户反馈、车联商城、自在、FOTA、OMS座舱感知助手、副驾屏、仪表、HUD、智慧场景、展厅模式、第三方应用";
  const tagList = "OTA-NEV、PK3A、PK2C、WK2D、导入TBD";
  const vehicleList = "LK1A、LK1A 26E、PK2C、PK3A";
  const sourceList = "HMI-我自己、HMI-其他设计师、HMI-TL、评价团队（PZ2、PSO、内外部用户）、产品需求 （PRD）、公司领导、上游企划团队（PPD、MCD）、营销团队（销售、运营）、其他团队";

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
- tags: 标签，从以下列表中选一项：${tagList}。若未提及，填"OTA-NEV"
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
      Authorization: `Bearer ${apiKey}`,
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

function json(status, data) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Access-Control-Allow-Origin": "*",
    },
  });
}

// ========== 静态文件 ==========
const INDEX_HTML = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>体验走查记录整理工具</title>
<script src="https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js"><\/script>
<style>
  * { box-sizing: border-box; }
  :root {
    --bg: #f5f7fb;
    --panel: #ffffff;
    --border: #e5e8ef;
    --text: #1f2430;
    --muted: #6b7280;
    --primary: #2f6df6;
    --primary-hover: #1d57dc;
    --danger: #e5484d;
    --success: #16a34a;
    --chip: #eef2ff;
  }
  body {
    margin: 0;
    font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif;
    background: var(--bg);
    color: var(--text);
    font-size: 14px;
    line-height: 1.55;
  }
  .app { max-width: 1200px; margin: 0 auto; padding: 24px; }
  header {
    display: flex; align-items: center; justify-content: space-between;
    margin-bottom: 20px;
  }
  header h1 { font-size: 20px; margin: 0; font-weight: 600; }
  header .sub { color: var(--muted); font-size: 13px; margin-top: 4px; }
  .panel {
    background: var(--panel);
    border: 1px solid var(--border);
    border-radius: 10px;
    padding: 18px 20px;
    margin-bottom: 16px;
  }
  .panel h2 {
    font-size: 14px; font-weight: 600; margin: 0 0 12px;
    display: flex; align-items: center; gap: 8px;
  }
  .panel h2 .num {
    width: 20px; height: 20px; border-radius: 50%;
    background: var(--primary); color: #fff; font-size: 12px;
    display: inline-flex; align-items: center; justify-content: center;
  }
  label { display: block; font-size: 12px; color: var(--muted); margin-bottom: 4px; }
  input[type="text"], input[type="password"], input[type="datetime-local"], select, textarea {
    width: 100%;
    border: 1px solid var(--border);
    border-radius: 6px;
    padding: 8px 10px;
    font-family: inherit;
    font-size: 13px;
    color: var(--text);
    background: #fff;
    outline: none;
    transition: border-color .15s;
  }
  input:focus, select:focus, textarea:focus { border-color: var(--primary); }
  textarea { resize: vertical; min-height: 120px; }
  .row { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; }
  .row-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
  button {
    border: none; border-radius: 6px; padding: 8px 16px;
    font-size: 13px; font-family: inherit; cursor: pointer;
    transition: background .15s, opacity .15s;
  }
  .btn-primary { background: var(--primary); color: #fff; }
  .btn-primary:hover { background: var(--primary-hover); }
  .btn-primary:disabled { opacity: .55; cursor: not-allowed; }
  .btn-ghost { background: #f3f4f7; color: var(--text); }
  .btn-ghost:hover { background: #e9ebf1; }
  .btn-danger { background: transparent; color: var(--danger); padding: 4px 8px; }
  .btn-danger:hover { background: #fdecec; }
  .toolbar { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
  .toolbar .spacer { flex: 1; }
  table { width: 100%; border-collapse: collapse; margin-top: 4px; }
  th, td { text-align: left; padding: 8px 10px; border-bottom: 1px solid var(--border); vertical-align: top; font-size: 13px; }
  th { background: #fafbfd; font-weight: 600; color: var(--muted); font-size: 12px; }
  td input, td textarea, td select { padding: 6px 8px; font-size: 13px; height: 32px; }
  td textarea { min-height: 56px; height: auto; }
  .empty { color: var(--muted); padding: 32px; text-align: center; }
  .chip { display: inline-block; padding: 2px 8px; background: var(--chip); color: var(--primary); border-radius: 999px; font-size: 12px; }
  .modal-mask { position: fixed; inset: 0; background: rgba(15,20,30,.45); display: none; align-items: center; justify-content: center; z-index: 100; }
  .modal-mask.show { display: flex; }
  .modal { background: #fff; border-radius: 12px; width: 480px; max-width: 90vw; padding: 20px 22px; }
  .modal h3 { margin: 0 0 12px; font-size: 16px; }
  .modal .help { color: var(--muted); font-size: 12px; margin-top: 6px; }
  .modal-actions { display: flex; justify-content: flex-end; gap: 8px; margin-top: 18px; }
  .toast { position: fixed; bottom: 24px; left: 50%; transform: translateX(-50%); background: #1f2430; color: #fff; padding: 10px 18px; border-radius: 8px; font-size: 13px; opacity: 0; transition: opacity .25s; pointer-events: none; }
  .toast.show { opacity: 1; }
  .loading { display: inline-block; width: 14px; height: 14px; border: 2px solid #fff; border-top-color: transparent; border-radius: 50%; animation: spin .8s linear infinite; vertical-align: -3px; margin-right: 6px; }
  @keyframes spin { to { transform: rotate(360deg); } }
  .badge-required { color: var(--danger); margin-left: 2px; }
</style>
</head>
<body>
<div class="app">
  <header>
    <div>
      <h1>体验走查记录整理工具</h1>
      <div class="sub">把走查时随手写的文字，整理成 NEV 体验优化管理平台支持的导入格式</div>
    </div>
  </header>

  <div class="panel">
    <h2><span class="num">1</span>本次走查的默认信息</h2>
    <div style="display:flex; gap:12px; align-items:flex-end;">
      <div style="width:220px;">
        <label>录入时间 <span class="badge-required">*</span></label>
        <input type="datetime-local" id="def-date" />
      </div>
      <div style="color:var(--muted); font-size:12px; padding-bottom:10px;">
        任务状态固定为「HMI待确认」。车型、需求来源、执行者、模块、标签由 AI 从走查内容中识别，未识别到则使用默认值。
      </div>
    </div>
  </div>

  <div class="panel">
    <h2><span class="num">2</span>走查内容</h2>
    <label>把走查时的描述贴在这里，可以是一大段口语化文字、多个问题混在一起也没关系</label>
    <textarea id="raw-text" placeholder="例如：&#10;1. 中控屏导航页面，搜索框点击后键盘弹出有明显延迟，建议优化响应速度；&#10;2. 仪表盘ADAS模块，跟车距离显示图标过小，老年用户难以识别；&#10;3. 空调控制区温度调节滑块，触控热区偏小，行车中操作误触率高……"></textarea>
    <div class="toolbar" style="margin-top:12px;">
      <input type="password" id="apikey-input" placeholder="输入 DeepSeek API Key" style="width:220px;" />
      <button class="btn-primary" id="btn-parse" onclick="parseWithAI()">AI 自动解析</button>
      <button class="btn-ghost" onclick="addEmptyRow()">手动添加一条</button>
      <span class="spacer"></span>
      <span class="chip" id="entry-count">共 0 条</span>
    </div>
  </div>

  <div class="panel">
    <h2><span class="num">3</span>条目列表（可编辑）</h2>
    <div id="table-wrap">
      <div class="empty">还没有条目，先在上方粘贴走查内容并点击 AI 解析，或手动添加一条</div>
    </div>
  </div>

  <div class="panel">
    <div class="toolbar">
      <button class="btn-primary" onclick="exportExcel()">导出</button>
      <button class="btn-ghost" onclick="clearAll()">清空全部</button>
      <span class="spacer"></span>
      <span style="color:var(--muted); font-size:12px;">导出后可直接上传到 NEV 体验优化管理平台</span>
    </div>
  </div>
</div>

<div class="toast" id="toast"></div>

<script src="app.js"><\/script>
</body>
</html>`;

const APP_JS = `// ========= 配置：模板字段定义 =========
const TEMPLATE_HEADERS = [
  "标题*",
  "父任务 ID",
  "父任务",
  "任务状态*",
  "任务分组",
  "任务列表",
  "执行者",
  "参与者",
  "开始时间",
  "截止时间",
  "车型*",
  "录入时间*",
  "需求来源*",
  "标签*",
  "模块*",
  "关联人员",
  "附件",
  "需求描述*",
  "补充其他说明",
  "评审人员",
  "评审说明",
  "车联需求导入节点(多选)"
];

const DEFAULT_OPTIONS = {
  vehicle: ["LK1A", "LK1A 26E", "PK2C", "PK3A"],
  source: [
    "HMI-我自己", "HMI-其他设计师", "HMI-TL",
    "评价团队（PZ2、PSO、内外部用户）",
    "产品需求 （PRD）", "公司领导",
    "上游企划团队（PPD、MCD）",
    "营销团队（销售、运营）", "其他团队"
  ],
  module: [
    "全局规范", "Launcher", "系统设置", "车辆控制", "能源中心",
    "导航", "多媒体", "空调", "语音&大模型", "AI推荐",
    "3D HMI桌面", "输入法", "AVM", "SR", "哨兵模式",
    "应用商店", "天气", "DVR行车助手", "声音空间", "车主指南",
    "手机互联", "亲子空间", "小程序平台&应用", "个人中心",
    "蓝牙电话", "E-Call", "后排屏应用", "用户反馈", "车联商城",
    "自在", "FOTA", "OMS座舱感知助手", "副驾屏", "仪表",
    "HUD", "智慧场景", "展厅模式", "第三方应用"
  ],
  tags: ["OTA-NEV", "PK3A", "PK2C", "WK2D", "导入TBD"]
};

const FIXED_STATUS = "HMI待确认";

const ENTRY_DEFAULTS = {
  executor: "汪雅琦",
  vehicle: "LK1A",
  source: "HMI-其他设计师",
  module: "系统设置",
  tags: "OTA-NEV"
};

// ========= 状态 =========
const state = {
  entries: [],
  deepseekApiKey: ""
};

// ========= 工具 =========
function $(id) { return document.getElementById(id); }
function showToast(msg, ms) {
  ms = ms || 2000;
  var t = $("toast");
  t.textContent = msg;
  t.classList.add("show");
  setTimeout(function() { t.classList.remove("show"); }, ms);
}
function escapeHtml(str) {
  str = String(str || "");
  return str.replace(/[&<>"']/g, function(c) {
    return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
  });
}
function uid() { return Math.random().toString(36).slice(2, 10); }

function formatDateTime(value) {
  if (!value) return "";
  return value.replace("T", " ").slice(0, 16);
}
function nowDateTimeLocal() {
  var d = new Date();
  var pad = function(n) { return String(n).padStart(2, "0"); };
  return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()) + "T" + pad(d.getHours()) + ":" + pad(d.getMinutes());
}

// ========= API Key 管理 =========
function loadApiKey() {
  try {
    var saved = localStorage.getItem("nev-ds-apikey") || "";
    if (saved) {
      state.deepseekApiKey = saved;
      $("apikey-input").value = saved;
    }
  } catch(e) {}
}
function getApiKey() {
  var key = $("apikey-input").value.trim();
  if (key && key !== state.deepseekApiKey) {
    state.deepseekApiKey = key;
    localStorage.setItem("nev-ds-apikey", key);
  }
  return state.deepseekApiKey;
}

// ========= 默认信息 =========
function initDefaults() {
  $("def-date").value = nowDateTimeLocal();
}

// ========= 条目操作 =========
function newEmptyEntry() {
  return {
    id: uid(),
    title: "",
    executor: ENTRY_DEFAULTS.executor,
    vehicle: ENTRY_DEFAULTS.vehicle,
    source: ENTRY_DEFAULTS.source,
    module: ENTRY_DEFAULTS.module,
    tags: ENTRY_DEFAULTS.tags,
    description: "",
    notes: ""
  };
}
function addEmptyRow() {
  state.entries.push(newEmptyEntry());
  renderTable();
}
function deleteRow(id) {
  state.entries = state.entries.filter(function(e) { return e.id !== id; });
  renderTable();
}
function updateField(id, field, value) {
  var entry = state.entries.find(function(e) { return e.id === id; });
  if (entry) entry[field] = value;
  $("entry-count").textContent = "共 " + state.entries.length + " 条";
}
function clearAll() {
  if (state.entries.length === 0) return;
  if (!confirm("确定清空所有条目？")) return;
  state.entries = [];
  $("raw-text").value = "";
  renderTable();
}

function renderTable() {
  var wrap = $("table-wrap");
  $("entry-count").textContent = "共 " + state.entries.length + " 条";
  if (state.entries.length === 0) {
    wrap.innerHTML = '<div class="empty">还没有条目，先在上方粘贴走查内容并点击 AI 解析，或手动添加一条</div>';
    return;
  }
  var buildOpts = function(list, selected) {
    var html = '<option value=""' + (!selected ? " selected" : "") + '></option>';
    list.forEach(function(m) {
      var sel = m === selected ? " selected" : "";
      html += '<option value="' + escapeHtml(m) + '"' + sel + '>' + escapeHtml(m) + '</option>';
    });
    return html;
  };
  var rowsHtml = state.entries.map(function(e, idx) {
    return '\\x3ctr data-id="' + e.id + '"\\x3e'
      + '\\x3ctd\\x3e' + (idx + 1) + '\\x3c/td\\x3e'
      + '\\x3ctd\\x3e\\x3cinput type="text" data-field="title" value="' + escapeHtml(e.title) + '" placeholder="问题标题" /\\x3e\\x3c/td\\x3e'
      + '\\x3ctd\\x3e\\x3cinput type="text" data-field="executor" value="' + escapeHtml(e.executor) + '" placeholder="执行者" /\\x3e\\x3c/td\\x3e'
      + '\\x3ctd\\x3e\\x3cselect data-field="vehicle"\\x3e' + buildOpts(DEFAULT_OPTIONS.vehicle, e.vehicle) + '\\x3c/select\\x3e\\x3c/td\\x3e'
      + '\\x3ctd\\x3e\\x3cselect data-field="source"\\x3e' + buildOpts(DEFAULT_OPTIONS.source, e.source) + '\\x3c/select\\x3e\\x3c/td\\x3e'
      + '\\x3ctd\\x3e\\x3cselect data-field="module"\\x3e' + buildOpts(DEFAULT_OPTIONS.module, e.module) + '\\x3c/select\\x3e\\x3c/td\\x3e'
      + '\\x3ctd\\x3e\\x3cselect data-field="tags"\\x3e' + buildOpts(DEFAULT_OPTIONS.tags, e.tags) + '\\x3c/select\\x3e\\x3c/td\\x3e'
      + '\\x3ctd\\x3e\\x3ctextarea data-field="description" placeholder="需求描述"\\x3e' + escapeHtml(e.description) + '\\x3c/textarea\\x3e\\x3c/td\\x3e'
      + '\\x3ctd\\x3e\\x3ctextarea data-field="notes" placeholder="补充说明"\\x3e' + escapeHtml(e.notes) + '\\x3c/textarea\\x3e\\x3c/td\\x3e'
      + '\\x3ctd\\x3e\\x3cbutton class="btn-danger" onclick="deleteRow(\\x27' + e.id + '\\x27)"\\x3e删除\\x3c/button\\x3e\\x3c/td\\x3e'
      + '\\x3c/tr\\x3e';
  }).join("");

  wrap.innerHTML = '\\x3cdiv style="overflow-x:auto;"\\x3e\\x3ctable\\x3e\\x3cthead\\x3e\\x3ctr\\x3e'
    + '\\x3cth style="width:36px;"\\x3e#\\x3c/th\\x3e'
    + '\\x3cth style="min-width:140px;"\\x3e标题\\x3cspan class="badge-required"\\x3e*\\x3c/span\\x3e\\x3c/th\\x3e'
    + '\\x3cth style="min-width:80px;"\\x3e执行者\\x3c/th\\x3e'
    + '\\x3cth style="min-width:90px;"\\x3e车型\\x3cspan class="badge-required"\\x3e*\\x3c/span\\x3e\\x3c/th\\x3e'
    + '\\x3cth style="min-width:120px;"\\x3e需求来源\\x3cspan class="badge-required"\\x3e*\\x3c/span\\x3e\\x3c/th\\x3e'
    + '\\x3cth style="min-width:120px;"\\x3e模块\\x3cspan class="badge-required"\\x3e*\\x3c/span\\x3e\\x3c/th\\x3e'
    + '\\x3cth style="min-width:90px;"\\x3e标签\\x3cspan class="badge-required"\\x3e*\\x3c/span\\x3e\\x3c/th\\x3e'
    + '\\x3cth style="min-width:180px;"\\x3e需求描述\\x3cspan class="badge-required"\\x3e*\\x3c/span\\x3e\\x3c/th\\x3e'
    + '\\x3cth style="min-width:140px;"\\x3e补充说明\\x3c/th\\x3e'
    + '\\x3cth style="width:50px;"\\x3e\\x3c/th\\x3e'
    + '\\x3c/tr\\x3e\\x3c/thead\\x3e\\x3ctbody\\x3e' + rowsHtml + '\\x3c/tbody\\x3e\\x3c/table\\x3e\\x3c/div\\x3e';

  wrap.querySelectorAll("tr[data-id]").forEach(function(tr) {
    var id = tr.dataset.id;
    tr.querySelectorAll("[data-field]").forEach(function(el) {
      el.addEventListener("input", function(ev) {
        updateField(id, ev.target.dataset.field, ev.target.value);
      });
      el.addEventListener("change", function(ev) {
        updateField(id, ev.target.dataset.field, ev.target.value);
      });
    });
  });
}

// ========= AI 解析 =========
async function parseWithAI() {
  var text = $("raw-text").value.trim();
  if (!text) {
    showToast("请先在上方粘贴走查内容");
    return;
  }
  var apiKey = getApiKey();
  if (!apiKey) {
    showToast("请先输入 DeepSeek API Key");
    $("apikey-input").focus();
    return;
  }

  var btn = $("btn-parse");
  var originalHTML = btn.innerHTML;
  btn.disabled = true;
  btn.innerHTML = '<span class="loading"></span>解析中...';

  try {
    var items = await callDeepSeekParse(text);
    if (!Array.isArray(items) || items.length === 0) {
      showToast("没有解析出可用的条目，请检查文本内容");
      return;
    }
    items.forEach(function(it) {
      state.entries.push({
        id: uid(),
        title: it.title || "",
        executor: it.executor || ENTRY_DEFAULTS.executor,
        vehicle: it.vehicle || ENTRY_DEFAULTS.vehicle,
        source: it.source || ENTRY_DEFAULTS.source,
        module: it.module || ENTRY_DEFAULTS.module,
        tags: it.tags || ENTRY_DEFAULTS.tags,
        description: it.description || "",
        notes: it.notes || ""
      });
    });
    renderTable();
    showToast("已解析为 " + items.length + " 条");
  } catch(e) {
    console.error(e);
    alert("解析失败：" + (e.message || e));
  } finally {
    btn.disabled = false;
    btn.innerHTML = originalHTML;
  }
}

async function callDeepSeekParse(rawText) {
  var resp = await fetch("/api/parse", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      text: rawText,
      apiKey: state.deepseekApiKey
    })
  });

  if (!resp.ok) {
    var data = await resp.json().catch(function() { return {}; });
    throw new Error(data.error || "代理返回 " + resp.status);
  }
  var data = await resp.json();
  return data.items || [];
}

// ========= 导出 Excel =========
function exportExcel() {
  if (state.entries.length === 0) {
    showToast("还没有条目可导出");
    return;
  }
  var date = formatDateTime($("def-date").value);
  if (!date) {
    showToast("请填写录入时间");
    return;
  }

  var invalid = [];
  state.entries.forEach(function(e, idx) {
    var missing = [];
    if (!e.title.trim()) missing.push("标题");
    if (!e.vehicle) missing.push("车型");
    if (!e.source) missing.push("需求来源");
    if (!e.module) missing.push("模块");
    if (!e.tags) missing.push("标签");
    if (!e.description.trim()) missing.push("需求描述");
    if (missing.length) invalid.push("第 " + (idx + 1) + " 条缺：" + missing.join("/"));
  });
  if (invalid.length) {
    if (!confirm("以下条目还有必填项没填，确定继续导出？\\n\\n" + invalid.join("\\n"))) return;
  }

  var aoa = [];
  aoa.push(TEMPLATE_HEADERS);
  state.entries.forEach(function(e) {
    var row = new Array(TEMPLATE_HEADERS.length).fill("");
    row[0]  = e.title;
    row[3]  = FIXED_STATUS;
    row[6]  = e.executor || "";
    row[10] = e.vehicle;
    row[11] = date;
    row[12] = e.source;
    row[13] = e.tags;
    row[14] = e.module;
    row[17] = e.description;
    row[18] = e.notes;
    aoa.push(row);
  });

  var ws = XLSX.utils.aoa_to_sheet(aoa);
  ws["!cols"] = TEMPLATE_HEADERS.map(function(h, i) {
    if (i === 0) return { wch: 28 };
    if (i === 17 || i === 18) return { wch: 40 };
    return { wch: 14 };
  });

  var wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "优化项目");

  var dateTag = date.replace(/[: ]/g, "-").slice(0, 16) || "导出";
  XLSX.writeFile(wb, "走查记录_" + dateTag + ".xlsx");
  showToast("已导出 " + state.entries.length + " 条");
}

// ========= 启动 =========
window.addEventListener("DOMContentLoaded", function() {
  loadApiKey();
  initDefaults();
  renderTable();
});`;
