#!/usr/bin/env python3
"""本地开发服务器：提供静态文件 + DeepSeek API 代理，解决浏览器 CORS 限制"""

import http.server
import json
import urllib.request
import urllib.error
import os
import sys

PORT = int(os.environ.get("PORT", 8765))
STATIC_DIR = os.path.dirname(os.path.abspath(__file__))


class ProxyHandler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=STATIC_DIR, **kwargs)

    def do_POST(self):
        if self.path == "/api/parse":
            self.handle_parse()
        else:
            self.send_error(404)

    def handle_parse(self):
        try:
            length = int(self.headers.get("Content-Length", 0))
            body = json.loads(self.rfile.read(length))
            text = body.get("text", "")
            api_key = body.get("apiKey", "")

            if not text:
                self.send_json(400, {"error": "缺少 text 参数"})
                return
            if not api_key:
                self.send_json(400, {"error": "缺少 apiKey 参数"})
                return

            result = self.call_deepseek(api_key, text)
            self.send_json(200, result)
        except Exception as e:
            self.send_json(500, {"error": str(e)})

    def call_deepseek(self, api_key, text):
        module_list = "、".join([
            "全局规范", "Launcher", "系统设置", "车辆控制", "能源中心",
            "导航", "多媒体", "空调", "语音&大模型", "AI推荐",
            "3D HMI桌面", "输入法", "AVM", "SR", "哨兵模式",
            "应用商店", "天气", "DVR行车助手", "声音空间", "车主指南",
            "手机互联", "亲子空间", "小程序平台&应用", "个人中心",
            "蓝牙电话", "E-Call", "后排屏应用", "用户反馈", "车联商城",
            "自在", "FOTA", "OMS座舱感知助手", "副驾屏", "仪表",
            "HUD", "智慧场景", "展厅模式", "第三方应用"
        ])
        tag_list = "、".join([
            "OTA-NEV", "PK3A", "PK2C", "WK2D", "导入TBD"
        ])
        vehicle_list = "、".join(["LK1A", "LK1A 26E", "PK2C", "PK3A"])
        source_list = "、".join([
            "HMI-我自己", "HMI-其他设计师", "HMI-TL",
            "评价团队（PZ2、PSO、内外部用户）",
            "产品需求 （PRD）", "公司领导",
            "上游企划团队（PPD、MCD）",
            "营销团队（销售、运营）", "其他团队"
        ])

        req_body = {
            "model": "deepseek-chat",
            "max_tokens": 4096,
            "messages": [
                {"role": "system", "content": f"""你是一个体验走查记录整理助手。用户会粘贴一段在车机/智能座舱体验走查时记录的口语化文字，里面可能包含多个独立的问题点。
你的任务是把这段文字拆分成一个个独立的问题条目，从文字中识别出各个字段并结构化输出。

【输出格式】严格输出 JSON，不要任何解释文字、不要 markdown 代码块。结构为：
{{"items":[{{"title":"...","executor":"...","vehicle":"...","source":"...","module":"...","tags":"...","description":"...","notes":"..."}}]}}

【字段要求】
- title: 一句话概述这个问题，控制在 25 个汉字以内
- executor: 执行者姓名，从原文中识别。若未提及，填"汪雅琦"
- vehicle: 车型，从以下列表中识别：{vehicle_list}。若未提及，填"LK1A"
- source: 需求来源，从以下列表中识别：{source_list}。若未提及，填"HMI-其他设计师"
- module: 模块，从以下列表中选最贴近的一项：{module_list}。若未提及，填"系统设置"
- tags: 标签，从以下列表中选一项：{tag_list}。若未提及，填"OTA-NEV"
- description: 完整还原问题描述，保留复现路径和现象，写成客观陈述
- notes: 改进建议、复现条件等补充信息；没有就留空字符串

【拆分原则】
- 编号列表（1. 2. 3.）、明显的换行分段、出现"另外/还有/再就是"等转折词，都视为新条目
- 同一个页面的多个相关问题，如果是独立问题就拆开
- 不要遗漏原文里的任何问题点
- 如果原文开头统一说明了车型、来源等信息，则后续所有条目都继承该信息"""},
                {"role": "user", "content": f"走查原文：\n\n{text}"}
            ],
            "response_format": {"type": "json_object"},
            "stream": False
        }

        req = urllib.request.Request(
            "https://api.deepseek.com/chat/completions",
            data=json.dumps(req_body).encode("utf-8"),
            headers={
                "Content-Type": "application/json",
                "Authorization": f"Bearer {api_key}"
            }
        )

        try:
            with urllib.request.urlopen(req, timeout=60) as resp:
                data = json.loads(resp.read())
        except urllib.error.HTTPError as e:
            err_body = e.read().decode("utf-8", errors="replace")
            raise Exception(f"DeepSeek API {e.code}: {err_body[:300]}")
        except urllib.error.URLError as e:
            raise Exception(f"无法连接 DeepSeek API: {e.reason}")

        choice = data.get("choices", [{}])[0]
        message = choice.get("message", {})
        content = message.get("content", "").strip()
        if not content:
            raise Exception("DeepSeek 返回为空")

        # Extract items from the JSON response
        try:
            parsed = json.loads(content)
        except json.JSONDecodeError:
            import re
            m = re.search(r'\{[\s\S]*\}', content)
            if not m:
                raise Exception(f"DeepSeek 返回非 JSON: {content[:200]}")
            parsed = json.loads(m.group(0))

        return {"items": parsed.get("items", [])}

    def send_json(self, code, data):
        body = json.dumps(data, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Content-Length", len(body))
        self.end_headers()
        self.wfile.write(body)

    def do_OPTIONS(self):
        self.send_response(204)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.end_headers()

    def log_message(self, fmt, *args):
        # 精简日志
        if "POST" in str(args):
            print(f"  -> POST {self.path}")
        else:
            pass  # suppress GET noise


if __name__ == "__main__":
    print(f"服务已启动: http://localhost:{PORT}/")
    print(f"按 Ctrl+C 停止")
    server = http.server.HTTPServer(("0.0.0.0", PORT), ProxyHandler)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\n已停止")
        server.server_close()
