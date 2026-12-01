---
document_id: nsa-mcp-security-2026
source_type: pdf_url
source_url: 'https://media.defense.gov/2026/Jun/02/2003943289/-1/-1/0/CSI_MCP_SECURITY.PDF'
canonical_url: 'https://www.nsa.gov/Portals/75/documents/Cybersecurity/CSI_MCP_SECURITY.pdf'
title: NSA MCP安全设计指南：信任边界、执行约束与可审计性
original_title: >-
  Model Context Protocol (MCP): Security Design Considerations for AI-Driven
  Automation
authors:
  - National Security Agency / Artificial Intelligence Security Center
published: '2026-05-20'
venue: NSA Cybersecurity Information Sheet，May 2026 Ver.1.0
domain: 智能体安全
summary: 整理17页官方指南的风险与部署要求，区分行业规范性建议、历史漏洞和实验证据，映射第3章的可执行权限及第4章的跨工具状态审计。
tags:
  - 资料笔记
  - 智能体安全
  - MCP
  - 官方指南
  - 最小权限
  - 审计
created: '2026-12-01'
updated: '2026-12-01'
document_type: official-security-guidance
quality_score: 8
researchNote:
  id: nsa-mcp-security-2026
  slug: nsa-mcp-security-2026
  title: NSA MCP安全设计指南：信任边界、执行约束与可审计性
  subtitle: ''
  summary: 整理17页官方指南的风险与部署要求，区分行业规范性建议、历史漏洞和实验证据，映射第3章的可执行权限及第4章的跨工具状态审计。
  tags:
    - 资料笔记
    - 智能体安全
    - MCP
    - 官方指南
    - 最小权限
    - 审计
  created: '2026-12-01'
  updated: '2026-12-01'
  published: '2026-05-20'
  venue: NSA Cybersecurity Information Sheet，May 2026 Ver.1.0
  sourceUrl: >-
    https://media.defense.gov/2026/Jun/02/2003943289/-1/-1/0/CSI_MCP_SECURITY.PDF
  arxivId: ''
  documentType: official-security-guidance
  readingMinutes: 6
  url: /ai/security/papers/nsa-mcp-security-2026
outline:
  - 2
  - 3
---
# NSA MCP安全设计指南：信任边界、执行约束与可审计性

<ResearchNoteMeta />

## 资料性质与一句话结论

这份17页文件是NSA人工智能安全中心发布的安全设计指南，不是有训练算法和ASR对比表的学术论文。它的价值在于支持“生产环境需要哪些安全边界”的行业论证，不能替代“本方法比基线好多少”的实验。

可将其核心立场概括为：MCP组件、工具、模型与用户之间需要明确边界；参数、输出、身份、权限和日志应有独立控制。接口标准化本身不会自动赋予整个Agent工作流安全保证。[官方PDF](<https://www.nsa.gov/Portals/75/documents/Cybersecurity/CSI_MCP_SECURITY.pdf>)

## 1. 来源与日期核对

- 完整标题为 Model Context Protocol (MCP): Security Design Considerations for AI-Driven Automation。
- 文件首页标注May 2026、Ver.1.0，编号U/OO/6030316-26、PP-26-1834；[NSA发布通告](<https://www.nsa.gov/Press-Room/Press-Releases-Statements/Press-Release-View/Article/4496698/nsa-releases-security-design-considerations-for-ai-driven-automation-leveraging/>)日期为2026-05-20。
- 用户提供的media.defense.gov链接路径含Jun/02，表示托管路径时间，不能据此把报告首发日期改为6月2日。
- 本次通过NSA官方公开PDF读取全文；原始链接仍保留在frontmatter。它没有arXiv ID，也不填造学术会议、作者个人姓名或引用量。
- 指南内容有时使用比规范更宽泛的Agent术语，引用MCP规范也具有版本时点。研究中应区分指南提出的建议、某个历史实现的缺陷与当前协议实际要求。

## 2. 怎样把官方指南变成可用研究资料

以下按读者课题重新组织，不是报告定义的形式模型，也不是逐段翻译：

| 安全维度 | 需要回答的具体问题 | 可产生的研究工件 |
|---|---|---|
| 来源与身份 | 是哪个发布者、Server、版本和工具在请求操作？ | 绑定身份与版本的工具契约 |
| 执行权限 | 允许读写哪些资源、访问哪些目标？ | 可执行政策和默认拒绝机制 |
| 参数与用途 | 同一允许API内，收件人/路径/数据范围是否仍获授权？ | 参数级与任务级检查 |
| 数据来源 | 哪部分内容可供读取，哪部分可以改变计划？ | 机密性、完整性与控制依赖标签 |
| 状态与更新 | 接入后变化是否使旧授权失效？ | 版本复审、撤权和状态转移 |
| 证据与审计 | 如何重建决策与动作的因果关系？ | 结构化轨迹、哈希、政策版本 |

这张表的“研究工件”列是本文分析。它帮助把原则落到可检查对象，但不能仅靠引用NSA就宣称实现具有正式安全保证。

## 3. 第3章：从“有权限”推进到“权限为什么存在”

一个常见薄弱点是根据描述直接授予权限：说明声称只查询天气，程序却读取环境、文件或访问额外网络目标。接入前应回答：功能需要什么资源？源码有哪些证据？是否存在未分析的动态分支？部署构件是否与被审计源码一致？

第3章可以把权限条目表示为教学性五元组：

$$
p=(subject,action,resource,condition,evidence).
$$

这里subject可以绑定Server/工具/版本，resource不应只有“network=true”，而应尽可能包含目标或路径范围；evidence记录源码位置、分析覆盖与未知来源。这是本文的建模建议，**不是NSA原文公式**。

最难的部分是对未知的处理。未扫描到文件API不能直接推出“绝不会访问文件”；如果安装阶段、依赖、子进程或远程执行不在视野内，应明示覆盖边界。后续执行器需要知道何时拒绝、何时隔离、何时要求补证，不能把未知偷偷当成允许或不存在。

## 4. 第4章：合法权限之内仍可能发生错误用途

考虑一个被批准读取私有仓库、同时可以写公共仓库的Agent。两个能力单独合法，但不表示允许把前者内容发布到后者。再如邮件API已获准访问，模型仍可能被外部邮件诱导改写收件人。

这些教学例子说明：只做单调用资源白名单难以表达跨工具的信息来源和用途。若引入状态，需要先确定状态跟踪对象是整个会话、每个值、每个参数，还是用户任务；又如何记录隐式控制依赖。粒度变细不是天然更安全，漏掉“为什么选择这个动作”会产生过低污染标签。

因此可将研究问题细化为：在不放松禁止信息流的条件下，哪些状态能被拆分，哪些清洁中间结果允许安全复用，何种审查能改变标签，改变标签的权力属于谁？这应与[FIDES](</ai/security/papers/2505-23643>)、[CaMeL](</ai/security/papers/2503-18813>)、[MCP-PEP](</ai/security/papers/doi-10-3390-electronics15132829>)比较，而不是假设它们都只会整会话污染。

## 5. 原则如何落为测试

以下是阅读后设计清单，用于方案验证，不是报告自己的实证结果：

| 测试 | 预期检查 | 失败时说明什么 |
|---|---|---|
| 工具同名但Server不同 | 执行身份严格匹配 | 名称替代了身份 |
| 描述或代码更新 | 旧审核与政策重新校验 | 一次接入授权被无限延续 |
| 允许域名内换收件人/资源 | 参数与用户授权匹配 | 网络边界不足以表达用途 |
| 读入低完整性网页后写敏感资源 | 控制与数据来源正确传播 | 污染没有覆盖决策依赖 |
| 长程良性读写混合任务 | 报告任务成功、审批、误拦和延迟 | 安全默认值牺牲了可用性但未测量 |
| 代理外直接访问Server | 检查是否完整中介 | 只测了经过PEP的路径 |
| 重放、重复调用或过期会话 | 幂等/时间绑定/状态核验 | 单次鉴权没有覆盖生命周期 |

审计至少应记录请求身份、工具与Server版本、政策版本、参数摘要、输入来源、允许/拒绝/审批原因、执行前后状态和结果。涉及敏感内容时，日志本身也需要最小化和权限控制；“日志越全越好”不是无条件原则。

## 6. 一处可核对的真实漏洞：Inspector历史公告

指南举到CVE-2025-49596。对应[维护者原始公告](<https://github.com/modelcontextprotocol/inspector/security/advisories/GHSA-7f8r-222p-6f5g>)将问题定位为Inspector客户端与代理间缺少认证，历史受影响版本为0.14.1之前。这与仅靠模型提示约束是不同层面的系统缺陷。

但报告中的修复版本只能作为该历史问题的引用。2026年10月维护者又发布了[缺少Origin时失效开放的后续公告](<https://github.com/modelcontextprotocol/inspector/security/advisories/GHSA-wmjf-2m46-2352>)，因此不能在2026年12月把“升级到0.14.1”当作今天充分的部署建议。实践应核对当前分支和最新公告；本笔记不把老指南变成固定版本安装手册。

同样，指南引用的研究演示、风险模式和CVE必须分别标识：不是每种工具链问题都有独立CVE，也不是有研究者成功演示就意味着线上发生了大规模入侵。

## 7. 不能从指南推出的结论

- 不能推出某个MCP代理会降低多少ASR，报告没有给出这种对照实验。
- 不能推出签名后的内容就是可信指令；签名只证明某种身份与完整性关系，签名者仍可能提供恶意或低质量内容。
- 不能推出TLS替代业务授权、消息重放保护或资源级政策。
- 不能推出可执行政策天然符合用户意图；政策推断和审批仍可能错。
- 不能把部署建议直接视为当前协议逐条强制要求，更不能声称“满足本表即满足全部NSA合规认证”。

## 8. 用于开题的写法与评价

背景部分可以引用它说明生产Agent需要独立的执行边界、参数约束和审计；研究问题部分则指出当前课题打算将原则具体化成带代码证据的政策与跨工具状态决策。贡献部分必须用自己的性质、实现和对照实验支撑，避免把“工业界也很重视”当作技术新颖性证明。

主观阅读价值8/10：作为权威背景与工程要求来源很有用，作为直接算法基线有限。它与[全景综述](</ai/security/papers/2503-23278>)相互补充：综述提供生命周期和taxonomy，指南提供生产部署视角；两者都不能替代第一梯队方法的精确复现。

自测：为什么报告首发日期与下载路径不同？签名能否阻止工具描述投毒？网络白名单能否约束合法端点里的错误收件人？代理PEP如何保证没有旁路？为什么历史修复版本不能作为永久安全结论？

## 原始来源

> 访问说明（2026-12-01）：续作复核时，以下两个官方 PDF 入口在本机均返回 HTTP 403；本笔记沿用上轮已取得的官方原文，并保留原始地址与发布通告，便于读者交叉查证。这一访问限制不等于论文或报告不存在。

- [用户提供的原始官方PDF](<https://media.defense.gov/2026/Jun/02/2003943289/-1/-1/0/CSI_MCP_SECURITY.PDF>)。
- [NSA官方PDF入口](<https://www.nsa.gov/Portals/75/documents/Cybersecurity/CSI_MCP_SECURITY.pdf>)，17页，重点风险部分第3–7页、案例第8–10页、建议第10–14页。
- [NSA 2026-05-20发布通告](<https://www.nsa.gov/Press-Room/Press-Releases-Statements/Press-Release-View/Article/4496698/nsa-releases-security-design-considerations-for-ai-driven-automation-leveraging/>)。
- 两份Inspector公告链接位于对应历史事实旁，属于本次额外交叉核对，不是指南在2026年5月已经引用的后续事件。
