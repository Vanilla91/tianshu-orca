# 天枢 · TIANSHU

**在 Orca 侧栏里，给 AI 分配岗位，画出它们的工作顺序。** 例如，让考据岗先找齐材料，工程岗再写报告，两位审查者各自核对同一版成果。你可以在写报告前介入，也可以等审查结束再看结果。

[下载 v1.3.0](https://github.com/Vanilla91/tianshu-orca/releases/download/v1.3.0/tianshu-orca-v1.3.0.zip) · [版本与校验值](https://github.com/Vanilla91/tianshu-orca/releases/tag/v1.3.0) · [使用手册](docs/guide.md) · [问题反馈](https://github.com/Vanilla91/tianshu-orca/issues)

<p align="center">
  <img src="docs/roster.png" width="34%" alt="八岗名册，按实际任职模型显示头像和思考深度">
  <img src="docs/organization.png" width="26.5%" alt="机构设置，八个 Bot 和两个可移动的用户介入点">
  <img src="docs/register.png" width="33.3%" alt="空岗首次选择模型和思考深度，保存即注册项目 Bot">
</p>

<p align="center"><sub>示例工作区 · 八岗名册 ｜ 机构设置 ｜ 首次注册</sub></p>

## 安装

需要 **Orca 桌面版 1.4.324 或更新版本**、可用的 Orca CLI 和本机工作区。实测环境为 Windows。插件使用宿主提供的运行时，无需安装 npm 依赖。

### 从 GitHub 安装

在已注册 Orca CLI 的终端执行以下命令。Linux 上请使用 `orca-ide`。

```sh
orca plugin install Vanilla91/tianshu-orca@v1.3.0 --json
```

首次安装可执行代码时，Orca 会返回 `approval_required`。核对来源、版本和权限后，运行它给出的带 `--approve` 的完整命令。打开一个本机工作区，在右侧栏选择 **天枢 · TIANSHU**。

GitHub 版的插件标识是 `vanilla91.tianshu`。也可以用命令打开面板。若 Orca 下载时提示 `git timed out`，可直接使用下方 ZIP 安装方式。

```sh
orca plugin open vanilla91.tianshu --panel tianshu
```

### 从 ZIP 安装或升级本地版

下载压缩包，解压到本地。进入包含 `tianshu-orca` 子目录的文件夹，确认 `tianshu-orca/orca-plugin.json` 存在。Windows 上可直接使用 PowerShell，无需额外配置 PATH。

```powershell
& "$env:LOCALAPPDATA\Programs\orca\resources\bin\orca.exe" plugin inspect .\tianshu-orca --json
& "$env:LOCALAPPDATA\Programs\orca\resources\bin\orca.exe" plugin install .\tianshu-orca --json
```

核对并执行 Orca 返回的安装命令。文件夹版的插件标识为 `local.tianshu`。已用本地版的用户建议沿用本地安装，升级前备份案卷和最新恢复码。**不要先卸载**，卸载会移除插件存储。

### 已装过天枢

先用 `orca plugin list --json` 确认标识。两种来源的插件存储相互独立，建议只安装一种，避免重复侧栏和案卷指针分离。

| 当前插件 | 打开面板 | 后续升级 |
| --- | --- | --- |
| `vanilla91.tianshu` | `orca plugin open vanilla91.tianshu --panel tianshu` | `orca plugin update vanilla91.tianshu` |
| `local.tianshu` | `orca plugin open local.tianshu --panel tianshu` | 解压新版，按上方步骤对新文件夹运行 `plugin install` |

## 第一次运行

1. 选择「案牍 → 昏君 → 朕要一座桥」。本地示例会自动拆分任务、执行、双审、整改并生成交付文件。无需配置 Bot，也不消耗模型额度。
2. 点击「重新核验」检查实物，点击「打开目录」查看交付文件。想逐步体验选批与裁定，可以切换到「明君」重跑示例。
3. 准备使用真实模型时，先在 Orca 完成 Agent 登录与工作目录授权，再打开 **八岗 → 空缺岗位 → 选择模型并注册**。选好接入方式、模型和思考深度，点 **保存并注册 Bot**。首次保存会自动生成并绑定本工作区的项目 Bot，后续换模型沿用同一个身份。
4. 只有一个模型也能开始。在 **机构 → 仅用在任岗** 保留已激活且在任的 Bot，再回「案牍」提交目标。只有一席时它会兼做拟案和执行，交付说明会注明没有独立审查。

例如，可以要求生成一份带来源的 `findings.json` 和一份引用该文件的 `summary.md`。在「输入文件及成果摘要」中填入材料的工作区相对路径，每行一个。立项时可在依赖图上看到哪些步骤并行、哪些要等前一步交付。

## 机构设置

在侧栏点击 **机构**，从上到下查看当前工作区的运行拓扑。同一排的岗位可并行，连线上下的步骤依次运行。可以先在「朕要一座桥」中试跑自己的图。

| 想做什么 | 在图上如何操作 |
| --- | --- |
| 先考据，再工程 | 把「考据」拖到执行组上方的连线。下游任务会收到上游成果和证据 |
| 恢复并行 | 拖动拆出的岗位，放到同阶段目标行上方的「＋ 并行」 |
| 交换两个 Bot 的工作 | 把一张 Bot 卡片拖到另一张上，头像、模型和思考深度跟着 Bot 走 |
| 改变本人介入时间 | 把金色「用户介入」拖到目标连线。比如放在拟案与轻审之间，就可以先看原案再决定是否放行 |
| 停用或重新激活 | 在 Bot 或用户介入卡片上单击右键。也可单击卡片选动作，或聚焦后按 `Delete` |
| 撤回改动 | 点击「撤销」或按 `Ctrl+Z`。点击「恢复默认」可回到原始拓扑 |

**改动自动保存，只影响本工作区的新案。** 旧案继续沿用建案时的图。执行岗至少保留一个。成果摘要可在全部执行结束后的连线间移动，也可和其他普通 Bot 交换职责。

明君按图介入，圣人还会逐项请求允行，昏君跳过常规介入点。立项或交付位置没有激活的介入点时，新案页会列出委托范围和次数上限。超限、争议或原生成果含未测项等情况仍会转人工。[查看重排示例与运行规则](docs/guide.md#调整机构和介入点)

## 岗位设置

**项目 Bot** 由天枢自动注册，派工时通过 Orca 按指定模型与深度新开独立聊天。它只出现在当前工作区的天枢名册里。注册本身不向模型发消息。

**原生 Bot** 由 Orca 管理。已有本机同名 Bot 时直接复用，不重复注册。项目 Bot 建立后又出现同名原生 Bot 时，可在岗位中选择「后续派工改用原生 Bot」。[Orca 1.4.324 的全局 Bot 创建](https://github.com/stablyai/orca/blob/v1.4.324/src/cli/bots/bot-create.ts)需要所有者在 Orca 中操作。

| 机构 | Orca Bot 名，区分大小写 | 工作 |
| --- | --- | --- |
| 中书省 | `TIANSHU-Architect` | 拆解目标，形成任务书和依赖图 |
| 门下省 | `TIANSHU-Counselor` | 提出可按条采纳的轻审意见 |
| 尚书省 | `TIANSHU-Engineer` | 工程实现 |
| 尚书省 | `TIANSHU-Researcher` | 资料考据 |
| 尚书省 | `TIANSHU-Specialist` | 处理攻坚任务 |
| 尚书省 | `TIANSHU-Dispatcher` | 可选的成果摘要，按所选模型整理文件索引 |
| 御史台 | `TIANSHU-Inspector` | 全面验收 |
| 御史台 | `TIANSHU-Auditor` | 重点审计 |

### 改模型和思考深度

进入 **八岗 → 选择岗位 → 设置模型与思考深度**。原生 Bot 首次可点「绑定并设置模型与思考深度」。只调深度时保留当前型号，选一个档位并保存。选「恢复模型默认」可清除单独设置的深度。

- 档位来自 Orca 当次返回的型号目录。切换型号后会重新列出选项。没有提供档位的型号会显示说明。更换接入方式时可以选它的默认型号。
- 原生岗位调用 [`orca bot set`](https://github.com/stablyai/orca/blob/v1.4.324/docs/site/content/docs/cli/reference.mdx#bots)，会影响其他项目和使用这个 Bot 默认值的会话。已记录的派工保留原身份。任务书不能覆写型号或深度。

### 给成果摘要换模型

**八岗 → 成果摘要 → 设置模型与思考深度**。先选接入方式，再选该接入方式提供的型号和思考深度。原来使用本机网关的项目 Bot 也可以直接切换，保留原有身份和自定义头像。无需安装 Qwen。

新案默认关闭摘要。展开 **案牍 → 输入文件及成果摘要**，核对承办模型后勾选「本案启用」。也可在这里直接点「设置摘要模型」。启用后，每轮执行或整改完成时，摘要岗根据任务编号、文件名和工作摘要整理索引。使用联网模型可能消耗额度。

模型或承办身份在派工前改变时，本轮摘要会跳过。等待时可点「跳过本轮摘要」，已启动的会话仍可能运行。旧版仅授权本机处理的案卷不会自动把材料发给新模型。[查看摘要材料与升级规则](docs/guide.md#成果摘要)

### 改头像

点击岗位里的 **更换头像**。默认按模型匹配立绘，同一模型跨岗位使用相同形象。未收录的模型使用字母标识。也可以从八张立绘中选择，或上传最多 5 MiB 的 PNG、JPEG、WebP。图片居中裁切为 96 × 96 像素，只在本机插件存储中保留缩略图。

自定义头像按工作区和岗位保存，换人、换模型或重启后仍然保留。选择「跟随模型」并保存即可重置。在 Orca 原生设置中换模后，点击名册右上角的刷新按钮核对。

## 如何决定由谁推进

默认机构图保留以下三种方式。改过图后，以新案页的链路和委托提示为准。

| 模式 | 适用场景 | 保留的决定 |
| --- | --- | --- |
| 明君 | 日常协作 | 由你批方案、验成果 |
| 昏君 | 目标明确且范围有限 | 本案自动推进，可随时接管，遇到超限或争议转人工 |
| 圣人 | 需要逐项确认的任务 | 每个派工动作单独允行，身份或深度变化后重新确认 |

双审使用同一版封存材料，等两席齐备再共同展示。可按意见编号要求整改或复查。交付目录包含实际文件、清单、说明和裁定记录。**考课**按岗位与型号等条件统计履历，**科举**支持匿名评分和备官榜，**典藏**按工作区收录、搜索并引用已授权资料。

<details>
<summary>查看思考深度和岗位头像示例</summary>
<p align="center">
  <img src="docs/effort.png" width="38%" alt="更改模型和思考深度">
  <img src="docs/avatar.png" width="38%" alt="自定义岗位头像">
</p>
</details>

[查看完整流程、建设接力、验收规则和恢复方法 →](docs/guide.md)

## 数据与权限

- 插件运行方式为 `trusted-worker`，声明 `workspace:read` 与 `storage:own`。后台进程拥有本机账户的文件访问和执行权限。请先核对来源，再允许安装。
- 名册优先使用 Orca CLI。若 CLI 省略启动设置，插件会尝试只读查询当前本机默认配置中身份匹配的天枢 Bot，提取型号、深度和更新时间。该兼容读取依赖 Orca 的本地数据格式。无法读取时会标明最近一次任命回执或目录默认值。岗位默认设置不能证明某次模型调用的实际运行参数。
- 本机工作区下的 `.tianshu/` 保存案卷、输入副本和交付证据，内容为明文。建议将该目录列入项目的 `.gitignore`。备份时保存整个案卷目录和同一时点的恢复码。
- 原生任务向相关 Bot 提供指定材料，可能使用联网模型、已有工具和订阅额度。插件不会把自定义头像发给模型，也不会自动发布项目成果。请只提交适合对应模型处理的材料。

## 开发和验证

从插件仓库根目录运行。测试使用系统 Node.js 和 Orca 自带的 `orca/testing`，在临时工作区构造测试角色、文件和回执。

```sh
orca plugin validate . --json
orca plugin check . --json
orca plugin test . --json
```

入口清单是 `orca-plugin.json`。侧栏入口在 `src/panel.html`，后台入口在 `src/worker.mjs`。内置立绘和长安背景来自天枢项目宣传片。截图使用示例数据。

> 用量提示　沙盘演练不调用模型。真实派工、审查和整改都可能消耗订阅额度或产生 API 费用，实际用量以模型服务商账单为准。

# 拥有天枢，和你的订阅token说再见！
