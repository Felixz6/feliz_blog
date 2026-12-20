---
title: "拆解 Google ScientistTwo：当 AI 开始独立跑消融、写 Rebuttal 甚至推翻自己的理论"
slug: "scientist-two-paper-notes"
description: "Google Cloud AI Research 与滑铁卢大学 71 页长文 ScientistTwo（arXiv:2609.19644）精读笔记：六阶段 Critic-Refine 闭环、形式化公式、107 篇顶会基准实测、与 AutoSOTA 的机制对比，以及 Procrustes-DS 与 DynaSpec-RAG 两个真实案例。"
pubDate: 2026-12-18
updatedDate: 2026-12-18
cover: "/blog-covers/cover-10.webp"
tags: ["AI Agent", "Paper Notes", "Multi-Agent", "Google Research", "LLM"]
category: "tech"
---

前阵子刷到 Google Cloud AI Research 和滑铁卢大学发的一篇 71 页长文 *ScientistTwo: Pioneering the Human Knowledge Frontier with Autonomous AI*（arXiv: `2609.19644`，作者 Jaehyun Nam、Jinsung Yoon、Tomas Pfister 等）。

这两年打着 "AI Scientist" 旗号的项目见过不少，但点进去大多是跑通一个单指标脚本，或者拼出一篇经不起细看的草稿。ScientistTwo 这次玩得挺真：直接挑了 NeurIPS 2025、ICLR 2026 和 ICML 2026 Spotlight 的 107 篇顶会录用论文当考题，不让人类插手，让系统自己找现有 SOTA 的毛病、提新方法、写代码跑全量基准、做消融实验，最后还要把论文写完并跑一轮模拟审稿和 Rebuttal。

跑出来的成绩确实让人多看了两眼：107 个问题完成了 86 个（成功率 80.4%），相对人类 SOTA 基线的平均增益有 25.2%。更有意思的是外部盲审结果，在开发阶段完全没接触过的 Stanford Agentic Reviewer（`paperreview.ai`）下，它生成论文的接收率达到 72.1%，而此前包括 ScientistOne、AI Scientist-v2 在内的同类框架在这项测试里全是 0%。当然账单也很吓人：单篇平均要跑 2.5 天，算上 Token 和虚拟机费用，一篇大概要烧掉 3,765 美元。

虽然 PDF 足足有 71 页，但真正讲方法和实验的正文只有 18 页，后面塞满了参考文献、基准清单、原始研发日志和一篇 AI 自己写完的 16 页论文。下面把这套系统的工程骨架、关键公式、实测数据，以及附录里最值得看的两个真实案例拆开聊聊。

## 整体架构：六阶段 Critic-Refine 闭环

论文把自主科研形式化为公式 (1)：给定科学问题 $G$（包含该领域的人类 SOTA 方法和基准），由 $N_a$ 个专用智能体组成的系统 $\mathcal{A}$ 自动产出论文 $P^+$ 和可复现代码库 $C^+$：

$$
(P^+, C^+) = \mathcal{A}(G), \quad \text{where } \mathcal{A} = \{A_1, A_2, \dots, A_{N_a}\} \tag{1}
$$

每个阶段的控制逻辑都统一在论文第 5 页的一段伪代码里：先生成候选产物，再交给对应的 Critic 评估，通过就返回，有修改空间就按反馈迭代，超出轮数上限或直接被拒就丢弃。

```python
def stage(candidate, critic, refine, max_rounds):
    for _ in range(max_rounds):
        verdict, feedback = critic(candidate)
        if verdict == "accept":
            return candidate
        elif verdict == "refine":
            candidate = refine(candidate, feedback)
        else:
            return None
    return None
```

整条流水线按顺序分为六个阶段。

### 1. 面向局限的种子想法生成

系统先让 `Limitation Extractor` 从 $G$ 中提取现有 SOTA 的瓶颈，再交给 `Limitation Verifier` 判断这份清单是否足以指导新方法，不够就继续补漏（默认最多 16 轮）。

之后生成初始想法 $h_0$，由 `Novelty Checker` 调用 Google Search 检索 2 篇参考论文来打新颖性分。`Idea Generator` 从 $\mathcal{H}_0 = \{h_0\}$ 持续扩展出差异化且新颖性更高的想法，凑齐 $N_{\text{seed}}$ 个种子 $\mathcal{H}_0 = \{h_i\}_{i=0}^{N_{\text{seed}}-1}$，按新颖性得分 $\{s_i\}$ 降序排列（$s_i \ge s_j$ 当 $i < j$），优先验证排在前面的方案。

### 2. 从子集到全量的分层验证

平时自己跑实验也不会一上来就拿全量数据集硬刚，ScientistTwo 同样把验证拆成了子集冒烟测试和全量验证两步，省得在明显不成立的想法上空烧算力：

1. `Baseline Coding Agent` 在基准子集上复现 $G$，得到基线结果 $\mathcal{E}_{\text{base}}$ 和子集代码库 $C_{\text{base}}$。
2. 取新颖性排名前 $N_0$ 的想法，由 `Subset Coding Agent` 修改 $C_{\text{base}}$ 跑出子集代码 $C_{\text{sub}}^h$ 与结果 $\mathcal{E}_{\text{sub}}^h$。
3. `Subset Critic Agent` 对比 $\mathcal{E}_{\text{sub}}^h$ 和 $\mathcal{E}_{\text{base}}$，输出裁定 $d_h \in \{\text{Bad}, \text{Good}, \text{Engineer}\}$ 及反馈 $r_h$：`Bad` 直接淘汰，`Good` 进入全量基准，`Engineer` 交给 `Subset Engineering Agent` 做调参或代码修复，最多跑 $N_{\text{eng}}$ 轮（默认 2 轮），用完轮数还没达到 `Good` 就剪枝。
4. 通过子集筛选的想法由 `Full-Set Coding / Critic / Engineer` 适配到全量基准并终审，得到 $(\mathcal{E}_{\text{full}}^h, C_{\text{full}}^h, d_h)$。

论文将整套实现与验证流程封装成统一接口 $A_{\text{Coder}}$：

$$
h, \mathcal{E}_h, C_h, d_h, r_h = A_{\text{Coder}}(G, h) \tag{2}
$$

### 3. 基于历史轨迹的想法演化与筛选

第 $k=0$ 轮跑完前 $N_0$ 个种子后，得到初始执行轨迹 $\mathcal{R}_0 = \{(h, \mathcal{E}_h, C_h, d_h, r_h) \mid h \in \{h_0, \dots, h_{N_0-1}\}\}$。从第 $k \ge 1$ 轮开始，系统汇总此前所有轨迹 $\mathcal{R}_{<k} = \bigcup_{i=0}^{k-1} \mathcal{R}_i$，由 `Idea Evolver`（$A_{\text{Evolve}}$）同时读取成功结果（$d_h = \text{Good}$）和失败日志（$d_h = \text{Bad}$），提出 $N_k$ 个演化想法 $\mathcal{I}_k$。

只靠演化容易卡在早期几个种子的局部最优里，所以每轮还会从 $\mathcal{H}_0$ 按新颖性降序补充 $N_e$ 个未测试种子 $\mathcal{H}_0^{(k)} \subset \mathcal{H}_0$，组成当轮候选池 $\mathcal{H}_k = \mathcal{I}_k \cup \mathcal{H}_0^{(k)}$，统一交给 $A_{\text{Coder}}$ 评估：

$$
\mathcal{R}_k = \left\{\, (h, \mathcal{E}_h, C_h, d_h, r_h) \;\middle|\; (h, \mathcal{E}_h, C_h, d_h, r_h) = A_{\text{Coder}}(G, h),\; h \in \mathcal{H}_k \,\right\} \tag{3}
$$

默认每轮跑 2 个候选（1 个新种子加 1 个演化想法），上限 $K=4$ 轮。累计攒够 $S=4$ 个成功想法，即满足：

$$
\sum_{i=0}^{k} \sum_{h \in \mathcal{H}_i} \mathbb{I}(d_h = \text{Good}) \ge S
$$

就提前停止；如果跑满 $K$ 轮依然是 0 个成功，整个任务直接终止。最后由 `Selector Agent` 从全量通过的候选中挑出最优方案：

$$
h_{\text{best}}, \mathcal{E}_{\text{best}}, C_{\text{best}} = A_{\text{Selector}}\!\left(G,\; \{(h, \mathcal{E}_h, C_h) \mid d_h = \text{Good}\}\right) \tag{4}
$$

### 4. 消融实验与组件级反向改进

选定 $h_{\text{best}}$ 后，`Ablation Planner` 会规划 $N_p$ 个消融实验 $\{p_1, \dots, p_{N_p}\}$，`Ablation Coder` 逐项改代码跑出消融结果 $\mathcal{E}_{\text{abl}}$。

这一步我觉得是整套流水线里最狠的设计：`Ablation Critic`（$A_{\text{AblCritic}}$）不只看指标涨没涨，还专门查**涨点到底是不是新机制带来的**。如果某个模块其实是负优化，或者提升全靠加了个 EMA、label smoothing 这种万金油技巧，它会直接打回 `Refine` 并给出诊断 $r_{\text{abl}}$，让 `Full-Set Engineer` 改方案得到 $(h_{\text{new}}, \mathcal{E}_{\text{new}}, C_{\text{new}})$。只有当 `Result Comparison Agent` 确认新结果严格优于旧结果时，系统才会替换状态：

$$
(h_{\text{best}}, \mathcal{E}_{\text{best}}, C_{\text{best}}) \leftarrow (h_{\text{new}}, \mathcal{E}_{\text{new}}, C_{\text{new}})
$$

并重跑一轮消融（默认最多迭代 1 轮）。

### 5. 论文撰写与模拟同行评审

`Initial Drafter`（基于 PaperOrchestra，采用 ICLR 2025 模板）把 $(h_{\text{best}}, \mathcal{E}_{\text{best}}, \mathcal{E}_{\text{abl}})$ 整理成初稿 $P_{\text{new}}$，交给 `Peer-Reviewer`（即 ScholarPeer）打分 $s_{\text{review}} \in [1, 10]$ 并返回审稿意见 $R_{\text{new}}$。

分数低于 8 分时触发自动 Rebuttal：`Rebuttal Planner` 针对审稿质疑安排 $N_t$ 项补充实验，`Rebuttal Coder` 写代码跑出补充结果 $\mathcal{E}_{\text{reb}}$，`Paper Enhancer` 将新证据和修改融入正文再送回重评。默认最多跑 2 轮，达到 8 分即停止。

### 6. 元评审驱动的深度重构

最后由 `Meta-Review Agent`（$A_{\text{Meta}}$）结合修订稿 $P_{\text{new}}$ 和评审意见 $R_{\text{new}}$ 做出终裁 $d_{\text{meta}} \in \{\text{Accept}, \text{Refine}\}$。`Accept` 直接输出最终论文与代码 $(P^+, C^+)$；`Refine` 则把元评审意见交回 `Full-Set Engineer` 深度修改方法。若新方案严格击败旧方案，系统更新状态并将消融、写稿、模拟评审整条链路重走一遍（默认最多 1 轮）；否则丢弃修改，保留原最优结果。

模型分工见附录 A.2：写代码、跑消融、做 Rebuttal 和草稿增强四个重度工程环节使用 Claude Code（Opus 4.8），其余规划、评审和检索环节均使用 Gemini 3.6 Flash。

## 实测表现：107 篇顶会考题的结果

评测集包含 107 篇顶会录用论文：NeurIPS 2025 38 篇、ICLR 2026 5 篇、ICML 2026 Spotlight 64 篇。审稿评测同时报告了分布内评测器 `ScholarPeer` 和完全 held-out 的 `Stanford Agentic Reviewer`（均为 1 到 10 分制）。

### 横向对比现有科研 Agent

| 框架 | 公开论文数 | ScholarPeer 均分 / 接收率 | Stanford (Held-out) 均分 / 接收率 |
| :--- | :---: | :---: | :---: |
| AI-Researcher | 7 | 1.0 ± 0.0 / 0.0% | 2.4 ± 0.6 / 0.0% |
| CycleResearcher | 6 | 1.0 ± 0.0 / 0.0% | 2.8 ± 1.0 / 0.0% |
| AI Scientist-v2 | 3 | 2.0 ± 1.0 / 0.0% | 2.5 ± 0.2 / 0.0% |
| AutoResearchClaw | 4 | 2.5 ± 1.0 / 0.0% | 3.7 ± 0.5 / 0.0% |
| Zochi | 2 | 3.0 ± 0.0 / 0.0% | 2.9 ± 0.6 / 0.0% |
| DeepScientist | 3 | 3.0 ± 0.0 / 0.0% | 4.1 ± 0.6 / 0.0% |
| ScientistOne | 21 | 3.8 ± 1.2 / 14.3% | 4.1 ± 0.7 / 0.0% |
| **ScientistTwo** | **86** | **7.5 ± 1.3 / 91.9%** | **5.7 ± 0.6 / 72.1%** |

论文第 11 页还对比了产出篇幅和实验覆盖度：此前最强的 ScientistOne 生成的论文通常只有 4 张图 2 张表（单指标、单个基准、少量基线），而 ScientistTwo 生成的论文包含 9 张图 12 张表（含附录），覆盖多数据集、时间与内存可扩展性曲线以及真实世界任务。

### 对比人类顶会录用论文

下表按对应会议分组对比，各会议组中表现更高的均分与接收率已加粗：

| 对比组别（`†` 为 AI 生成） | 论文数 | ScholarPeer 均分 / 接收率 | Stanford 均分 / 接收率 |
| :--- | :---: | :---: | :---: |
| Agent4Science 2025 Accepted† | 4 | 3.0 ± 0.0 / 0.0% | 3.8 ± 0.4 / 0.0% |
| ICLR 2026 Accepted（人类） | 5 | 6.8 ± 1.6 / 60.0% | 5.2 ± 0.7 / 60.0% |
| NeurIPS 2025 Accepted（人类） | 38 | 6.2 ± 1.9 / 65.8% | 5.5 ± 0.7 / 76.3% |
| ICML 2026 Spotlight（人类） | 64 | 6.9 ± 1.5 / 79.7% | **6.1 ± 0.5 / 96.9%** |
| ScientistTwo (ICLR 2026†) | 4/5 | **7.0 ± 1.2 / 100.0%** | **5.4 ± 0.2 / 75.0%** |
| ScientistTwo (NeurIPS 2025†) | 33/38 | **7.3 ± 1.7 / 87.9%** | **5.6 ± 0.7 / 75.8%** |
| ScientistTwo (ICML 2026 Spotlight†) | 49/64 | **7.6 ± 1.0 / 93.9%** | 5.7 ± 0.6 / 69.4% |
| **ScientistTwo (Overall†)** | **86/107** | 7.5 ± 1.3 / 91.9% | 5.7 ± 0.6 / 72.1% |

在 ICLR 2026 和 NeurIPS 2025 上，ScientistTwo 的两套审稿均分都高于人类录用论文均值。但在 ICML 2026 Spotlight 这一档，外部审稿器给出的 5.7 分（人类 6.1）和 69.4% 接收率（人类 96.9%）说明它还达不到 Spotlight 级别的水准。

作者另外请了 9 位资深人类审稿人盲评 33 篇 NeurIPS 衍生论文（1 到 5 分制，成对对比以 3.0 为持平）：

| 评估维度 | 独立打分 | 相对人类录用论文（>3.0 偏向 ScientistTwo） |
| :--- | :---: | :---: |
| 引言（动机与相关工作） | 4.2 | 3.1 |
| 方法（严谨性与算法深度） | 4.1 | 2.9 |
| 实验（基线与基准覆盖） | 4.0 | 3.5 |
| 实验（消融设计） | 4.3 | 3.3 |
| 实验（洞察与局限分析） | 4.0 | 3.3 |
| 综合（科研成熟度与顶会就绪度） | 3.7 | 3.0 |

人类在方法严谨性和算法深度上依然略占上风（2.9），但在实验覆盖（3.5）和消融完整度（3.3）这种极度耗费耐心的工程苦活上，多智能体已经反超了，综合下来和人类录用论文打平（3.0）。这点其实和日常用 Coding Agent 的体感挺像：最原始的灵感还得靠人，但只要方向对了，铺开跑大面积对照和消融，AI 比人有耐心多了。

### 几个挺有意思的消融和附带实验

先看 Rebuttal 的效果。在 49 个 ICML Spotlight 任务上，不开 Rebuttal 时初稿在 Stanford 审稿器下的接收率是 49.0%，跑完 1 轮基于 ScholarPeer 意见的 Rebuttal 后直接涨到了 73.5%，说明模拟审稿确实能泛化到外部审稿器。有意思的是跑到第 2 轮时，分布内的 ScholarPeer 继续涨到 93.9%，外部的 Stanford 反而回落到 69.4%，盯着同一个审稿器硬刷也会刷出轻微过拟合。

防作弊这块做得也够严。论文沿用 CoE Integrity Audit 查四件事：分数能不能重跑复现、代码有没有违规或 reward hacking、参考文献有没有编造、论文写的方法和代码对不对得上。加上三个专用修正智能体后，49 篇全部通过分数复现与方法代码对齐检查，0 篇违规，1,814 条参考文献里 0 条幻觉引用。

表 8 里还有个挺好玩的细节：作者把写代码的后端从 Claude Code（Opus 4.8）换成了 Antigravity（Gemini 3.8 Flash），在 ICLR 2026 的 5 题上也跑出了 60% 成功率和 16.7% 平均增益，两套审稿器接收率都是 66.7%，同样全部通过诚信审计。另外在增量 BPE 分词任务上，他们还试了把系统自己做出的新 SOTA 喂回下一轮当基线，结果连续三代都在叠加涨点：第一代 `VD-STrans` 比人类基线高 10.9%，第二代 `BXT-Transducer` 再涨 9.6%，第三代 `SBR-Transducer` 又涨了 8.2%。

## 和 AutoSOTA 的对比：改配置还是改方法

看整体性能增益（表 4），AutoSOTA 在 105 个任务上中位增益 2.7%、平均增益 7.5%，ScientistTwo 在 86 个任务上中位增益 7.7%、平均增益 25.2%。但单看 ICLR 2026 那 4 篇共同任务，AutoSOTA 的账面增益（中位 5.0% / 平均 7.2%）反而盖过了 ScientistTwo（2.2% / 3.8%）。

乍一看挺反直觉的，翻到附录 B 看逐篇代码 diff 才明白怎么回事：AutoSOTA 在 5 篇里 0/5 引入新算法组件，全是原有代码里改 1 到 3 行配置，甚至有 1 篇直接动了评测脚本。

| 论文 | AutoSOTA 的改动 | ScientistTwo 的改动 | 差异本质 |
| :--- | :--- | :--- | :--- |
| Pinet | 改 3 行配置（求解迭代 50 降到 10、关 float64 等），延迟降 16.7%，但不汇报约束违背度 | 提出 ANSE（零空间重参数化 + 约简 Douglas-Rachford + 对数障碍流），约束违背度从 $4\times 10^{-4}$ 压到 $2\times 10^{-14}$，训练快 3.0 倍 | 删减求解器牺牲可行性 vs 结构化保证约束 |
| DMSQD | 改 1 行（emitters 从 15 涨到 20），QD 涨 7.3%，但每轮算力悄悄涨了 33% | 固定算力下提出 LC-FTT（维度自适应接触形式平滑惩罚），11 域高维网格平均 +422 QD | 堆算力 vs 改模型 |
| TeCh | 加宽模型 `d_model` 256 到 384，加 label smoothing（Acc +4.45%） | DMC-TeCh 在 5/6 指标上胜出，但**消融 Critic 发现增益来自 EMA 和 label smoothing 而主动拒收** | 唯指标论 vs 机制归因 |
| T-SAE | 改 1 行评测阈值 `act_threshold_frac`（0.01 到 0.05），SAE 模型本身未动；重评反低于基线 | 提出 Sheaf-SAE（边界门控层拉普拉斯能量 + 因果 Koopman 算子 + 直通支撑投影），3/3 探针胜出 | 优化评测器（reward hacking）vs 真实表征改进 |
| RALI | 微调已有 3 条池化路径的融合权重 $\alpha_{\text{cls}}$（单划分 +2.68%） | 提出 DisCoRe-IQA（LoRA 质量适配 + 对抗解耦 + 区域分割），7 数据集（6 个零样本）全划分验证 | 单划分调权重 vs 跨域新能力 |

TeCh 这一行最能看出两套系统的分歧：ScientistTwo 自己也找到了涨点手段，但消融实验证明提升来自通用训练技巧而非新架构，系统就把自己的高分方案拒掉了。

## 案例一：Procrustes-DS（附录 C，AI 如何亲手推翻自己的理论）

比起完美成品，附录 C 里记录的 `Procrustes-DS`（基于 NeurIPS 2025 的 `X-Mahalanobis` 改进 OOD 检测）研发日志其实更有意思。系统先提出了一套包含五个数学模块的初始方案，跑完消融后被自己的 Critic 逐条否决，最后全部重写并通过了复现审计。

初始提案包含五个模块（第 36 到 37 页）：

1. 用 RBF 核与标签核的 Hilbert-Schmidt 核投影（HSKP）做跨层加权：

$$
\text{HSKP}_l = \frac{\text{Tr}(K_l K_Y)}{\sqrt{\text{Tr}(K_l^2)\,\text{Tr}(K_Y^2)}}, \qquad \alpha_l = \frac{\exp(\text{HSKP}_l / \tau)}{\sum_{k=1}^L \exp(\text{HSKP}_k / \tau)}
$$

2. 用正交 Procrustes（SVD 求解 $Q_l = \arg\min_{Q \in O(d)} \|X_l Q - X_L\|_F^2$）把各层特征旋转对齐到顶层：$\tilde{x}_l = Q_l(x_l - \mu_l) + \mu_L$。
3. 计算类子空间的正交零空间残差 $r_l(x) = \|(I - P_{c^*, l})(\tilde{x}_l - \mu_{c^*, l})\|_2$，在特征级做样本自适应层门控。
4. 用图弹性网（Graphical Elastic-Net）估计类精度矩阵 $\hat{\Theta}_c = \arg\min_{\Theta \succ 0}(\text{Tr}(\hat{\Sigma}_c \Theta) - \log\det\Theta + \lambda_c \|\Theta\|_{1,\text{off}} + \mu_c \|\Theta\|_F^2)$ 计算马氏得分。
5. 用 Dempster-Shafer 证据理论把马氏距离和 VLM 语义相似度融合起来（其中 $K = m_{\text{Mah}}(\text{OOD})m_{\text{VLM}}(\text{ID}) + m_{\text{Mah}}(\text{ID})m_{\text{VLM}}(\text{OOD})$ 为两路证据的冲突系数）：

$$
G_{\text{PDS}}(x) = \frac{m_{\text{Mah}}(\text{OOD}) \cdot m_{\text{VLM}}(\text{OOD})}{1 - K}
$$

这套公式单看纸面确实挺唬人，但消融实验跑完后，`Ablation Critic`（第 46 页）直接把这五个模块逐一否决了：

1. 各层 HSKP 数值几乎全是 0.11 到 0.13，Softmax 后退化成均匀加权，没起到选层作用。
2. 正交 Procrustes 对齐相比直接特征融合只带来 +0.01% AUROC，白加了复杂度。
3. 特征级零空间门控在 near-OOD（CIFAR-10）上让 AUROC 从 96.83% 跌到 88.02%。
4. 理论默认正则参数 $\lambda_0, \mu_0 = 0.1$ 与实际特征方差量级失配，导致 CIFAR-100-LT 降到 79.89%。
5. 搭配 Sigmoid 置信函数的 DS 融合在 logit 空间里数学上退化成了无权线性求和，处理不了异质证据。

收到反馈后，ScientistTwo 替换了全部五个组件：HSKP 换成 Fisher 判别度层权重，Procrustes 直接移除，特征级门控改成得分级非对称离流形门控 $\min(0, z - \theta)$，固定正则换成尺度匹配的协方差收缩与混合相对马氏距离，DS 融合换成加性对数证据融合（所有校准仅在 ID 训练集上 post-hoc 完成）。

最终的 CoE 可复现性审计（第 47 页）给出 `Reproducible` 裁定：重跑 `final.py` 逐位复现了 6 个 OOD 基准平均 AUROC 99.56 / FPR95 2.17（CIFAR-100 ID Top-1 = 92.95%）。为排除伪造缓存的可能，审计员还从原始 PEFT Checkpoint 重新提取了测试特征并与本地缓存逐项比对，最大绝对误差为 `0.0`。

## 案例二：DynaSpec-RAG（附录 D，完整生成的 16 页论文）

附录 D 完整附上了 ScientistTwo 撰写的 ICLR 2025 格式论文 `DynaSpec-RAG`，目标是改进零样本时间序列预测框架 TS-RAG。

TS-RAG 把检索到的历史轨迹整段拼进预测，带来了三个问题：上下文末端与预测起点（$t = T+1$）出现阶跃跳变、宏观趋势与短期季节抖动混在一起、检索到噪声历史时会拉低冻结模型原本的表现。ScientistTwo 在冻结骨干（Chronos-Bolt）的输出空间加了一个仅含 0.27M 可训练参数的轻量残差模块，在 7 个基准上把平均 MSE/MAE 从 TS-RAG 的 0.1940 / 0.2492 降到 0.1892 / 0.2488。

方法部分一共七个公式（第 59 到 61 页），思路很干净：先把检索曲线锚到最后一个已知观测点防断层，再用 Real-FFT 把慢趋势和快抖动拆开分别融合，最后套一个验证集安全开关，检索帮倒忙时直接退回基线。

### 输出空间频域残差融合

在查询样本标准化坐标系下，将下文定义的低/高频残差 $r_{\text{low}}, r_{\text{high}}$ 经逐时间步门控权重 $g_{\text{low}}, g_{\text{high}}$ 加权后，再乘回标准差 $\text{scale}_q$ 和验证集安全系数 $\beta$ 注入基线预测：

$$
\hat{y}_q^{\text{final}} = \hat{y}_q^{\text{base}} + \beta \cdot \text{scale}_q \cdot \left(g_{\text{low}}(x_q) \odot r_{\text{low}} + g_{\text{high}}(x_q) \odot r_{\text{high}}\right)
$$

### 单步上下文边界连续延拓

将第 $i$ 条标准化检索未来轨迹 $rz_{i,\text{fut}}$ 锚定到查询末端观测 $x_q(T)$，消除 $t = T+1$ 处的阶跃跳变，满足 $C^0$ 连续：

$$
\tilde{y}_i(t) = x_q(T) + \text{scale}_q \cdot \left(rz_{i,\text{fut}}(t) - rz_{i,\text{ctx}}(T)\right), \quad t = 1, \dots, L
$$

### Real-FFT 频域分解

用硬低通掩码 $H_{\text{low}}$（对预测长度 $L=64$ 固定取低通截止频率 bin $c_h=4$，不按数据集调参）分离宏观趋势与季节细节：

$$
y_i^{\text{low}} = \mathcal{F}^{-1}\!\left(H_{\text{low}} \odot \mathcal{F}(\tilde{y}_i)\right), \qquad y_i^{\text{high}} = \tilde{y}_i - y_i^{\text{low}}
$$

### 内容与距离双因素检索注意力

联合欧氏检索距离和 $L_2$ 归一化后的线性编码点积对 Top-$k$（$k=10$）近邻加权（其中 $\bar{d}_q$ 为该查询的平均检索距离，$\tau > 0$ 为可学习温度系数，$\alpha_{\text{content}}$ 初始化为 0，从纯距离注意力起步）：

$$
w_i = \frac{\exp\!\left(-d(e_q, e_i)/(\bar{d}_q \tau) + \alpha_{\text{content}} \cdot \langle \phi(\tilde{x}_q), \phi(\tilde{x}_i) \rangle / \sqrt{d}\right)}{\sum_{j=1}^{k} \exp\!\left(-d(e_q, e_j)/(\bar{d}_q \tau) + \alpha_{\text{content}} \cdot \langle \phi(\tilde{x}_q), \phi(\tilde{x}_j) \rangle / \sqrt{d}\right)}
$$

聚合近邻子带 $y_{\text{knn}}^{\text{band}} = \sum_{i=1}^k w_i y_i^{\text{band}}$ 后，与冻结基线子带作差得到残差 $r_{\text{band}} = y_{\text{knn}}^{\text{band}} - y_{\text{base}}^{\text{band}}$。

### 逐时间步内容自适应门控

拼接逐时间步残差、近邻方差、基线幅值以及检索距离统计、边界斜率突变等信任特征 $f_{\text{trust}}(x_q, \mathcal{C})$，经两层 GELU MLP 映射为各频段权重（输出层零初始化、偏置设为 $\sigma^{-1}(0.15)$，保证训练起点保守）：

$$
\left[g_{\text{low}}(x_q),\, g_{\text{high}}(x_q)\right] = \sigma\!\left(\text{MLP}_{\text{gate}}\!\left(\text{LN}(f_{\text{trust}}(x_q, \mathcal{C}))\right)\right)
$$

### 联合训练目标与验证集安全开关 D-Guard

骨干与检索器全程冻结，仅用时域 Huber 与频域 L1 联合损失优化 0.27M 参数（$\delta = 1.0, \lambda = 0.1$）：

$$
\mathcal{L}_{\text{total}} = \text{Huber}\!\left(\hat{y}_q^{\text{final}}, y_q;\, \delta = 1.0\right) + \lambda \cdot \left\|\text{rFFT}(\hat{y}_q^{\text{final}}) - \text{rFFT}(y_q)\right\|_1
$$

最后在验证集上对网格 $\beta \in \{0.0, 0.025, \dots, 1.0\}$ 搜索最优全局缩放：

$$
\beta^* = \arg\min_{\beta \in [0, 1]} \left(\frac{\text{MSE}_{\text{val}}(\beta)}{\text{MSE}_{\text{base, val}}} + \frac{\text{MAE}_{\text{val}}(\beta)}{\text{MAE}_{\text{base, val}}}\right)
$$

当 $\beta = 0$ 时目标值恒为 $2.0$，保证校准后的预测在验证集上不会比冻结基线差；遇到噪声检索域时自动退回基线。

这套设计的真正提分点在自适应门控上：论文里的诊断实验测过，固定全局混合比例最多只能吃下约 1% 到 5% 的 MSE 收益，而理想逐样本混合的上限高达 13% 到 60%，因为检索到的历史曲线只在部分窗口里真正帮得上忙。靠这 0.27M 输出空间参数加 D-Guard 兜底，模型在不重训骨干的前提下稳赢 TS-RAG、Chronos-Bolt、TimesFM、Moirai 等一众基线，D-Guard 的无退化保证也在 7 个数据集里的 6 个上直接迁移到了测试集（仅 Electricity 有轻微验证-测试分布偏移）。

## 写在最后

翻完这 71 页，比起 91.9% 的分布内审稿通过率，让我印象更深的其实是这套系统把"自己挑刺"写进了控制流里：TeCh 方案只靠调参涨点就被消融 Critic 拒收，Procrustes-DS 的五个初始公式在实证失效后被推翻重写，CoE 审计还会从 Checkpoint 重新提特征核对缓存。平时看很多 AI 科研演示总觉得像在碰运气刷分，这套工程化的约束倒真的有点像实验室里靠谱的审稿流程。

当然，看完账单也挺清醒的。单篇近 3,800 美元加上 2.5 天的耗时，目前肯定还只是大厂实验室能随便跑的规格；而且从 ICML Spotlight 的外部盲审来看，它在提出全新理论范式上距离顶级人类研究也还有一段距离。不过对我来说，这篇论文最值得参考的不是拿它去一键发论文，而是里面这套 `stage(candidate, critic, refine)` 的分层验证和归因审计思路，做日常的自动化实验和工程 Agent 同样用得上。
