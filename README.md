# 天枢 · TIANSHU

**在 Orca 侧栏里，把一个目标交给一组分工明确的 AI。** 天枢把拟案、轻审、执行、封存、双审和裁定放在同一份案卷里。你可以逐项查看任务依赖、实际文件和审查意见，也可以把一案委托给规则自动推进。

[下载 v1.1.0](https://github.com/Vanilla91/tianshu-orca/releases/download/v1.1.0/tianshu-orca-v1.1.0.zip) · [版本与校验值](https://github.com/Vanilla91/tianshu-orca/releases/latest) · [使用手册](docs/guide.md) · [问题反馈](https://github.com/Vanilla91/tianshu-orca/issues)

<p align="center">
  <img src="docs/roster.png" width="31%" alt="八岗名册，按实际任职模型显示头像和思考深度">
  <img src="docs/effort.png" width="31%" alt="拟案岗位的模型与思考深度设置">
  <img src="docs/avatar.png" width="31%" alt="岗位头像可跟随模型，也可选内置立绘或本地图片">
</p>

<p align="center"><sub>示例工作区 · 八岗名册 ｜ 模型与思考深度 ｜ 岗位头像</sub></p>

## 安装

需要 **Orca 桌面版 1.4.324 或更新版本**、可用的 Orca CLI 和本机工作区。实测环境为 Windows。插件使用宿主提供的运行时，无需安装 npm 依赖。

### 从 GitHub 安装

在已注册 Orca CLI 的终端执行以下命令。Linux 上请使用 `orca-ide`。

```sh
orca plugin install Vanilla91/tianshu-orca@v1.1.0 --json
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
3. 准备使用真实模型时，在 Orca 的 Bots 页面创建下表中的岗位，完成相应 Agent 登录和工作目录授权。在「八岗」刷新名册，再回到「案牍」写目标和验收条件。

例如，可以要求生成一份带来源的 `findings.json` 和一份引用该文件的 `summary.md`。在「输入文件及本地摘要」中填入材料的工作区相对路径，每行一个。立项时可在依赖图上看到哪些步骤并行、哪些要等前一步交付。

## 岗位设置

| 机构 | Orca Bot 名，区分大小写 | 工作 |
| --- | --- | --- |
| 中书省 | `TIANSHU-Architect` | 拆解目标，形成任务书和依赖图 |
| 门下省 | `TIANSHU-Counselor` | 提出可按条采纳的轻审意见 |
| 尚书省 | `TIANSHU-Engineer` | 工程实现 |
| 尚书省 | `TIANSHU-Researcher` | 资料考据 |
| 尚书省 | `TIANSHU-Specialist` | 处理攻坚任务 |
| 尚书省 | `TIANSHU-Dispatcher` | 可选的本机 Qwen 成果索引 |
| 御史台 | `TIANSHU-Inspector` | 全面验收 |
| 御史台 | `TIANSHU-Auditor` | 重点审计 |

### 改模型和思考深度

进入 **八岗 → 选择岗位 → 设置模型与思考深度**。首次可点「绑定并设置模型与思考深度」。只调深度时保留当前型号，选一个档位并点击「保存到原生 Bot」。选「恢复模型默认」可清除单独设置的深度。

- 档位来自 Orca 当次返回的型号目录。切换型号后会重新列出选项。没有提供档位的型号会显示说明。更换接入方式时可以选它的默认型号。
- 原生岗位调用 [`orca bot set`](https://github.com/stablyai/orca/blob/v1.4.324/docs/site/content/docs/cli/reference.mdx#bots)，会影响其他项目和使用这个 Bot 默认值的会话。已记录的派工保留原身份。任务书不能覆写型号或深度。
- 本地摘要岗固定使用 `127.0.0.1:8091` 的 Qwen 网关。关闭、低、高、极高四档和恢复默认只作用于当前项目的后续摘要。关闭思考与关闭摘要是两个独立选项。网关不可用时跳过。

### 改头像

点击岗位里的 **更换头像**。默认按模型匹配立绘，同一模型跨岗位使用相同形象。未收录的模型使用字母标识。也可以从八张立绘中选择，或上传最多 5 MiB 的 PNG、JPEG、WebP。图片居中裁切为 96 × 96 像素，只在本机插件存储中保留缩略图。

自定义头像按工作区和岗位保存，换人、换模型或重启后仍然保留。选择「跟随模型」并保存即可重置。在 Orca 原生设置中换模后，点击名册右上角的刷新按钮核对。

## 如何决定由谁推进

| 模式 | 适用场景 | 保留的决定 |
| --- | --- | --- |
| 明君 | 日常协作 | 由你批方案、验成果 |
| 昏君 | 目标明确且范围有限 | 本案自动推进，可随时接管，遇到超限或争议转人工 |
| 圣人 | 需要逐项确认的任务 | 每个派工动作单独允行，身份或深度变化后重新确认 |

双审使用同一版封存材料，等两席齐备再共同展示。可按意见编号要求整改或复查。交付目录包含实际文件、清单、说明和裁定记录。**考课**按岗位与型号等条件统计履历，**科举**支持匿名评分和备官榜，**典藏**按工作区收录、搜索并引用已授权资料。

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
