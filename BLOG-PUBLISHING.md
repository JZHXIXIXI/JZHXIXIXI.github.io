# 个人博客发布说明

博客内容放在独立的公开源目录中，默认目录是：

`F:\ky\tool\ResearchNotes\00_Blog`

这个目录与研究库中的系统文件、私人笔记分开。只有放入 `00_Blog` 的 Markdown 才会进入网站；`draft: true` 或 `publish: false` 的文章不会公开。

## 初始化

在网站目录运行一次：

```powershell
npm ci
npm run blog:init
```

初始化只会补齐缺失的 `_blog.json`、根目录 `index.md`，以及 `AI`、`CTF`、`嵌入式`、`项目`、`随笔` 主题文件夹和各自的 `index.md`，不会覆盖已有文件。博客源目录可以在 `scripts/blog.config.json` 中修改。

## 日常发布

把新的 `.md` 文件放进对应主题文件夹即可。例如：

```text
00_Blog/
  AI/
    index.md
    智能体安全.md
    安全评估/
      index.md
      AgentDojo.md
```

每个文件夹的 `index.md` 是这个目录的介绍页，子文件夹会自动成为网页中的下一级目录。同步后，源目录中会自动出现 `发布本目录.cmd`；根目录会有 `发布整站.cmd`。双击某个主题目录里的脚本，只会发布这个主题及其子目录；双击根目录脚本会重新生成整棵博客目录。

新建子文件夹后，如果里面还没有 `发布本目录.cmd`，先双击它的父目录中的 `发布本目录.cmd`。这次同步会发布父目录及其所有子目录，并为新文件夹补上脚本；之后就可以从新文件夹单独发布。

也可以在网站目录使用命令：

```powershell
npm run blog:sync                         # 同步默认博客源目录，不提交
npm run blog:publish                      # 同步整站、构建、提交并推送
npm run blog:publish -- --blog-scope "F:\ky\tool\ResearchNotes\00_Blog\AI"
                                          # 只发布 AI 主题及其子目录
npm run blog:test                         # 运行博客同步和发布隔离测试
```

发布前会在隔离的候选快照中构建网站，只提交博客同步器管理的文件。其他暂存内容、未提交笔记和兄弟主题会保留。构建失败不会创建提交；推送失败时本地提交会保留，修复网络后重新运行即可。

## 文章格式

普通 Markdown 可以直接发布，也可以使用 YAML 信息：

```yaml
---
title: 一篇公开文章
summary: 在目录页显示的摘要
tags: [博客, AI]
updated: 2026-11-13
---
```

文件名会形成文章地址；目录名会形成目录地址。使用 `_folder.json` 可以为目录设置标题、地址片段和排序：

```json
{
  "title": "智能体安全",
  "slug": "agent-security",
  "order": 10
}
```

图片、附件和笔记链接请使用相对路径。只会复制正文实际引用的资源；缺失资源、重复地址和指向草稿的链接会让同步停止。不要在公开文章中保留本机绝对路径或私人信息。

## 草稿和删除

整理中的文章加上 `draft: true`，上线时删除该字段即可。删除已发布文章后再次发布，网站会移除对应页面；历史 Git 提交仍会保留。

研究论文仍使用原来的 `发布研究笔记.cmd` 和 `RESEARCH-PUBLISHING.md`，不会被博客目录同步器扫描或迁移。
