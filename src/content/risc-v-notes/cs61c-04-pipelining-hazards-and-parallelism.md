---
title: "04 · 流水线、冒险与并行性能"
slug: cs61c-04-pipelining-hazards-and-parallelism
description: "Iron Law 与能耗、五级流水线、结构/数据/控制冒险（转发、气泡、分支预测）、Amdahl 定律、SIMD、OpenMP、MESI 与原子锁。"
pubDate: 2026-12-05
cover: "/blog-covers/cover-11.webp"
tags: ["CS61C","RISC-V","流水线","并行计算","OpenMP"]
category: "tech"
---
> 本复习笔记整理自 CS61C 课程讲义中 `pipeline`、`pipeline-hazards`、`parallel-performance`、`parallel-dlp`、`parallel-tlp` 五个核心章节，涵盖处理器性能度量与铁律、RISC-V 五级流水线与冒险分析、Amdahl 定律与优化策略、Flynn 分类与 SIMD 数据级并行、多线程与 OpenMP 编程、数据竞争、缓存一致性及硬件原子同步等全部核心考点与经典例题。

---

## 一、性能度量与处理器性能铁律（Performance Metrics & Iron Law）

### 1.1 三大核心性能指标

在计算机体系结构中，评价处理器“性能更好”必须先明确基准任务（Benchmark Task）与度量标准。核心性能指标分为三类：

1. **延迟（Latency / Response Time）**：端到端完成某项任务所需的时间（例如单条指令的执行时间，或整个程序的执行时间）。
2. **吞吐率（Throughput / Bandwidth）**：系统进入稳态后，单位时间内完成的任务量（例如每秒执行的指令数、每小时处理的服务器请求数）。
3. **能效（Energy Efficiency）**：完成单位任务所消耗的能量（例如单次电池充电能看几部电影、每条指令耗能）。

#### 经典类比：跑车 vs 公交车

假设基准任务为：**将 100 名乘客运送 50 英里**（忽略上下车、加油和返程延迟）。

| 性能指标 | 跑车（2人座，200 mph，5 mpg） | 公交车（50人座，50 mph，2 mpg） | 对应计算机指标 |
| :--- | :--- | :--- | :--- |
| 单趟耗时 | 15 分钟 | 60 分钟 | **指令延迟（Instruction Latency）** |
| 运完 100 人总耗时 | 750 分钟（跑 50 趟） | 120 分钟（跑 2 趟） | **程序执行时间（Program Execution Time）** |
| 每小时运送人数 | 8 人/小时 | 50 人/小时 | **吞吐率（Throughput / 指令吞吐率）** |
| 每人耗油量 | 5 加仑/人 | 0.5 加仑/人 | **能效（Energy per Task）** |

结论：跑车的单趟**延迟**更低，但公交车凭借更高容量，在**吞吐率**、**总任务执行时间**和**能效**上全面胜出。

---

### 1.2 处理器性能铁律（Iron Law of Processor Performance）

衡量处理器性能最根本、最可靠的指标是**程序执行时间（Program Execution Time）**。经典 CPU 性能方程（铁律）将其分解为三个独立因子的乘积：

$$
\frac{\text{Time}}{\text{Program}} = \frac{\text{Instructions}}{\text{Program}} \times \frac{\text{Cycles}}{\text{Instruction}} \times \frac{\text{Time}}{\text{Cycle}}
$$

简写为：

$$
T_{\text{exec}} = \text{IC} \times \text{CPI} \times T_{\text{clk}} = \frac{\text{IC} \times \text{CPI}}{f}
$$

其中三大因子的决定因素如下：

1. **指令数（Instruction Count, $\text{IC} = \frac{\text{Instructions}}{\text{Program}}$）**：程序动态执行的指令总数。
   - 决定因素：任务需求、算法复杂度（如 $O(N)$ vs $O(N^2)$）、编程语言、**编译器**（生成更精简或更少冒险的指令序列）、**指令集架构（ISA）**（RISC 通常指令数多于 CISC）。
2. **平均每条指令周期数（Cycles Per Instruction, $\text{CPI} = \frac{\text{Cycles}}{\text{Instruction}}$）**：所有执行指令周期数的加权平均值。
   - 决定因素：ISA 与处理器微架构实现（Implementation）。
   - 典型值：
     - RISC-V 单周期处理器：$\text{CPI} = 1$
     - RISC-V 五级流水线处理器：$\text{CPI} \approx 1$（因流水线冒险停顿而略大于 1）
     - 复杂指令（如硬件级 `strcpy`）：$\text{CPI} \gg 1$
     - **超标量处理器（Superscalar）**：$\text{CPI} < 1$（因为每周期可完成多条指令）
   - 若要比较**同一 ISA 的两种不同微架构实现**，应固定同一份汇编程序（从而固定 $\text{IC}$），比较 $\text{CPI}$ 与 $T_{\text{clk}}$。
3. **时钟周期（Clock Period, $T_{\text{clk}} = \frac{\text{Time}}{\text{Cycle}} = \frac{1}{f}$）**：单个时钟周期的时长（频率 $f$ 的倒数）。
   - 决定因素：处理器微架构关键路径（Critical Path）组合逻辑延迟、半导体工艺节点（如 5nm vs 28nm 的门延迟）、功耗预算与供电电压。

#### 指令吞吐率与铁律的关系

**指令吞吐率（Instruction Throughput）** 是铁律后两项乘积的倒数：

$$
\text{Throughput} = \frac{\text{Instructions}}{\text{Time}} = \frac{\text{Instructions}}{\text{Cycles}} \times \frac{\text{Cycles}}{\text{Time}} = \frac{f}{\text{CPI}} = \text{IPC} \times f
$$

其中 $\text{IPC} = \frac{1}{\text{CPI}}$（Instructions Per Cycle，每周期指令数）。因此程序执行时间也可写作：

$$
T_{\text{exec}} = \frac{\text{IC}}{\text{Throughput}}
$$

> **铁律核心警示**：切忌孤立地优化某一项！例如修改 ISA 降低了 $\text{IC}$，但可能导致更复杂的译码/执行路径，使 $T_{\text{clk}}$ 变长或 $\text{CPI}$ 上升，最终反而拖慢总执行时间。**唯一可靠的评价标准是总执行时间。**

#### 经典例题 1：处理器 A vs 处理器 B 性能对比

在图像压缩基准任务上测得两款处理器参数如下，哪一款执行更快？

| 参数 | 处理器 A | 处理器 B |
| :--- | :--- | :--- |
| 指令数（$\text{IC}$） | $1 \times 10^6$ | $1.5 \times 10^6$ |
| 平均 CPI | $2.5$ | $1.0$ |
| 时钟频率（$f$） | $2.5\text{ GHz}$ | $2.0\text{ GHz}$ |

**解答**：
- **处理器 A**：$T_A = 10^6 \times 2.5 \times \frac{1}{2.5 \times 10^9} = 1.0\text{ ms}$；吞吐率 $= \frac{2.5\text{ GHz}}{2.5} = 1\text{ inst/ns}$。
- **处理器 B**：$T_B = (1.5 \times 10^6) \times 1.0 \times \frac{1}{2.0 \times 10^9} = 0.75\text{ ms}$；吞吐率 $= \frac{2.0\text{ GHz}}{1.0} = 2\text{ inst/ns}$。
- **结论**：尽管处理器 B 指令数更多、主频更低，但凭借更优的 CPI，**处理器 B 更快**（总耗时 0.75 ms < 1.0 ms）。

#### 概念辨析（Quick Check）：CPI vs IPC vs 指令延迟

判断下列说法正误：
1. **IPC 是每增加 1 个时钟周期平均能完成的指令数。** —— **正确**。
2. **CPI 是每多完成 1 条指令平均所需的时钟周期数。** —— **正确**。
3. **CPI 是执行每条指令平均所需的时钟周期数。** —— **错误！** 在流水线中多条指令重叠执行，这样定义会“重复计算”时间；该表述描述的是<strong>指令延迟（Instruction Latency）</strong>而非 CPI。

---

### 1.3 超标量处理器（Superscalar）与微架构提速策略

为了进一步突破五级流水线的性能上限，架构师主要有三条路线：

1. **提高时钟频率**：受限于工艺物理极限与芯片散热/功耗墙。
2. **加深流水线级数（Deeper Pipeline）**：如 10 级、15 级流水线。每级逻辑变短可缩短 $T_{\text{clk}}$，但**三大冒险的概率与惩罚周期显著增加**，导致平均 $\text{CPI}$ 明显上升（$>1$）。
3. **超标量处理器（Superscalar Processor）**：采用<strong>多发射（Multiple-Issue）</strong>机制，每个时钟周期同时启动多条指令，内部配备多个执行单元（各自拥有独立流水线）。
   - 常结合硬件动态**乱序执行（Out-of-Order Execution）**，动态重排指令以隐藏冒险停顿。
   - 由于 $\text{IPC} > 1$，超标量处理器可实现 **平均 $\text{CPI} < 1$**。
   - **区分超标量与多核（Multicore）**：超标量是在**单个核心**内通过多条流水线并行执行同一线程的多条指令（利用指令级并行 ILP）；多核则是多个独立核心同时执行不同线程（利用线程级并行 TLP）。

![超标量多发射流水线示意图](/blog-assets/cs61c/pipeline/superscalar-processors.webp)

---

### 1.4 功耗与能耗定律（Energy & Power）

在移动端（电池续航）和数据中心（电费与散热成本在 1~2 年内即可超过硬件采购成本）中，**能效**至关重要。

- **能量（Energy，单位 J）** 才是电池存储和电费计量的对象；**功率（Power，单位 W = J/s）** 只是能量消耗的速率，因此单纯看功率并非衡量效率的好指标。
- **程序总能耗与功耗公式**：

$$
\frac{\text{Energy}}{\text{Program}} = \frac{\text{Instructions}}{\text{Program}} \times \frac{\text{Energy}}{\text{Instruction}}
$$

$$
\text{Power} = \frac{\text{Energy (J)}}{\text{Second}} = \frac{\text{Energy}}{\text{Instruction}} \times \frac{\text{Instructions}}{\text{Cycle}} \times \frac{\text{Cycles}}{\text{Second}}
$$

- **CMOS 动态功耗定律（考试高频公式）**：

$$
P_{\text{dynamic}} \propto C \cdot V^2 \cdot f
$$

其中 $C$ 为等效开关电容，$V$ 为供电电压，$f$ 为时钟频率。
  - **关键推论**：动态功耗与电压的**平方**成正比、与频率成正比。降低电压可大幅改善能效（$V^2$ 项），但会降低晶体管开关速度从而限制频率；反之，一味拉高主频和电压会迅速撞上**功耗墙（Power Wall）**——这也是现代处理器主频长期停留在 ~5 GHz 左右、转向多核并行的根本物理原因。

---

## 二、流水线基本原理与 RISC-V 五级流水线（Pipelining）

### 2.1 洗衣类比（Laundry Analogy）

将洗衣服拆分为 4 个独立阶段，每阶段耗时 30 分钟：
1. **洗衣（Washer）** 30 min → 2. **烘干（Dryer）** 30 min → 3. **叠衣（Folder）** 30 min → 4. **收纳（Stasher）** 30 min。

基准任务：4 位顾客各洗 1 筐衣服。

![洗衣房流水线类比](/blog-assets/cs61c/pipeline/laundry-setup.webp)

- **顺序执行（Sequential）**：一次只允许一人使用洗衣房，总耗时 $4 \times 2 = 8$ 小时，资源利用率极低（洗衣机每 2 小时只工作 30 分钟）。
- **流水线执行（Pipelined）**：顾客 1 移至烘干机后，顾客 2 立刻使用洗衣机。总耗时降至 **3.5 小时**（4 位顾客在 7:30–8:00 时段同时占满 4 个设备）。

![顺序洗衣 vs 流水线洗衣时间线](/blog-assets/cs61c/pipeline/customers-different-phases.webp)

| 度量指标 | 洗衣类比 | 顺序执行 | 流水线执行 |
| :--- | :--- | :--- | :--- |
| 程序执行时间 | 洗完 4 筐总耗时 | 8 小时 | 3.5 小时 |
| 单条指令延迟 | 洗完 1 筐耗时 | 2 小时 | **2 小时（并未缩短！）** |
| 稳态吞吐率 | 每 30 分钟完成筐数 | 0.25 筐 | **1 筐**（4 筐时因装填开销约 0.57 筐） |

> **流水线悖论（Pipelining Paradox）**：流水线**不会缩短单条指令的执行延迟**（实际硬件中因加入流水线寄存器和时钟对齐，单条指令延迟反而会略微增加）；它通过让不同指令的不同阶段并行工作，**大幅提升指令吞吐率**，从而显著缩短包含数十亿条指令的真实程序总执行时间。这种并行称为**指令级并行（Instruction-Level Parallelism, ILP）**。

---

### 2.2 单周期 vs 五级流水线性能对比

在 RISC-V 处理器中，将一条指令的执行划分为五个阶段（Stage）：**IF（取指）、ID（译码）、EX（执行）、MEM（访存）、WB（写回）**。

![单周期处理器执行三指令](/blog-assets/cs61c/pipeline/sequential-processor.webp)

![五级流水线处理器执行三指令](/blog-assets/cs61c/pipeline/pipelined-processor.webp)

- **统一时钟约束**：五级流水线**仍然只有一个全局时钟**，各阶段之间插入流水线寄存器，因此**每个阶段都必须耗时 1 个时钟周期**，时钟周期由**最慢的阶段**决定。

假设各硬件单元操作时间如下表：

| 阶段 | 硬件操作时间 | 单周期阶段时长 | 流水线阶段时长 |
| :--- | :--- | :--- | :--- |
| 取指（`IF`，IMEM） | 200 ps | 200 ps | 200 ps |
| 译码（`ID`，RegFile 读） | 100 ps | 100 ps | 200 ps |
| 执行（`EX`，ALU） | 200 ps | 200 ps | 200 ps |
| 访存（`MEM`，DMEM） | 200 ps | 200 ps | 200 ps |
| 写回（`WB`，RegFile 写） | 100 ps | 100 ps | 200 ps |

**性能对比汇总**：

| 对比项 | 单周期处理器（Single-Cycle） | 五级流水线处理器（5-Stage Pipelined） |
| :--- | :--- | :--- |
| 时钟周期 $T_{\text{clk}}$ | $200+100+200+200+100 = 800\text{ ps}$ | $\max(200,100,200,200,100) = 200\text{ ps}$ |
| 时钟频率 $f$ | $1/800\text{ ps} = 1.25\text{ GHz}$ | $1/200\text{ ps} = 5\text{ GHz}$ |
| 单条指令延迟 $T_{\text{inst}}$ | $1 \times T_{\text{clk}} = 800\text{ ps}$ | $5 \times T_{\text{clk}} = 1000\text{ ps}$（变长了！） |
| 执行 3 条指令耗时 | $3 \times 800 = 2400\text{ ps}$ | $(3 + 4) \times 200 = 1400\text{ ps}$ |

#### 流水线加速比推导（为何不是 5 倍？）

假设执行 $10^6$ 条无冒险的 `lw` 指令：
- 单周期耗时：$10^6 \times 800\text{ ps} = 800,000,000\text{ ps}$
- 五级流水线耗时：$(10^6 + 4) \times 200\text{ ps} = 200,000,800\text{ ps}$（额外的 4 个周期为流水线装填 startup 时间）
- 加速比：

$$
\text{Speedup} = \frac{800,000,000\text{ ps}}{200,000,800\text{ ps}} \approx \frac{800\text{ ps}}{200\text{ ps}} = 4\times
$$

**为何达不到理论的 5 倍加速？**
1. **各阶段耗时不均衡（Imperfectly Balanced Stages）**：ID 和 WB 只需 100 ps，却被迫拉长到 200 ps；
2. 存在流水线寄存器自身的额外延迟开销（clk-to-q 与 setup time）；
3. 实际程序中还存在**流水线冒险**引发的停顿。

#### 瀑布图（Waterfall Diagram）

考试中常用瀑布图分析指令在每个时钟周期所处的阶段（横轴为时钟周期，纵轴为指令顺序，`MEM` 常简写为 `M`）：

| Instruction | 1 | 2 | 3 | 4 | 5 | 6 | 7 |
| :--- | :-: | :-: | :-: | :-: | :-: | :-: | :-: |
| `add s0, t0, t1` | IF | ID | EX | M | WB | | |
| `or  t3, t4, t5` | | IF | ID | EX | M | WB | |
| `lw  t6, 8(t7)` | | | IF | ID | EX | M | WB |

---

### 2.3 五级流水线数据通路与流水线寄存器（Pipeline Registers）

为了让 5 条不同指令在同一周期共享同一个处理器而不互相覆盖数据，我们在相邻阶段之间插入四组**流水线寄存器（Pipeline Registers）**：`IF/ID`、`ID/EX`、`EX/MEM`、`MEM/WB`。在每个时钟上升沿，各组寄存器锁存上一阶段的计算结果并传递给下一阶段。

![RISC-V 五级流水线数据通路](/blog-assets/cs61c/pipeline/five-stage-pipeline.webp)

#### 五个阶段的核心职责

1. **IF（Instruction Fetch，取指）**：用 PC 从 IMEM 取出指令并计算 `PC + 4`。由当前处于 `MEM` 阶段的较早指令产生 `PCSel` 控制信号，决定下一条指令的 PC。
2. **ID（Instruction Decode，译码）**：从 `IF/ID` 获取指令位，译码并读取 RegFile（`rs1`、`rs2`），经立即数生成器产生 32 位立即数 `imm`。
3. **EX（Execute，执行）**：从 `ID/EX` 获取操作数与指令位，用 ALU 执行算术/逻辑/地址计算，同时用<strong>分支比较器（Branch Comparator）</strong>比较两个源寄存器值。
4. **MEM（Memory Access，访存）**：从 `EX/MEM` 获取内存地址与待写数据，访问 DMEM（Load/Store）；**同时由控制单元结合分支比较结果确定 `PCSel` 信号**。
5. **WB（Write Back，写回）**：从 `MEM/WB` 获取待写数据与 `WBSel` 选择信号，将结果写回 RegFile（采用下降沿/前半周期写入，见第三章）。

> **两条反向数据流（Right-to-Left Flow）—— 冒险的根源**：
> 数据总体从左向右流动，但有**两个例外**：
> 1. **WB → RegFile（ID 阶段）**：结果写回中部的寄存器堆 → 引发**数据冒险（Data Hazards）**；
> 2. **MEM → PC（IF 阶段）**：分支/跳转目标地址与 `PCSel` 反馈给最左侧 PC → 引发**控制冒险（Control Hazards）**。

#### 四组流水线寄存器存储内容汇总（必背）

| 流水线寄存器 | 写入来源（上游阶段） | 保存的关键数据字段与用途 |
| :--- | :--- | :--- |
| **`IF/ID`** | `IF` 阶段 | • `PC`：当前指令地址（留待后续 EX 阶段计算分支/跳转/AUIPC 目标地址）<br>• `inst`：从 IMEM 读出的 32 位指令（IF 阶段不知指令类型，必须原样向下传递） |
| **`ID/EX`** | `ID` 阶段 | • `PC`：直接从 `IF/ID` 透传<br>• `RegReadData1`（`rdata1`）、`RegReadData2`（`rdata2`）：从 RegFile 读出的源寄存器值<br>• `imm`：32 位符号扩展立即数<br>• `inst`：继续向下传递 |
| **`EX/MEM`** | `EX` 阶段 | • `PC`：透传（供后续计算 `PC+4` 写回，如 `jal`/`jalr`）<br>• `ALUOut`：ALU 运算结果（运算值、访存地址或跳转目标地址）<br>• `RegRead2`（`rs2` 值）：若为 Store 指令（`sw`），需在 MEM 阶段写入 DMEM<br>• `inst`：继续向下传递 |
| **`MEM/WB`** | `MEM` 阶段 | • `ALU`：透传的 ALU 结果（写回选项之一）<br>• `PC+4`：在 MEM 阶段由附加加法器重算 `PC+4`（避免同时传递 `PC` 和 `PC+4` 两份数据），作为 `jal`/`jalr` 写回选项<br>• `Mem`：从 DMEM 读出的数据（Load 指令写回选项）<br>• `inst`：继续传递（供 WB 阶段确定 `rd`、`WBSel`、`RegWEn`） |

---

### 2.4 流水线控制（Pipelined Control）

流水线化并不改变各控制信号的含义，只需将其按生效阶段分组：

| 生效阶段 | 控制信号 | 说明 |
| :--- | :--- | :--- |
| `IF` | （无专用控制信号） | IMEM 读与 PC 写始终隐式使能 |
| `ID` | `ImmSel` | 立即数格式选择 |
| `EX` | `BrUn`, `ASel`, `BSel`, `ALUSel` | 分支无符号比较、ALU 两路输入选择、ALU 运算选择 |
| `MEM` | `MemRW`, `PCSel` | 数据存储器读写控制、下一 PC 选择 |
| `WB` | `WBSel`, `RegWEn` | 写回数据多路选择、寄存器堆写使能 |

![带控制逻辑的五级流水线完整架构图](/blog-assets/cs61c/pipeline/five-stage-summary.webp)

> **Quick Check（高频考点）**：在 CS61C 的五级流水线数据通路中，执行 B-Type 条件分支指令时，我们在**哪一个阶段**知道分支是否跳转？
> - **答案**：在 **`MEM` 阶段**。虽然分支比较器的比较结果（数据）在 `EX` 阶段就已算完，但控制单元是在 **`MEM` 阶段**才据此产生 `PCSel` 控制信号并更新 PC 的（这也是本课程中分支跳转惩罚为 3 个周期的原因）。

#### 两种流水线控制实现方案

1. **逐级独立译码（本课程主图采用）**：每级阶段各有一个本地控制单元，直接根据当前流水线寄存器传来的 `inst (ID/EX/M/WB)` 生成本级控制信号。
2. **ID 级集中译码 + 传递控制字（P&H 教材常用）**：在 `ID` 阶段一次性译出除 `PCSel` 以外的所有控制信号，扩展流水线寄存器将剩余各级的控制位随指令逐级向后传递。

---

### 2.5 为什么 RISC-V ISA 天生适合流水线？

1. **定长 32 位指令**：极易在一个周期内完成取指（IF）和译码（ID）；对比 CISC x86 的 1~15 字节变长指令。
2. **规整、数量极少的指令格式**：源寄存器 `rs1`/`rs2` 位置固定，可在第 2 阶段（ID）并行完成译码与读寄存器。
3. **Load/Store 架构**：仅 Load/Store 访存；地址计算统一在第 3 阶段（EX）由 ALU 完成，访存统一在第 4 阶段（MEM）一周期完成，且内存操作数对齐。

#### 随堂自测（流水线基础）

1. **判断**：对 CPU 数据通路进行流水线化后，每条单独指令的执行速度会变快，因为流水线降低了单条指令的延迟。
   - **错**。插入流水线寄存器并按最慢阶段统一时钟后，单条指令需经历 5 个周期，延迟反而比单周期更长（如 1000 ps vs 800 ps）。
2. **判断**：相比单周期 CPU，流水线 CPU 具有更高的指令吞吐率。
   - **对**。多条指令在不同阶段重叠执行，单位时间完成的指令数大幅提升。

---

## 三、流水线冒险与解决方案（Pipeline Hazards）

**流水线冒险（Pipeline Hazard）** 是指下一条计划执行的指令无法在正确的时钟周期执行，若不处理会导致硬件冲突或程序结果错误。

### 3.1 三大冒险分类与四大通用对策

| 冒险类型 | 定义 | 核心成因 |
| :--- | :--- | :--- |
| **结构冒险（Structural Hazard）** | 硬件资源不足，无法支持同一周期内多条指令的组合操作 | 不同阶段争用同一物理硬件（如单端口内存或单端口寄存器堆） |
| **数据冒险（Data Hazard）** | 指令间存在数据依赖，后续指令在前面指令写回前读取了旧值 | RAW（写后读）依赖；WB→RegFile 的反向数据流 |
| **控制冒险（Control Hazard）** | 执行流取决于先前分支/跳转指令的结果，导致取入了错误指令 | MEM→PC 的反向控制流 |

**四大通用解决手段**：
1. **停顿（Stalling / 气泡 Bubble / NOP）**：延迟后续指令直到安全为止（兜底手段，但拉高 CPI）。
2. **增强硬件要求（Hardware Requirements）**：增加端口、分离存储器、支持先写后读。
3. **转发/旁路（Forwarding / Bypassing）**：增加数据旁路连线，结果一算出来就直接送给后续指令，不等写回 RegFile。
4. **代码调度/指令重排（Code Scheduling）**：编译器在编译期重排无关指令填充延迟槽，消除停顿。

---

### 3.2 结构冒险（Structural Hazards）

设想同一周期内有 5 条指令同时占满 5 个阶段：`inst1` 在 WB，`inst2` 在 MEM，`inst3` 在 EX，`inst4` 在 ID，`inst5` 在 IF。

![五条指令同时占据五级流水线](/blog-assets/cs61c/pipeline-hazards/structural-pipeline.webp)

标准 RV32I 五级流水线通过以下两项硬件设计**彻底消除了结构冒险**：

1. **寄存器堆（RegFile）支持同时读写**：
   - 同一周期内，`inst1`（WB）写寄存器，`inst4`（ID）读两个源寄存器。
   - 标准 RegFile 具备独立的 2 个读端口（`rs1`, `rs2` → `rdata1`, `rdata2`）和 1 个写端口（`rd`, `wdata`, `RegWEn`），因此不存在结构冒险。
   - 反例：若将 RegFile 改为仅有一个共享地址口 `rs` 且用 `RegWEn` 切换读/写，则 `inst1` 和 `inst4` 必然发生结构冒险。
2. **指令存储器（IMEM）与数据存储器（DMEM）物理分离**：
   - 同一周期内，`inst5`（IF）读 IMEM，`inst2`（MEM）读写 DMEM。
   - 实际现代处理器中，物理主存只有一份，但片上 **L1 指令缓存（I-Cache）与 L1 数据缓存（D-Cache）相互分离**，从而避免了 IF 与 MEM 的结构冒险。若合并为单一单端口内存块，则每次 Load/Store 都会与 IF 冲突。

![分离的 IMEM 与 DMEM](/blog-assets/cs61c/pipeline-hazards/separate-mem.webp)

---

### 3.3 数据冒险（Data Hazards）

#### 情景 1：基础数据冒险与停顿（Stalling）

观察以下指令序列（例题 1）：`add` 写入 `s0`，紧随其后的 `sub` 读取 `s0`。

| Instruction | 1 | 2 | 3 | 4 | 5 | 6 | 7 |
| :--- | :-: | :-: | :-: | :-: | :-: | :-: | :-: |
| `add s0, t0, t1` | IF | ID | EX | MEM | **WB** | | |
| `sub t2, s0, t0` | | IF | **ID** | EX | MEM | WB | |
| `or  t3, t4, t5` | | | IF | ID | EX | MEM | WB |

- `add` 在第 5 周期才将新 `s0` 写回 RegFile（在普通上升沿写 RegFile 设计下，直到第 6 周期初才可读出）；而 `sub` 在第 3 周期的 `ID` 阶段就去读 `s0`，读到了过时的旧值！
- **纯停顿解法（无转发、无先写后读）**：必须在 `add` 与 `sub` 之间插入 **3 个气泡（Stall / NOP）**，将 `sub` 的 ID 推迟到第 6 周期：

| Instruction | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 |
| :--- | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: |
| `add s0, t0, t1` | IF | ID | EX | MEM | WB | | | | | |
| `sub → nop` | | IF | ID | – | – | – | | | | |
| `nop` | | | – | – | – | – | – | | | |
| `nop` | | | | – | – | – | – | – | | |
| `sub t2, s0, t0` | | | | | IF | **ID** | EX | MEM | WB | |
| `or  t3, t4, t5` | | | | | | IF | ID | EX | MEM | WB |

> 硬件停顿实现原理：在 ID 级设置冒险检测单元，检测 `ID/EX` 等流水线寄存器中的 `rd` 是否与当前 `rs1`/`rs2` 冲突；若需停顿，则冻结 PC 和 `IF/ID` 寄存器，同时将传入 `EX` 级的控制信号清零（变成 NOP 气泡）。

---

#### 情景 2：寄存器堆“先写后读”（Write-Then-Read / Double-Pumping）

考虑例题 2：第 1 条 `add t0, t1, t2` 与第 4 条 `sw t0, 4(t6)` 相隔 2 条指令。

| Instruction | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 |
| :--- | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: |
| `add t0, t1, t2` | IF | ID | EX | MEM | **WB** | | | |
| `lw  t0, 8(t3)` | | IF | ID | EX | MEM | WB | | |
| `or  t3, t4, t5` | | | IF | ID | EX | MEM | WB | |
| `sw  t0, 4(t6)` | | | | IF | **ID** | EX | MEM | WB |

在第 5 周期，`add` 在 WB 写 `t0`，`sw` 在 ID 读 `t0`。注意这是**数据冒险**而非结构冒险（端口足够，但值可能过时）。

- **硬件改进**：由于 RegFile 访问很快（100 ps，仅占 200 ps 周期的一半），RV32I 五级流水线要求 RegFile 支持**先写后读（Write-Then-Read，又称双泵 Double-Pumping）**：
  - **前半周期（下降沿触发）**：`WB` 阶段将新值写入 RegFile；
  - **后半周期**：`ID` 阶段读取 RegFile，从而读到刚刚写入的最新值！
- **效果**：
  - 例题 2 中第 5 周期的 `add` 与 `sw` **不再存在数据冒险**；
  - 例题 1（紧邻的 `add` 与 `sub`）在无转发但开启“先写后读”时，所需停顿从 3 周期减少为 **2 周期**（`sub` 在第 5 周期后半拍 ID 即可读到 `add` 前半拍 WB 写入的值）。
  - *考试注意*：高主频设计中不一定能实现先写后读，做题时务必看清题干是否假设支持先写后读！

![五级流水线中 WB 前半周期写、ID 后半周期读示意图](/blog-assets/cs61c/pipeline/pipelined-processor-hl.webp)

---

#### 情景 3：转发/旁路（Forwarding / Bypassing）

仔细观察例题 3：实际上 `add` 的计算结果在第 3 周期 `EX` 结束时就已经产生（存入 `EX/MEM` 寄存器），根本不需要等到第 5 周期 `WB` 写回 RegFile！

| Instruction | 1 | 2 | 3 | 4 | 5 | 6 | 7 |
| :--- | :-: | :-: | :-: | :-: | :-: | :-: | :-: |
| `add s0, t0, t1` | IF | ID | **EX** | MEM | WB | | |
| `sub t2, s0, t0` | | IF | ID | **EX** | MEM | WB | |
| `or  t6, s0, t3` | | | IF | ID | **EX** | MEM | WB |

**转发（Forwarding / Bypassing）** 是在数据通路中增加旁路连线与多路选择器（MUX），直接将流水线寄存器中的最新结果送入 ALU 的 A/B 输入端，覆盖 `ID` 阶段读出的旧值。

**两条核心转发路径（必考）**：
1. **`MEM → EX` 转发**（又称 `EX/MEM → EX` 或 `EX → EX` 转发）：从 `EX/MEM` 流水线寄存器直接转发至 ALU 输入端。
   - 如例题 3 第 4 周期初，将 `add` 的 ALU 结果从 `EX/MEM` 转发给 `sub` 的 `EX` 阶段 → **0 停顿**。
2. **`WB → EX` 转发**（又称 `MEM/WB → EX` 或 `MEM → EX` 转发）：从 `MEM/WB` 流水线寄存器直接转发至 ALU 输入端。
   - 如例题 3 第 5 周期初，将 `add` 的 ALU 结果从 `MEM/WB` 转发给 `or` 的 `EX` 阶段 → **0 停顿**。

![两条转发路径原理示意图](/blog-assets/cs61c/pipeline-hazards/forwarding-hl.webp)

![MEM→EX 与 WB→EX 转发旁路数据通路图](/blog-assets/cs61c/pipeline-hazards/forwarding-all-hl.webp)

**硬件检测逻辑（伪代码核心思想）**：
```c
// 以 MEM -> EX 转发为例（检测指令 n 与 n+1，注意还需排除 rd == x0 的情况）
if (rs1(n + 1) == rd(n) && RegWEn(n) == 1 && rd(n) != 0) {
    // 设置 ASel 选择来自 EX/MEM 的旁路数据
}
if (rs2(n + 1) == rd(n) && RegWEn(n) == 1 && rd(n) != 0) {
    // 设置 BSel 选择来自 EX/MEM 的旁路数据
}
```
> 若同时满足 `MEM→EX` 和 `WB→EX` 转发条件（例如连续两条指令都改写了同一个寄存器 `s0`），必须优先选择**更新的 `MEM→EX` 转发**！

---

#### 情景 4：Load-Use 数据冒险（不可仅靠转发消除！）

看例题 4 的指令序列（假设已具备先写后读 + `MEM→EX` 和 `WB→EX` 两条转发路径）：

| Instruction | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 |
| :--- | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: |
| `add s0, t1, t2` | IF | ID | EX | MEM | WB | | | | |
| `lw  s1, 8(s0)` | | IF | ID | EX | **MEM** | WB | | | |
| `or  t3, s1, t5` | | | IF | ID | **EX** | MEM | WB | | |
| `and t4, s1, t2` | | | | IF | ID | **EX** | MEM | WB | |
| `sll t0, t1, t2` | | | | | IF | ID | EX | MEM | WB |

逐一分析三条潜在数据冒险：
- **`add` → `lw`（寄存器 `s0`）**：**可由 `MEM → EX` 转发解决**（第 4 周期初 `EX/MEM` 转发给 `lw` 的 EX）。
- **`lw` → `and`（寄存器 `s1`）**：**可由 `WB → EX` 转发解决**（第 6 周期初 `MEM/WB` 转发给 `and` 的 EX）。
- **`lw` → `or`（寄存器 `s1`）**：**无法仅靠转发解决！** 因为 `lw` 直到第 5 周期 `MEM` **结束**才从 DMEM 读出数据（第 6 周期初才进入 `MEM/WB`），而 `or` 在第 5 周期就需要进入 `EX`（时间不能倒流！）。

这就是经典的 **Load-Use 数据冒险**（紧跟在 Load 之后的位置称为 **Load 延迟槽 Load Delay Slot**）。

##### 解决方案 1：停顿 1 周期 + `WB → EX` 转发

硬件冒险检测单元在 `ID` 级检测到上一条是 `lw` 且目标寄存器被当前指令使用时，**必须插入 1 个气泡（Stall 1 周期）**，随后在第 6 周期借助 `WB → EX` 转发将 `MEM/WB` 中的内存数据送给 `or` 的 `EX` 级：

| Instruction | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 |
| :--- | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: |
| `add s0, t1, t2` | IF | ID | EX | MEM | WB | | | | |
| `lw  s1, 8(s0)` | | IF | ID | EX | **MEM** | WB | | | |
| `or → nop` | | | IF | ID | – | – | – | | |
| `or  t3, s1, t5` | | | | IF | ID | **EX** | MEM | WB | |
| `and t4, s1, t2` | | | | | IF | ID | EX | MEM | WB |

##### 解决方案 2：编译器指令重排（Code Scheduling）彻底消除气泡

编译器了解流水线结构后，可将不依赖 `lw` 结果的无关指令移入 Load 延迟槽。

**完整考试例题**：将如下 C 代码编译为 RISC-V 汇编（`a0` 存 `A` 基址，假设支持转发）：
```c
A[3] = A[0] + A[1];
A[4] = A[0] + A[2];
```

- **未重排版本（产生 2 个 Load-Use 停顿气泡）**：
```riscv
lw  t0, 0(a0)
lw  t1, 4(a0)
add t2, t0, t1    # Load-Use 冒险（依赖 t1）→ 停顿 1 周期！
sw  t2, 12(a0)
lw  t3, 8(a0)
add t4, t0, t3    # Load-Use 冒险（依赖 t3）→ 停顿 1 周期！
sw  t4, 16(a0)
```
- **指令重排版本（把 `lw t3, 8(a0)` 提前到 `lw t1` 之后，0 停顿！）**：
```riscv
lw  t0, 0(a0)
lw  t1, 4(a0)
lw  t3, 8(a0)     # 填入 t1 的 Load 延迟槽！与 t0, t1 均无依赖
add t2, t0, t1    # 此时 t1 已过 MEM，WB→EX 转发，0 停顿！
sw  t2, 12(a0)    # 填入 t3 的延迟间隔
add t4, t0, t3    # 此时 t3 已写回，0 停顿！
sw  t4, 16(a0)
```
结果：指令数不变（仍为 7 条），但彻底消除了 2 个停顿周期！

---

### 3.4 控制冒险（Control Hazards）

**控制冒险**发生于条件分支（B-Type）和无条件跳转（`jal`/`jalr`）指令。流水线在取指后必须立刻在下一周期取下一条指令，但此时尚不知道分支是否跳转以及目标地址。

在 CS61C 的标准五级流水线中，`beq` 直到第 4 周期（`MEM` 阶段）才确定 `PCSel` 并更新 PC。此时后续的 **3 条指令**（`sub`, `or`, `xor`）已经进入 `EX`、`ID`、`IF` 阶段：

| Instruction | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 |
| :--- | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: |
| `beq t0, t1, Label` | IF | ID | EX | **M** | WB | | | | |
| `sub t2, s0, t0` | | IF | ID | EX | (M) | (WB) | | | |
| `or  t6, a0, t0` | | | IF | ID | (EX) | (M) | (WB) | | |
| `xor t5, t1, s0` | | | | IF | (ID) | (EX) | (M) | (WB) | |
| `Label: sw s0, 8(t3)` | | | | | **IF** | ID | EX | M | WB |

#### 方案 1：遇分支即停顿（Stall on Branch）
只要在 `ID` 阶段译码出分支指令，就无条件停顿流水线直到 `MEM` 阶段结果出炉。
- **代价**：无论分支是否跳转，每条分支指令都固定损失 **3 个周期**（若分支密集则性能极差）。

#### 方案 2：静态预测“不跳转” + 错判清空（Assume Branch Not Taken + Flush）
CS61C 五级流水线的默认做法：先假设分支**不跳转**，继续顺序取指执行 `PC+4`；到第 4 周期（`MEM`）揭晓结果：
- **若实际未跳转（预测命中）**：流水线全速运行，**0 周期惩罚**！
- **若实际跳转（预测失败）**：立即<strong>清空（Flush）</strong>当前处于 `IF`、`ID`、`EX` 的 3 条指令（将其转化为 NOP，确保不修改寄存器或内存），在第 5 周期从目标 `Label` 取指 → **3 周期惩罚**：

| Instruction | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 |
| :--- | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: |
| `beq t0, t1, Label` | IF | ID | EX | **M** | WB | | | | |
| `sub → nop` | | IF | ID | EX | – | – | | | |
| `or  → nop` | | | IF | ID | – | – | – | | |
| `xor → nop` | | | | IF | – | – | – | – | |
| `Label: sw s0, 8(t3)` | | | | | **IF** | ID | EX | M | WB |

> **注**：若在架构上将分支比较器与目标地址计算提前到 `EX` 甚至 `ID` 阶段（P&H 教材中的优化设计），则分支错判惩罚可从 3 周期降至 2 周期或 1 周期。考试时务必依据题干给定的流水线图（分支在哪个阶段确定 `PCSel`）来数惩罚周期！

#### 方案 3：静态与动态分支预测（Branch Prediction）及惩罚计算

- **静态分支预测（Static Prediction）**：程序运行前固定规则，如“总是预测不跳转”、或“向后分支（循环）预测跳转，向前分支（if）预测不跳转”。
- **动态分支预测（Dynamic Prediction）**：硬件根据每条分支指令在运行时的历史行为（如 1-bit / 2-bit 分支预测缓冲器 BTB/BHT）动态调整预测，循环中准确率可达 90%~99%。
- **平均 CPI 与分支惩罚计算公式（考试高频）**：

$$
\text{CPI}_{\text{actual}} = \text{CPI}_{\text{ideal}} + \text{BranchFreq} \times \text{MispredictRate} \times \text{BranchPenalty}
$$

  - *例*：理想 $\text{CPI}=1$，程序中 20% 为分支指令，采用“预测不跳转”且实际跳转率（即错判率）为 60%，分支惩罚为 3 周期，则实际 $\text{CPI} = 1 + 0.20 \times 0.60 \times 3 = 1.36$。

---

### 3.5 流水线冒险随堂自测题

1. **判断**：给寄存器堆配备 2 个读端口和 1 个写端口，就能解决两条指令同时读写**同一个**寄存器带来的冒险。
   - **错**。多端口只解决了**结构冒险**；若两条指令在同一周期读写同一寄存器，仍存在读到旧值的**数据冒险**（需靠先写后读、停顿或转发解决）。
2. **判断**：在没有转发和先写后读（双泵）的情况下，数据冒险通常会导致 3 个周期的停顿。
   - **对**。后续指令必须等待前一条指令走完 EX、MEM、WB 后才能安全读寄存器。
3. **判断**：所有数据冒险都能仅通过转发解决。
   - **错**。Load-Use 冒险因数据在 MEM 阶段结束才就绪，即使有转发也必须至少停顿 1 个周期（配合 `WB→EX` 转发）。
4. **判断**：停顿是解决控制冒险的唯一方法。
   - **错**。还可以使用分支预测（预测正确 0 停顿，预测错误再清空流水线）。

---

## 四、并行性能基础：Amdahl 定律、编译器优化与 DGEMM 演进

### 4.1 为什么转向并行？（功耗墙）

从 20 世纪 90 年代到 2000 年代初，提升处理器性能的主要手段是加深流水线并不断拉高主频。但功耗密度随频率急剧飙升（若按当时趋势外推，芯片热密度将逼近核反应堆甚至太阳表面），撞上了**功耗墙（Power Wall）**，加之摩尔定律放缓，产业界被迫转向**软硬件并行化**（多核、SIMD）。

![处理器功耗密度预测趋势](/blog-assets/cs61c/parallel-performance/power-density-prediction.webp)

---

### 4.2 Amdahl 定律（Amdahl's Law）

> **常见性能陷阱**：误以为把系统的某一部分提速 $k$ 倍，就能让整体性能也提升 $k$ 倍。事实上，整体收益受限于**该部分占原执行时间的比例**。

#### 公式推导

设原程序执行时间为 $T_{\text{old}}$，其中受优化影响的部分耗时 $T_{\text{affected}}$，不受影响（串行）的部分耗时 $T_{\text{unaffected}}$，优化部分的加速倍数为 $S$（$\text{factor}_{\text{improvement}}$）：

$$
T_{\text{new}} = \frac{T_{\text{affected}}}{S} + T_{\text{unaffected}}
$$

定义优化后的总加速比（Speedup）：

$$
\text{Speedup} = \frac{T_{\text{old}}}{T_{\text{new}}}
$$

设可优化部分占原执行时间的比例为 $f$（$\text{frac}_{\text{optimized}}$），不可优化（串行）比例为 $s = 1 - f$，则有 **Amdahl 定律标准公式**：

$$
\text{Speedup} = \frac{1}{(1 - f) + \dfrac{f}{S}} = \frac{1}{s + \dfrac{1 - s}{S}}
$$

#### 理论极限（“令人心碎的定律”）

假设使用 $P$ 个处理器对可并行部分实现理想 $P$ 倍加速（$S = P$）：

$$
\text{Speedup}(P) = \frac{1}{s + \dfrac{1 - s}{P}} \xrightarrow{P \to \infty} \frac{1}{s}
$$

即使拥有无限多个处理器（$P \to \infty$），程序的最大加速比也**永远无法超过 $\frac{1}{s}$**（串行比例的倒数）！例如只要有 10% 的代码必须串行（$s = 0.1$），无论多少核，最高加速比都达不到 10 倍。

![Amdahl 定律加速比与处理器核心数曲线](/blog-assets/cs61c/parallel-performance/amdahl-plot.webp)

#### 经典计算例题

1. **例题 1**：某程序有 $1/3$ 的执行时间可通过多线程提速 2 倍，求整体加速比。
   - $f = 1/3$，$S = 2$：
   $$
   \text{Speedup} = \frac{1}{(1 - 1/3) + \frac{1/3}{2}} = \frac{1}{2/3 + 1/6} = \frac{1}{5/6} = 1.2\times
   $$
2. **例题 2（Quick Check）**：现有 128 个处理器可将并行部分提速 128 倍。若想获得至少 **10 倍**整体加速，串行比例 $s$ 最多能占多少？（选项：A. 50% / B. 15% / C. 10% / D. 9%）
   - 解不等式 $\frac{1}{s + \frac{1-s}{128}} \ge 10 \implies s + \frac{1-s}{128} \le 0.1 \implies 127s + 1 \le 12.8 \implies s \le \frac{11.8}{127} \approx 9.29\%$。
   - 当 $s = 10\%$ 时加速比仅 $9.34 < 10$；选 **D（9%）**（此时加速比约 $10.29\times$）。

---

### 4.3 顺序程序优化与编译器优化

在贸然引入复杂并行化之前，应先理解单核顺序程序的优化手段与操作开销层级。

#### 四类操作的典型开销层级（从慢到快）

1. **I/O 操作**（磁盘读写、`printf`）：极慢（毫秒级，避免在性能测试循环内打印）。
2. **内存访存（Memory Operations）**：约 3~100 时钟周期。**在绝大多数程序中，优化内存访问（提升缓存命中率）带来的收益远大于减少指令数！**
3. **分支与跳转（Branch / Jump）**：受控制冒险影响，慢于算术运算。
4. **算术运算（Arithmetic）**：最快，理想仅 1 周期。

#### 核心顺序优化技术

- **`register` 关键字**：向编译器建议将高频变量（如循环计数器、累加器、指针）放入寄存器而非栈内存。注意这只是“建议”，编译器可忽略；在寄存器数量较少的架构（如 x86-64 仅 16 个通用寄存器，RISC-V 有 32 个）或 `-O0` 下效果显著。
- **循环展开（Loop Unrolling）**：每次迭代完成多步（如步长 `i += 4`），减少分支指令数量与循环控制开销，但需处理末尾不足一组的**尾项（Tail Case）**。缺点是增大可执行文件体积、降低可读性，且 `-O3` 编译器常会自动做。
- **函数内联（Function Inlining / `inline`）**：在调用处直接展开函数体，消除函数调用约定（Calling Convention）的栈帧压栈/出栈与跳转开销。
- **缓存分块（Cache Blocking / Tiling）与矩阵转置**：重构数据访问模式以最大化空间与时间局部性。**编译器无法替程序员改变算法或自动做分块**，必须由程序员显式设计。

#### GCC 编译器优化级别

| 选项 | 含义与特点 |
| :--- | :--- |
| `-O0` | 默认级别，不优化，编译最快，便于调试 |
| `-Og` | **调试推荐级别**：启用不影响调试体验的 `-O1` 优化 |
| `-O1` | 基础优化（减少代码体积与执行时间，如合并栈调整、重排基本块） |
| `-O2` | **工程推荐级别**：启用几乎所有不涉及空间换时间的优化（函数对齐、启发式内联等） |
| `-O3` | 激进优化（循环交换、循环展开与融合、自动向量化等），可能增大代码体积，有时反而不如 `-O2` |

> **Don Knuth 名言**：“过早优化是万恶之源（Premature optimization is the root of all evil）”——不要在非关键路径浪费时间，但绝不要放过那决定性能的关键 3% 代码。

---

### 4.4 DGEMM 矩阵乘法基准与顺序优化脉络

CS61C 用 **DGEMM（Double-precision General Matrix Multiplication，双精度通用矩阵乘法 $C = A \times B$）** 作为贯通全章的性能基准（$512 \times 512$ 双精度方阵，**行主序 Row-Major Order** 存储在一维堆数组中）。

![DGEMM 行主序内存布局](/blog-assets/cs61c/parallel-performance/matmul-row-major.webp)

- **行主序索引公式**：矩阵 $A$ 第 $i$ 行第 $k$ 列位于 `A->data[i * A->ncols + k]`；矩阵 $B$ 第 $k$ 行第 $j$ 列位于 `B->data[k * B->ncols + j]`。
- **FLOPS（Floating Point Operations Per Second）**：每秒浮点运算次数（如 MFLOPS、GFLOPS），用于衡量浮点密集型程序的有效算力。
- **朴素 C 实现的核心缺陷**：内层循环 `k` 递增时，`A[i][k]` 步长为 1（空间局部性极好），但 `B[k][j]` 每次跳跃一整行（步长为 $N$），导致严重的**缓存缺失（Cache Miss）**！

**顺序优化演进实测对比（512×512 矩阵，单位：秒）**：

| 实现版本 | `-O0` | `-O1` | `-O2` | `-O3` | 关键原因分析 |
| :--- | :---: | :---: | :---: | :---: | :--- |
| Python 朴素循环 | 32.674 | — | — | — | 解释执行、动态类型开销巨大 |
| C 朴素 DGEMM | 0.769 | 0.194 | 0.197 | 0.194 | 静态类型 + 编译执行，比 Python 快 **40x+** |
| C + `register` 关键字 | 0.277 | 0.191 | 0.192 | 0.126 | 高频变量 `sum`/`k`/指针驻留寄存器，`-O0` 下提速 2.8x |
| C + 转置 $B$ (`B_T`) + `register` | 0.205 | 0.132 | 0.132 | 0.126 | 将列访问 `B[k][j]` 变为连续行访问 `B_T[j][k]`，大幅改善空间局部性（大矩阵收益更大） |
| Python NumPy | 0.00096 | — | — | — | 底层 C/Fortran 库综合运用 SIMD + 多线程 + 缓存分块，比朴素 C 快 **~800x** |

---

## 五、Flynn 分类与数据级并行（Flynn's Taxonomy & DLP / SIMD）

### 5.1 软件并发（Concurrency）vs 硬件并行（Parallelism）

| 硬件 \ 软件 | 顺序软件（Sequential） | 并发软件（Concurrent） |
| :--- | :--- | :--- |
| **串行硬件（Serial，单核）** | 单核运行朴素矩阵乘法 | 单核运行操作系统（时间片轮转） |
| **并行硬件（Parallel，多核）** | 现代笔记本运行单线程矩阵乘法 | 现代笔记本运行操作系统 |

- **并发（Concurrency）** 是软件层面的逻辑结构（多个任务交错推进，单核也能跑）；**并行（Parallelism）** 是硬件层面的物理同时执行。
- **“并行化程序”** 就是改写软件，使其能高效利用并行硬件（SIMD 或多核）。

---

### 5.2 Flynn 分类法（Flynn's Taxonomy）

按<strong>指令流（Instruction Streams）</strong>和<strong>数据流（Data Streams）</strong>的单/多组合，将计算机硬件分为四类：

| 指令流 \ 数据流 | 单数据流（Single Data） | 多数据流（Multiple Data） |
| :--- | :--- | :--- |
| **单指令流（Single Instruction）** | **SISD**：单核标量 CPU（单周期/五级流水线/超标量，编程模型串行） | **SIMD**：向量/SIMD 扩展（Intel SSE/AVX）、GPU，利用**数据级并行（DLP）** |
| **多指令流（Multiple Instruction）** | **MISD**：现代几乎不用（仅历史阵列处理器概念） | **MIMD**：多核处理器（Multicore）、数据中心/超算，利用**线程级并行（TLP）** |

- 现代计算机通常**同时采用 SIMD 和 MIMD**（多核 + 每核内置 SIMD 单元）。
- **SPMD（Single Program, Multiple Data，单程序多数据）**：现代 MIMD 并行编程的主流软件模型——只写一份程序，在多个处理器/线程上各自处理不同数据分片并通过同步协作。

---

### 5.3 SIMD 架构与数据级并行（Data-Level Parallelism, DLP）

**SIMD（单指令多数据）** 通过一条宽向量指令，在一个周期内对宽寄存器中打包（Packed）的多个独立数据元素同时执行相同运算。

![SIMD 向量加法 vs 标量加法](/blog-assets/cs61c/parallel-dlp/simd-add.webp)

![SIMD 宽寄存器多通道并行操作](/blog-assets/cs61c/parallel-dlp/simd-ops.webp)

#### SIMD 性能提升的三大来源
1. **摊薄取指与译码开销**：只需取指译码 1 次，即可完成 4/8/16 个数据的运算。
2. **数据通道相互独立**：各通道（Lane）之间无数据依赖，天然并行。
3. **高效大块连续访存（最主要收益！）**：利用空间局部性，一条加载/存储指令一次搬运一整块连续内存（如 128 位或 256 位）。

#### Intel x86 SIMD 扩展演进与寄存器宽度

| 扩展名称 | 推出年份 | 寄存器宽度 | 寄存器名 | 典型打包能力 |
| :--- | :---: | :---: | :---: | :--- |
| **MMX** | 1997 | 64 位 | `MM0–MM7` | 2 个 32 位整数等 |
| **SSE / SSE2** | 1999–2000 | 128 位 | `XMM0–XMM15` | 4 个 `float` / 4 个 `int32` / 2 个 `double` |
| **AVX / AVX2** | 2011 | 256 位 | `YMM0–YMM15` | 8 个 `float` / 8 个 `int32` / 4 个 `double` |
| **AVX-512** | 现代 | 512 位 | `ZMM0–ZMM31` | 16 个 `float` / 8 个 `double` |

> 向后兼容：旧 SSE 指令操作 256 位 `YMM` 寄存器的低 128 位（`XMM`）。

![SSE 128 位与 AVX 256 位寄存器打包格式](/blog-assets/cs61c/parallel-dlp/intel-simd-regs.webp)

#### SIMD 的固有局限性
- 仍然只有一个 PC，**无法向量化分支与跳转指令**；
- 无法对同一向量内的不同元素执行不同运算；
- **只能高效加载/存储连续内存块**（区别于支持分散/聚集访存的传统向量机）；
- 宽寄存器和专用硬件电路成本高，部分宽指令 CPI 高于标量指令。

---

### 5.4 Intel Intrinsics 核心思想与编程规范

**Intel Intrinsics** 是在 C 语言中直接调用底层 SIMD 汇编指令的内联函数接口（与汇编指令几乎一一对应，无需手写汇编）。

#### 命名规范（考试必会解读）

格式：**`_mm<寄存器位宽>_<操作名>_<数据类型>`**（128 位 SSE 省略位宽写 `_mm_`；256 位 AVX 写 `_mm256_`；512 位写 `_mm512_`）。

![Intel Intrinsics 命名规则图解](/blog-assets/cs61c/parallel-dlp/intrinsics-format.webp)

- **数据类型**：
  - 寄存器变量类型：`__m128` / `__m128d` / `__m128i`（128 位 float / double / int）；`__m256` / `__m256d` / `__m256i`（256 位）。
  - 后缀含义：`ps` = packed single (`float`)；`pd` = packed double (`double`)；`epi32` = extended packed 32-bit int；`si128` = 128-bit integer。
- **常用 Intrinsics 速查**：

| 抽象伪代码 | Intel Intrinsic | 功能说明 |
| :--- | :--- | :--- |
| `vec_load(p)` | `_mm_loadu_si128((__m128i*)p)` / `_mm256_load_pd(p)` | 从内存加载 4 个 `int`（128b）或 4 个 `double`（256b） |
| `vec_store(dst, v)` | `_mm_storeu_si128((__m128i*)dst, v)` / `_mm256_store_pd(dst, v)` | 将向量写回内存 |
| `vec_setnum(0)` | `_mm_setzero_si128()` | 生成全 0 向量 |
| `vec_setnum(val)` | `_mm256_set1_pd(val)` / `_mm256_broadcast_sd(p)` | 将单个标量广播填充到向量每个通道 |
| `vec_add(a, b)` | `_mm_add_epi32(a, b)` / `_mm256_add_pd(a, b)` | 逐元素向量加法 |
| `vec_fmadd(a, b, c)` | `_mm256_fmadd_pd(a, b, c)` | 融合乘加 $a \times b + c$（FMA） |

#### 经典例题：SSE 数组求和与两大考点

```c
int arr[8] = {3, 1, 4, 1, 5, 9, 2, 6};
__m128i sum_sse = _mm_setzero_si128();              // {0, 0, 0, 0}
sum_sse = _mm_add_epi32(sum_sse, _mm_loadu_si128((__m128i *) arr));     // {3, 1, 4, 1}
sum_sse = _mm_add_epi32(sum_sse, _mm_loadu_si128((__m128i *) (arr+4))); // {8, 10, 6, 7}

int tmp_arr[4];
_mm_storeu_si128((__m128i *) tmp_arr, sum_sse);
int sum = tmp_arr[0] + tmp_arr[1] + tmp_arr[2] + tmp_arr[3]; // 标量规约求和 = 31
```

- **考点 1：为什么最后一步 `tmp_arr[0]+...+tmp_arr[3]` 不能直接用纯 SIMD 通道运算完成？**
  - 因为对向量内部元素做累加求和（水平规约）时，各通道之间**存在依赖而非独立**，违背了纯 SIMD 各通道独立并行运算的模型，需存回数组后用标量 C 相加。
- **考点 2：`loadu` / `storeu` 中的 `u` 是什么意思？**
  - `u` 代表 **unaligned（非对齐）**。`_mm_load_si128` 要求内存地址必须 16 字节对齐（AVX 要求 32 字节对齐），否则会触发通用保护异常（崩溃）；`loadu` 支持任意地址，更灵活但略慢。

#### SIMD 编程四大常见错误（必记）
1. 试图直接用指针强转/下标访问 SIMD 寄存器内的某个 32 位片段（寄存器不在内存中，必须显式 `store` 到数组再读）。
2. 对未对齐的地址误用 `_mm_load` / `_mm_store`（应使用 `loadu`/`storeu` 或 `aligned_alloc` 对齐分配）。
3. **忘记处理尾项（Tail Case）**：当数组长度 $N$ 不是向量宽度（如 4）的整数倍时，主循环 `i < N / 4 * 4` 结束后必须补一个标量循环处理剩余的 $N \bmod 4$ 个元素！
4. 声明过多 SIMD 寄存器变量（或开 SIMD 寄存器数组），导致寄存器溢出频繁读写栈内存，严重拖慢性能。

---

### 5.5 DGEMM 的 SIMD 优化演进

1. **朴素 SIMD DGEMM**：直接用 256 位 AVX 寄存器（每次 4 个 `double`），`-O0` 下 `0.417s`，开启 `-O1` 后骤降至 `0.048s`。
2. **转置 SIMD DGEMM**：先转置 $B$ 为 `B_T`，再按行连续加载 `A` 和 `B_T` 各 4 个 `double` 做乘加（外加尾项循环），`-O1` 下 `0.032s`。
3. **分块 Tiled SIMD DGEMM**：结合缓存分块（`BLOCKSIZE` 子矩阵），每次将标量 $A_{ik}$ 广播为 4 元素向量，与 $B$ 的第 $k$ 行连续 4 个元素做 `fmadd`，同时累加更新 $C_{i, j..j+3}$ 四个结果元素。`-O1` 下 `0.033s`，在大矩阵上缓存复用优势极其明显。

![分块 Tiled SIMD 矩阵乘法原理图](/blog-assets/cs61c/parallel-dlp/dgemm-simd-block.webp)

---

## 六、线程级并行、OpenMP 与同步一致性（TLP & Coherence）

### 6.1 MIMD 多核处理器与共享内存模型

**多核处理器（Multicore Processor）** 在单颗芯片上集成多个独立核心（Core），支持两种主要场景：
- **单任务划分（Partition Work）**：将单个大任务（如 DGEMM）切分到多个核心协同完成（本课程重点）；
- **作业级并行（Job-Level / Process-Level Parallelism）**：各核心运行互不相关的进程（如浏览器、视频、Web 请求）。

#### 多核共享内存执行模型（SMP）

![多核共享内存处理器架构图](/blog-assets/cs61c/parallel-tlp/multicore-model.webp)

1. **独立执行流**：每个核心拥有自己的数据通路（PC、寄存器堆、ALU、控制单元）以及**私有的 L1 和 L2 缓存**。
2. **共享内存模型（Shared Memory Model）**：所有核心共享同一物理地址空间（主存 DRAM，通常也共享 L3 缓存）和 I/O 接口。
   - **优点**：核心间可直接通过读写共享内存变量通信，只需一份主存。
   - **缺点**：跨核通信经过慢速主存/总线开销大；需要复杂的<strong>同步（Synchronization）</strong>与<strong>缓存一致性（Cache Coherence）</strong>机制，且同步串行化最终受 Amdahl 定律限制。

---

### 6.2 线程模型（Threads）

- **进程（Process）**：正在运行的程序实例，拥有独立地址空间，可包含一个或多个并发执行的**线程（Thread，单一指令流）**。
- **线程的私有状态 vs 共享状态**：
  - **每个线程私有**：自己的**寄存器值（含栈指针 `sp`）**、自己的**程序计数器（PC）**、自己的**栈帧（Stack）**。
  - **同进程线程共享**：**代码段（Text）、全局/静态变量、堆内存（Heap）**。

![单线程进程 vs 多线程进程状态对比](/blog-assets/cs61c/parallel-tlp/single-v-multi-thread.webp)

#### Fork-Join 执行模型
1. 主线程（Main Thread）顺序执行直到遇到并行区；
2. **Fork（分叉）**：主线程派生出一组子线程并行执行任务；
3. **Join（汇合）**：所有子线程完成后在屏障处同步并终止，控制权交回主线程继续顺序执行。

![Fork-Join 并行执行模型](/blog-assets/cs61c/parallel-tlp/fork-join-model.webp)

#### 软件线程、硬件线程与上下文切换
- **软件线程（Software Thread）**：程序创建的逻辑执行流。
- **硬件线程（Hardware Thread / Logical CPU）**：CPU 核心上能实际同时活跃执行指令的硬件上下文。
- **操作系统上下文切换（Context Switch）**：当软件线程数远超硬件线程数时，OS 通过时间片轮转（如每 1 ms 定时器中断）或在线程阻塞（缓存缺失、磁盘/网络 I/O）时进行切换：
  1. 中断当前软件线程，将其寄存器、PC、栈指针保存到内存（同进程线程共享页表/内存映射，无需切换地址空间）；
  2. 将下一个软件线程的状态加载到硬件寄存器和 PC 中继续执行。
- **硬件多线程（Hardware Multithreading / Intel 超线程 Hyperthreading）**：单个物理核心配备多套 PC 和寄存器堆（多个**逻辑 CPU**），共享 ALU 和缓存。当一个硬件线程因缓存缺失停顿时，可零 OS 开销迅速切换至另一个硬件线程执行。例如 6 物理核心 × 2 线程/核 = 12 个逻辑 CPU。

![硬件多线程单核架构示意图](/blog-assets/cs61c/parallel-tlp/hardware-multithreading.webp)

---

### 6.3 OpenMP 并行编程核心指令与例题

**OpenMP（Open Multi-Processing）** 是基于 **Fork-Join 共享内存模型**的 C/C++/Fortran 并行编程标准，通过编译器指示符（`#pragma`）扩展语言（不支持 OpenMP 的编译器会自动忽略 `#pragma`，从而无缝退化为串行程序）。
- 头文件与编译选项：`#include <omp.h>`，`gcc -fopenmp foo.c`。

#### 核心函数与变量作用域规则

| 函数 / 指令 | 作用 |
| :--- | :--- |
| `#pragma omp parallel` | 声明并行区：每个线程**完整执行一份**代码块内的代码 |
| `#pragma omp parallel for` | **任务划分（Worksharing）**：将紧随其后的 `for` 循环迭代自动分块分配给各线程 |
| `omp_set_num_threads(x)` | 在并行区外设置线程数（默认等于机器最大硬件线程数） |
| `omp_get_num_threads()` | 获取当前并行区的总线程数 |
| `omp_get_thread_num()` | 获取当前线程编号 `tid`（$0$ 到 $N-1$，主线程为 `0`） |
| `omp_get_wtime()` | 获取墙钟时间（Wall Time，秒）。**注意**：多线程计时绝不能用 `<time.h>` 的 `clock()`，因为 Linux 下 `clock()` 累加所有线程的 CPU 时间，会严重高估耗时！ |

- **变量作用域（必考）**：
  - **共享变量（Shared）**：在并行区**外部**声明的变量、堆分配内存（`malloc`）、静态变量，默认所有线程共享同一份。
  - **私有变量（Private）**：在并行区**内部**声明的变量（分配在各线程私有栈上），或通过 `private(var)` 子句显式声明的变量，以及 `parallel for` 的循环控制变量 `i`。

#### 数组遍历的 5 种 OpenMP 写法对比（高频考点）

设 12 个线程遍历长度为 `LENGTH` 的数组 `arr`：
1. **仅写 `#pragma omp parallel` 包裹整个 `for (i=0; i<LENGTH; i++)`**：**错误/浪费！** 12 个线程把整个数组重复赋值了 12 遍。
2. **手动交错步长 `for (i=tid; i<LENGTH; i+=num_threads)`**：线程 0 访问 0, 12, 24…，线程 1 访问 1, 13, 25…。虽然分工了，但**内存访问不连续且易引发缓存伪共享**，性能较差。
3. **手动连续分块 `start = tid*L/N; end = (tid+1)*L/N`**：每线程处理连续一大块，空间局部性极佳。
4. **`#pragma omp parallel` 内嵌套 `#pragma omp for`** / **5. 合并写法 `#pragma omp parallel for`**：与写法 3 等价，由 OpenMP 运行时自动分块划分，最简洁规范。

#### 经典例题：数值积分求 $\pi$ 与 `reduction` 子句

利用黎曼和近似计算 $\pi = \int_0^1 \frac{4.0}{1+x^2}\,dx \approx \sum_{i=0}^{N-1} \frac{4.0}{1+x_i^2} \Delta x$：

- **错误并行写法（直接加 `#pragma omp parallel for` 累加共享 `sum`）**：多个线程同时读写共享变量 `sum += ...`，触发严重**数据竞争**，结果错误！
- **修正方案 A：线程局部数组 `sum[NUM_THREADS]`**（每个线程累加到 `sum[tid]`，并行区结束后主线程再汇总）—— 消除了数据竞争，但 `sum[0]`、`sum[1]` 等相邻元素位于同一缓存行，会引发<strong>伪共享（False Sharing）</strong>降低性能！
- **修正方案 B（最佳实践）：`reduction` 规约子句**：
```c
double sum = 0.0;
#pragma omp parallel for reduction(+:sum)
for (int i = 0; i < num_steps; i++) {
    double x = (i + 0.5) * step;
    sum += 4.0 * step / (1.0 + x * x);
}
```
  - **原理**：OpenMP 为每个线程创建一份私有的 `sum` 副本（按运算符 `+` 初始化为 `0`），循环结束后自动将所有线程的私有副本安全累加到外部共享变量 `sum` 中——**既无数据竞争、无伪共享，也避免了临界区串行化开销**！

---

### 6.4 数据竞争（Data Race）与临界区（Critical Section）

#### 数据竞争的三大判定条件（必背）

当两个内存访问同时满足以下三条时，构成**数据竞争（Data Race）**：
1. 来自**不同的线程**，访问**同一个内存地址**；
2. 至少有一个是**写操作（Write）**；
3. 二者之间没有同步约束（交错/先后紧邻发生）。

> **概念区分**：**数据竞争（Data Race）≠ 数据冒险（Data Hazard）**！数据冒险是单线程内流水线指令重叠引起的（单周期 CPU 没有数据冒险）；数据竞争是多线程指令交错执行引起的，**即使在单周期 CPU 上也会发生**。形式化而言，只有当任意合法线程交错顺序都产生相同结果时，多线程程序才算正确。

#### 经典例题：4 线程并发执行 `x += 1`

共享变量 `int x = 0;`，4 个线程同时执行 `x += 1;`（对应 3 条 RISC-V 汇编：`lw t0, 0(sp)` → `addi t0, t0, 1` → `sw t0, 0(sp)`，各线程拥有私有 `t0`）：
- **情况 1（完全顺序）**：线程 1 读 0 写 1 → 线程 2 读 1 写 2 → 线程 3 读 2 写 3 → 线程 4 读 3 写 4 → 最终 `x = 4`。
- **情况 2（完全交错）**：4 个线程全先执行 `lw` 都读到 `0`，再各自 `sw` 写回 `1` → 最终 `x = 1`。
- **结论**：最终 `x` 可能是 **1、2、3、4 中的任意值**！

#### OpenMP 同步原语：`critical` 与 `barrier`

- **`#pragma omp critical`**：定义**临界区（Critical Section）**——同一时刻最多只允许**一个线程**进入执行该代码块，其他线程在入口排队等待。
- **`#pragma omp barrier`**：路障同步——所有线程必须全部到达此处后，才能继续向下执行。

```c
#pragma omp parallel
{
    int tid = omp_get_thread_num();
    #pragma omp critical
    {
        x++; // 临界区内，x 的递增安全无竞争
    }
    printf("thread = %d, x = %d\n", tid, x); // 注意：printf 在临界区外！
    #pragma omp barrier
    if (tid == 0) printf("Total threads = %d\n", omp_get_num_threads());
}
```

- **Quick Check 1**：上述代码中 `printf` 打印出的 `x` 会按 1~12 顺序输出吗？
  - **不会！** 虽然 `x++` 在临界区内安全更新，但 `printf` 在临界区外，先加完的线程可能被挂起，后加完的线程反而先打印，且可能读到已被后续线程再次递增后的 `x` 值。
- **Quick Check 2**：为什么 OpenMP 版 DGEMM（`#pragma omp parallel for` 分配外层 `i`）**不需要** `#pragma omp critical`？
  - 检查内层循环所有访存：`sum` 是线程私有变量；`A[i][k]` 与 `B[k][j]` 均为**只读**（无写操作）；写 `C[i][j]` 时不同线程负责不同的行 `i`，写入的是**互不重叠的内存位置**，因此不存在数据竞争！
- **性能警示**：临界区本质上是把代码**串行化**。如果临界区过大，受 Amdahl 定律制约，多线程将失去加速效果甚至比单线程更慢！

---

### 6.5 缓存一致性（Cache Coherence）、MESI/MOESI 与伪共享

#### 缓存不一致问题

在共享内存多处理器（SMP）中，每个核心都有私有 L1/L2 缓存，通过共享总线连接主存。

![SMP 共享内存多处理器总线结构](/blog-assets/cs61c/parallel-tlp/smp.webp)

假设内存 `0x5000` 初始值为 `20`：
1. CPU 1 读 `0x5000` → 强制缺失，将 `20` 载入 CPU 1 缓存；
2. CPU 2 读 `0x5000` → 强制缺失，将 `20` 载入 CPU 2 缓存；
3. CPU 1 向 `0x5000` 写入 `40` → CPU 1 缓存更新为 `40`，但 **CPU 2 缓存中仍是过时的 `20`！**

![CPU 1 写入后导致 CPU 2 缓存数据过期](/blog-assets/cs61c/parallel-tlp/cache-coherence-2.webp)

**缓存一致性（Cache Coherence）定义**：若多个处理器缓存了同一共享内存区域的副本，则所有有效副本的值必须保持一致（读操作必须返回最近一次写入的值）。

#### 第四种缓存缺失：一致性缺失（Coherence Miss）

在单核的 **3C 缺失**（强制 Compulsory、容量 Capacity、冲突 Conflict）基础上，多核系统引入第 4 类缺失——**一致性缺失（Coherence Miss，又称通信缺失）**：当某核心写入共享数据时，协议使其他核心中该缓存块的副本失效；随后其他核心再次读写该失效块时触发的缓存缺失即一致性缺失（合称 **4C 模型**）。

#### 监听协议（Snooping Protocol，写无效 Write-Invalidate）

所有缓存控制器持续<strong>监听（Snoop）</strong>共享总线上的内存事务：
- 若监听到其他核心发起**读请求**且本缓存有副本：保持共享（若本副本是脏数据则负责提供最新数据）；
- 若监听到其他核心发起**写请求**且本缓存有副本：**立即将本缓存的副本标记为无效（Invalidate）**；
- 这样允许多个核心同时并发只读共享，同时保证写入核心拥有**独占权（Exclusive Access）**。

#### MESI / MOESI 状态机详解

每个缓存块维护一个状态标记：

| 状态 | 含义（MOESI 全集；MESI 为去掉 O 的四态） |
| :--- | :--- |
| **M（Modified，已修改）** | 数据最新但**脏（Dirty）**，仅本缓存持有副本，主存已过时；可直接写入；被替换或他核请求时需写回/供数 |
| **E（Exclusive，独占）** | 数据最新且**干净（Clean）**，仅本缓存持有副本，与主存一致；直接写入可无总线广播转入 **M**，被替换时无需写回主存 |
| **S（Shared，共享）** | 数据最新，其他缓存也可能有副本；**不可直接写入**，写入前必须在总线广播失效信号使他核副本变为 **I** |
| **I（Invalid，无效）** | 缓存块无效（不在缓存中），任何访问均触发缺失 |
| **O（Owned，拥有，MOESI 扩展）** | 数据最新但**脏**，其他缓存可同时持有处于 **S** 态的只读副本；由本缓存负责响应监听供数并在未来写回主存，实现了“脏共享”而不必立刻写回 DRAM |

#### 伪共享（False Sharing，高频考点！）

- **成因**：缓存一致性是以**整个缓存块（Cache Line，通常 64 字节）**为单位维护的！当两个线程分别高频写入**不同变量**（如线程 0 写 `sum[0]`，线程 1 写 `sum[1]`），但这两个变量恰好落在**同一个 64 字节缓存行**中时：
  - 线程 0 写 `sum[0]` → 触发写无效，作废线程 1 的整个缓存行；
  - 线程 1 写 `sum[1]` → 触发一致性缺失，重新拉取缓存行并作废线程 0 的缓存行；
  - 缓存行在两个核心之间疯狂“乒乓弹跳（Ping-Pong）”，导致性能灾难，尽管逻辑上根本没有数据竞争！
- **解决方法**：
  1. **使用线程私有局部变量**（或 OpenMP `reduction`），在循环内不写共享数组；
  2. **缓存行填充（Padding）**：在数组元素间填充空白字节（如 `double sum[NUM_THREADS][8]`，每行占满 64 字节），强行让不同线程写入的变量位于不同缓存行。

---

### 6.6 锁、死锁与硬件原子指令（Locks, Deadlock & AMOs）

#### 为什么需要锁与硬件原子支持？

以“室友买牛奶”为例：仅靠检查冰箱（无锁）或贴便利贴（检查便利贴 → 看冰箱 → 贴便利贴），两个室友仍可能在“检查”和“贴条”的间隙同时交错进入，结果买回两盒牛奶。

**锁（Lock，如自旋锁 Spinlock）** 提供两个操作：**获取锁（Acquire）** 与 **释放锁（Release）**，确保同一时刻最多只有一个线程进入临界区。

#### 死锁（Deadlock）与哲学家就餐问题

**死锁**是指多个线程互相持有对方所需的锁并无限等待，导致系统彻底停滞。
- **哲学家就餐问题（Dining Philosophers）**：若每位哲学家都先拿起左手边叉子，再等右手边叉子；当所有人同时拿起左叉时，无人能拿到右叉，全体永久死锁。
- 避免死锁需破坏循环等待（例如规定所有线程按统一顺序获取多把锁，或在高层优先使用 `critical`）。

![哲学家就餐问题示意图](/blog-assets/cs61c/parallel-tlp/dining-philosophers.webp)

#### 朴素 RISC-V 锁实现为何失败？

设 `s0` 指向锁地址（`0` = 未锁，`1` = 已锁）：
```riscv
# 错误的朴素自旋锁实现！
      li   t1, 1
try:  lw   t0, 0(s0)    # 1. Test：读取锁状态
      bnez t0, try      # 若已被锁则自旋
lock: sw   t1, 0(s0)    # 2. Set：写入 1 上锁
```
- **失败原因**：`lw`（Test）与 `sw`（Set）是两条独立指令，存在交错窗口！线程 1 和线程 2 可以**同时执行 `lw` 读到 `0`**，随后双双通过 `bnez` 并执行 `sw`，导致**两个线程同时以为自己拿到了锁**！

#### 硬件原子指令（Atomic Instructions）

**原子指令**保证其内部复合操作（如读-改-写）在硬件层面不可分割，其他任何线程/核心只能看到该操作完全发生之前或完全发生之后的状态。RISC-V 提供两种原子扩展实现锁：

##### 方案一：原子内存操作 AMO（`Zaamo` 扩展，`amoswap`）

指令格式：`amoinst rd, rs2, (rs1)` —— 原子地将 `Mem[rs1]` 读入 `rd`，用 `rs2` 与原值做运算（swap/add/and/or/xor/min/max），再将结果写回 `Mem[rs1]`。

```riscv
# 使用 amoswap 实现自旋锁（s0 为锁地址）
        li            t0, 1
try:    amoswap.w.aq  t0, t0, (s0)  # 原子交换 t0 与 Mem[s0]；旧锁值返回到 t0
        bnez          t0, try       # 若旧值为 1，说明别人正持有锁，继续自旋
locked: # 成功将 0 换成了 1，已获得锁！

# 释放锁
unlock: amoswap.w.rl  x0, x0, (s0)  # 原子将 0 写入 Mem[s0] 释放锁
```
- **缺点**：单条指令内既读内存又写内存，硬件数据通路实现复杂，可能拖慢时钟频率。

##### 方案二：加载保留 / 条件存储（`Zalrsc` 扩展，`lr` / `sc`）

用**一对协作指令**实现乐观原子性，避免单指令既读又写：
- **`lr rd, (rs1)`（Load-Reserved，加载保留）**：从 `Mem[rs1]` 加载值到 `rd`，并在硬件中对该地址登记一个**保留标记（Reservation）**。
- **`sc rd, rs2, (rs1)`（Store-Conditional，条件存储）**：
  - 若该地址的保留标记**仍然有效**（期间无其他核心修改该地址、无上下文切换中断），则将 `rs2` 写入 `Mem[rs1]`，并将状态寄存器 `rd` 置为 **`0`（成功）**；
  - 若保留标记**已失效**，则**不执行写入**，并将 `rd` 置为**非 `0`（失败）**。

```riscv
# 使用 lr/sc 实现自旋锁（s1 为锁地址）
        li   t2, 1
try:    lr.w t1, (s1)        # 加载锁状态并登记保留
        bne  t1, x0, try     # 若锁已被占（t1 != 0），继续自旋
        sc.w t0, t2, (s1)    # 尝试条件写入 1；成功则 t0=0，失败则 t0!=0
        bnez t0, try         # 若写入失败（中途被抢占），从头重试
locked: # 成功获取锁！

# 释放锁
unlock: sw   x0, 0(s1)       # 直接写 0 释放锁
```

---

### 6.7 DGEMM 终极并行优化全景汇总

将 **OpenMP 多核（MIMD）+ 分块缓存优化（Cache Blocking）+ AVX 向量化（SIMD）+ GCC 优化** 全部组合后（512×512 双精度矩阵，6 核 12 线程机器，单位：秒）：

| DGEMM 实现版本 | `-O0` | `-O1` | `-O2` | `-O3` | 核心技术 |
| :--- | :---: | :---: | :---: | :---: | :--- |
| 朴素 C（SISD） | 0.7687 | 0.1972 | 0.1975 | 0.1939 | 单核标量基线 |
| 朴素 SIMD（AVX） | 0.4166 | 0.0484 | 0.0500 | 0.0490 | DLP（4×double 向量） |
| 分块 Tiled SIMD | 0.3563 | 0.0334 | 0.0352 | 0.0370 | DLP + 缓存分块 |
| OpenMP 多线程（MIMD） | 0.1315 | 0.0508 | 0.0390 | 0.0467 | TLP（仅加一行 `#pragma omp parallel for`） |
| **OpenMP + 分块 Tiled SIMD** | **0.0696** | **0.0125** | **0.0126** | **0.0138** | **TLP + DLP + 缓存分块，相比 `-O0` 基线提速 >60x！** |

---

### 6.8 缓存一致性与同步随堂自测题

1. **判断**：使用写直达（Write-Through）缓存就能消除对缓存一致性协议的需求。
   - **错**。即使 CPU 1 写直达更新了主存，CPU 2 的私有缓存中仍然保留着旧副本；若无一致性协议使 CPU 2 的副本失效或更新，CPU 2 读到的仍是过时数据。
2. **判断**：处理器的每一条 Store 指令都必须去检查其他所有核心的缓存内容。
   - **错**。这正是 MESI/MOESI 协议的意义：若该块已处于 `M` 或 `E`（独占）状态，核心明确知道其他缓存没有副本，可直接静默写入，无需发总线请求。
3. **判断**：同一时刻只允许一个处理器缓存某个内存位置。
   - **错**。如果多个处理器只是**读取**该内存位置，它们可以同时持有处于 `S`（Shared）状态的只读副本，大幅提升并发读性能。
