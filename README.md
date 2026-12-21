# 地理每日挑战 MVP

手机优先的 H5 世界地理每日挑战：纯前端静态站点（Vite + TypeScript + 原生 DOM），无后端、无登录、中文界面。每天按 Asia/Shanghai（UTC+8）日期生成同一套 5 道世界地理题（轮廓猜国、国旗识别、首都问答、地图定位、随机加试题），每题 15 秒倒计时，答对越快分数越高，满分 750 分，并在本机记录连续打卡与历史成绩。

## 快速开始

```bash
npm install          # 安装依赖
npm run dev -- --host 127.0.0.1   # 启动本地开发服务器（默认 http://127.0.0.1:5173）
npm test             # 运行 vitest 单元测试
npm run build        # TypeScript 类型检查 + 生产构建（输出 dist/）
npm run preview      # 本地预览生产构建
```

> 所有资源（world-atlas 地图数据、flag-icons 国旗 SVG、样式与脚本）均在构建时本地打包，运行时不发起任何外部网络请求，也不引用 CDN 字体或图片。

## 功能概览

- **开始页**：连续打卡天数、今日完成状态、规则说明；完成后展示今日成绩，可「查看今日战报」或「重玩今日（不计入打卡）」。
- **答题页**：顶部进度（第 x/5 题）、15 秒倒计时进度条、当前分数；支持键盘 `1`–`4` 选择选项，按钮触控区域 ≥ 44px。
  - `outline`：d3-geo 投影渲染目标国家轮廓（不含国名与经纬网标注），4 选 1 国家名。
  - `flag`：flag-icons 离线 SVG 国旗，4 选 1 国家名。
  - `capital`：「『国家名』的首都是？」，4 选 1 首都名。
  - `locate`：世界地图（含浅色经纬网），点击地图后用 `geoContains` 判定是否命中目标国家，答后高亮目标国家与点击位置。
  - `extra`：按 PRNG 从 outline / flag / capital 中抽取一种。
- **结算页**：总分、答对数、用时、段位、5 题回顾（题目 / 你的答案 / 正确答案 / 知识点）、分享文案与「复制分享文案」按钮（`navigator.clipboard`，失败时降级并给出提示）。
- **计分与段位**：答对得 `100 + round(剩余毫秒 / 15000 * 50)` 分，答错或超时 0 分，满分 750；段位：≥650 地理达人、≥500 地理通、≥350 旅行家、≥200 探索者、其余 地理萌新。
- **本地存储**：key 为 `geo-daily:v1`，结构 `{ lastDate, streak, history: { date, score, correct }[] }`，history 最多 30 条；支持连续打卡、同日不重复计数、断签重置；对 localStorage 不可用或 JSON 损坏做安全降级。

## 目录结构

```
index.html
src/
  main.ts            # 内存状态机与页面渲染、计时、事件交互
  styles.css         # 蓝绿地理主题与响应式样式
  data/countries.ts  # 60 国题库
  lib/
    daily.ts         # 日期键（Asia/Shanghai）、哈希与 mulberry32 PRNG、每日出题
    quiz.ts          # 题型、选项生成、计分、段位、分享文案
    storage.ts       # localStorage 打卡与历史（安全降级）
    geo.ts           # 轮廓投影、世界地图、geoContains 定位判定
tests/               # vitest 单元测试
screenshots/         # 390px 与 1280px 浏览器验收截图
```

## 数据来源与许可

- **世界地图与国界数据**：[world-atlas](https://github.com/topojson/world-atlas) 的 `countries-110m.json`（npm 包 `world-atlas`，ISC 许可），原始数据来自 [Natural Earth](https://www.naturalearthdata.com/)（公有领域）。
- **国旗图标**：[flag-icons](https://github.com/lipis/flag-icons)（npm 包 `flag-icons`，MIT 许可），使用其离线 SVG 国旗与 `fi fi-<alpha2>` 样式。
- **投影与地理判定**：`d3-geo`，TopoJSON 转换使用 `topojson-client`。
- 题库中国家信息与知识点为项目内维护的中文文案；`id` 使用 ISO 3166-1 numeric 三位代码并与 `countries-110m.json` 要素 `id` 对应，`alpha2` 使用 ISO 3166-1 alpha-2 代码。题库已避开存在主权争议的地区。

## 如何新增题目 / 国家

1. 在 `src/data/countries.ts` 的 `COUNTRIES` 中新增一条记录，字段为：
   - `id`：ISO 3166-1 numeric 三位字符串，必须在 `node_modules/world-atlas/countries-110m.json` 的 `objects.countries.geometries` 中存在；
   - `alpha2`：两位大写字母代码，需在 `node_modules/flag-icons/flags/4x3/<alpha2小写>.svg` 中存在；
   - `nameZh`、`capitalZh`、`continentZh`（亚洲 / 欧洲 / 非洲 / 北美洲 / 南美洲 / 大洋洲）、`factZh`（一句中文知识点，20–60 字）。
2. 在 `tests/countries.test.ts` 的 `WORLD_NAME_BY_ID` 中补充该 `id` 对应的 world-atlas `properties.name`，并按需要调整总数断言（当前为 60 条）。
3. 无需修改出题或渲染逻辑：`getDailyQuiz` 会自动从题库中按日期确定性抽题，干扰项优先取同一大洲/相近地区，轮廓与地图会自动从 world-atlas 渲染。
4. 运行 `npm test` 校验数据（字段非空、id/alpha2 唯一、覆盖要求、world-atlas 名称一致、国旗文件存在、知识点字数）与出题不变量。

## 测试与验收

- `npm test`：覆盖题库（60 条、大洲覆盖、id 与 world-atlas 一致、alpha2 唯一、字段与知识点字数）、每日出题确定性/差异/5 国不重复/题位组合/选项互异、计分公式与段位边界、streak（首日/连续/同日重复/断签/跨年/30 条上限）及存储安全降级。
- 浏览器验收：已在 390×844 手机视口与 1280×800 桌面视口完整游玩 5 题（覆盖轮廓、地图定位、首都、国旗 4 种题型），验证倒计时/超时、键盘快捷键、复制分享文案、刷新恢复、重玩不计入打卡，并确认无 console error、无外部网络请求；截图见 `screenshots/`。
