---
title: "03 · 数字逻辑与单周期 CPU"
slug: cs61c-03-digital-logic-and-single-cycle-cpu
description: "逻辑门与布尔代数化简、触发器与时序约束、FSM、MUX/ALU、单周期 RISC-V 五阶段数据通路、控制信号真值表与关键路径。"
pubDate: 2026-12-05
cover: "/blog-covers/cover-11.webp"
tags: ["CS61C","RISC-V","数字逻辑","单周期CPU","数据通路"]
category: "tech"
---
> 本文整理并完整翻译自 CS61C 课程讲义 `sds-intro`、`sds-combinational-logic`、`sds-state`、`sds-blocks` 与 `datapath` 五个章节，保留所有核心概念、公式推导、真值表、电路图引用、数据通路执行细节、控制信号表、时序分析例题与自测题。

---

## 第一部分：同步数字系统基础（Synchronous Digital Systems）

### 1.1 从软件到硬件：抽象层次

在计算机系统的抽象层次（Abstraction）中，指令集架构（Instruction Set Architecture, **ISA**）是软件与硬件的分界线。ISA 之上是高级语言、编译器、汇编器与机器码；ISA 之下则是处理器微架构（Hardware Architecture）与数字逻辑电路（Logic Circuits）。现代处理器（CPU）本质上是一个**同步数字系统（Synchronous Digital System, SDS）**，由集成电路（Integrated Circuits, **IC**）构成，用以执行机器指令。

### 1.2 导线与晶体管（Wires and Transistors）

所有数字电路的核心物理构成都是**导线（Wires）**和**晶体管（Transistors）**：

- **导线（Wires / Electrical Nodes）**：传输电信号，用于表示变量。
  - 在数字电路中，每根导线通过离散的电压电平表示二进制值 `0` 或 `1`：高电压（High Voltage）表示 `1`，低电压（Low Voltage）表示 `0`，高低电平之间存在一个未定义（Undefined）的过渡区。
  - 之所以采用**二进制**而非十进制信号，是因为随着芯片工艺微缩（摩尔定律，Moore's Law），导线变细、干扰增强；仅区分两种电压状态的电路结构最简单、抗噪声能力（Noise Immunity）最强、最容易扩展。
  - **导线束 / 总线（Wire Bundle / Bus）**：多根导线捆绑在一起可以表示多位变量（如 8 位总线 $X$ 由 $x_7 \dots x_0$ 八根单比特导线组成，电路图中用带斜杠和位宽标注的粗线表示）。

![低电压代表0，高电压代表1](/blog-assets/cs61c/sds-intro/bin-wire.webp)

![导线束表示多位信号](/blog-assets/cs61c/sds-intro/binary-rep-signals.webp)

- **晶体管（Transistors）**：半导体器件，用于放大或<strong>开关（Switch）</strong>电信号，将导线拉高到高电压（$V_{dd}$）或拉低到地（GND）。晶体管可以组合构成执行逻辑运算的电路和存储状态的电路。

#### 数字电路的五种等价表示（以 NAND 门为例）

与非门（**NAND**）接收两个二进制输入，**当且仅当两个输入都为 `1` 时输出 `0`**。同一数字电路可以有五种等价表示（课程重点使用后四种）：

1. CMOS 晶体管级电路图（Transistor Circuit Diagram）
2. 功能框图（Block Diagram）
3. 函数定义：`y = NAND(a, b)`
4. 标准逻辑门符号（Logic Gate Symbol）
5. 真值表（Truth Table）

![NAND 门的五种等价表示](/blog-assets/cs61c/sds-intro/equivalence-nand.webp)

> **传播延迟（Propagation Delay）**：任何数字电路都**无法瞬间产生结果**。由于电荷在导线和晶体管中移动需要时间，从输入变化到输出稳定为新结果之间总存在一小段延迟，称为**传播延迟**。

### 1.3 同步数字系统的定义与两大电路类型

<strong>同步数字系统（Synchronous Digital System, SDS）</strong>的定义包含两层含义：

- **同步（Synchronous）**：所有操作由一个中央**时钟（Clock）**统一协调。时钟是系统的“心跳”，两次心跳之间的时间间隔称为一个**时钟周期（Clock Cycle）**。时钟信号表现为周期性在 `0` 和 `1` 之间振荡的方波（Square Wave），现代处理器通常工作在 3–4 GHz。
  - *对比*：异步系统（Asynchronous Systems）需要在模块间局部协调通信，设计与调试困难得多；模拟电路（Analog Circuits）使用连续电压/电流表示数值。
- **数字（Digital）**：所有数值都用离散的二进制数 `0` 和 `1` 表示。

同步数字系统由两类基本电路构成：

1. **组合逻辑电路（Combinational Logic Circuits, CL）**：
   - 核心元件是**逻辑门（Logic Gates）**。
   - **无记忆（Stateless / No Memory）**：输出仅是当前输入的纯数学函数 $y = f(x)$，不依赖历史输入，也不产生副作用。输入变化后经过一定传播延迟，输出随之变化。
   - 处理器中所有算术逻辑运算、PC 递增、分支判断、目标地址计算等都由组合逻辑完成（除缓存外，芯片大部分面积被组合逻辑占据）。
2. **状态元件 / 存储电路（State Elements / Memory Circuits）**：
   - 能够<strong>记住（Store）</strong>输入信息，即使输入随后发生变化也能保持所存的值。
   - 核心元件是**寄存器（Registers）**，由时钟信号控制何时采样更新。

---

## 第二部分：组合逻辑、逻辑门与布尔代数（Combinational Logic & Boolean Algebra）

### 2.1 常用逻辑门（Common Logic Gates）

逻辑门是组合逻辑的基本原语。除了一元运算符 NOT（反相器，Inverter）外，常见逻辑门都是二元或多元运算符。输出端的“小圆圈（Bubble）”表示取反。

| 输入 $x$ | 输入 $y$ | NOT ($\overline{x}$) | AND ($x \cdot y$) | OR ($x + y$) | XOR ($x \oplus y$) | NAND ($\overline{x \cdot y}$) | NOR ($\overline{x + y}$) | XNOR ($\overline{x \oplus y}$) |
| :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| 0 | 0 | 1 | 0 | 0 | 0 | 1 | 1 | 1 |
| 0 | 1 | 1 | 0 | 1 | 1 | 1 | 0 | 0 |
| 1 | 0 | 0 | 0 | 1 | 1 | 1 | 0 | 0 |
| 1 | 1 | 0 | 1 | 1 | 0 | 0 | 0 | 1 |

![七种标准逻辑门符号：NOT, AND, OR, XOR, NAND, NOR, XNOR](/blog-assets/cs61c/sds-combinational-logic/exercises-1-gates.webp)

#### 功能完备集与通用门（Universal Gates）

实现任意组合逻辑函数**并不需要**上述全部逻辑门，以下任一子集都是<strong>功能完备（Functionally Complete）</strong>的：

- 仅使用 `{AND, NOT}`
- 仅使用 `{OR, NOT}`
- 仅使用 **NAND 门**（NAND 是**通用门 / Universal Gate**）
- 仅使用 **NOR 门**（NOR 也是**通用门 / Universal Gate**）
- 实际工程和布尔代数化简中最常用 `{AND, OR, NOT}`。

#### N 输入逻辑门（N-Input Logic Gates）

受物理性能限制，单个逻辑门的输入端通常不超过 4 个。多输入门的行为：

- **N 输入 AND / OR**：等价于反复级联 2 输入门。例如 $\text{AND}(a,b,c,d) = \text{AND}(\text{AND}(a,b), \text{AND}(c,d))$。
- **N 输入 NAND**：对 N 输入 AND 的结果取反（全部输入为 1 时才输出 0）。
- **N 输入 NOR**：对 N 输入 OR 的结果取反（全部输入为 0 时才输出 1）。
- **【重点】N 输入 XOR**：**当且仅当所有输入中 `1` 的个数为奇数（Odd）时输出 `1`**。

3 输入 XOR（$y = a \oplus b \oplus c$）真值表：

| $a$ | $b$ | $c$ | $y = \text{XOR}(a, b, c)$ |
| :---: | :---: | :---: | :---: |
| 0 | 0 | 0 | 0 |
| 0 | 0 | 1 | 1 |
| 0 | 1 | 0 | 1 |
| 0 | 1 | 1 | 0 |
| 1 | 0 | 0 | 1 |
| 1 | 0 | 1 | 0 |
| 1 | 1 | 0 | 0 |
| 1 | 1 | 1 | 1 |

### 2.2 布尔代数与化简定律（Boolean Algebra）

由 AND、OR、NOT 门组成的电路与**布尔代数（Boolean Algebra）**方程之间存在**一一对应**关系。布尔代数由 George Boole 提出，Claude Shannon 在硕士论文中首次将其映射到数字电路。

#### 基本记号

- **AND**：$a \cdot b$ 或省略点号直接写 $ab$
- **OR**：$a + b$
- **NOT**：$\overline{a}$
- **NAND**：$\overline{ab}$；**NOR**：$\overline{a+b}$；**XOR**：$a \oplus b = (a+b)\overline{ab} = a\overline{b} + \overline{a}b$

> **注意**：布尔代数中的 $\cdot$ 和 $+$ **不是**整数乘法和加法，而是布尔逻辑与（AND）和或（OR）。

#### 布尔代数九大基本定律（Laws of Boolean Algebra）

由于布尔代数的**对偶性（Duality）**，每条定律都有“与形式（AND Form）”和“或形式（OR Form）”两个对偶版本（互换 $\cdot$ 与 $+$、互换 `0` 与 `1` 即可得到对偶式）：

| 与形式（AND Form） | 或形式（OR Form） | 定律名称 |
| :---: | :---: | :--- |
| $x \cdot y = y \cdot x$ | $x + y = y + x$ | **交换律（Commutativity）** |
| $(xy)z = x(yz)$ | $(x + y) + z = x + (y + z)$ | **结合律（Associativity）** |
| $x \cdot 1 = x$ | $x + 0 = x$ | **恒等律（Identity）** |
| $x \cdot 0 = 0$ | $x + 1 = 1$ | **零一率 / 支配律（Laws of 0's and 1's）** |
| $xy + x = x$ | $(x + y)x = x$ | **吸收律 / 合并定理（Uniting / Absorption Theorem）** |
| $x(y + z) = xy + xz$ | $x + yz = (x + y)(x + z)$ | **分配律（Distributivity）** |
| $x \cdot x = x$ | $x + x = x$ | **幂等律（Idempotence）** |
| $x \cdot \overline{x} = 0$ | $x + \overline{x} = 1$ | **互补律 / 逆律（Inverse / Complement）** |
| $\overline{xy} = \overline{x} + \overline{y}$ | $\overline{x + y} = \overline{x} \cdot \overline{y}$ | **德摩根定律（DeMorgan's Laws）** |

> **关键考点提醒**：
> - **或对与的分配律** $x + yz = (x + y)(x + z)$ 在普通算术中不成立，但在布尔代数中成立！证明如下：
>   $$
>   (x + y)(x + z) = x \cdot x + xz + xy + yz = x + xy + xz + yz = x + x(y + z) + yz = x + yz
>   $$
> - **德摩根定律**：将取反符号“分配”到每个变量上，同时将运算符 AND/OR 互换。

#### 布尔代数的两大用途

1. **电路化简（Simplify Circuits）**：化简布尔表达式可直接减少逻辑门和晶体管数量，降低成本与功耗。
   - **例**：原电路 $y = ab + a + c$（3 个门）可化简为：
     $$
     y = ab + a + c = a(b + 1) + c = a(1) + c = a + c
     $$
     只需 1 个 OR 门！
2. **电路验证（Verify Circuits）**：验证两个电路或方程是否等价，方法包括**穷举真值表法**或**布尔代数推导法**。

![电路化简前：y = ab + a + c](/blog-assets/cs61c/sds-combinational-logic/equivalent-circuit.webp)

![电路化简后：y = a + c](/blog-assets/cs61c/sds-combinational-logic/equivalent-circuit-or.webp)

### 2.3 组合逻辑的三种表示与标准型（Canonical Form / SOP）

任何组合逻辑模块都有三种等价表示方法，可以互相转换：

![组合逻辑的三种表示：真值表、布尔表达式、门级电路图](/blog-assets/cs61c/sds-combinational-logic/cl-block-representation.webp)

- **真值表（Truth Table）**：**唯一（Unique）**。每个组合逻辑功能只有唯一一张真值表。
- **布尔表达式（Boolean Expression）**：**不唯一**（同一功能可有多个等价表达式），适合代数化简。
- **门级电路图（Gate Diagram）**：**不唯一**，直接对应物理晶体管实现。

#### 积之和标准型（Sum-of-Products, SOP Canonical Form）

如何从真值表直接写出布尔表达式？使用**积之和（SOP）标准型**：

1. 找出真值表中所有输出为 `1` 的行，每一行对应一个**乘积项（Product / AND Term，又称最小项 Minterm）**。
2. 每个乘积项包含**全部输入变量**（原变量或反变量）：该行中变量为 `1` 则写原变量，为 `0` 则写反变量（取补）。
3. 将所有乘积项用<strong>或（OR / $+$）</strong>连接起来。（不考虑交换律/结合律时，SOP 标准型是唯一的。）

#### 完整设计例题 1：真值表 $\rightarrow$ SOP $\rightarrow$ 化简 $\rightarrow$ 电路图

给定如下 3 输入真值表，设计其电路：

| $a$ | $b$ | $c$ | $y$ | 对应乘积项（仅 $y=1$ 的行） |
| :---: | :---: | :---: | :---: | :--- |
| 0 | 0 | 0 | **1** | $\overline{a}\overline{b}\overline{c}$ |
| 0 | 0 | 1 | **1** | $\overline{a}\overline{b}c$ |
| 0 | 1 | 0 | 0 | — |
| 0 | 1 | 1 | 0 | — |
| 1 | 0 | 0 | **1** | $a\overline{b}\overline{c}$ |
| 1 | 0 | 1 | 0 | — |
| 1 | 1 | 0 | **1** | $ab\overline{c}$ |
| 1 | 1 | 1 | 0 | — |

1. **写出 SOP 标准型**：
   $$
   y = \overline{a}\overline{b}\overline{c} + \overline{a}\overline{b}c + a\overline{b}\overline{c} + ab\overline{c}
   $$
2. **用布尔定律化简**：
   $$
   \begin{aligned}
   y &= \overline{a}\overline{b}(\overline{c} + c) + a\overline{c}(\overline{b} + b) && \text{（分配律）} \\
     &= \overline{a}\overline{b}(1) + a\overline{c}(1) && \text{（互补律 } x + \overline{x} = 1\text{）} \\
     &= \overline{a}\overline{b} + a\overline{c} && \text{（恒等律 } x \cdot 1 = x\text{）}
   \end{aligned}
   $$
3. **画出门级电路图**：

![SOP 化简后的门级电路图](/blog-assets/cs61c/sds-combinational-logic/sum-product-example.webp)

#### 完整设计例题 2：三输入多数表决电路（Majority Circuit）验证

三输入多数表决电路（至少两个输入为 1 时输出 1）的 SOP 标准型为：
$$
y = \overline{a}bc + a\overline{b}c + ab\overline{c} + abc
$$

利用幂等律（复制 $abc$ 项）化简验证其等价于 $y = ab + bc + ac$：
$$
\begin{aligned}
y &= (\overline{a}bc + abc) + a\overline{b}c + ab\overline{c} + abc && \text{（幂等律 } x = x + x\text{）} \\
  &= (\overline{a} + a)bc + a\overline{b}c + ab\overline{c} + abc && \text{（分配律）} \\
  &= bc + (a\overline{b}c + abc) + ab\overline{c} + abc && \text{（互补律 + 幂等律）} \\
  &= bc + a(\overline{b} + b)c + ab(\overline{c} + c) && \text{（分配律）} \\
  &= bc + ac + ab && \text{（互补律 + 恒等律）}
\end{aligned}
$$

![三输入多数表决电路：y = ab + bc + ac](/blog-assets/cs61c/sds-combinational-logic/majority-circuit.webp)

### 2.4 模块化设计（Modular Design）：构建 32 位相等比较器

当输入位宽很大时（例如比较两个 32 位数是否相等，真值表有 $2^{64}$ 行），直接写真值表和 SOP 完全不可行。必须采用**模块化设计**：先设计小模块，再组合成大电路。

1. **1 位相等比较器（XNOR）**：$y = ab + \overline{a}\overline{b}$，当且仅当 $a = b$ 时输出 `1`。（注：两个与门不可能同时为 1，因此输出处的 OR 门也可换为 XOR 门。）
2. **32 位相等比较器**：将 32 个 1 位比较器并行放置，比较每一对 $(a_i, b_i)$，最后用一个 32 输入 AND 门（可由 2 输入或 4 输入 AND 门树状递归构成）把 32 个结果相与，得到最终输出 `z`。这正是 RISC-V `beq` 指令相等判断的硬件基础。

![1 位相等比较器门级电路](/blog-assets/cs61c/sds-combinational-logic/compare-2-circuit.webp)

![32 位相等比较器模块化电路](/blog-assets/cs61c/sds-combinational-logic/compare-32-circuit.webp)

---

## 第三部分：状态元件、时序约束、有限状态机与电路流水线

### 3.1 信号、波形与时钟（Signals, Waveforms, and the Clock）

- **时钟信号（Clock）**：由主板产生并分发到芯片内部所有状态元件，呈现规则方波。在 CS61C 中，通常以**上升沿（Rising Edge，从 0 跳变到 1）到下一个上升沿**作为一个时钟周期 $T$。
- **电平恢复特性（Restoration Property）**：数字电路对微小电压偏差具有鲁棒性——即使输入电压未完全达到理想高低电平，门电路也会将其还原为标准的高/低电平输出，因此误差不会在级联电路中累积。
- **总线波形（Bus Waveform）**：多根导线组成的总线在波形图中用交叉带表示状态切换，封闭区间内标出该时刻的数值（如十六进制）。
- **同步数字系统的一般模型（General Model of SDS）**：
  - 由若干<strong>组合逻辑块（CL Blocks）</strong>与<strong>寄存器（Registers）</strong>交替连接而成；
  - 寄存器之间可直接背靠背连接，组合逻辑块也可背靠背连接；反馈（Feedback）是可选的；
  - **时钟信号只连接到寄存器的时钟输入端**，组合逻辑块无状态且不接时钟。

![同步数字系统的一般模型](/blog-assets/cs61c/sds-state/general-model-sds.webp)

### 3.2 寄存器与 D 触发器（Registers & Flip-Flops）

<strong>寄存器（Register）</strong>是核心状态元件：

- 在 `LOAD`（或直接用 `CLK`）控制下采样输入 `D` 并保持输出 `Q`；在两次采样之间，无论输入 `D` 如何变化，输出 `Q` 都保持不变。
- 一个 $n$ 位寄存器由 **$n$ 个并行的 1 位 D 型边沿触发器（Edge-Triggered D-Type Flip-Flop, FF）** 构成，共享同一个时钟信号 `CLK`（每个 FF 约 10 个晶体管）。
- CS61C 统一使用**上升沿触发（Positive Edge-Triggered）D 触发器**：仅在时钟上升沿瞬间采样输入 `d` 并传递给输出 `q`，其余时间忽略 `d`。

![n 位寄存器由 n 个并行 D 触发器构成](/blog-assets/cs61c/sds-state/register-components.webp)

#### 触发器三大时序参数（核心考点！）

![正边沿触发 D 触发器时序图](/blog-assets/cs61c/sds-state/timing-diagram.webp)

如上图所示，围绕时钟上升沿有三个关键时间参数：

1. **建立时间（Setup Time, $t_{\text{setup}}$，图中 A）**：在时钟上升沿**之前**，输入 `d` 必须保持稳定的最短时间。
2. **保持时间（Hold Time, $t_{\text{hold}}$，图中 B）**：在时钟上升沿**之后**，输入 `d` 必须继续保持稳定的最短时间。
   - 建立时间与保持时间共同构成一个围绕时钟上升沿的“禁止变化窗口（黄虚线之间）”；若 `d` 在此窗口内跳变，触发器可能无法可靠采样（亚稳态/采样错误）。
3. **时钟到输出延迟（Clk-to-Q Delay, $t_{\text{clk-to-q}}$，图中 C）**：时钟上升沿到来后，新采样的值传递并稳定出现在输出端 `q` 所需的时间。在此之前，`q` 的输出是无效/垃圾值（Garbage）。
   - 注：$t_{\text{hold}}$ 约束的是输入端，$t_{\text{clk-to-q}}$ 描述的是输出端，二者理论上无必然联系，但**工程实践中通常有 $t_{\text{clk-to-q}} \ge t_{\text{hold}}$**（否则两个背靠背直连的寄存器会直接发生保持时间违例）。

#### 为什么需要寄存器？累加器（Accumulator）案例

设想一个每个周期输入一个整数 $X_i$、输出累加和 $S = \sum X_i$ 的累加器：

- **错误方案（无寄存器反馈）**：直接将加法器输出接回输入。由于加法器传播延迟 $\tau_{\text{add}}$ 远小于时钟周期，在 $X_0$ 保持的同一个周期内，输出会失控地反复自加 $X_0 \rightarrow 2X_0 \rightarrow 3X_0 \dots$。
- **正确方案（加入带同步复位的寄存器）**：在反馈路径中插入寄存器（带同步复位信号 `reset`：在上升沿若 `reset = 1` 则优先将寄存器清零初始化）。寄存器将当前和锁存一个周期（寄存器输出为 $S_{i-1}$，加法器输出为 $S_i$），每个上升沿只完成一次累加。
  - 即使输入 $X_i$ 与反馈信号 $S_{i-1}$ 到达加法器的时间略有偏差，导致加法器输出短暂出现毛刺/不稳定值，只要时钟周期足够长、输出在下一个上升沿的建立时间之前稳定，寄存器就会完全忽略中间毛刺。

![带复位寄存器的累加器电路](/blog-assets/cs61c/sds-state/accumulator-circuit-register.webp)

### 3.3 同步系统的时序约束：最大时钟频率与保持时间检查（必考！）

#### 1. 关键路径与最大时钟频率（建立时间约束 / 最长路径）

**关键路径（Critical Path）**：电路中从任意寄存器（触发器）输出到任意寄存器（触发器）输入之间，<strong>延迟最大（最坏情况）</strong>的路径。

![寄存器到寄存器的关键路径时序预算](/blog-assets/cs61c/sds-state/critical-path.webp)

最小允许时钟周期 $T_{\min}$ 必须大于等于关键路径总延迟：

$$
T_{\text{clk}} \ge T_{\min} = t_{\text{clk-to-q}} + t_{\text{CL, max}} + t_{\text{setup}}
$$

其中 $t_{\text{CL, max}}$ 是所有“寄存器 $\rightarrow$ 寄存器”路径中的**最大组合逻辑延迟**。最大时钟频率（Maximum Clock Frequency）为最小周期的倒数：

$$
f_{\max} = \frac{1}{T_{\min}}
$$

> 常用单位换算：$1\text{ s} = 10^3\text{ ms} = 10^6\ \mu\text{s} = 10^9\text{ ns} = 10^{12}\text{ ps}$；
> $1 / (1\text{ ns}) = 1\text{ GHz}$，$1 / (1\text{ ps}) = 1000\text{ GHz} = 1\text{ THz}$。

#### 2. 保持时间违例检查（Hold Time Violation / 最短路径）

如果信号在上升沿之后传播得**太快**，新数据在下游寄存器的保持时间结束之前就冲到了其输入端 `D`，就会破坏当前正在采样的数据，引发**保持时间违例（Hold Time Violation）**。

因此，电路中**所有**“寄存器 $\rightarrow$ 寄存器”路径都必须满足**最短路径（最好情况）约束**：

$$
t_{\text{clk-to-q}} + t_{\text{CL, min}} \ge t_{\text{hold}}
$$

其中 $t_{\text{CL, min}}$ 是两寄存器之间**最短的组合逻辑延迟**（若是背靠背直连则为 0）。
- **如何修复保持时间违例？** 不能通过降低时钟频率（拉长周期）来解决！因为保持时间违例只与上升沿刚过后的瞬间有关，与时钟周期无关。必须**在最短路径的组合逻辑中人为插入缓冲器/延迟**，以增大 $t_{\text{CL, min}}$。

#### 经典例题：计算最大时钟频率

> **题目**：求下图中电路的最大时钟频率。假设所有寄存器的 $t_{\text{clk-to-q}} = 1\text{ ns}$、$t_{\text{setup}} = 1\text{ ns}$、$t_{\text{hold}} = 1\text{ ns}$；每个 AND 门传播延迟为 $1\text{ ns}$；所有未标注来源的外部输入均来自寄存器。

![关键路径计算例题电路（黄色高亮为经过3个与门的最长路径）](/blog-assets/cs61c/sds-state/critical-path-answer.webp)

> **解答**：
> 1. 找出从输入寄存器到输出寄存器的最长组合逻辑路径：图中黄色高亮路径依次经过 **3 个 AND 门**（尽管电路总共有 4 个 AND 门，但最长串联路径只经过 3 个）。
> 2. 计算关键路径延迟：
>    $$
>    T_{\min} = t_{\text{clk-to-q}} + 3 \times t_{\text{AND}} + t_{\text{setup}} = 1\text{ ns} + 3\text{ ns} + 1\text{ ns} = 5\text{ ns}
>    $$
> 3. 计算最大时钟频率：
>    $$
>    f_{\max} = \frac{1}{5 \times 10^{-9}\text{ s}} = 0.2 \times 10^9\text{ Hz} = 200\text{ MHz}
>    $$
> 4. （附检查保持时间）：最短路径也至少经过 1 个 AND 门，$t_{\text{clk-to-q}} + t_{\text{CL, min}} = 1 + 1 = 2\text{ ns} \ge t_{\text{hold}} = 1\text{ ns}$，无保持时间违例。

### 3.4 有限状态机（Finite State Machines, FSM）

**有限状态机（FSM）**由一组**输入（Inputs）**、一组<strong>输出（Outputs）</strong>和有限个<strong>状态（States）</strong>组成（常用于硬件缓存控制器、序列检测器等）。

- 每个状态用圆圈表示，初始状态标有“Start”或单箭头指向。
- 状态之间的有向边（转移弧）按 `输入/输出`（`input/output`）标注；指向自身的弧称为**自环（Self-loop）**，表示状态不变（但仍可改变输出）。

#### 完整设计例题：连续三个 `1` 序列检测器（Three 1's Detector）

**需求**：每时钟周期输入 1 比特；当检测到连续三个 `1` 时，在第三个 `1` 到来的周期输出 `1`（持续一个周期），随后复位重新计数。

1. **定义状态与状态转移图**：
   - `S0`（编码 `00`）：初始/复位状态，尚未见到连续的 `1`。输入 `0` 留 `S0` 输出 `0`；输入 `1` 转 `S1` 输出 `0`。
   - `S1`（编码 `01`）：已见到 1 个 `1`。输入 `0` 回 `S0` 输出 `0`；输入 `1` 转 `S2` 输出 `0`。
   - `S2`（编码 `10`）：已见到连续 2 个 `1`。输入 `0` 回 `S0` 输出 `0`；输入 `1` 回 `S0` 且**输出 `1`**。

![连续三个1序列检测器的 FSM 状态图](/blog-assets/cs61c/sds-state/three1s-fsm.webp)

2. **状态转移真值表**（PS = 当前状态 Present State，NS = 下一状态 Next State）：

| PS | INPUT | NS | OUTPUT |
| :---: | :---: | :---: | :---: |
| `00` | `0` | `00` | `0` |
| `00` | `1` | `01` | `0` |
| `01` | `0` | `00` | `0` |
| `01` | `1` | `10` | `0` |
| `10` | `0` | `00` | `0` |
| `10` | `1` | `00` | `1` |

3. **硬件电路实现**：
   - **状态寄存器（State Register）**：宽度为 $\lceil \log_2(\text{状态数}) \rceil = 2$ 位，保存当前状态 PS；每个时钟上升沿将 NS 锁存为新的 PS。
   - **组合逻辑块（CL Block）**：以 `PS` 和 `INPUT` 为输入，根据上述真值表（用 SOP 化简为逻辑门）产生 `NS` 和 `OUTPUT`。

![FSM 硬件通用闭环结构：状态寄存器 + 组合逻辑](/blog-assets/cs61c/sds-state/three1s-circuit.webp)

![序列检测器的门级组合逻辑实现](/blog-assets/cs61c/sds-state/three1s-cl-gates.webp)

### 3.5 电路级流水线（Pipelining for Performance）

寄存器不仅用于维持状态正确性，还可以作为**流水线寄存器（Pipeline Registers）**插入长组合逻辑路径中间，以提高时钟频率和**吞吐率（Throughput）**。

考虑一个级联的“加法器（Adder）+ 移位器（Shifter）”电路：

![非流水线加法-移位电路与波形](/blog-assets/cs61c/sds-state/non-pipelined-adder.webp)

![流水线加法-移位电路与波形](/blog-assets/cs61c/sds-state/pipelined-adder.webp)

- **非流水线（Non-Pipelined）**：一个周期内完成加法和移位。
  - 关键路径延迟（最小周期）：$T_{\text{non-pipe}} = t_{\text{clk-to-q}} + t_{\text{add}} + t_{\text{shift}} + t_{\text{setup}}$
  - 单次任务延迟（Latency）：$L_{\text{non-pipe}} = T_{\text{non-pipe}}$（1 个周期）
  - 吞吐率（Throughput）：$1 / T_{\text{non-pipe}}$
- **两级流水线（Pipelined）**：在加法器与移位器之间插入寄存器 `reg2`。第 1 周期做加法、第 2 周期做移位；当旧数据进入移位器时，新数据可以同时进入空闲的加法器，因此**依然每个周期都可以接收一组新输入**！
  - 关键路径延迟（最小周期）：
    $$
    T_{\text{pipe}} = \max\big\{ t_{\text{clk-to-q}} + t_{\text{add}} + t_{\text{setup}},\; t_{\text{clk-to-q}} + t_{\text{shift}} + t_{\text{setup}} \big\}
    $$
  - 单次任务延迟（Latency）：需要 2 个周期，总绝对时间（约 $2 \times T_{\text{pipe}}$，且额外多了一次寄存器的 $t_{\text{clk-to-q}} + t_{\text{setup}}$ 开销）**不会变好，反而略有增加**。
  - 吞吐率（Throughput）：$1 / T_{\text{pipe}}$，由于时钟周期大幅缩短，单位时间产出结果数显著提高。

> **核心结论**：流水线优化的是**吞吐率（Throughput，单位时间完成的结果数）**，而**不会降低单个任务的延迟（Latency）**（反而因流水线寄存器的额外开销而使单任务延迟略微增加）。

---

## 第四部分：常用组合逻辑功能模块（MUX、加减法器与 ALU）

### 4.1 多路选择器（Data Multiplexors, MUX）

<strong>多路选择器（MUX / Selector）</strong>用于从多个数据源中选择一路输出。

- 一个 **$n$ 位宽、$K$ 选 1（$K$-to-1）MUX**：
  - 有 $K$ 个数据输入（每个宽度为 $n$ 位）；
  - 有 1 个控制信号 `S`（选择端），位宽为 $\lceil \log_2 K \rceil$ 位（即 $s$ 位控制信号最多选择 $2^s$ 路输入，**控制端位宽与数据位宽 $n$ 无关**）；
  - 有 1 个 $n$ 位数据输出 `Y`。
  - *例*：32 位宽 4 选 1 MUX 选择 **4** 个输入信号，每个 **32** 位宽，有 **2** 位选择信号。

#### 1 位 2 选 1 MUX 的实现

功能定义：$s = 0$ 时 $y = a$，$s = 1$ 时 $y = b$。由 8 行真值表写出 SOP 并化简：
$$
y = \overline{s}a\overline{b} + \overline{s}ab + s\overline{a}b + sab = \overline{s}a + sb
$$

![1 位 2 选 1 MUX 门级电路](/blog-assets/cs61c/sds-blocks/mux-2-circuit.webp)

#### 层次化构造：用 2 选 1 MUX 搭 4 选 1 MUX

1 位 4 选 1 MUX 既可直接用布尔式 $e = \overline{s_1}\overline{s_0}a + \overline{s_1}s_0b + s_1\overline{s_0}c + s_1s_0d$ 实现，也可采用**层次化设计**：第一层用两个 2 选 1 MUX（由 $s_0$ 控制）将 4 路缩减为 2 路，第二层用一个 2 选 1 MUX（由 $s_1$ 控制）选出最终输出。

![用三个 2 选 1 MUX 层次化构造 4 选 1 MUX](/blog-assets/cs61c/sds-blocks/mux-4-block.webp)

### 4.2 行波进位加减法器（Ripple-Carry Adder/Subtractor）与溢出检测

#### 1. 1 位全加器（1-Bit Adder / Full-Adder Cell）

模仿手工竖式加法，将 $n$ 位加法分解为 $n$ 个 1 位全加器的**级联（Cascade）**。第 $i$ 位全加器有三个输入：$a_i, b_i$ 和来自低位的进位 $c_i$；产生两个输出：和位 $y_i$ 和向高位的进位 $c_{i+1}$。

| $a_i$ | $b_i$ | $c_i$ | $y_i$（和） | $c_{i+1}$（进位） |
| :---: | :---: | :---: | :---: | :---: |
| 0 | 0 | 0 | 0 | 0 |
| 0 | 0 | 1 | 1 | 0 |
| 0 | 1 | 0 | 1 | 0 |
| 0 | 1 | 1 | 0 | 1 |
| 1 | 0 | 0 | 1 | 0 |
| 1 | 0 | 1 | 0 | 1 |
| 1 | 1 | 0 | 0 | 1 |
| 1 | 1 | 1 | 1 | 1 |

逻辑方程非常优美：
- **和位**：$y_i = \text{XOR}(a_i, b_i, c_i) = a_i \oplus b_i \oplus c_i$（奇数个 1 时为 1）
- **进位**：$c_{i+1} = \text{MAJ}(a_i, b_i, c_i) = a_ib_i + a_ic_i + b_ic_i$（至少两个 1 时为 1）

![1 位全加器门级电路](/blog-assets/cs61c/sds-blocks/adder-1-i-circuit.webp)

#### 2. $n$ 位行波进位加法器（Ripple-Carry Adder）

将 $n$ 个 1 位全加器从低位（$i=0$）到高位（$i=n-1$）串联，前一级 $c_{i+1}$ 接后一级进位输入。做纯加法时，最低位进位输入 $c_0$ 接地（`0`）。
- 缺点：进位必须从低位逐级“行波（Ripple）”传播到最高位，因此高位结果的稳定时间最晚，延迟与位宽 $n$ 成正比。

#### 3. 溢出检测（Overflow Detection，高频考点！）

**有符号二进制补码（Signed Two's Complement）溢出检测**：
溢出只可能发生在“正 + 正 = 负”或“负 + 负 = 正”时（异号相加永不溢出）。观察最高位（符号位，第 $n-1$ 级）的进位输入 $c_{n-1}$ 与进位输出 $c_n$：

- 若 $c_{n-1} = 1$ 且 $c_n = 0$：说明两数均为正数，但低位向符号位产生了进位，导致结果符号位误变为 `1`（正溢出）。
- 若 $c_{n-1} = 0$ 且 $c_n = 1$：说明两数均为负数，符号位 `1 + 1` 产生了向外的进位，但低位没有进位补上，导致结果符号位误变为 `0`（负溢出）。
- 其他情况（$c_{n-1} = c_n$）：无溢出。

因此，**有符号溢出检测公式**极为简洁：

$$
\text{overflow}_{\text{signed}} = c_n \oplus c_{n-1}
$$

![2 位有符号加法溢出表](/blog-assets/cs61c/sds-blocks/2bit-add-overflow-table.webp)

> **补充：无符号（Unsigned）溢出检测**：
> - 无符号加法 `A + B` 溢出等价于最高位产生进位，即 $c_n = 1$。
> - 无符号减法 `A - B`（通过 `A + ~B + 1` 实现）发生借位/下溢等价于 $c_n = 0$。

#### 4. 加减法器统一设计（Adder/Subtractor）

利用补码减法恒等式：$A - B = A + (-B) = A + \overline{B} + 1$。只需两处小改动即可把加法器升级为由 1 位控制信号 `SUB` 控制的加减法器（`SUB = 0` 做 `A + B`，`SUB = 1` 做 `A - B`）：

1. **将 `SUB` 直接接到最低位进位输入 $c_0$**：`SUB = 0` 时 $c_0 = 0$；`SUB = 1` 时 $c_0 = 1$，免费实现 `+1`！
2. **用 XOR 门作为条件反相器（Conditional Inverter）**：将 $B$ 的每一位 $b_i$ 与 `SUB` 相异或后再送入全加器。
   - `SUB = 0` 时，$b_i \oplus 0 = b_i$（原样通过）；
   - `SUB = 1` 时，$b_i \oplus 1 = \overline{b_i}$（按位取反）。

![n 位行波进位加减法器（含溢出检测）](/blog-assets/cs61c/sds-blocks/nbit-add-sub.webp)

### 4.3 算术逻辑单元（Arithmetic Logic Unit, ALU）

以支持 4 种基本操作（ADD、SUB、按位 AND、按位 OR）的 32 位简易 ALU 为例：

- 输入：两个 32 位操作数 `A`、`B`；2 位控制信号 `S`（$s_1s_0$）。
- 输出：32 位结果 `R`。
  - `S = 00`：`A + B`
  - `S = 01`：`A - B`
  - `S = 10`：`A & B`（32 个并行 AND 门）
  - `S = 11`：`A | B`（32 个并行 OR 门）

![基本 4 功能 ALU 内部结构](/blog-assets/cs61c/sds-blocks/simple-alu.webp)

> **关键设计思想（并行计算 + 多路选择）**：
> 在 ALU 内部，输入 `A` 和 `B` 同时广播给**所有**运算子模块（加减法器、AND 块、OR 块），**每个周期所有运算都会同时执行**，最后由输出端的 4 选 1 MUX 根据控制信号 `S` 选出所需的唯一结果。其中低位 $s_0$ 同时复用为加减法器的 `SUB` 控制信号！

---

## 第五部分：RISC-V 单周期 CPU 数据通路、控制逻辑与指令时序

### 5.1 数据通路、控制器与五阶段划分

处理器内部由两大抽象部分组成（底层均由组合逻辑与状态元件构成）：

- **数据通路（Datapath，“肌肉”）**：执行运算和在状态元件之间搬运数据的硬件（PC、IMEM、RegFile、ImmGen、BranchComp、ALU、DMEM、MUX 等）。
- **控制器 / 控制逻辑（Control，“大脑”）**：根据当前指令位（以及分支比较器结果）生成全部控制信号，指挥数据通路完成指定操作。

<strong>单周期处理器（Single-Cycle Processor）</strong>的核心工作机制：
- **每个时钟周期完整执行一条指令**（从取指到更新 PC、写回寄存器/内存）。
- 在周期内，状态元件的当前输出驱动组合逻辑，组合逻辑的输出在下一个时钟上升沿的建立时间之前稳定；在**时钟上升沿**，所有需要更新的状态元件（PC、RegFile、DMEM）同时采样更新，进入下一条指令。
- 硬件天然并行：所有组合逻辑单元每个周期都在同时工作（即使某条指令用不到它们的输出，也只是被 MUX 或写使能信号屏蔽）。

#### 执行一条 RISC-V 指令的五个阶段（Five Phases）

> 术语区分：在单周期 CPU 中，这五个步骤称为 **阶段（Phases）**（同一周期内依次完成）；在流水线 CPU 中才称为 **级（Stages）**（每级占一个时钟周期）。

1. **取指（Instruction Fetch, `IF`）**：从指令存储器（IMEM）读取当前 `PC` 指向的 32 位指令，同时计算 `PC + 4`。
   - 涉及硬件：PC 寄存器、`+4` 加法器、`PCSel` MUX、IMEM。
2. **译码（Instruction Decode, `ID`）**：解析指令字段生成控制信号，提取并符号扩展立即数，从寄存器堆（RegFile）读取源寄存器 `R[rs1]` 和 `R[rs2]`。
   - 涉及硬件：RegFile、ImmGen、控制逻辑。
3. **执行（Execute, `EX`）**：使用 ALU 执行算术/逻辑运算或地址计算，同时（若需要）使用分支比较器比较 `R[rs1]` 和 `R[rs2]`。
   - 涉及硬件：`ASel` MUX、`BSel` MUX、Branch Comparator、ALU。
4. **访存（Memory Access, `MEM`）**：从数据存储器（DMEM）读出数据（Load），或准备数据在上升沿写入 DMEM（Store）。
   - 涉及硬件：DMEM。
5. **写回（Write Back, `WB`）**：选择写回数据（DMEM 输出、ALU 结果或 `PC + 4`），并在下一个时钟上升沿前稳定送到 RegFile 的 `wdata` 端口准备写入 `R[rd]`。
   - 涉及硬件：`WBSel` MUX、RegFile。

> **数据流向**：总体从左到右流过五个阶段，但存在两处**从右向左的反馈路径**（均在下一时钟上升沿生效，不影响当前指令）：① `WB` 阶段将结果写回中部的 RegFile；② 选出下一条指令的 `PC`（`PC + 4` 或 ALU 计算的跳转目标）送回最左侧的 PC 寄存器。

![单周期五阶段完整数据通路总览](/blog-assets/cs61c/datapath/five-step-single-cycle-datapath.webp)

![带控制逻辑的单周期数据通路总览](/blog-assets/cs61c/datapath/five-step-single-cycle-control.webp)

---

### 5.2 核心硬件部件详解（State Elements & Combinational Blocks）

#### 1. 状态元件（State Elements）读写时序特性汇总

> **考试极易踩坑点**：在单周期 CPU 中，为了在一个周期内完成全部五阶段，**所有“读”操作（IMEM 读、RegFile 读、DMEM 读）都表现为组合逻辑（异步读，不接时钟触发，地址有效后经访问延迟即输出）**；只有<strong>“写”操作（PC 写、RegFile 写、DMEM 写）是时钟上升沿触发的（Synchronous Edge-Triggered Write）</strong>！

| 部件 | 关键输入信号 | 关键输出信号 | 读行为 | 写行为（上升沿触发） |
| :--- | :--- | :--- | :--- | :--- |
| **PC**（程序计数器） | `Data In`(32), `WriteEn`(1), `clk` | `Data Out`(32) | 始终输出当前存的值 | 上升沿且写使能有效时，经 $t_{\text{clk-to-q}}$ 输出新 PC |
| **IMEM**（指令存储器） | `addr`(32) | `inst`(32) | **纯组合逻辑（只读、无时钟）**：`addr` 有效后经访问延迟输出 32 位指令 | 只读（程序加载阶段写入，运行期不写） |
| **RegFile**（寄存器堆 `x0`–`x31`） | `rs1`(5), `rs2`(5), `rd`(5), `wdata`(32), `RegWEn`(1), `clk` | `rdata1`(32), `rdata2`(32) | **组合逻辑**：只要 `rs1`/`rs2` 有效，无论 `RegWEn` 为何值，均持续输出 `R[rs1]`、`R[rs2]` | 上升沿且 `RegWEn = 1` 时，将 `wdata` 写入 `R[rd]`（`x0` 恒为 0） |
| **DMEM**（数据存储器） | `addr`(32), `wdata`(32), `MemRW`(1), `clk` | `rdata`(32) | **组合逻辑**：`MemRW = 0`（Read）且 `addr` 有效时，经访问延迟输出该地址处的字 | 上升沿且 `MemRW = 1`（Write）时，将 `wdata` 写入 `addr` |

![PC、RegFile、DMEM、IMEM 硬件框图参考：RegFile](/blog-assets/cs61c/datapath/element-regfile.webp)

#### 2. 立即数生成器（Immediate Generator, `ImmGen`）

`ImmGen` 是纯组合逻辑块，输入 32 位指令 `inst` 和 3 位控制信号 `ImmSel`，输出经过位重排和<strong>符号扩展（Sign-Extension）</strong>后的 32 位立即数 `imm`：

| 格式类型 | `ImmSel`（项目默认） | `imm[31:20]` | `imm[19:12]` | `imm[11]` | `imm[10:5]` | `imm[4:1]` | `imm[0]` |
| :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **I** | `0b000` | `inst[31]`（符号扩展） | `inst[31]` | `inst[31]` | `inst[30:25]` | `inst[24:21]` | `inst[20]` |
| **S** | `0b001` | `inst[31]`（符号扩展） | `inst[31]` | `inst[31]` | `inst[30:25]` | `inst[11:8]` | `inst[7]` |
| **B** | `0b010` | `inst[31]`（符号扩展） | `inst[31]` | `inst[7]` | `inst[30:25]` | `inst[11:8]` | **`0`**（隐含低位 0） |
| **U** | `0b011` | `inst[31:20]` | `inst[19:12]` | **`0`** | **`0`** | **`0`** | **`0`**（已左移 12 位） |
| **J** | `0b100` | `inst[31]`（符号扩展） | `inst[19:12]` | `inst[20]` | `inst[30:25]` | `inst[24:21]` | **`0`**（隐含低位 0） |

> **要点提醒**：
> - 所有立即数的符号位都固定在 `inst[31]`，这极大简化了硬件符号扩展布线。
> - `I*` 型移位立即数（如 `slli`, `srli`, `srai`）直接按 I 型处理即可，因为 ALU 移位只取输入 `B` 的低 5 位 `B[4:0]`。
> - U 型立即数已在 `ImmGen` 内部完成左移 12 位（低 12 位补 0），数据通路无需额外移位器。

![支持 I/S/B 型的立即数生成器内部多路选择结构](/blog-assets/cs61c/datapath/immgen-i-s-b-type.webp)

#### 3. 分支比较器（Branch Comparator, `BranchComp`）

为什么需要独立的分支比较器？因为分支指令在一个周期内要同时完成 **三项运算**：① `PC + 4`（专用 +4 加法器）；② `PC + imm`（占用通用 ALU）；③ 比较 `R[rs1]` 与 `R[rs2]`。通用 ALU 已被占用，因此必须新增独立的分支比较器！

- **输入**：32 位 `A`（接 `R[rs1]`）、32 位 `B`（接 `R[rs2]`）、1 位控制信号 `BrUn`（`1` = 无符号比较，`0` = 有符号比较）。
- **输出**：
  - `BrEq`（1 位）：`A == B` 时为 `1`（相等判断与有无符号无关）。
  - `BrLT`（1 位）：`A < B` 时为 `1`（受 `BrUn` 控制决定有符号/无符号比较）。
- **如何覆盖全部 6 条 B 型指令**？仅需 `BrEq` 和 `BrLT` 即可完全判定：
  - `beq`：`BrEq == 1` 时跳转；`bne`：`BrEq == 0` 时跳转。
  - `blt`（`BrUn=0`）/ `bltu`（`BrUn=1`）：`BrLT == 1` 时跳转。
  - `bge`（`BrUn=0`）/ `bgeu`（`BrUn=1`）：`BrLT == 0` 时跳转（因为 $A \ge B \iff \neg(A < B)$）。

![分支比较器与控制逻辑的双向交互](/blog-assets/cs61c/datapath/branch-branch-comparator.webp)

#### 4. RISC-V ALU

输入两个 32 位操作数 `A`、`B` 及 4 位控制信号 `ALUSel`，输出 32 位 `ALUResult`。它需要支持：R 型/I 型算术逻辑运算、Load/Store 的基址+偏移计算、Branch/Jump/AUIPC 的 PC 相对地址计算，以及 `lui` 所需的 **直通 B（`bsel`：`ALUResult = B`）**。

> 课程项目（Project 3）中 `ALUSel` 的典型编码包括：`add`(0), `sll`(1), `slt`(2), `xor`(4), `srl`(5), `or`(6), `and`(7), `mul`(8, 低32位), `mulh`(9, 有符号高32位), `mulhu`(11, 无符号高32位), `sub`(12), `sra`(13), `bsel`(15, 直接输出 `B`)。注：RISC-V ISA 本身不规定 `ALUSel` 的具体编码值。

---

### 5.3 逐类指令的数据通路执行细节

#### 1. R 型指令（如 `add`, `sub`, `and`, `or`, `xor`, `sll`, `srl`, `sra`, `slt`）

- **状态变化**：`R[rd] = R[rs1] op R[rs2]`；`PC = PC + 4`。
- **执行流程**：
  - `IF`：读 `PC`，从 IMEM 取出 `inst`；同时 `+4` 加法器算出 `PC + 4` 经 `PCSel = +4` 送回 PC 输入端。
  - `ID`：切分 `inst[19:15] -> rs1`、`inst[24:20] -> rs2`、`inst[11:7] -> rd`，从 RegFile 读出 `R[rs1]` 和 `R[rs2]`；控制器根据 `inst` 生成控制信号（如 `add` 与 `sub` 通过 `inst[30]` 区分）。
  - `EX`：`ASel = 0`（选 `R[rs1]`），`BSel = 0`（选 `R[rs2]`），ALU 按 `ALUSel` 计算结果。
  - `MEM`：跳过（`MemRW = Read`，不写 DMEM）。
  - `WB`：`WBSel = ALU`（1），`RegWEn = 1`，在下一上升沿写入 `R[rd]`。

#### 2. I 型算术/逻辑指令（如 `addi`, `andi`, `ori`, `slli` 等）

- **新增硬件**：`ImmGen`（立即数生成器）+ ALU 输入端 B 的 **`BSel` MUX**（在 `R[rs2]` 和 `imm` 之间选择）。
- **状态变化**：`R[rd] = R[rs1] op imm`；`PC = PC + 4`。
- **执行流程**：与 R 型相同，但 `ImmSel = I`、`BSel = 1`（选 `imm` 进 ALU 的 B 端）。
  - *注意*：RegFile 的 `rs2` 端口仍然会读出 `inst[24:20]` 对应的寄存器，但因为 `BSel = 1`，该信号在 MUX 处被直接忽略。

![引入 ImmGen 与 BSel MUX 支持 I 型指令](/blog-assets/cs61c/datapath/addi-new-blocks.webp)

#### 3. Load（I 型，如 `lw`）与 Store（S 型，如 `sw`）

- **新增硬件**：接入 **DMEM**；引入 **`WBSel` MUX**（在 ALU 输出与 DMEM 输出之间选择写回 RegFile 的数据）；将 `R[rs2]` 连线至 DMEM 的 `wdata` 端口；升级 `ImmGen` 支持 S 型。
- **`lw`（Load Word）**：
  - 状态变化：`R[rd] = Mem[R[rs1] + imm]`；`PC = PC + 4`。
  - 流程：`IF` 取指 $\rightarrow$ `ID` 读 `R[rs1]` 并生成 I 型 `imm` $\rightarrow$ `EX` 用 ALU（`ASel=0, BSel=1, ALUSel=Add`）算出内存地址 $\rightarrow$ `MEM` 以该地址读 DMEM（`MemRW = Read`） $\rightarrow$ `WB` 经 `WBSel = Mem`（0）且 `RegWEn = 1` 写回 `R[rd]`。
  - **关键事实**：`lw` 是唯一用到全部五个阶段（IF/ID/EX/MEM/WB）的指令！
- **`sw`（Store Word）**：
  - 状态变化：`Mem[R[rs1] + imm] = R[rs2]`；`PC = PC + 4`（**不写寄存器**）。
  - 流程：`IF` 取指 $\rightarrow$ `ID` 读 `R[rs1]`、`R[rs2]` 并生成 S 型 `imm` $\rightarrow$ `EX` 用 ALU 算出目标地址 `R[rs1] + imm` $\rightarrow$ `MEM` 将 `addr = alu`、`wdata = R[rs2]`、`MemRW = Write` 保持稳定，在下一上升沿写入 DMEM $\rightarrow$ `WB` 跳过（`RegWEn = 0`，因此 **`WBSel = *`（Don't Care / 无关项）**）。

![接入 DMEM 与 WBSel MUX 支持 Load/Store](/blog-assets/cs61c/datapath/lw-new-blocks.webp)

> **补充：部分字加载与存储（Partial Load / Partial Store，课程项目细节）**
> - DMEM 硬件按<strong>字对齐（Word-Aligned，地址为 4 的倍数）</strong>访问，会自动将地址低 2 位清零后一次性读/写 4 字节（且假设访问不跨字边界：`lw`/`sw` 末两位 `00`；`lh`/`sh` 末两位 `00/01/10`；`lb`/`sb` 任意）。
> - **Partial Load**：DMEM 读出完整 32 位字后，根据指令类型和原始 `MemAddress[1:0]` 截取对应 8 位或 16 位并进行符号扩展（`lb`/`lh`）或零扩展（`lbu`/`lhu`）。
> - **Partial Store**：根据 `MemAddress[1:0]` 将 `DataFromReg` 的低 8 位（`sb`）或低 16 位（`sh`）移位对齐到对应字节槽，并生成 4 位**字节写掩码（`MemWriteMask`）**（如 `sb` 写第 3 字节时掩码为 `1000`；非 store 指令即 `MemWEn=0` 时掩码必须为 `0000`；store 不做符号扩展）。

#### 4. B 型条件分支指令（`beq`, `bne`, `blt`, `bltu`, `bge`, `bgeu`）

- **新增硬件**：① **Branch Comparator**（分支比较器）；② PC 输入端的 **`PCSel` MUX**（在 `PC + 4` 与 `ALU` 输出的分支目标之间选择）；③ ALU 输入端 A 的 **`ASel` MUX**（在 `R[rs1]` 与 `PC` 之间选择）；④ 升级 `ImmGen` 支持 B 型（含隐含最低位 `0`）。
- **状态变化**：不写寄存器（`RegWEn = 0`），不写内存（`MemRW = Read`）；若分支成立（Taken）则 `PC = PC + imm`，否则（Not Taken）`PC = PC + 4`。
- **执行流程**：
  - `IF`：取指，算 `PC + 4`。
  - `ID`：读 `R[rs1]`、`R[rs2]`，生成 B 型 `imm`；控制器设 `BrUn`（`bltu`/`bgeu` 为 `1`，`blt`/`bge` 为 `0`，`beq`/`bne` 为 `*`）。
  - `EX`：并行两件事——① `ASel = 1`（选 `PC`）、`BSel = 1`（选 `imm`）、`ALUSel = Add`，ALU 计算目标地址 `PC + imm`；② 分支比较器比较 `R[rs1]` 与 `R[rs2]` 输出 `BrEq`、`BrLT` 给控制器，控制器据此决定 `PCSel`（`+4` 或 `ALU`）。
  - `MEM`、`WB`：跳过（`WBSel = *`）。

![B 型分支新增 Branch Comparator、PCSel MUX 与 ASel MUX](/blog-assets/cs61c/datapath/branch-new-blocks-asel.webp)

#### 5. 无条件跳转指令：`jal`（J 型）与 `jalr`（I 型）

- **新增硬件**：升级 `ImmGen` 支持 J 型；将 **`WBSel` MUX 扩展为 3 选 1**（`0` = Mem，`1` = ALU，`2` = `PC + 4`，用来把返回地址写回 `rd`）。`jalr` 无需新增任何硬件！
- **二者都不使用分支比较器**（`BrUn = *`，`PCSel` 恒为 `ALU` / Taken）。
- **`jal`（Jump and Link）**：
  - 状态变化：`R[rd] = PC + 4`；`PC = PC + imm`。
  - 控制信号：`ImmSel = J`，`ASel = 1`（选 `PC`），`BSel = 1`（选 `imm`），`ALUSel = Add`，`PCSel = ALU`，`RegWEn = 1`，`WBSel = PC+4`（2），`MemRW = Read`，`BrUn = *`。
- **`jalr`（Jump and Link Register）**：
  - 状态变化：`R[rd] = PC + 4`；`PC = R[rs1] + imm`。
  - 控制信号：与 `jal` 的**仅有的两处区别**是 **`ImmSel = I`** 和 **`ASel = 0`（选 `R[rs1]`）**！其余完全相同。

![支持 jal/jalr：扩展 WBSel MUX 接入 PC+4](/blog-assets/cs61c/datapath/jal-new-blocks.webp)

#### 6. U 型指令：`lui` 与 `auipc`

- **新增硬件**：升级 `ImmGen` 支持 U 型（高 20 位放在 `imm[31:12]`，低 12 位补 0）；ALU 增加直通 B 端的操作 **`bsel`**（输出直接等于输入 `B`，忽略输入 `A`）。
- **`lui`（Load Upper Immediate）**：
  - 状态变化：`R[rd] = imm`（已左移 12 位）；`PC = PC + 4`。
  - 控制信号：`ImmSel = U`，`ASel = *`（忽略 A 端），`BSel = 1`（选 `imm`），`ALUSel = bsel`，`WBSel = ALU`（1），`RegWEn = 1`，`MemRW = Read`，`PCSel = +4`，`BrUn = *`。
- **`auipc`（Add Upper Immediate to PC）**：
  - 状态变化：`R[rd] = PC + imm`；`PC = PC + 4`。
  - 控制信号：`ImmSel = U`，`ASel = 1`（选 `PC`），`BSel = 1`（选 `imm`），`ALUSel = Add`，`WBSel = ALU`（1），`RegWEn = 1`，`MemRW = Read`，`PCSel = +4`，`BrUn = *`。

---

### 5.4 完整控制信号真值表与控制器实现（必背/必会！）

#### 1. 九大控制信号位宽与功能一览

| 信号名 | 位宽 | 功能说明 |
| :--- | :---: | :--- |
| `PCSel` | 1 | `0`（+4）选 `PC + 4`；`1`（ALU）选 ALU 计算的跳转/分支目标地址 |
| `ImmSel` | 3 | 选择立即数格式：`I` / `S` / `B` / `U` / `J` |
| `RegWEn` | 1 | `1` 允许在上升沿写 RegFile，`0` 禁止写 |
| `BrUn` | 1 | `1` 无符号分支比较，`0` 有符号分支比较（非比较分支指令为 `*`） |
| `ASel` | 1 | `0`（Reg）送 `R[rs1]` 进 ALU 的 A 端；`1`（PC）送 `PC` 进 A 端 |
| `BSel` | 1 | `0`（Reg）送 `R[rs2]` 进 ALU 的 B 端；`1`（Imm）送 `imm` 进 B 端 |
| `ALUSel` | 4 | 选择 ALU 运算（`Add`, `Sub`, `And`, `Or`, `Xor`, `Sll`, `Srl`, `Sra`, `Slt`, `bsel` 等） |
| `MemRW` | 1 | `0`（Read）读 DMEM / 禁止写；`1`（Write）允许上升沿写 DMEM |
| `WBSel` | 2 | 选择写回 RegFile 的数据：`0` = Mem（DMEM 输出），`1` = ALU，`2` = `PC + 4` |

#### 2. 完整指令控制信号真值表（`*` 表示 Don't Care 无关项）

| 指令 | `PCSel` | `ImmSel` | `BrUn` | `ASel` | `BSel` | `ALUSel` | `MemRW` | `RegWEn` | `WBSel` |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `add` | +4 (0) | `*` | `*` | Reg (0) | Reg (0) | Add | Read (0) | 1 | ALU (1) |
| `sub` | +4 (0) | `*` | `*` | Reg (0) | Reg (0) | Sub | Read (0) | 1 | ALU (1) |
| 其他 R 型 | +4 (0) | `*` | `*` | Reg (0) | Reg (0) | 对应运算 | Read (0) | 1 | ALU (1) |
| `addi` / I 型算术 | +4 (0) | I | `*` | Reg (0) | Imm (1) | Add / 对应运算 | Read (0) | 1 | ALU (1) |
| `lw`（Load） | +4 (0) | I | `*` | Reg (0) | Imm (1) | Add | Read (0) | 1 | Mem (0) |
| `sw`（Store） | +4 (0) | S | `*` | Reg (0) | Imm (1) | Add | Write (1) | 0 | `*` |
| `beq` | 见下表 | B | `*` | PC (1) | Imm (1) | Add | Read (0) | 0 | `*` |
| `bne` | 见下表 | B | `*` | PC (1) | Imm (1) | Add | Read (0) | 0 | `*` |
| `blt` | 见下表 | B | 0 | PC (1) | Imm (1) | Add | Read (0) | 0 | `*` |
| `bltu` | 见下表 | B | 1 | PC (1) | Imm (1) | Add | Read (0) | 0 | `*` |
| `bge` | 见下表 | B | 0 | PC (1) | Imm (1) | Add | Read (0) | 0 | `*` |
| `bgeu` | 见下表 | B | 1 | PC (1) | Imm (1) | Add | Read (0) | 0 | `*` |
| `jalr` | ALU (1) | I | `*` | Reg (0) | Imm (1) | Add | Read (0) | 1 | PC+4 (2) |
| `jal` | ALU (1) | J | `*` | PC (1) | Imm (1) | Add | Read (0) | 1 | PC+4 (2) |
| `lui` | +4 (0) | U | `*` | `*` | Imm (1) | bsel | Read (0) | 1 | ALU (1) |
| `auipc` | +4 (0) | U | `*` | PC (1) | Imm (1) | Add | Read (0) | 1 | ALU (1) |

#### 3. 分支指令 `PCSel` 完整真值表

| 指令 | 分支是否跳转 | `BrEq` | `BrLT` | `PCSel` |
| :--- | :---: | :---: | :---: | :---: |
| `beq` | Not Taken / Taken | `0` / `1` | `*` / `*` | `+4` / `ALU` |
| `bne` | Not Taken / Taken | `1` / `0` | `*` / `*` | `+4` / `ALU` |
| `blt` / `bltu` | Not Taken / Taken | `*` / `*` | `0` / `1` | `+4` / `ALU` |
| `bge` / `bgeu` | Not Taken / Taken | `*` / `*` | `1` / `0` | `+4` / `ALU` |

#### 4. 控制器的两种硬件实现方式

1. **ROM + 译码器方案（教学/原型常用，结构规整、易修改）**：
   - **为什么只需 9 位指令地址 `inst[30, 14:12, 6:2]` 即可唯一识别所有 RV32I 指令？**
     - `inst[6:2]`（5 位）：7 位 `opcode` 的高 5 位（RV32I 的低 2 位 `inst[1:0]` 恒为 `11`，留给压缩指令扩展）。
     - `inst[14:12]`（3 位）：`funct3` 字段。
     - `inst[30]`（1 位）：`funct7` 中唯一用于区分指令的位（区分 `add`/`sub`、`srl`/`sra` 等）。
     - 共 $5 + 3 + 1 = 9$ 位（“9-bit ISA”），ROM 只需 $2^9 = 512$ 个表项，每项输出 14 位控制字并译码为除 `PCSel` 之外的全部控制信号。
   - **为什么 `PCSel` 不能直接存在 ROM 中？** 因为对 B 型指令，`PCSel` 依赖数据通路中分支比较器动态算出的 `BrEq` 和 `BrLT`，所以必须单独用一块组合逻辑（“Take branch?”）生成 `PCSel`。
2. **纯组合逻辑门方案（真实芯片常用，面积更小、速度更快）**：
   - 直接对控制信号真值表用 SOP 与布尔代数化简为门电路（现代芯片由逻辑综合工具自动完成）。
   - *例 1*：识别 R 型指令（`opcode = 0110011`，看高 5 位 `inst[6:2] = 01100`）：
     $$
     \text{R-Type} = \overline{\texttt{inst}[6]} \cdot \texttt{inst}[5] \cdot \texttt{inst}[4] \cdot \overline{\texttt{inst}[3]} \cdot \overline{\texttt{inst}[2]}
     $$
   - *例 2*：生成 `BrUn`（B 型指令 `inst[6:2] = 11000` 且 `funct3` 为无符号 `bltu=110` 或 `bgeu=111`，共同特征是 `inst[13] = 1`）：
     $$
     \texttt{BrUn} = (\texttt{inst}[6] \cdot \texttt{inst}[5] \cdot \overline{\texttt{inst}[4]} \cdot \overline{\texttt{inst}[3]} \cdot \overline{\texttt{inst}[2]}) \cdot \texttt{inst}[13]
     $$

![ROM + 分支判定组合逻辑控制器结构](/blog-assets/cs61c/datapath/control-design.webp)

---

### 5.5 单周期指令定时与关键路径分析（考试重中之重！）

在单周期 CPU 中，不同指令用到的硬件不同，因此**每条指令各自的有效关键路径（只考虑对该指令有意义的路径）各不相同**；而整个 CPU 共享同一个时钟，所以**时钟周期必须迁就最慢的那条指令**！

#### 1. 精细级元件延迟模型与关键路径推导

符号定义：$t_{\text{clk-to-q}}$（寄存器输出延迟）、$t_{\text{setup}}$（寄存器建立时间）、$t_{\text{mux}}$（单个 MUX 延迟）、$t_{\text{add}}$（`+4` 加法器延迟）、$t_{\text{IMEM}}$、$t_{\text{RegFile}}$、$t_{\text{Imm}}$、$t_{\text{ALU}}$、$t_{\text{DMEM}}$、$t_{\text{BrComp}}$（分支比较器延迟）。（通常假设译码控制逻辑快于 RegFile 读；`ASel` 和 `BSel` 两个 MUX 并行，只计 1 个 $t_{\text{mux}}$。）

![两条连续 add 指令的单周期时序波形图](/blog-assets/cs61c/datapath/timing-add.webp)

- **例题 1：`add` 指令的关键路径**
  需比较两条有效路径（PC 更新环 vs ALU 写回环）：
  - PC 更新环：$t_{\text{clk-to-q}} + t_{\text{add}} + t_{\text{mux}} + t_{\text{setup}}$
  - ALU 写回环：$t_{\text{clk-to-q}} + t_{\text{IMEM}} + t_{\text{RegFile}} + t_{\text{mux}} + t_{\text{ALU}} + t_{\text{mux}} + t_{\text{setup}}$
  显然 ALU 写回环更长，故：
  $$
  T_{\text{add}} = t_{\text{clk-to-q}} + t_{\text{IMEM}} + t_{\text{RegFile}} + 2 \cdot t_{\text{mux}} + t_{\text{ALU}} + t_{\text{setup}}
  $$

- **例题 2：`lw` 指令的关键路径（全 CPU 最慢！）**
  `ID` 阶段中 RegFile 读出 `R[rs1]` 与 `ImmGen` 生成 `imm` **并行进行**，取二者较大值 $\max\{t_{\text{RegFile}}, t_{\text{Imm}}\}$；随后依次经过 `ASel/BSel` MUX $\rightarrow$ ALU 算地址 $\rightarrow$ DMEM 读数据 $\rightarrow$ `WBSel` MUX $\rightarrow$ RegFile 建立时间：
  $$
  T_{\text{lw}} = t_{\text{clk-to-q}} + t_{\text{IMEM}} + \max\{t_{\text{RegFile}}, t_{\text{Imm}}\} + t_{\text{ALU}} + t_{\text{DMEM}} + 2 \cdot t_{\text{mux}} + t_{\text{setup}}
  $$

- **例题 3：`beq` 指令的关键路径（原稿思考题推导）**
  `beq` 不访问 DMEM 也不写回 RegFile，唯一需要更新的状态元件是 **PC**。到达 `PCSel` MUX 输入端的并行路径有三条：
  1. `PC + 4` 路径：$t_{\text{add}}$
  2. 分支目标地址路径（数据端）：$t_{\text{IMEM}} + t_{\text{Imm}} + t_{\text{mux}} + t_{\text{ALU}}$
  3. 分支判断路径（控制端 `PCSel`）：$t_{\text{IMEM}} + \max\{t_{\text{RegFile}}, t_{\text{ctrl}}\} + t_{\text{BrComp}} + t_{\text{BranchCtrl}}$（若忽略控制门延迟，即 $t_{\text{IMEM}} + t_{\text{RegFile}} + t_{\text{BrComp}}$）
  三者汇聚于 `PCSel` MUX 后再经 $t_{\text{mux}} + t_{\text{setup}}$ 写入 PC，因此：
  $$
  T_{\text{beq}} = t_{\text{clk-to-q}} + \max\Big\{ t_{\text{add}},\; t_{\text{IMEM}} + t_{\text{Imm}} + t_{\text{mux}} + t_{\text{ALU}},\; t_{\text{IMEM}} + t_{\text{RegFile}} + t_{\text{BrComp}} + t_{\text{BranchCtrl}} \Big\} + t_{\text{mux}} + t_{\text{setup}}
  $$

#### 2. 粗略五阶段简化定时模型（P&H 经典例题）

假设各阶段耗时由主要硬件主导（忽略 MUX、控制逻辑、PC 读写与 ImmGen 的微小延迟）：

| 阶段 | 简化耗时 | 主导硬件 |
| :--- | :---: | :--- |
| `IF`（取指） | **200 ps** | 读 IMEM |
| `ID`（译码） | **100 ps** | 读 RegFile |
| `EX`（执行） | **200 ps** | ALU 运算 |
| `MEM`（访存） | **200 ps** | 读/写 DMEM |
| `WB`（写回） | **100 ps** | 写回 RegFile（`WBSel` MUX + $t_{\text{setup}}$） |

![单周期五阶段近似时序图](/blog-assets/cs61c/datapath/timing-phases.webp)

由此可得各类指令的总耗时（P&H Figure 4.28）：

| 指令 | `IF` (200ps) | `ID` (100ps) | `EX` (200ps) | `MEM` (200ps) | `WB` (100ps) | 总耗时 |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| `add`（R 型） | X | X | X | | X | **600 ps** |
| `beq`（B 型） | X | X | X | | | **500 ps** |
| `jal`（J 型） | X | X | X | | X | **600 ps** |
| **`lw`（Load）** | **X** | **X** | **X** | **X** | **X** | **800 ps** |
| `sw`（Store） | X | X | X | X | | **700 ps** |

> **单周期 CPU 性能瓶颈结论**：
> - 尽管 `beq` 只需 500 ps、每个单阶段最多只占 200 ps，但单周期 CPU 的时钟周期必须设为最慢指令（`lw`）的耗时 **$T = 800\text{ ps}$**，最高主频仅为：
>   $$
>   f_{\max} = \frac{1}{800 \times 10^{-12}\text{ s}} = 1.25\text{ GHz}
>   $$
> - 而且在每个周期的大部分时间里，多数硬件单元处于空闲状态（例如取指完成后 IMEM 在剩余 600 ps 里都在闲置）。这正是后续引入<strong>流水线（Pipelining）</strong>的直接动机。

---

### 5.6 扩展了解：控制与状态寄存器（CSRs）与系统指令（非核心考点）

- **CSRs（Control and Status Registers）**：独立于 `x0`–`x31` 寄存器堆之外的专用寄存器（RISC-V 预留了 4096 个地址空间），用于周期计数器、定时器、性能监控及与外设/协处理器通信（单比特状态常称 Flag）。
- **CSR 指令**（opcode 均为 `1110011` SYSTEM，格式类似 I 型，高 12 位为 CSR 地址）：`csrrw`（原子读写）、`csrrs`（原子读并置位）、`csrrc`（原子读并清零），及 5 位零扩展立即数版本 `csrrwi`/`csrrsi`/`csrrci`；当 `rd = x0` 时不读取 CSR（避免触发读副作用），对应伪指令 `csrw`/`csrwi`。
- **其他 SYSTEM 指令**：`ecall`（向操作系统发起系统调用 syscall）、`ebreak`（移交控制权给调试器）、`fence`（保证多线程/协处理器视角下的内存与 I/O 访问顺序）。

---

## 附：原稿核心概念自测题与解析（Exam Quick Check）

### 组合逻辑与布尔代数
1. **判断**：化简布尔逻辑表达式不会影响硬件实现的性能。
   - **错（False）**。等价逻辑的不同门级排列可能具有不同的传播延迟，从而直接影响最大允许时钟频率。
2. **判断**：（假设每个门传播延迟相同）逻辑门数量越少，电路一定越快。
   - **错（False）**。并行排布的宽电路虽然门数更多，但串联级数（关键路径深度）可能比少量串联的门更短，因此更快。
3. **判断**：任何组合逻辑电路都可以仅用 NOR 门组合实现。
   - **对（True）**。NOR 门可以构造 AND、OR、NOT，是功能完备的通用门。

### 状态元件与时序约束
4. **判断**：$t_{\text{clk-to-q}}$ 与 $t_{\text{setup}}$ 之和可以大于一个时钟周期。
   - **错（False）**。这会导致寄存器相连时信号无法在下一个上升沿前稳定传播，引发电路不稳定。
5. **判断**：两状态元件之间**最短**的组合逻辑路径决定了电路的最大时钟频率和最小时钟周期。
   - **错（False）**。最小时钟周期和最大频率由**最长**组合逻辑路径（关键路径）决定；最短路径用于检查**保持时间违例（Hold Time Violation）**。
6. **判断**：寄存器的 `clk-to-q` 延迟是指时钟上升沿到寄存器保持时间结束之间的时间。
   - **错（False）**。`clk-to-q` 是时钟上升沿到寄存器输出端 `Q` 稳定反映新输入值所需的时间。
7. **判断**：状态元件仅在时钟上升沿更新输出，即使在两个上升沿之间输入发生变化也是如此。
   - **对（True）**。在两次上升沿之间，状态元件输出保持恒定，忽略输入变化。

### 单周期 CPU 数据通路
8. **判断**：如果减小 IMEM 的读延迟，任何（非空）程序在单周期 CPU 上都会加速。
   - **对（True）**。每条指令都必须在 `IF` 阶段读 IMEM，IMEM 在最慢指令的关键路径上，减小其延迟会直接缩短时钟周期。
9. **判断**：在同一条指令中，可以同时把立即数生成器的输出和 `R[rs2]` 送入 ALU。
   - **错（False）**。二者通过 `BSel` MUX 竞争 ALU 的 `B` 输入端，每条指令只能二选一。
10. **判断**：单周期数据通路在每条指令中都会**使用**所有硬件单元的输出。
    - **错（False）**。所有硬件单元每个周期都在运行，但未使用的输出会被控制信号（MUX 或写使能）屏蔽忽略。
11. **判断**：可以把单周期数据通路的五个阶段并行执行，以加速单条指令的执行。
    - **错（False）**。同一条指令的各阶段存在严格的数据依赖（例如必须先取指才能译码，先译码才能执行）。
12. **判断**：只有 Load 和 Store 指令需要访问 DMEM 的输入/输出。
    - **对（True）**。其他指令既不写 DMEM 也不需要等待 DMEM 读出的结果。
