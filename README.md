# 经济危机研究与展示工具

将宏观经济指标、历史危机和事件证据放到同一时间轴上，查看经济风险变化，并探索不同模型的历史表现。一个仓库包含两个版本：可采集和计算的研究版，以及便于分享的纯静态展示版。

**[在线体验展示版](https://wj.photohp.space/)**

![经济指标与历史事件时间轴](demo/docs/images/desktop.png)

## 两个版本

| | [research/ 完整研究版](research/) | [demo/ 只读展示版](demo/) |
| --- | --- | --- |
| 适合 | 本机研究、采集数据、运行模型 | 查看和分享已保存结果 |
| 功能 | 指标、事件、危机目录、数据版本与模型研究 | 地区切换、指标曲线、历史事件与保存报告 |
| 数据 | 从空 SQLite 数据库启动，自行采集 | 附带 2026-12-04 数据快照 |
| 环境 | Node.js ≥ 24.13；部分推理需要 Python 3 | 普通静态托管；本地预览可用 Node.js ≥ 20 |
| 更新 | 支持数据采集及后台更新 | 不采集、不重算、不自动更新 |

## 能看什么

- 美国、中国、欧洲的宏观指标及历史事件，共用时间轴，支持缩放、原值/Z 分数切换和来源查看。
- 银行、房地产、货币、主权和外部风险等研究模块；数据覆盖与适用条件因模块而异。
- 展示版包含 **17 份已保存模型结果、1,428 份数据快照和 1,411 个读取入口**。
- 桌面与手机布局。界面保留缺项、停报和研究状态，不用零值替代缺失数据。

## 快速运行

```bash
git clone https://github.com/hulkh2g/economic-crisis-toolkit.git
cd economic-crisis-toolkit
```

运行展示版（不需要安装 npm 依赖）：

```bash
npm --prefix demo start
```

打开 **http://127.0.0.1:8080/**。使用现代 Chrome、Edge 等浏览器，避免直接双击 HTML 文件。部署时只需上传 `demo/index.html`、`demo/humans.txt`、`demo/files/` 和 `demo/snapshots/`。

运行研究版：

```bash
npm --prefix research start
```

打开 **http://127.0.0.1:8787/**，首次在本机设置访问密码，然后自行采集数据。研究版不附带原站的 SQLite 数据库、密码或登录会话；启动、配置和采集说明见 [research/README.md](research/README.md)。

验证展示数据：

```bash
npm --prefix demo run verify
```

## 仓库结构

```text
research/   服务、数据采集、SQLite 存储、模型和研究界面
demo/       纯静态页面、压缩快照、本地预览与校验脚本
LICENSE     原创代码与文档的 MIT 许可证
```

仓库使用独立公开副本整理，修改这里的源码不会自动更新线上站点。生产数据库、私钥、运行日志、数据库备份及原始 PDF/Excel/整页网页附件均未纳入仓库。

## 研究边界与许可

本项目用于研究和可视化，模型仍有样本、历史版本、概率校准和实时状态识别等限制。历史模拟不等于真实前瞻预测能力，结果不构成投资建议。

原创程序代码和文档采用 [MIT](LICENSE)。Apache ECharts、xlrd 等第三方代码保留各自原许可证；经济数据、统计序列和文献摘录仍受原提供方条款约束，不能将 MIT 代码许可等同于数据再分发授权。

详细说明：[研究版数据来源](research/DATA_SOURCES.md) · [展示版数据来源](demo/DATA_SOURCES.md) · [研究版第三方声明](research/THIRD_PARTY_NOTICES.md) · [展示版第三方声明](demo/THIRD_PARTY_NOTICES.md)。
