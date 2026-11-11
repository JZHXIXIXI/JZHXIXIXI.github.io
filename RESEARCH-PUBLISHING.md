# 研究笔记发布使用说明

继续在原来的笔记目录写作，网站中的研究笔记由同步工具生成：

`F:\ky\tool\ResearchNotes\20_Research\Papers\智能体安全`

## 日常操作

1. 在原目录新增或修改 Markdown 笔记，图片继续保存在笔记旁的资源目录。
2. 双击网站目录中的 **预览研究笔记.cmd**，检查页面。预览仅在本机运行，终端显示网址，进入 `/ai/security/`；关闭终端即可停止预览。
3. 双击 **发布研究笔记.cmd**。工具同步正文和图片、构建即将提交的内容，然后提交并推送到 GitHub。
4. 等待仓库 Actions 中的 **Deploy VitePress site to Pages** 成功，再打开公开网页。

发布是手动触发的，不会定时扫描笔记，也不会在每次保存时自动公开。

## 命令行

在网站目录运行：

```powershell
npm run notes:sync       # 仅同步，不提交、不上传
npm run notes:preview    # 同步后启动本地预览
npm run notes:check      # 验证将发布的内容，不提交、不推送
npm run notes:publish    # 同步、验证、提交、推送
npm run notes:test       # 同步与发布工具的测试
```

首次使用需要安装 Node.js 和 Git，并执行 `npm ci`。Git 需要配置用户名、邮箱，并能正常向当前 GitHub 仓库推送；需要登录时，按 Git Credential Manager 的提示完成登录。发布工具只允许在关联远程 `main` 的本地 `main` 分支运行。

## 笔记格式与草稿

标题、日期、标签、会议和论文原文地址使用笔记开头已有的 YAML 信息。可以继续使用现有论文分析工具生成的格式，例如：

```yaml
---
arxiv_id: "2503.09648"
title: "A Survey on Trustworthy LLM Agents: Threats and Countermeasures"
tags: [智能体安全, 综述, 工具安全]
venue: "KDD 2025"
source_url: "https://arxiv.org/abs/2503.09648"
created: "2026-11-10"
updated: "2026-11-11"
---
```

笔记标题尽量稳定，有 arXiv ID 或 `document_id` 时会据此生成稳定网址。正文可以保留中文简介，目录页会使用简介与摘要；不要直接编辑网站中生成的 `ai/security/papers/` 副本，下次同步会按原笔记更新。

指定目录内的文章默认公开。尚未整理完成的笔记，在 YAML 中设置 `draft: true` 或 `publish: false`；需要上线时移除该字段或改为 `draft: false` / `publish: true`。排除一篇已发布笔记后，再发布一次，会从当前网站移除它，但历史 Git 提交仍会保留旧内容。

## 图片和内部链接

优先使用标准 Markdown 相对路径：

```markdown
![方法框架](论文资源/images/framework.png)
[另一篇笔记](另一篇笔记.md)
```

常见的 Obsidian 图片嵌入、笔记双链和 callout 会在发布副本中转换。图片目录的 `index.md` 是素材索引，不会当作论文文章发布；只复制正文实际引用的附件。缺失的图片、无法解析的本地链接、重复文章 ID 会让同步停止并给出位置，请修正原笔记后重试。

论文 PDF 建议链接 arXiv 或出版社的公开地址。发布副本中的本机磁盘路径会转成来源说明，原笔记不变。

## 更换来源目录

修改 `scripts/research.config.json` 的 `sourceDir`，Windows JSON 路径中的反斜杠需要写成 `\\`。也可以临时指定：

```powershell
node scripts/sync-research.mjs --source "F:\其他目录\智能体安全"
node scripts/publish-research.mjs --source "F:\其他目录\智能体安全"
```

只同步你配置的研究目录，不会上传整个笔记库。

## 提交、失败与重试

发布工具精确提交研究笔记生成文件，以及本功能需要的网站配置、组件、脚本和入口。其他已暂存或未暂存改动会留在本地；同目录中自行添加但未由同步工具管理的文件也不会被自动提交。验证构建在临时候选快照中进行，使用已提交的网站内容和本次发布文件，因此不会依赖其他未提交笔记才能通过。

如果远程有新提交，或本地存在无关且尚未推送的提交，工具会停止，请先单独同步或处理。构建失败不会创建发布提交。推送失败时，本地提交会保留，恢复网络或完成登录后重新运行即可；不会强制推送、重置仓库或撤销其他工作。工具显示“已推送”只代表代码到达 GitHub，最终上线以 Actions 部署成功为准。
