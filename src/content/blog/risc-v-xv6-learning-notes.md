---
title: "RISC-V 与计算机组成核心复习笔记（CS 61C）"
slug: risc-v-xv6-learning-notes
description: "整理自 UC Berkeley CS 61C 的计算机组成与 RISC-V 核心复习笔记：5 章系统覆盖数据表示与浮点数、RV32I 指令编码与 CALL、数字逻辑与单周期 CPU、流水线冒险与并行计算、Cache 与虚拟内存。"
pubDate: 2026-09-23
updatedDate: 2026-12-05T22:25:00+08:00
cover: "/blog-covers/cover-11.webp"
tags: ["RISC-V", "CS61C", "计算机组成", "体系结构", "学习路线"]
category: "tech"
---

这套笔记系统整理自 UC Berkeley **CS 61C（Great Ideas in Computer Architecture）** 课程讲义，按“数据表示 → 指令集与 CALL → 数字逻辑与单周期 CPU → 流水线与并行 → 高速缓存与虚拟内存”五章展开，包含完整公式推导、电路/数据通路图示、例题演练与自测题。

## 章节总览

| 序号 | 章节 | 核心考点 |
| :---: | :--- | :--- |
| 01 | [数据表示与浮点数](/risc-v-notes/cs61c-01-data-representation-and-floating-point/) | 进制转换、无符号/原码/反码/补码/偏置编码与溢出、IEEE 754 单双精度与非规格化数/舍入/特殊值、大小端字节序、内存对齐、IEC 二进制前缀 |
| 02 | [RISC-V 指令集、编码与 CALL](/risc-v-notes/cs61c-02-riscv-isa-encoding-and-call/) | RV32I 寄存器与调用约定、算术/逻辑/移位/Load-Store/分支循环、栈帧与递归、R/I/S/B/U/J 逐位编码与 PC 相对寻址、CALL 编译汇编链接加载、RV32I 速查表 |
| 03 | [数字逻辑与单周期 CPU](/risc-v-notes/cs61c-03-digital-logic-and-single-cycle-cpu/) | 逻辑门与布尔代数化简、触发器与时序约束（$t_{\text{clk-to-q}}/t_{\text{setup}}/t_{\text{hold}}$、最大频率计算）、FSM、MUX/加减法器/ALU、单周期 CPU 五阶段数据通路、控制信号真值表与关键路径 |
| 04 | [流水线、冒险与并行性能](/risc-v-notes/cs61c-04-pipelining-hazards-and-parallelism/) | Iron Law 与能耗公式、五级流水线、结构/数据/控制冒险（转发、Load-Use 气泡、重排、分支预测与清空）、Amdahl 定律、Flynn 分类与 SIMD、多线程/OpenMP、数据竞争/Cache 一致性（MESI/伪共享）/原子锁（`amoswap`/`lr`-`sc`） |
| 05 | [高速缓存与虚拟内存](/risc-v-notes/cs61c-05-caches-and-virtual-memory/) | 存储层次与局部性、AMAT 与多级 Cache/CPI 计算、TIO 划分与直接映射/组相联/全相联追踪、写/替换策略、3C 缺失与分块优化、虚拟内存/页表/TLB/缺页异常及 8 种完整访存组合分析 |

## 怎么使用

1. 建议按 01 → 05 顺序通读，先建立数据与指令的底层模型，再过渡到硬件数据通路、流水线与存储层次。
2. 每章都保留了公式推导与典型计算例题（如 IEEE 754 编码、时序关键路径、流水线转发与气泡、AMAT 与 TLB/Cache 访存追踪），可配合右侧章节目录按考点快速跳转复习。

[从第一章开始：01 · 数据表示与浮点数 →](/risc-v-notes/cs61c-01-data-representation-and-floating-point/)
