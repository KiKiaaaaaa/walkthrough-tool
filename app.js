// ========= 配置：模板字段定义 =========
// 字段顺序与 NEV 体验优化管理平台导入模板第二行表头完全一致
const TEMPLATE_HEADERS = [
  "标题*",          // A
  "父任务 ID",      // B
  "父任务",         // C
  "任务状态*",      // D
  "任务分组",       // E
  "任务列表",       // F
  "执行者",         // G
  "参与者",         // H
  "开始时间",       // I
  "截止时间",       // J
  "车型*",          // K
  "录入时间*",      // L
  "需求来源*",      // M
  "标签*",          // N
  "模块*",          // O
  "关联人员",       // P
  "附件",           // Q
  "需求描述*",      // R
  "补充其他说明",   // S
  "评审人员",       // T
  "评审说明",       // U
  "车联需求导入节点(多选)" // V
];

// 模板顶部的说明文字（A1 单元格内容），与原模板保持一致
const TEMPLATE_NOTICE =
  '官方基础字段及自定义字段支持导入，这些字段包括：单选，多选，数字，日期，文本，成员。\n' +
  '1. 任务标题和任务类型中设置的必填字段必须在表格中填入，否则无法成功导入；\n' +
  '2. 单选类字段需要填入所对应的选项，如优先级所对应的"紧急"，若不填写则为默认优先级；\n' +
  '3. 多选类字段可以通过"|"符号隔开多个选项；\n' +
  '4. 日期类字段填写格式为 YYYY-MM-DD XX:XX，如开始时间处填写"2023-06-18 12:00"，若不填具体时间，开始时间和截止时间默认按照企业日历设置；\n' +
  '5. 成员字段，例如"执行者"必须填写项目成员中的完整名称，若项目中有同名成员，则默认为最早加入的成员。任务参与者字段支持同时导入多个值，请用"|"符号隔开，如"张三 | 李四 | 王五"；\n' +
  '6. 层级字段需要先完成配置再导入，若配置字段必须填写到最后一级则导入时也必须填写到最后一级选项，多个字段值用用"|"符号隔开。层级之间请用"/"符号隔开，如"上海市/浦东新区/张江镇"；\n' +
  '7. 父子任务需要在同一张表格中一起导入，子任务需要紧跟父任务，且在"父任务"字段填写上级父任务标题，父任务名称需要保证唯一；\n' +
  '8. 一次性最多支持导入 5000 个任务；\n' +
  '9. 任务状态字段需根据对应的工作流设置填写，仅支持填写"开始状态"的工作流节点，非开始状态的任务将无法成功导入；\n' +
  '10. "任务列表"字段，不填写的情况下，任务会定位到"未分类"任务列表中；\n' +
  '11. 字段名称和对应值若与系统配置不匹配，任务将无法成功导入；\n' +
  '12. 非必填字段可以整列删除；\n' +
  '13. 不同任务类型导入用不同工作表（sheet）区分，未匹配到项目任务类型的数据不予以导入。';

// ========= 默认下拉选项 =========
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
  tags: ["OTA - 6月", "OTA - 9月", "OTA - 12月", "LK2A SOP", "PK1B SOP"]
};

// 固定默认值
const FIXED_STATUS = "HMI待确认";

// AI 未识别时的默认值
const ENTRY_DEFAULTS = {
  executor: "汪雅琦",
  vehicle: "LK1A",
  source: "HMI-其他设计师",
  module: "系统设置",
  tags: "OTA - 6月"
};

// ========= 状态 =========
const state = {
  entries: [],        // 每条走查记录的对象数组
  deepseekApiKey: ""  // DeepSeek API Key
};

// ========= 工具 =========
function $(id) { return document.getElementById(id); }
function showToast(msg, ms = 2000) {
  const t = $("toast");
  t.textContent = msg;
  t.classList.add("show");
  setTimeout(() => t.classList.remove("show"), ms);
}
function escapeHtml(str) {
  return String(str ?? "").replace(/[&<>"']/g, c => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[c]));
}
function uid() { return Math.random().toString(36).slice(2, 10); }

// 把 datetime-local 的 "2026-05-15T14:30" 转成模板要求的 "2026-05-15 14:30"
function formatDateTime(value) {
  if (!value) return "";
  return value.replace("T", " ").slice(0, 16);
}
function nowDateTimeLocal() {
  const d = new Date();
  const pad = n => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

// ========= API Key 管理 =========
function loadApiKey() {
  try {
    const saved = localStorage.getItem("nev-ds-apikey") || "";
    if (saved) {
      state.deepseekApiKey = saved;
      $("apikey-input").value = saved;
    }
  } catch (e) { /* ignore */ }
}
function getApiKey() {
  const key = $("apikey-input").value.trim();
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
  state.entries = state.entries.filter(e => e.id !== id);
  renderTable();
}
function updateField(id, field, value) {
  const entry = state.entries.find(e => e.id === id);
  if (entry) entry[field] = value;
  $("entry-count").textContent = `共 ${state.entries.length} 条`;
}
function clearAll() {
  if (state.entries.length === 0) return;
  if (!confirm("确定清空所有条目？")) return;
  state.entries = [];
  $("raw-text").value = "";
  renderTable();
}

function renderTable() {
  const wrap = $("table-wrap");
  $("entry-count").textContent = `共 ${state.entries.length} 条`;
  if (state.entries.length === 0) {
    wrap.innerHTML = '<div class="empty">还没有条目，先在上方粘贴走查内容并点击 AI 解析，或手动添加一条</div>';
    return;
  }
  const buildOpts = (list, selected) => {
    let html = `<option value=""${!selected ? " selected" : ""}></option>`;
    list.forEach(m => {
      const sel = m === selected ? " selected" : "";
      html += `<option value="${escapeHtml(m)}"${sel}>${escapeHtml(m)}</option>`;
    });
    return html;
  };
  const rowsHtml = state.entries.map((e, idx) => `
    <tr data-id="${e.id}">
      <td>${idx + 1}</td>
      <td><input type="text" data-field="title" value="${escapeHtml(e.title)}" placeholder="问题标题" /></td>
      <td><input type="text" data-field="executor" value="${escapeHtml(e.executor)}" placeholder="执行者" /></td>
      <td><select data-field="vehicle">${buildOpts(DEFAULT_OPTIONS.vehicle, e.vehicle)}</select></td>
      <td><select data-field="source">${buildOpts(DEFAULT_OPTIONS.source, e.source)}</select></td>
      <td><select data-field="module">${buildOpts(DEFAULT_OPTIONS.module, e.module)}</select></td>
      <td><select data-field="tags">${buildOpts(DEFAULT_OPTIONS.tags, e.tags)}</select></td>
      <td><textarea data-field="description" placeholder="需求描述">${escapeHtml(e.description)}</textarea></td>
      <td><textarea data-field="notes" placeholder="补充说明">${escapeHtml(e.notes)}</textarea></td>
      <td><button class="btn-danger" onclick="deleteRow('${e.id}')">删除</button></td>
    </tr>
  `).join("");

  wrap.innerHTML = `
    <div style="overflow-x:auto;">
    <table>
      <thead>
        <tr>
          <th style="width:36px;">#</th>
          <th style="min-width:140px;">标题<span class="badge-required">*</span></th>
          <th style="min-width:80px;">执行者</th>
          <th style="min-width:90px;">车型<span class="badge-required">*</span></th>
          <th style="min-width:120px;">需求来源<span class="badge-required">*</span></th>
          <th style="min-width:120px;">模块<span class="badge-required">*</span></th>
          <th style="min-width:90px;">标签<span class="badge-required">*</span></th>
          <th style="min-width:180px;">需求描述<span class="badge-required">*</span></th>
          <th style="min-width:140px;">补充说明</th>
          <th style="width:50px;"></th>
        </tr>
      </thead>
      <tbody>${rowsHtml}</tbody>
    </table>
    </div>
  `;

  // 绑定输入事件
  wrap.querySelectorAll("tr[data-id]").forEach(tr => {
    const id = tr.dataset.id;
    tr.querySelectorAll("[data-field]").forEach(el => {
      el.addEventListener("input", ev => {
        updateField(id, ev.target.dataset.field, ev.target.value);
      });
      el.addEventListener("change", ev => {
        updateField(id, ev.target.dataset.field, ev.target.value);
      });
    });
  });
}

// ========= AI 解析 =========
async function parseWithAI() {
  const text = $("raw-text").value.trim();
  if (!text) {
    showToast("请先在上方粘贴走查内容");
    return;
  }
  const apiKey = getApiKey();
  if (!apiKey) {
    showToast("请先输入 DeepSeek API Key");
    $("apikey-input").focus();
    return;
  }

  const btn = $("btn-parse");
  const originalHTML = btn.innerHTML;
  btn.disabled = true;
  btn.innerHTML = '<span class="loading"></span>解析中...';

  try {
    const items = await callDeepSeekParse(text);
    if (!Array.isArray(items) || items.length === 0) {
      showToast("没有解析出可用的条目，请检查文本内容");
      return;
    }
    items.forEach(it => {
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
    showToast(`已解析为 ${items.length} 条`);
  } catch (e) {
    console.error(e);
    alert("解析失败：" + (e.message || e));
  } finally {
    btn.disabled = false;
    btn.innerHTML = originalHTML;
  }
}

async function callDeepSeekParse(rawText) {
  const resp = await fetch("/api/parse", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      text: rawText,
      apiKey: state.deepseekApiKey
    })
  });

  if (!resp.ok) {
    const data = await resp.json().catch(() => ({}));
    throw new Error(data.error || `代理返回 ${resp.status}`);
  }
  const data = await resp.json();
  return data.items || [];
}

// ========= 导出 Excel =========
function exportExcel() {
  if (state.entries.length === 0) {
    showToast("还没有条目可导出");
    return;
  }
  const date = formatDateTime($("def-date").value);
  if (!date) {
    showToast("请填写录入时间");
    return;
  }

  // 校验每条记录的必填项
  const invalid = [];
  state.entries.forEach((e, idx) => {
    const missing = [];
    if (!e.title.trim()) missing.push("标题");
    if (!e.vehicle) missing.push("车型");
    if (!e.source) missing.push("需求来源");
    if (!e.module) missing.push("模块");
    if (!e.tags) missing.push("标签");
    if (!e.description.trim()) missing.push("需求描述");
    if (missing.length) invalid.push(`第 ${idx + 1} 条缺：${missing.join("/")}`);
  });
  if (invalid.length) {
    if (!confirm("以下条目还有必填项没填，确定继续导出？\n\n" + invalid.join("\n"))) return;
  }

  // 构造 AOA：第 1 行表头、第 2 行起数据
  const aoa = [];
  aoa.push(TEMPLATE_HEADERS);
  // 数据行
  state.entries.forEach(e => {
    const row = new Array(TEMPLATE_HEADERS.length).fill("");
    row[0]  = e.title;                    // 标题*
    row[3]  = FIXED_STATUS;               // 任务状态*
    row[6]  = e.executor || "";           // 执行者
    row[10] = e.vehicle;                  // 车型*
    row[11] = date;                       // 录入时间*
    row[12] = e.source;                   // 需求来源*
    row[13] = e.tags;                     // 标签*
    row[14] = e.module;                   // 模块*
    row[17] = e.description;              // 需求描述*
    row[18] = e.notes;                    // 补充其他说明
    aoa.push(row);
  });

  const ws = XLSX.utils.aoa_to_sheet(aoa);
  // 列宽
  ws["!cols"] = TEMPLATE_HEADERS.map((h, i) => {
    if (i === 0) return { wch: 28 }; // 标题
    if (i === 17 || i === 18) return { wch: 40 }; // 描述/说明
    return { wch: 14 };
  });

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "优化项目");

  const dateTag = date.replace(/[: ]/g, "-").slice(0, 16) || "导出";
  XLSX.writeFile(wb, `走查记录_${dateTag}.xlsx`);
  showToast(`已导出 ${state.entries.length} 条`);
}

// ========= 启动 =========
window.addEventListener("DOMContentLoaded", () => {
  loadApiKey();
  initDefaults();
  renderTable();
});
