---
title: "05 · 高速缓存与虚拟内存"
slug: cs61c-05-caches-and-virtual-memory
description: "存储层次与局部性、AMAT 与多级 Cache/CPI、TIO 划分与映射追踪、写/替换策略、3C 缺失与分块优化、页表、TLB 与缺页异常。"
pubDate: 2026-12-05
cover: "/blog-covers/cover-11.webp"
tags: ["CS61C","RISC-V","Cache","虚拟内存","TLB"]
category: "tech"
---
> 本复习笔记系统整合 CS61C `caches-intro`、`caches-ii`、`caches-iii` 与 `vm` 全部核心内容，涵盖存储器层次结构、AMAT 与 CPI 性能分析、Cache 映射与访存追踪、写策略与替换策略、3C 缺失与软硬件优化（含矩阵分块），以及虚拟内存、页表、TLB 与完整存储层次协同访存流程。

---

## 一、存储器层次结构与局部性原理

### 1.1 图书馆类比与存储器的核心目标

为什么大容量存储器一定很慢？可以用**图书馆找书**来类比：
1. **查目录（Catalog Search）**：馆藏越大，目录越庞大，检索耗时越长。
2. **取书往返（Round-Trip Retrieval）**：书库（Main Stacks）越大，物理距离越远，往返取书耗时越长。

电子存储器面临同样的物理限制（并叠加存储介质本身的延迟差异）。存储器架构的核心目标是制造一种**错觉（Illusion）**：**看起来像主存/磁盘一样大，但访问速度像寄存器一样快**。

在图书馆写报告时，你不会每看一句话就跑一趟书库，而是把当前最常用的几本书放在身边的<strong>书桌（Desk）</strong>上：
- **书桌** $\leftrightarrow$ **高速缓存（Cache）**：容量小、位置近、访问极快，存放当前正在使用的“工作集（Working Set）”。
- **主书库（Main Stacks）** $\leftrightarrow$ **主存（Main Memory / DRAM）**：容量大、包含全部数据，但访问代价高昂。

> **重要区别**：图书馆的书只有一本（借到桌上，书架上就没了）；而计算机中的 **Cache 保存的是主存数据的副本（Copy）**。同样地，主存中也保存着磁盘数据的副本。因此不同层级之间必须通过特定策略保持数据同步。

### 1.2 存储墙与存储器层次结构

随着工艺进步，处理器速度与 DRAM 访问速度之间的差距不断扩大，这一现象称为**处理器-DRAM 鸿沟（Processor-DRAM Gap）**或**存储墙（Memory Wall）**，是现代计算（尤其是 AI 负载）的主要性能瓶颈。

![处理器与 DRAM 性能鸿沟](/blog-assets/cs61c/caches-intro/graph-processor-dram-gap.webp)

通过构建**存储器层次结构（Memory Hierarchy）**，我们用少量高速、昂贵的器件靠近 CPU，用大容量、廉价的器件放在底层，兼顾速度、容量与成本：

![存储器层次结构金字塔](/blog-assets/cs61c/caches-intro/principle-of-locality-memory-hierarchy-pyramid.webp)

**各层级之间的管理主体：**
- **寄存器 $\leftrightarrow$ 主存**：由<strong>编译器（Compiler）</strong>通过 `load` / `store` 指令管理。
- **Cache $\leftrightarrow$ 主存**：由**高速缓存控制器（Cache Controller）硬件**自动管理，对软件透明。
- **主存 $\leftrightarrow$ 磁盘**：由<strong>操作系统（OS）与专用硬件（MMU）</strong>通过<strong>虚拟内存（Virtual Memory）</strong>协同管理；用户程序也可通过文件流显式管理。

### 1.3 存储介质特性对比（SRAM vs DRAM vs 辅存）

| 层级 | 典型硬件介质 | 特点与位置 | 典型延迟量级 |
| :--- | :--- | :--- | :--- |
| **高速缓存（Cache）** | **SRAM**（静态随机存取存储器，Static RAM） | 速度极快、成本高、集成度低（面积大）、无需刷新；通常集成在 CPU 芯片内部或紧邻 CPU | 1–10 周期（~0.5–5 ns） |
| **主存（Primary Storage）** | **DRAM**（动态随机存取存储器，Dynamic RAM） | 速度较慢、成本较低、密度高、需电容定时刷新；位于 CPU 外部独立芯片 | ~100–200 周期（~50–100 ns） |
| **辅存（Secondary Storage）** | **SSD**（固态硬盘）或 **HDD**（机械磁盘） | 容量极大、非易失性、单位字节成本最低，但延迟比 DRAM 慢约 4 个数量级 | 数百万周期（~1–10 ms） |

### 1.4 多级高速缓存（Multi-Level Caches）

现代 CPU 通常配置多级缓存（L1、L2、L3），每一级都是更低一层数据的子集副本：
- **L1 Cache（L1\$）**：直接嵌入 CPU 核心内部，通常拆分为**指令缓存 L1i**（即 RISC-V 数据通路中的 `IMEM`）和**数据缓存 L1d**（即 `DMEM`）。
  - 典型容量：几十到几百 KiB（例如 Apple M1 的 L1 为 128 KiB，8 路组相联，64B 块）。
  - 命中时间：$\le 1$ 个时钟周期。
  - 缺失率：1%–5%。
- **L2 Cache（L2\$）**：位于芯片上、紧邻 CPU 核心。
  - 典型容量：几 MiB 到几十 MiB（例如 Apple M1 的 L2 为 12 MiB，12 路组相联，128B 块）。
  - 命中时间：数个时钟周期。
  - 局部缺失率：10%–20%（通常高于 L1，见下文分析）。
- **L3 Cache（System Level Cache）**：通常由多个 CPU 核心共享。

> **二进制前缀换算例题**：若 `sysctl` 显示 `hw.l2cachesize: 4194304`（单位为字节），该 L2 Cache 容量是多少？
> $$
> 4194304\text{ B} = 2^{22}\text{ B} = 4 \times 2^{20}\text{ B} = 4\text{ MiB}
> $$
> （注意区分 IEC 二进制前缀 `KiB/MiB/GiB` $= 2^{10}/2^{20}/2^{30}$ 与十进制前缀 `KB/MB/GB` $= 10^3/10^6/10^9$。）

### 1.5 局部性原理（Principle of Locality）

程序不会以均等概率随机访问所有内存，高速缓存之所以有效，完全依赖于**局部性原理**：

| 属性 | 时间局部性（Temporal Locality） | 空间局部性（Spatial Locality） |
| :--- | :--- | :--- |
| **核心思想** | 如果某项数据刚被访问过，不久后很可能再次被访问。 | 如果某地址的数据刚被访问过，其**相邻地址**的数据不久后很可能被访问。 |
| **图书馆类比** | 刚查完的书留在书桌上不立刻还回书库。 | 借阅百科全书第 1 卷时，顺手把同一书架上的第 2 卷也拿回来。 |
| **硬件利用方式** | 将最近访问过的数据保留在靠近 CPU 的高速层级中（如 LRU 替换策略）。 | 以包含多个连续字节/字的<strong>块（Block）</strong>为单位从主存搬运到 Cache。 |

---

## 二、Cache 基本概念与性能计算（AMAT & CPI）

### 2.1 核心术语

- **缓存块 / 缓存行（Cache Block / Cache Line）**：主存与 Cache 之间数据传输的最小固定单位。块大小通常大于一个字（如 64B 或 128B），以利用空间局部性。
- **块大小（Block Size / Line Size）**：单个块中存放的数据字节数。
- **容量（Capacity / Cache Size）**：Cache 所能存放的**主存数据总字节数**：
  $$
  \text{Capacity} = \text{Number of Blocks} \times \text{Block Size}
  $$
  > **考点注意**：题目说“32B Cache”时，**只计算数据区容量**，不包含 Tag、Valid Bit、Dirty Bit、LRU 位等元数据（Metadata）。
- **标签（Tag）**：每个缓存条目（Cache Entry）附带的高位地址信息，用于识别当前块对应主存中的哪一片地址区域。
- **Cache 温度（Cache Temperatures）**：
  - **Cold（冷）**：Cache 刚启动，无当前程序的有效数据（Valid 位全为 0）。
  - **Warming（预热中）**：正在不断装入将要复用的数据。
  - **Warm（温）**：已开始有效工作，具备一定命中率。
  - **Hot（热）**：命中率极高，工作状态极佳。

### 2.2 有无 Cache 时的访存流程对比

以执行 `lw t0 0(t1)`（`t1 = 0x12F0`，主存 `0x12F0` 处存放字 `1234`）为例：

![引入 Cache 后的冯·诺依曼架构](/blog-assets/cs61c/caches-ii/von-neumann-cache.webp)

- **无 Cache**：CPU 发地址 `0x12F0` 给主存 $\to$ 主存读出 `1234` 并返回 CPU $\to$ 写入 `t0`。
- **有 Cache**：
  1. CPU 向 Cache 发送地址 `0x12F0`。
  2. Cache 检查是否存有该地址的数据副本：
     - **缓存命中（Cache Hit）**：匹配成功，直接从 Cache 读出 `1234`。
     - **缓存缺失（Cache Miss）**：未命中，Cache 向主存请求 `0x12F0` $\to$ 主存读出包含 `0x12F0` 的**整个块**发给 Cache $\to$ Cache 替换某个旧块并存入新块 $\to$ 从新块中读出 `1234`。
  3. Cache 将 `1234` 返回给 CPU，加载进寄存器 `t0`。

### 2.3 性能指标与平均访存时间（AMAT）

| 访存结果 | 比率指标 | 时间指标 |
| :--- | :--- | :--- |
| **缓存命中（Cache Hit）** | **命中率（Hit Rate）**：命中次数占总访存次数的比例 | **命中时间（Hit Time, $T_{\text{hit}}$）**：访问 Cache 的延迟（**包含**判断是否命中的时间） |
| **缓存缺失（Cache Miss）** | **缺失率（Miss Rate）**：$1 - \text{Hit Rate}$ | **缺失惩罚（Miss Penalty, $T_{\text{miss}}$）**：从下级存储器取出对应块并替换进当前 Cache 所需的额外时间 |

<strong>平均访存时间（Average Memory Access Time, AMAT）</strong>公式：
$$
\text{AMAT} = \text{Hit Time} + \text{Miss Rate} \times \text{Miss Penalty}
$$

**课程核心约定（务必牢记）：**
1. 发生 **Cache Miss** 时，总访存耗时为 **Hit Time + Miss Penalty**（因为必须先查 Cache 才知道缺失，然后再付出 Miss Penalty）。
2. 下级 Cache（如 L2）的缺失率默认指**局部缺失率（Local Miss Rate）**，即在 L1 缺失的请求中，在 L2 也缺失的比例。

#### 例题 1：单级 L1 Cache 的 AMAT

![单级 L1 Cache 结构](/blog-assets/cs61c/caches-intro/amat-l1-only.webp)

已知：L1 Hit Time = 1 cycle，L1 Miss Rate = 5%，L1 Miss Penalty = 200 cycles。
$$
\text{AMAT} = 1 + 0.05 \times 200 = 11\text{ cycles}
$$
从概率树理解：95% 的情况耗时 1 周期；5% 的情况耗时 $1 + 200 = 201$ 周期。验证：$0.95 \times 1 + 0.05 \times 201 = 0.95 + 10.05 = 11$ 周期。

![单级 L1 Cache 概率树](/blog-assets/cs61c/caches-intro/amat-l1-only-tree.webp)

#### 例题 2：多级（L1 + L2）Cache 的嵌套 AMAT

![两级 L1+L2 Cache 结构](/blog-assets/cs61c/caches-intro/amat-l1-l2.webp)

在例题 1 基础上插入 L2 Cache：L1 Hit Time = 1 cycle，L1 Miss Rate = 5%，L2 Hit Time = 5 cycles，L2 Miss Rate = 15%，L2 Miss Penalty = 200 cycles。

递归套用 AMAT 公式（L1 的平均 Miss Penalty 即为 L2 的 AMAT）：
$$
\begin{aligned}
\text{AMAT} &= \text{L1 Hit Time} + \text{L1 Miss Rate} \times (\text{L2 Hit Time} + \text{L2 Miss Rate} \times \text{L2 Miss Penalty}) \\
&= 1 + 0.05 \times (5 + 0.15 \times 200) \\
&= 1 + 0.05 \times 35 = 2.75\text{ cycles}
\end{aligned}
$$
相比仅用 L1 Cache（11 cycles），加入 L2 Cache 后平均访存速度提升了 **4 倍**！

![两级 L1+L2 Cache 概率树](/blog-assets/cs61c/caches-intro/amat-l1-l2-tree.webp)

#### 局部缺失率 vs 全局缺失率

在多级缓存中，区分两种缺失率概念（考试高频考点）：
- **局部缺失率（Local Miss Rate）**：某一级 Cache 的缺失次数 $\div$ **到达该级 Cache 的访存次数**。
  - 上例中：$\text{Local MR}_{L1} = 5\%$，$\text{Local MR}_{L2} = 15\%$。
- **全局缺失率（Global Miss Rate）**：某一级 Cache 的缺失次数 $\div$ **CPU 发出的总访存次数**。
  - 上例中：$\text{Global MR}_{L1} = 5\%$，$\text{Global MR}_{L2} = \text{Local MR}_{L1} \times \text{Local MR}_{L2} = 5\% \times 15\% = 0.75\%$。
- 用全局缺失率展开 AMAT 等价于：
  $$
  \text{AMAT} = T_{\text{hit}, L1} + \text{Global MR}_{L1} \times T_{\text{hit}, L2} + \text{Global MR}_{L2} \times T_{\text{miss}, L2}
  $$

> **思考：为什么 L2 的局部缺失率（10%–20%）通常比 L1（1%–5%）更高？**
> 因为 L1 已经过滤掉了绝大多数具有良好时间局部性的“简单”访存；到达 L2 的请求全部是在 L1 中缺失的“困难”访存。此外，L1 数据通常是 L2 数据的子集，若访存模式在大量不同地址间跳跃，L2 依然会频繁缺失。

### 2.4 结合性能铁律（Iron Law）计算实际 CPI

处理器性能铁律：
$$
\text{CPU Time} = \text{Instruction Count} \times \text{CPI} \times \text{Clock Cycle Time}
$$

当考虑 Cache 缺失导致的流水线停顿（Memory Stall Cycles）时，实际 CPI 为：
$$
\text{CPI}_{\text{actual}} = \text{CPI}_{\text{ideal}} + \text{Memory Stall Cycles per Instruction}
$$

其中，由于每条指令在 IF 阶段都需访问一次指令缓存（L1i / IMEM），而只有 `load`/`store` 指令（占比 $f_{\text{mem}}$）会在 MEM 阶段访问数据缓存（L1d / DMEM），因此：
$$
\text{Memory Stall Cycles per Instruction} = 1 \times \text{MR}_{I\$} \times \text{MP}_{I\$} + f_{\text{mem}} \times \text{MR}_{D\$} \times \text{MP}_{D\$}
$$

> **经典 CPI 计算例题**：某处理器理想 $\text{CPI}_{\text{ideal}} = 2$，指令缓存 L1i 缺失率 2%，数据缓存 L1d 缺失率 4%，程序中 36% 的指令为访存指令（`load`/`store`），两者的缺失惩罚均为 100 周期。求实际 CPI 及与理想情况的性能比。
> - 指令缺失停顿：$1 \times 0.02 \times 100 = 2.0\text{ cycles/instr}$
> - 数据缺失停顿：$0.36 \times 0.04 \times 100 = 1.44\text{ cycles/instr}$
> - 实际 $\text{CPI} = 2 + 2.0 + 1.44 = 5.44$（比理想情况慢 $5.44 / 2 = 2.72$ 倍）。
> - 若 L1i/L1d 命中时间已被计入时钟周期（1 cycle），注意不要重复加 Hit Time；若题目给出 AMAT，则每条指令平均访存总开销（含 Hit Time）需按题意看 $\text{CPI}_{\text{ideal}}$ 是否已包含命中周期。

---

## 三、Cache 组织结构、地址划分与四大设计策略

设计任何一级存储器层次结构（包括 Cache 与虚拟内存）都围绕**四个核心问题**：
1. **放置策略（Placement Policy）**：主存中的一个块可以放在 Cache 的哪些位置？（决定**相联度 Associativity**）
2. **识别方法（Identification）**：如何判断所需的块是否在 Cache 中？
3. **替换策略（Replacement Policy）**：发生缺失且位置已满时，驱逐哪一个旧块？
4. **写策略（Write Policy）**：执行写操作（`store`）时如何同步 Cache 与下级存储器？

### 3.1 地址划分公式（TIO：Tag / Index / Offset）

内存按字节寻址（Byte-Addressable）。一个内存字节地址可先拆分为**块地址（Block Address）**和**块内偏移（Block Offset）**；对于直接映射和组相联缓存，块地址进一步拆分为**标签（Tag）**和**组索引（Index）**：

![字节地址拆分为 Tag、Index、Offset](/blog-assets/cs61c/caches-ii/tio-address.webp)

对于总地址宽度为 $A$ 位、容量为 $C$ 字节、块大小为 $B$ 字节、$N$ 路组相联（$N$-way Set Associative）的 Cache，**核心位宽计算公式**如下：
- **块内偏移位数（Offset Bits）**：$O = \log_2(B)$
- **Cache 总块数（Number of Blocks）**：$\text{Blocks} = \dfrac{C}{B}$
- **总组数（Number of Sets）**：$\text{Sets} = \dfrac{\text{Blocks}}{N} = \dfrac{C}{B \times N}$
- **索引位数（Index Bits）**：$I = \log_2(\text{Sets})$
  - 特例：全相联时 $\text{Sets} = 1 \implies I = 0$；直接映射时 $N = 1 \implies \text{Sets} = \text{Blocks}$。
- **标签位数（Tag Bits）**：$T = A - I - O$
- **关系校验**：$A = T + I + O$；块地址 $= \text{Tag} \parallel \text{Index}$。

> **有效位（Valid Bit）的必要性**：程序刚启动或上下文切换后，Cache 硬件电路中并非“全空”，而是残留着无意义的垃圾数据。必须为**每个缓存块**配备 1 位 **Valid Bit**：为 `1` 表示该块 Tag 与数据有效；为 `0` 表示无效，**即使 Tag 位碰巧匹配也不算命中**。

### 3.2 全相联映射（Fully-Associative Cache）

- **放置策略**：一个主存块可以放入 Cache 中的**任意空闲条目**（相当于 $M$ 块、$M$-way 组相联）。
- **地址划分**：无 Index 字段，地址仅分为 **Tag（高位） + Offset（低位）**。
- **查找方式**：并行将输入 Tag 与 Cache 中**每一个条目**的 Tag（且 Valid = 1）进行比较，只要有一路匹配即命中。

![全相联地址划分示例](/blog-assets/cs61c/caches-ii/fa-address.webp)

![16B 全相联 Cache 结构示例](/blog-assets/cs61c/caches-ii/fa-intro.webp)

> **示例参数**：12-bit 地址空间（$2^{12}$ B），16B 容量，4B 块（共 4 块）。
> - Offset = $\log_2(4) = 2$ bits；Index = 0 bits；Tag = $12 - 2 = 10$ bits。
> - 如上图第 1 行 Tag 为 `0x10F`（`0b0100001111`），则块内 4 个字节对应的完整地址为 `0x43C`（偏移 `00`）、`0x43D`（`01`）、`0x43E`（`10`）、`0x43F`（`11`）。

#### 全相联访存追踪例题（冷启动 + LRU + Write-Back）

假设 16B 全相联 Cache，4B 块，12-bit 地址，初始为冷缓存（Valid 全 0），采用 **LRU 替换**与 **Write-Back（带 Dirty Bit）**。依次执行以下 7 次访存：

1. **Load byte @ `0x43F`**（`0b0100 0011 1111` $\to$ Tag `0x10F`, Offset `11`）
   - **Miss**：无匹配有效 Tag。从主存 `0x43C` 开始加载整个 4B 块（`0x43C`–`0x43F`）入条目 0，Tag=`0x10F`, Valid=1, Dirty=0。返回偏移 `11` 处字节。
2. **Load byte @ `0x5E2`**（`0b0101 1110 0010` $\to$ Tag `0x178`, Offset `10`）
   - **Miss**：加载 `0x5E0`–`0x5E3` 入条目 1，Tag=`0x178`, Valid=1, Dirty=0。
3. **Load word @ `0x824`**（`0b1000 0010 0100` $\to$ Tag `0x209`, Offset `00`）
   - **Miss**：加载 `0x824`–`0x827` 入条目 2，Tag=`0x209`, Valid=1, Dirty=0，返回整个字。
4. **Load byte @ `0x5E0`**（`0b0101 1110 0000` $\to$ Tag `0x178`, Offset `00`）
   - **Hit**：命中条目 1（Tag `0x178` 且 Valid=1）！无需访问主存，直接返回偏移 `00` 字节，并更新 `0x178` 为最近使用。
5. **Load byte @ `0x524`**（`0b0101 0010 0100` $\to$ Tag `0x149`, Offset `00`）
   - **Miss**：加载 `0x524`–`0x527` 入条目 3，Tag=`0x149`, Valid=1, Dirty=0。此时 Cache 已满（4 块全有效）。
   - 此时各块距离上次使用的步数（LRU 计数）：`0x10F`(4，最久未用) > `0x209`(2) > `0x178`(1) > `0x149`(0，最新)。
6. **Load byte @ `0x972`**（`0b1001 0111 0010` $\to$ Tag `0x25C`, Offset `10`）
   - **Miss**：Cache 已满，按 LRU 驱逐 `0x10F`（因 Dirty=0，无需写回主存），装入 `0x970`–`0x973`，Tag=`0x25C`, Valid=1, Dirty=0。
7. **Store byte @ `0x524`**（Tag `0x149`, Offset `00`）
   - **Hit**：命中条目 3，将字节写入块内偏移 `00`，并将 **Dirty Bit 置为 1**。由于是 Write-Back 且命中，**不立即写主存**。

![全相联 Cache 完整元数据视图](/blog-assets/cs61c/caches-ii/fa-all.webp)

- **硬件与性能代价**：全相联必须为**每一个缓存块配备一个宽位比较器**并行比较 Tag，再经 OR 门汇总。硬件面积和功耗开销极大，因此现代 CPU 数据缓存极少采用全相联，仅用于条目极少的结构（如 TLB）。

![全相联 Cache 硬件实现](/blog-assets/cs61c/caches-ii/fa-hardware.webp)

### 3.3 直接映射（Direct-Mapped Cache）

- **放置策略**：每个主存块只能映射到 Cache 中的**唯一指定位置**（相当于 1-way 组相联）：
  $$
  \text{Cache Index} = (\text{Block Address}) \bmod (\text{Number of Blocks in Cache})
  $$
- **地址划分**：分为 **Tag + Index + Offset** 三段。
- **替换策略**：**不需要任何替换策略**（没有选择余地，只能直接覆盖对应 Index 处的原有块）。

![直接映射地址划分](/blog-assets/cs61c/caches-ii/dm-address.webp)

![直接映射硬件实现](/blog-assets/cs61c/caches-ii/hardware-direct-mapped-cache.webp)

#### 直接映射访存追踪例题

假设 16B 直接映射 Cache，4B 块（共 4 块），12-bit 地址（Tag 8 bits, Index 2 bits, Offset 2 bits），初始冷缓存，Write-Back 策略。依次执行 4 次访存：

1. **Load byte @ `0xFE2`**（`0b1111 1110 0010` $\to$ Tag `0xFE`, Index `00`(0), Offset `10`）
   - **Miss**：Index 0 无效。加载 `0xFE0`–`0xFE3` 入条目 0，Tag=`0xFE`, Valid=1, Dirty=0。
2. **Store byte @ `0x61C`**（`0b0110 0001 1100` $\to$ Tag `0x61`, Index `11`(3), Offset `00`）
   - **Miss**：Index 3 无效。先从主存加载 `0x61C`–`0x61F` 入条目 3，Tag=`0x61`, Valid=1，再写入偏移 `00` 并置 **Dirty=1**。
3. **Load byte @ `0x61B`**（`0b0110 0001 1011` $\to$ Tag `0x61`, Index `10`(2), Offset `11`）
   - **Miss**：Index 2 无效。加载 `0x618`–`0x61B` 入条目 2，Tag=`0x61`, Valid=1, Dirty=0。
   - **注意**：条目 2 和条目 3 的 Tag 都是 `0x61`，但它们的 Index 不同，因此对应完全不同的**块地址**！
4. **Load byte @ `0xCAD`**（`0b1100 1010 1101` $\to$ Tag `0xCA`, Index `11`(3), Offset `01`）
   - **Miss（冲突缺失）**：Index 3 虽然有效，但 Tag `0x61` $\ne$ `0xCA`！
   - 尽管条目 1 还是空的，仍**必须驱逐条目 3**。由于条目 3 的 **Dirty=1**，必须先将 `0x61C`–`0x61F` **写回主存**，再加载 `0xCAC`–`0xCAF` 入条目 3，Tag=`0xCA`, Valid=1, Dirty=0。

- **硬件优势**：只需 **1 个比较器**检查目标 Index 的 Tag，且 Index 位不再存入 Tag，Tag 更窄、元数据开销更小、命中延迟低。缺点是极易发生**冲突缺失（Conflict Miss）**。

### 3.4 N 路组相联映射（N-Way Set-Associative Cache）

- **放置策略**：将 Cache 划分为若干**组（Set）**，每组包含 $N$ 个槽位（称为 **$N$ 路 / Ways**）。主存块先通过 Index 映射到唯一一个组，然后可放入该组内的**任意一路**。
- **有效位**：每组内有 $N$ 个块，每个块有独立 Tag，因此<strong>每个块（而非每个组）</strong>都需要独立的 Valid Bit。
- **识别方法**：用 Index 选中对应组，再用 $N$ 个比较器**并行比较**组内所有 $N$ 个块的 Tag 与 Valid 位。
- **替换策略**：组满时，在**该组内部**采用 LRU、FIFO 或 Random 替换。

![16B 2-way 组相联 Cache 示例](/blog-assets/cs61c/caches-ii/sa-2way-small.webp)

![放置策略谱系](/blog-assets/cs61c/caches-ii/placement-policies.webp)

> **相联度统一视角**：
> - 直接映射（$M$ 块） = **1-way** 组相联（$M$ 个组，每组 1 块）。
> - 全相联（$M$ 块） = **$M$-way** 组相联（1 个组，每组 $M$ 块）。
> - 现代 L1 Cache 常采用 **4-way 或 8-way** 组相联，在硬件复杂度和低冲突缺失之间取得最佳平衡。

#### 2 路组相联访存追踪对比

假设 32B、2-way 组相联 Cache，4B 块（共 8 块 = 4 个组 $\times$ 每组 2 路），12-bit 地址（Tag 8 bits, Index 2 bits, Offset 2 bits），初始冷缓存，LRU + Write-Back。执行与直接映射完全相同的 4 次访存：
1. `Load 0xFE2`（Tag `0xFE`, Index 0）：Miss，放入 Set 0 任意一路。
2. `Store 0x61C`（Tag `0x61`, Index 3）：Miss，放入 Set 3 一路，置 Dirty=1。
3. `Load 0x61B`（Tag `0x61`, Index 2）：Miss，放入 Set 2 一路。
4. `Load 0xCAD`（Tag `0xCA`, Index 3）：Miss，但 Set 3 中还有**另一路是无效的**！直接放入 Set 3 的空闲路，**无需驱逐 `0x61C`，也避免了写回主存的开销**。

### 3.5 替换策略（Replacement Policy）

仅用于全相联和组相联（直接映射无替换策略）。组相联中替换仅发生在**目标组内**：

| 策略 | 描述 | 硬件实现思路 | 优点 | 缺点 |
| :--- | :--- | :--- | :--- | :--- |
| **LRU**（最近最少使用） | 驱逐最长时间未被访问的块 | 为每块维护访问历史计数/状态位 | 充分利用时间局部性，缺失率通常最低 | 硬件复杂度高（尤其相联度大时） |
| **FIFO**（先进先出） | 驱逐最早进入该组的块（队列），无视近期是否命中 | 维护 FIFO 队列指针 | 对 LRU 的合理近似，硬件开销较小 | 可能驱逐频繁使用的热块 |
| **Random**（随机） | 随机选一块驱逐 | 伪随机硬件生成器 | 实现极其简单 | 对高时间局部性负载性能较差 |

> 注：MRU（最近最常使用）与 LIFO 违背时间局部性原理，实际不采用。

### 3.6 写策略（Write Policy）

所有相联度（DM / SA / FA）均可自由搭配写策略。写策略分为<strong>写命中（Write Hit）</strong>和<strong>写缺失（Write Miss）</strong>两个维度：

#### 1. 写命中策略：Write-Through vs Write-Back

| 对比维度 | 写直达（Write-Through） | 写回（Write-Back） |
| :--- | :--- | :--- |
| **操作方式** | 同时写入 Cache 块**和**下级主存 | **仅写入 Cache 块**；只有当该块被替换出 Cache 时才写回主存 |
| **实现难度** | 简单 | 较复杂 |
| **与主存同步性** | 始终保持一致（Synchronized） | 不一定一致（Cache 可能持有最新副本） |
| **优化机制** | （实际常配合写缓冲区 Write Buffer） | 引入 **Dirty Bit（脏位）**：仅当块被修改（Dirty=1）且被驱逐时才写回主存；干净块（Dirty=0）直接丢弃 |
| **写命中时间** | 较长（每次写都要写主存） | 较快（对同一块的多次写合并为替换时的一次主存写） |
| **读缺失惩罚** | 较短（替换时绝不需要写回主存） | 平均较长且不固定（若被替换块为脏块，需先写回再读入） |
| **整体 AMAT** | 较长 | **较短**（现代 CPU 普遍采用） |

#### 2. 写缺失策略（考试常考补充）

- **写分配（Write-Allocate / Fetch-on-Write）**：写缺失时，先将对应块从主存加载到 Cache，再在 Cache 中修改该块。**通常与 Write-Back 搭配**（便于后续对该块的读写利用局部性）。
- **非写分配（No-Write-Allocate / Write-Around）**：写缺失时，直接修改主存中的值，**不**把块加载到 Cache。**通常与 Write-Through 搭配**。

> **读写硬件差异**：程序中绝大多数访存是**读**（所有取指都是读，且多数指令写寄存器而非内存）。读操作可以在比较 Tag 的同时并行读出数据；而写操作必须**先确认 Tag 命中**后才能修改块内容（不过处理器通常不必等待写完成即可继续执行后续指令）。

### 3.7 概念辨析小练（原稿精选）

1. **判断**：若某数据同时在 Cache 和主存中，从 Cache 读比从主存读更快。
   - **True**。Cache 容量小、介质快（SRAM），离 CPU 更近。
2. **判断**：32 位系统不能使用 1KB 的 Cache，因为它太小装不下所有地址。
   - **False**。Cache 本身只存放主存数据的一个活跃子集，通过 Tag 映射任意地址。
3. **判断**：相同容量和块大小下，4 路组相联比直接映射的 Index 位数更少。
   - **True**。组数变为原来的 $1/4$，因此 Index 减少 $\log_2(4) = 2$ 位（同时 Tag 增加 2 位）。
4. **判断**：减小块大小以增加 Cache 中的总块数，对所有程序都能提速。
   - **False**。取决于访存模式。例如顺序遍历 80 字节字符数组时，8B 块（10 块）仅 10 次缺失、70 次命中；而 4B 块（20 块）有 20 次缺失、60 次命中。

---

## 四、Cache 缺失分析（3C 模型）与软硬件优化

### 4.1 3C 缺失模型（Compulsory / Capacity / Conflict Misses）

为了有针对性地优化缺失率，将所有 Cache 缺失分为三类：

1. **强制缺失 / 冷启动缺失（Compulsory Miss / Cold-Start Miss）**：
   - **成因**：首次访问一个从未进入过 Cache 的块时必然发生的缺失。
   - **特点**：无论 Cache 容量多大、相联度多高都无法完全消除（除非使用硬件预取器 Prefetcher，超出本课范围）。增大块大小可以减少强制缺失次数（每次搬入更多连续字节）。
2. **容量缺失（Capacity Miss）**：
   - **成因**：Cache 总容量太小，无法同时容纳程序执行期间所需的所有活跃块；块被加载过，因容量不足被替换出去，之后再次访问时发生缺失。
   - **特点**：即使采用全相联也会发生；**增大 Cache 容量**是解决容量缺失的根本方法。
3. **冲突缺失 / 碰撞缺失（Conflict Miss / Collision Miss）**：
   - **成因**：多个块映射到同一个 Set（或同一 Index），彼此竞争槽位导致驱逐，**即使整个 Cache 并未装满**。
   - **特点**：**仅发生于直接映射和组相联 Cache**；全相联 Cache **绝不会发生冲突缺失**。**提高相联度**可以减少冲突缺失。

#### 3C 缺失的三步判定法

给定一段固定的访存序列和固定的块大小：
1. 在**无限大容量、全相联**的 Cache 上运行：此时发生的所有缺失均为 **Compulsory Miss**。
2. 在<strong>目标容量、全相联（LRU）</strong>的 Cache 上运行：新增的缺失（减去第 1 步）均为 **Capacity Miss**。
3. 在<strong>目标容量、目标相联度（DM 或 N-way SA）</strong>的 Cache 上运行：剩余的缺失（减去第 1、2 步）均为 **Conflict Miss**。

> **CS61C 考试重要说明（Non-Compulsory Miss & Conflict Hit）**：
> - 全相联 Cache 可能发生的缺失：**Compulsory + Capacity**。
> - 直接映射/组相联 Cache 可能发生的缺失：**Compulsory + Capacity + Conflict**。
> - 在逐条指令微观追踪时，有时低相联度 Cache 反而会出现比同容量全相联 LRU 命中的情况（称为“Conflict Hit”，因某个块碰巧没被替换）。因此，**CS61C 课程要求掌握三者定义，但在逐次访存分类题中通常只需区分 Compulsory Miss 和 Non-Compulsory Miss（即 Capacity 或 Conflict）**。在工程基准测试中，**冲突缺失率**定义为：总实测缺失率 $-$ 强制缺失率 $-$ 同容量全相联 LRU 的非强制缺失率。

### 4.2 硬件优化及其权衡（基于 AMAT 框架）

回顾 $\text{AMAT} = \text{Hit Time} + \text{Miss Rate} \times \text{Miss Penalty}$。几乎每项硬件优化在改善一项指标的同时，都会恶化另一项指标（`+` 表示改善/减小该项，`-` 表示恶化/增大该项）：

| 优化技术 | Hit Time | Miss Penalty | Miss Rate | 核心权衡说明 |
| :--- | :---: | :---: | :---: | :--- |
| **增大块大小（Larger Block Size）** | | `–` | `+`（先降后升） | 初期利用空间局部性降低强制缺失；但增大传输开销（Miss Penalty 上升），且总块数减少会破坏时间局部性，过大时反增冲突/容量缺失 |
| **增大容量（Larger Cache Size）** | `–` | | `+` | 显著降低容量缺失，但面积、成本、功耗增大，且物理走线变长导致 Hit Time 上升 |
| **提高相联度（Higher Associativity）** | `–` | | `+` | 降低冲突缺失，但需更多并行比较器与多路选择器，增加功耗与 Hit Time |
| **多级缓存（Multilevel Caches）** | | `+` | | 用 L2/L3 缓冲 L1 缺失，大幅降低平均 Miss Penalty，代价是额外芯片面积与控制复杂度 |
| **索引时避免地址翻译** | `+` | | | 结合虚拟内存优化（如 VIPT），隐藏地址翻译延迟，缩短 Hit Time |

#### 增大块大小的拐点曲线

![块大小对 Miss Penalty、Miss Rate 和 AMAT 的影响](/blog-assets/cs61c/caches-iii/figurative-block-size.webp)

![实测不同容量下块大小与缺失率的关系](/blog-assets/cs61c/caches-iii/data-block-size.webp)

![实测不同容量与相联度下的总缺失率](/blog-assets/cs61c/caches-iii/data-associativity.webp)

> **概念辨析小练**：
> - **判断**：程序一开始运行时，Cache 就能立刻显著加速访存。$\to$ **False**。初始 Cache 是冷的，必须先经历大量 Compulsory Miss 把块从主存加载进来。
> - **判断**：通过增加块数来增大 Cache 容量，总能提高所有程序的命中率。$\to$ **False**。例如单次顺序遍历数组且步长超过块大小（如 8B 块、每隔 16B 访问一次），所有缺失都是 Compulsory Miss，增加再多块也无法减少缺失。

### 4.3 软件优化：循环重排与 Cache 分块（Cache Blocking / Tiling）

硬件固定时，程序员可通过重构访存顺序来充分利用局部性。以<strong>矩阵乘法（DGEMM / IGEMM）</strong>为例：计算 $C = A \times B$，其中 $A$ 为 $4 \times 8$，$B$ 为 $8 \times 4$，$C$ 为 $4 \times 4$，所有矩阵按 <strong>C 语言行主序（Row-Major Order）</strong>存储为 `int` 数组（`sizeof(int) = 4`）。

**硬件假设**：单级 128B 全相联 Cache，16B 块（共 **8 个块**，每块正好存 **4 个 `int`**），LRU 替换，Write-Back。
- $A$ 的每一行有 8 个 `int` $\to$ 占 **2 个块**（前半行、后半行）。
- $B$ 的每一行有 4 个 `int` $\to$ 占 **1 个块**（共 8 行 = 8 个块）。
- $C$ 的每一行有 4 个 `int` $\to$ 占 **1 个块**。

#### 方案 1：朴素矩阵乘法（`i-j-k` 顺序）

```c
for (int i = 0; i < N; i++) {
    for (int j = 0; j < M; j++) {
        int sum = 0; // 存于寄存器
        for (int k = 0; k < D; k++) {
            sum += A[i][k] * B[k][j];
        }
        C[i][j] = sum;
    }
}
```
- **计算 $C_{00}$ 时**：顺序读 $A$ 第 0 行（占 2 块，仅 2 次缺失、6 次命中），但需**按列**读 $B$ 第 0 列（跨过 $B$ 的全部 8 行，占 8 块，8 次强制缺失！）。由于 Cache 只有 8 块，读到 `B[6][0]`、`B[7][0]` 以及写 `C[0][0]` 时，已经通过 LRU 把 `B` 的第 0、1、2 行驱逐出了 Cache！
- **紧接着计算 $C_{01}$ 时**：`A` 的第 0 行仍在 Cache 中全部命中；但读 `B[0][1]` 时，`B` 第 0 行已被驱逐（**非强制缺失**），重新装入又把 `B` 第 3 行挤出去……产生多米诺骨牌效应——**$B$ 的每一行全都是非强制缺失！**
- **性能代价**：对于 $N \times N$ 方阵，若 Cache 装不下一整个 $B$ 矩阵外加 $A$ 的一行，最坏情况下 $N^3$ 次乘加运算会导致高达 $2N^3 + N^2$ 次内存字访问。

#### 方案 2：矩阵转置（Transpose $B^T$）

![矩阵转置改善连续访存](/blog-assets/cs61c/caches-iii/matmul-transpose.webp)

将 $B$ 预先转置为 $B^T$（$B^T_{jk} = B_{kj}$），使内层循环变为 `sum += A[i][k] * B_T[j][k]`，两者均按行连续访问。
- **缺点**：转置本身需要 $O(N^2)$ 额外时间与空间，且转置过程本身仍存在按列读写导致的 Cache 缺失（只是把低效访存转移到了转置阶段）。

#### 方案 3：循环重排（Loop Reordering，考试高频补充）

不改算法结构，仅把 `i-j-k` 改为 **`i-k-j`** 顺序：
```c
for (int i = 0; i < N; i++) {
    for (int k = 0; k < D; k++) {
        int r = A[i][k]; // 内层循环中保持不变，放寄存器
        for (int j = 0; j < M; j++) {
            C[i][j] += r * B[k][j]; // B 和 C 均按行步长 1 连续访问！
        }
    }
}
```
内层循环中 `B[k][j]` 与 `C[i][j]` 均以步长 1 顺序访问，极大提升了空间局部性。

#### 方案 4：Cache 分块（Cache Blocking / Tiling）

核心思想：将大矩阵切分为能**同时完整装入 Cache 的小子矩阵（Tile / Submatrix）**，把一个 `BLOCKSIZE` $\times$ `BLOCKSIZE` 子块内需要的所有乘累加全部算完再换下一块。

以 `BLOCKSIZE = 2` 计算 $C$ 左上角 $2 \times 2$ 子块（$C_{00}, C_{01}, C_{10}, C_{11}$）为例，拆分为 4 步子矩阵乘加：
1. 取 $A$ 的第 0、1 行前 2 列 $\times$ $B$ 的第 0、1 行前 2 列 $\to$ 存入 $C$ 目标子块（此时 Cache 存 $A$ 行 0/1 前半、$B$ 行 0/1、$C$ 行 0/1，共 6 块，**无驱逐**）。
2. 取 $A$ 的第 0、1 行第 2–3 列 $\times$ $B$ 的第 2、3 行前 2 列 $\to$ 累加到 $C$ 目标子块（新增 $B$ 行 2/3，共 8 块，刚好装满，**$A$ 和 $C$ 全部命中**）。
3. 取 $A$ 的第 0、1 行后半段与 $B$ 行 4/5 乘加到 $C$（仅替换不再需要的旧 $A$/$B$ 块，$C$ 行 0/1 始终驻留 Cache）。
4. 取 $A$ 的第 0、1 行最后 2 列与 $B$ 行 6/7 乘加到 $C$。

**分块性能分析（P&H 4.4）**：
- 对 $N \times N$ 矩阵，仅看容量缺失时，总内存字访问量从 $2N^3 + N^2$ 降至：
  $$
  \frac{2N^3}{\text{BLOCKSIZE}} + N^2
  $$
  访存量约减少为原来的 **`1 / BLOCKSIZE`**（性能提升约 `BLOCKSIZE` 倍）。
- **局部性收益汇总**：
  - **$A$**：受益于**空间局部性**（按行连续读取）。
  - **$B$**：受益于**时间局部性**（同一子块内的 $B$ 元素被多行 $A$ 重复复用，不再刚用完就被挤出）。
  - **$C$**：受益于**空间局部性**与**时间局部性**（相同的 $A$/$B$ 访存计算出更多 $C$ 的结果，且目标 $C$ 块持续驻留 Cache）。

---

## 五、虚拟内存（Virtual Memory）

### 5.1 动机与核心概念

<strong>虚拟内存（Virtual Memory, VM）</strong>把主存（DRAM）当作磁盘（SSD/HDD）的“高速缓存”，同时为每个正在运行的<strong>进程（Process）</strong>提供独占完整地址空间的错觉。

#### 两大核心动机
1. **突破有限物理内存限制（Limited Memory，历史首要动机）**：例如 RV32I 的地址空间为 $2^{32}\text{ B} = 4\text{ GiB}$，若物理 DRAM 只有 1 GiB，没有虚拟内存时访问高地址会直接崩溃；引入虚拟内存后，可将不活跃数据存放在磁盘上。
2. **多进程安全共享与内存保护隔离（Sharing & Protection，现代首要动机）**：没有虚拟内存时，两个程序可能同时读写物理地址 `0x400` 导致互相破坏数据甚至系统崩溃。虚拟内存让每个 32 位进程都认为自己拥有 `0x00000000`–`0xFFFFFFFF` 的私有空间，由系统映射到互不冲突的物理内存区域。

![多进程拥有各自独立的虚拟地址空间](/blog-assets/cs61c/vm/illusion-of-virtual-address-space.webp)

![内存管理器将虚拟地址翻译为物理地址](/blog-assets/cs61c/vm/translate-to-physical-address.webp)

#### 核心术语与分页（Paged Memory）
- **虚拟地址空间（Virtual Address Space）**：用户程序指令（取指、`load`/`store`）所看到的地址集合（**虚拟地址 VA**）。
- **物理地址空间（Physical Address Space）**：实际主存硬件（**物理内存 Physical Memory**）中的地址集合（**物理地址 PA**）。
- **页（Page）与页框（Page Frame / Physical Page）**：虚拟内存与物理内存被划分为大小完全相同的固定块。
  - **为什么页很大（典型 4–16 KiB）？** 磁盘访问（~1–10 ms）比 DRAM（~100 ns）慢 4 个数量级，必须以大页为单位从磁盘调入，才能摊销极高的磁盘访问延迟。
  - **关键性质**：同一台机器上，虚拟页和物理页大小**严格相等**；因此地址翻译只改变页号，**页内偏移（Page Offset）保持完全不变**！

#### VPN / PPN / Page Offset 位宽计算

![VPN 到 PPN 的地址翻译拆分](/blog-assets/cs61c/vm/vpn-to-ppn.webp)

- **虚拟地址（VA）** $= \text{VPN（虚拟页号）} \parallel \text{Page Offset（页内偏移）}$
- **物理地址（PA）** $= \text{PPN（物理页号）} \parallel \text{Page Offset（页内偏移）}$
- **核心公式**：
  - $\text{Page Offset Bits} = \log_2(\text{Page Size})$
  - $\text{VPN Bits} = \text{Virtual Address Bits} - \text{Page Offset Bits}$
  - $\text{PPN Bits} = \text{Physical Address Bits} - \text{Page Offset Bits}$
  - 虚拟页总数 $= 2^{\text{VPN Bits}}$；物理页框总数 $= 2^{\text{PPN Bits}}$。
  - **注意**：物理内存既可以小于虚拟地址空间，也可以大于虚拟地址空间（如 32 位 VA 映射到 48 位 PA），地址翻译机制完全适用。

> **经典位宽计算例题**：
> 1. 32 位机器，8 GiB RAM，16 KiB 页。求各字段位数：
>    - Page Offset $= \log_2(16\text{ KiB}) = \log_2(2^4 \times 2^{10}) = \mathbf{14\text{ bits}}$
>    - VPN $= 32 - 14 = \mathbf{18\text{ bits}}$
>    - PPN $= \log_2(8\text{ GiB}) - 14 = 33 - 14 = \mathbf{19\text{ bits}}$
> 2. 32 位虚拟地址空间，16 GiB DRAM，4 KiB 页：
>    - Page Offset = 12 bits；虚拟页数 $= 2^{32}/2^{12} = 2^{20}$；物理页数 $= 2^{34}/2^{12} = 2^{22}$；虚拟页与物理页大小均为 4 KiB。

### 5.2 内存管理器、缺页异常与按需分页

<strong>内存管理器（Memory Manager）</strong>由 CPU 硬件（**MMU，内存管理单元**）与软件（**操作系统 OS**）共同实现，承担三大职责：① 地址翻译（物理页无需连续存放）；② 进程间保护与隔离；③ 主存与磁盘间的数据换入/换出管理。

#### 缺页异常（Page Fault Exception）处理流程
当 MMU 查页表发现目标 VPN 对应的页表项无效（页面不在主存，而在磁盘上）时，硬件触发**缺页异常**：
1. 控制权转交至 OS 内核态的**缺页异常处理程序（Page Fault Handler）**。
2. OS 发起磁盘与主存间的数据传输：
   - 若物理内存已满，按替换策略选中一个牺牲页（Victim Page）；
   - 若该牺牲页的 **Dirty Bit = 1**，先将其写回磁盘；
   - 将请求的新页从磁盘加载到物理内存中，并更新对应页表项（填入新 PPN，置 Valid = 1）。
3. **进程上下文切换（Context Switch）**：由于磁盘 I/O 耗时达**数百万周期**，OS 在等待磁盘传输期间会切换到其他就绪进程运行，从而摊销缺页代价、避免 CPU 空转。
4. 磁盘 I/O 完成后触发外部**中断（Interrupt）**，OS 切回原进程，<strong>重新执行（Re-execute）</strong>那条触发缺页的访存指令（此时页表已有效，正常完成访问）。

> **异常（Exception）vs 中断（Interrupt）**：
> - **异常**：由当前进程执行指令**同步**触发，必须立即处理（如缺页异常、非法指令、除零、写保护违规；缺页异常由 OS 调页恢复，其余通常直接终止进程）。
> - **中断**：由外部事件**异步**触发（如键盘输入、定时器到期、磁盘 I/O 完成），无需精确同步到某条指令，尽快处理即可。

> **进程上下文切换 vs 线程上下文切换**：
> - 切换**进程**时，OS 需保存/恢复寄存器、PC、SP、**页表基址寄存器（PTBR / RISC-V `satp`）**，并且必须处理虚拟地址空间切换（**刷新/失效 TLB** 或依赖 PID 区分，以及处理相关缓存）。
> - 同一进程内的**线程**共享相同的虚拟地址空间与页表，因此线程切换**不需要**切换页表或刷新 TLB。

#### 按需分页（Demand Paging）
新进程启动时，若预先把整个虚拟地址空间的页都装入主存会造成极大浪费（例如 `Hello World` 只用极少页面）。采用**按需分页**时：
- 新进程启动时**没有任何页面在主存中**，其页表所有条目的 **Valid Bit 均初始化为 0**。
- 仅当程序真正访问到某页触发缺页异常时，OS 才按需从磁盘加载该页。
- **权衡**：极大节省内存、支持同时运行大量进程，但新进程冷启动开销较高。

![按需分页初始状态](/blog-assets/cs61c/vm/demand-paging.webp)

### 5.3 页表（Page Table）设计与虚拟内存四大策略

主存是磁盘的“缓存”，但因为**缺页代价极其惨重（数百万周期）**，虚拟内存设计的最高准则是**不惜软件代价最小化缺页率**：

| 设计问题 | 虚拟内存策略 | 原因 |
| :--- | :--- | :--- |
| **放置策略** | **全相联（Fully Associative）** | 任意虚拟页可放入任意物理页框，彻底消除冲突缺页；由 OS 软件管理，无硬件比较器开销 |
| **识别方法** | **查页表（Page Table Lookup）** | 通过 VPN 索引页表获取 PPN |
| **替换策略** | **近似 LRU** | 最大化时间局部性；硬件常提供 Reference/Use Bit，OS 定期清零记录以挑选最久未用页 |
| **写策略** | **始终 Write-Back（带 Dirty Bit）** | 磁盘太慢，Write-Through 每次写盘完全不可行 |

#### 页表结构与大小计算

![单级页表结构](/blog-assets/cs61c/vm/page-table.webp)

- **一进程一页表**：每个进程有独立的页表，存放在 OS 受保护的主存区域（用户程序无权修改）。CPU 通过专用寄存器 **PTBR（Page Table Base Register，RISC-V 中称为 `satp`）** 指向当前运行进程的页表物理基址。
- **单级页表（本课程默认假设）**：可看作以 VPN 为下标的巨大数组，覆盖该进程**全部**虚拟页。
  $$
  \text{Page Table Size} = \text{Number of Virtual Pages} \times \text{PTE Size} = 2^{\text{VPN Bits}} \times \text{PTE Size}
  $$

> **辨析（高频判断题）**：页表（Page Table）是一种 Cache 吗？
> - **False！页表是查找表（Lookup Table），不是 Cache**。原因：① 页表项存的是**地址映射**，不是程序数据；② 页表包含**全部** VPN 的映射项，而不是某个下级表的子集。

> **页表大小计算例题**：32 位地址空间，16 KiB 页，每个 PTE 占 4B。
> - Offset = $\log_2(16\text{ KiB}) = 14$ bits $\implies$ VPN = $32 - 14 = 18$ bits。
> - 页表大小 $= 2^{18} \times 4\text{ B} = 2^{20}\text{ B} = \mathbf{1\text{ MiB}}$。
> - **重要推论**：1 MiB 远大于 128 KiB 的 L1 Cache，因此**页表必须存放在主存（DRAM）中**！
> - （注：实际系统为了避免单级页表浪费过多内存，采用**多级/分层页表 Hierarchical Page Tables** 或**反向页表 Inverted Page Tables**，本课仅作了解。）

#### 页表项（PTE）标志位与内存保护

![多进程通过页表隔离与共享物理页](/blog-assets/cs61c/vm/page-table-process-share.webp)

每个页表项（Page Table Entry, PTE）除 PPN 外，包含关键状态位：
1. **Valid Bit（有效位）**：`1` 表示该页在主存中（PPN 有效）；`0` 表示该页在磁盘上（访问时触发 Page Fault）。
2. **Dirty Bit（脏位）**：配合 Write-Back 策略。`1` 表示该页在主存中被修改过，被替换时必须写回磁盘；`0` 表示干净，替换时直接丢弃。
3. **Write Protection / Access Rights Bits（写保护/访问权限位）**：控制进程对该页的读/写/执行权限。
   - **安全共享**：多个进程可将各自不同的 VPN 映射到**同一个物理页**（例如共享 `<stdlib.h>` 库代码），同时将写保护位置为只读。若某进程试图写入受保护页，硬件立即触发 OS 异常并终止非法操作。

#### 地址翻译完整追踪例题

设 32 位虚拟地址空间，物理内存 16 KiB，页大小 4 KiB（Offset 12 bits，VPN 20 bits，物理页共 4 个：PPN `0x0`–`0x3`）：
- **Case I（页在主存中）**：执行 `lb t0, 0xFFFFF004`。
  1. 提取 VA = `0xFFFF F004` $\to$ VPN = `0xFFFFF`，Offset = `0x004`。
  2. 查页表第 `0xFFFFF` 项：Valid = 1，得 PPN = `0x1`。
  3. 拼接 PA = `PPN || Offset` = `0x1004`。
  4. 访问物理地址 `0x1004` 读取字节返回给 `t0`。
- **Case II（缺页 Page Fault）**：执行 `lb t0, 0x60000030`。
  1. 提取 VA = `0x6000 0030` $\to$ VPN = `0x60000`，Offset = `0x030`。
  2. 查页表第 `0x60000` 项：Valid = 0（标为 disk）$\to$ 触发 **Page Fault 异常**。
  3. OS 从磁盘调入该页至物理页框 `0x2`（耗时约百万周期，期间上下文切换），更新 PTE（Valid = 1, PPN = `0x2`）。
  4. 切回后重新执行地址翻译：查得 PPN = `0x2`，拼接 PA = `0x2030`，读取数据返回给 `t0`。

### 5.4 快表（TLB, Translation Lookaside Buffer）

#### 为什么需要 TLB？
由于页表存放在主存中，如果没有加速机制，CPU 每次执行 `load`/`store`（甚至取指）都必须访问**两次主存**：
1. **地址翻译（Page Table Walk）**：访问主存中的页表，查出 PPN（耗时 ~100 周期）。
2. **数据访问（Data Access）**：用得到的 PA 再访问一次主存获取数据（耗时 ~100 周期）。

![没有 TLB 时每次访存需访问两次主存](/blog-assets/cs61c/vm/page-table-process-access.webp)

#### TLB 的本质与设计参数
**TLB（快表 / 地址转换后备缓冲器）**是位于 CPU 内部、独立于数据 Cache 的高速小容量硬件，专门**缓存近期使用过的 VPN $\to$ PPN 页表项映射**。
- **判断**：TLB 是一种 Cache 吗？$\to$ **True！** 它存放的是下级页表条目的活跃子集，利用局部性加速地址翻译。
- **典型参数**：
  - 容量：通常 **32–128 项**。
  - 相联度：通常为<strong>全相联（Fully Associative）</strong>以最大化命中率（部分实现采用组相联，此时 VPN 进一步拆分为 `TLB Tag + TLB Index`）。
  - 替换策略：FIFO 或 Random（也有近似 LRU）。
  - 命中延迟：~1 个时钟周期。
- **TLB 覆盖范围（TLB Reach）**：TLB 一次性可直接翻译的最大虚拟地址空间大小：
  $$
  \text{TLB Reach} = (\text{\# TLB Entries}) \times (\text{Page Size})
  $$

![TLB 缓存页表的活跃子集](/blog-assets/cs61c/vm/tlb-page-table.webp)

#### 多进程共享单核 TLB 的处理方式
每个核心只有 **1 个 TLB**，但系统有多个进程（各自独立页表）。进程上下文切换时有两种方案：
1. **简单方案：清空/刷新 TLB（TLB Flush）**：切换进程时将 TLB 所有条目的 Valid 位置 0。硬件简单，但新进程刚切入时会经历一连串 TLB Miss。
2. **复杂方案：附带进程 ID（PID / ASID）**：每条 TLB 项额外保存所属进程的 PID，匹配时需同时比对 `PID` 和 `VPN`。硬件更复杂，但切回旧进程时无需重新预热 TLB。

#### TLB 地址翻译的三种情形（假设暂不考虑数据 Cache）

| 情形 | TLB | 页表（主存） | 磁盘 | 耗时量级 | 详细动作 |
| :--- | :---: | :---: | :---: | :---: | :--- |
| **Case 1：TLB Hit** | 命中 ✅ | 不访问 | 不访问 | ~1 周期（最优） | 直接从 TLB 取出 PPN 拼出 PA |
| **Case 2：TLB Miss，页在主存** | 缺失 ❌ | 命中（Valid=1）✅ | 不访问 | ~100 周期（较慢） | 执行 Page Table Walk 查主存页表得 PPN $\to$ **更新 TLB**（替换旧项）$\to$ 拼出 PA |
| **Case 3：TLB Miss + Page Fault** | 缺失 ❌ | 缺失（Valid=0）❌ | 访问 ✅ | 数百万周期（最慢） | Page Table Walk 发现无效 $\to$ 触发缺页异常 $\to$ OS 调页入主存并更新页表 $\to$ **更新 TLB** $\to$ 拼出 PA |

> **关键推论（必考判断）**：若发生 **TLB Hit**，请求的数据**一定在主存中吗**？
> - **True！** 因为 TLB 仅缓存有效的页表项。如果该项在 TLB 中有效，它在页表中必定有效（当 OS 将某页换出到磁盘时，也会同步使 TLB 中对应项失效），因此该页必然驻留在主存中。

---

### 5.5 完整存储层次协同工作（Putting It All Together）

#### Cache vs Virtual Memory 术语与特性总对比

| 特性 | 高速缓存（Caches） | 虚拟内存（Virtual Memory） |
| :--- | :--- | :--- |
| **所处层级** | Cache $\leftrightarrow$ 主存 | 主存 $\leftrightarrow$ 磁盘 |
| **数据单元** | 块 / 行（Block / Line，~64–128 B） | 页（Page，~4–16 KiB） |
| **缺失名称** | Cache Miss | Page Fault（TLB 缺失称 TLB Miss） |
| **相联度** | 直接映射 / $N$ 路组相联 / 全相联 | 全相联（由 OS 软件决定位置） |
| **替换策略** | LRU / FIFO / Random（硬件） | 近似 LRU / FIFO / Random（OS 软件） |
| **写策略** | Write-Through 或 Write-Back | **只能 Write-Back** |
| **典型命中时间** | ~1 周期 | ~100 周期（主存 DRAM） |
| **典型缺失惩罚** | ~100 周期 | ~500 万–2000 万周期（磁盘） |
| **典型缺失率** | 1%–20% | ~0.001%（必须极低！） |

#### PIPT（物理索引、物理标签）完整访存流程

![完整存储层次结构](/blog-assets/cs61c/vm/memory-hierarchy-full.webp)

本课程默认采用 **PIPT（Physically Indexed, Physically Tagged）** Cache，即 Cache 的 Tag 和 Index 均来自**物理地址（PA）**。因此每次访存严格遵循<strong>“先地址翻译，后数据访问”</strong>两阶段：

![PIPT 架构下的地址划分](/blog-assets/cs61c/vm/pipt.webp)

![完整 PIPT 存储层次访存流程](/blog-assets/cs61c/vm/pipt-full.webp)

1. **阶段一：地址翻译（VA $\to$ PA）**
   - CPU 发出虚拟地址 VA，提取 VPN 查询 **TLB**：
     - **TLB Hit**：立即获得 PPN，拼接 Page Offset 组成 PA。
     - **TLB Miss**：访问主存中的**页表（Page Table Walk）**：
       - 若 PTE Valid = 1：取出 PPN，写入 TLB，组成 PA。
       - 若 PTE Valid = 0（**Page Fault**）：触发缺页异常，OS 从磁盘将页调入主存，更新页表并写入 TLB，重执行指令组成 PA。
2. **阶段二：数据访问（PA $\to$ Data）**
   - 将 PA 按 Cache 参数拆分为 **Physical Tag + Physical Index + Block Offset**，查询 **L1 Cache**：
     - **Cache Hit**：直接读取（或写入）数据返回 CPU。
     - **Cache Miss**：逐级向下查询 L2/L3 Cache；若末级 Cache 也缺失，则访问**主存（DRAM）**，将对应数据块逐级拷贝回 Cache，再返回 CPU。

#### 考试核心：TLB / Page Table / Cache 命中与缺失组合全分析

下表穷举了（TLB，Page Table，Cache）的全部 8 种组合情况，**务必掌握每一行的判定理由**：

| TLB | Page Table（主存） | Cache | 是否可能？ | 原因与场景说明 |
| :---: | :---: | :---: | :---: | :--- |
| **Hit** | **Hit** | **Hit** | **可能（最佳）** | 最理想情况：TLB 命中（说明页必在主存，无需查页表），且数据块正好在 Cache 中。 |
| **Hit** | **Hit** | **Miss** | **可能** | TLB 命中（页在主存），但该页内请求的这个具体 Cache 块尚未调入 Cache（或已被替换），需从主存读入 Cache。 |
| **Miss** | **Hit** | **Hit** | **可能** | 页在主存且数据块也在 Cache 中，但 TLB 容量小（或刚发生进程切换被 Flush），导致该页的翻译项被挤出 TLB。 |
| **Miss** | **Hit** | **Miss** | **可能** | TLB 缺失，查页表发现页在主存中（更新 TLB），随后查 Cache 未命中，需从主存加载数据块入 Cache。 |
| **Miss** | **Miss (Page Fault)** | **Miss** | **可能（最差）** | 页根本不在主存（在磁盘上），因此必然既不在 TLB 也不在 Cache。触发缺页异常调页入主存后，再更新 TLB 和 Cache。 |
| **Hit** | **Miss (Page Fault)** | **Hit** | **不可能 ❌** | **TLB Hit $\implies$ 页必然在主存**（TLB 仅缓存有效 PTE，换出页时会同步失效 TLB 项），不可能发生缺页。 |
| **Hit** | **Miss (Page Fault)** | **Miss** | **不可能 ❌** | 同上，TLB Hit 与 Page Fault 互斥。 |
| **Miss** | **Miss (Page Fault)** | **Hit** | **不可能 ❌** | **Cache 是主存数据的子集副本**；若发生 Page Fault（页不在主存，在磁盘），该页的数据绝不可能存在于 Cache 中（换出页时 OS 会确保相关缓存行失效/写回）。 |

> **一句话速记不可能的组合**：
> 1. **TLB Hit $\implies$ 必不 Page Fault**（排除了 2 种）。
> 2. **Page Fault $\implies$ 必不 Cache Hit**（排除了另外 1 种，合计 3 种不可能，5 种可能）。

#### 含缺页率的完整 AMAT 计算例题（为何缺页率必须极低）

已知某系统参数（为简化暂不计 TLB，设时钟频率 2 GHz）：
- L1 Cache：Hit Time = 1 cycle，Hit Rate = 95%（Miss Rate = 5%）
- L2 Cache：Hit Time = 10 cycles，局部 Hit Rate = 60%（局部 Miss Rate = 40%）
- DRAM（主存）：Hit Time = 200 cycles（100 ns），命中率记为 $R$（即**缺页率** $= 1 - R$）
- Disk（磁盘）：访问惩罚 = 20,000,000 cycles（10 ms）

**1. 假设永不缺页（$R = 100\%$）：**
$$
\begin{aligned}
\text{AMAT}_{\text{no-pf}} &= 1 + 0.05 \times (10 + 0.40 \times 200) \\
&= 1 + 0.5 + 0.02 \times 200 = \mathbf{5.5\text{ cycles}}
\end{aligned}
$$

**2. 考虑按需分页（缺页率 $1 - R$）：**
$$
\begin{aligned}
\text{AMAT} &= 1 + 0.05 \times 10 + 0.05 \times 0.40 \times \bigl(200 + (1 - R) \times 20,000,000\bigr) \\
&= 5.5 + 0.02 \times (1 - R) \times 20,000,000 \\
&= 5.5 + 400,000 \times (1 - R)
\end{aligned}
$$

代入不同缺页率对比：
- 当 $R = 99.9999\%$（缺页率 $10^{-6}$）：$\text{AMAT} = 5.5 + 0.4 = \mathbf{5.9\text{ cycles}}$
- 当 $R = 99.9\%$（缺页率 $10^{-3}$）：$\text{AMAT} = 5.5 + 400 = \mathbf{405.5\text{ cycles}}$
- 当 $R = 99\%$（缺页率 $10^{-2}$）：$\text{AMAT} = 5.5 + 4000 = \mathbf{4005.5\text{ cycles}}$（比前者慢约 **680 倍**！）

**结论**：哪怕仅有 1% 的缺页率都会让系统性能崩溃；这也从定量上彻底解释了为何虚拟内存必须使用大页、全相联放置、近似 LRU 替换与 Write-Back 写策略，并借助 OS 上下文切换来掩盖缺页代价。
