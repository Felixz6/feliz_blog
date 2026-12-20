---
title: "02 · RISC-V 指令集、编码与 CALL"
slug: cs61c-02-riscv-isa-encoding-and-call
description: "RV32I 寄存器与调用约定、算术/逻辑/Load-Store/分支、栈帧与递归、R/I/S/B/U/J 逐位编码、CALL 编译汇编链接加载与速查表。"
pubDate: 2026-12-05
cover: "/blog-covers/cover-11.webp"
tags: ["CS61C","RISC-V","RV32I","指令编码","CALL"]
category: "tech"
---
> 整理自 UC Berkeley CS61C 课程讲义（`rv-intro`、`rv-data-transfer`、`rv-decision-making`、`rv-procs`、`rv-isa-formats-i`、`rv-isa-formats-ii`、`call` 与 `rv32i-green-card`）。

---

## 一、RISC-V 体系结构与汇编基础

### 1.1 指令集架构（ISA）与 RISC vs. CISC

在计算机系统的分层抽象（Abstraction）中，从上到下依次为：高级语言（如 C）→ 汇编语言（Assembly Language）→ 机器码（Machine Code）→ 硬件微架构（处理器数据通路与控制单元）→ 逻辑门与晶体管。

**指令集架构（Instruction Set Architecture, ISA）** 是软件与硬件之间严格定义的接口标准，它规定了：
1. **汇编语言（Assembly Language）**：底层计算机指令的助记符与语法；
2. **机器语言（Machine Language）**：每条指令的二进制位级表示（Bit Representation）；
3. **基本架构特性**：寄存器数量与位宽、数据类型、内存寻址模式、I/O 模型等。

![分层抽象与 ISA 接口](/blog-assets/cs61c/great-ideas/1-abstraction.webp)

> **注意：可执行二进制文件是 ISA 相关的（ISA-dependent）**。不同架构（x86、ARM、MIPS、RISC-V）有不同的指令集，RISC-V 编译出的二进制程序无法直接在 x86 处理器上运行（除非通过软件模拟/解释）。

| 维度 | CISC（复杂指令集，如 x86） | RISC（精简指令集，如 RISC-V、ARM、MIPS） |
| :--- | :--- | :--- |
| **设计理念** | 单条指令完成多个复杂任务（如同时访存并算术运算），减小代码体积、减少访存次数 | 指令集小而简单，单条指令只做一件事；将复杂性推给软件和编译器来组合简单指令 |
| **硬件实现** | 译码与控制硬件复杂、昂贵 | 硬件设计简洁，更容易提高时钟频率与流水线效率，单位时间可执行更多指令 |
| **访存模型** | 允许算术指令直接操作内存中的操作数 | **Load-Store 架构**：所有算术/逻辑运算只能针对寄存器，访存只能通过专门的 `load`/`store` 指令 |

**为什么采用 RISC-V？**
- 2010 年诞生于 UC Berkeley，**开源（Open-source）且免授权费（License-free）**；
- 架构简洁优雅（整个基础指令集定义可浓缩在一张“绿卡” Green Card 上），支持 RV32、RV64、RV128 等变体，本课程重点学习 **RV32I**（32 位基础整数指令集）。

---

### 1.2 计算机基本组成与存储层次

![冯·诺依曼计算机基本结构](/blog-assets/cs61c/great-ideas/von-neumann.webp)

计算机由三大部件组成：
1. **处理器（Processor / CPU）**：包含**控制单元（Control Unit）**和**数据通路（Datapath）**。数据通路的核心是**寄存器（Registers）**、**程序计数器（PC）**和**算术逻辑单元（ALU）**。
2. **主存（Main Memory / DRAM）**：位于处理器芯片外部，用于存放程序代码和大量数据。
3. **I/O 设备**：输入/输出设备。

**寄存器 vs. 主存（“越小越快”原则）**：
- 光速约为 $3.0 \times 10^8\text{ m/s}$，4 GHz 处理器每个时钟周期仅 $0.25\text{ ns}$。物理距离与容量直接限制访问速度。
- **寄存器**：集成在处理器内部，容量极小（RV32 共 $32 \times 4\text{ B} = 128\text{ B}$），但速度极快（与 CPU 同频），造价昂贵。
- **主存（DRAM）**：容量大（现代笔记本通常 $2\text{--}64\text{ GB}$），但访问延迟约 $100\text{ ns}$，比寄存器慢 **50~500 倍**。

![局部性原理与存储层次](/blog-assets/cs61c/great-ideas/3-memory-hierarchy.webp)

因此，编译器和汇编程序员应**尽量在寄存器中完成计算**，只有在数据量超出寄存器容量或需要跨调用/跨作用域保存时才访问内存。

---

### 1.3 汇编语言 vs. 高级语言

| 要点 | 高级语言（C / Java） | 汇编语言（RISC-V） |
| :---: | :--- | :--- |
| 1 | 变量必须先声明并指定类型（Type） | 寄存器没有类型，也不需要声明，内容只是 32 位比特（Bits） |
| 2 | **变量类型**决定运算符的具体含义 | <strong>指令操作名（opname）</strong>决定如何解释寄存器中的比特（有符号、无符号或内存地址） |
| 3 | 同一个运算符可对应多种操作（如 `+` 可做整数加法或指针算术，`*` 可做乘法或解引用） | 指令名与硬件操作一一对应（如 `add` 永远是整数加法） |
| 4 | 单条语句可包含多个运算（如 `a = b*2 - (arr[2] + *p);`） | 每一行是一条单一机器指令；复杂 C 语句会被编译为多条汇编指令 |

> **注释规范**：RISC-V 汇编使用 `#` 进行单行注释（无 `/* ... */` 多行注释）。汇编没有变量名，写清注释对调试至关重要。

---

### 1.4 RV32I 寄存器与调用约定总表

RV32I 规定了 **32 个 32 位宽的通用寄存器**（字长 Word Size = 32 位 = 4 字节），编号为 `x0` 到 `x31`（32 个是“金发姑娘原则”的折中：太多会拖慢硬件并增加成本，太少会大幅增加编译器寄存器分配复杂度）。

- **零寄存器 `x0`（`zero`）**：硬件固定连线为 `0`，**不可修改**（写入 `x0` 的结果会被丢弃）。它在精简指令集（如实现 `mv`、`li`、`j`、`neg` 等）中极其有用。
- **程序计数器 `pc`（Program Counter）**：**不属于** `x0`–`x31` 这 32 个通用寄存器，是处理器内部一个独立的特殊寄存器，存放**当前正在执行指令的字节地址**。每条 RV32I 指令占 4 字节，默认每执行完一条指令后 `PC = PC + 4`。

除了编号 `x0`–`x31`，ISA 还为每个寄存器定义了<strong>ABI 别名（Register Name）</strong>以约定函数调用时的使用规则：

| 寄存器编号 | 别名（Name） | 用途描述（Description） | 保存责任（Saver） |
| :--- | :--- | :--- | :---: |
| `x0` | `zero` | 常量 0（硬连线为 0，只读） | — |
| `x1` | `ra` | 返回地址（Return Address） | **Caller** |
| `x2` | `sp` | 栈指针（Stack Pointer） | **Callee** |
| `x3` | `gp` | 全局指针（Global Pointer，指向静态数据区，课程中禁用） | — |
| `x4` | `tp` | 线程指针（Thread Pointer，指向线程局部存储，课程中禁用） | — |
| `x5`–`x7` | `t0`–`t2` | 临时寄存器（Temporaries） | **Caller** |
| `x8` | `s0` / `fp` | 保存寄存器 0 / 帧指针（Saved Register 0 / Frame Pointer） | **Callee** |
| `x9` | `s1` | 保存寄存器 1（Saved Register 1） | **Callee** |
| `x10`–`x11` | `a0`–`a1` | 函数参数 / **返回值**（Arguments / Return Values） | **Caller** |
| `x12`–`x17` | `a2`–`a7` | 函数参数（Arguments） | **Caller** |
| `x18`–`x27` | `s2`–`s11` | 保存寄存器 2–11（Saved Registers） | **Callee** |
| `x28`–`x31` | `t3`–`t6` | 临时寄存器 3–6（Temporaries） | **Caller** |

> **记忆技巧**：
> - **Callee-saved（被调用者保存）**：`sp` 和全部 `s0`–`s11`（共 13 个）。函数若要修改它们，必须在入口保存、返回前恢复。
> - **Caller-saved（调用者保存）**：`ra`、`a0`–`a7`、`t0`–`t6`（共 16 个）。函数调用后这些寄存器的值可能被被调用者改写（易失 Volatile）。

---

## 二、算术、逻辑与移位指令

### 2.1 寄存器-寄存器算术指令：`add` 与 `sub`

R-Type 算术指令遵循严格的固定格式：`opname rd rs1 rs2`（课程惯例用空格分隔，逗号可选）：
- `rd`：目的寄存器（Destination），存放运算结果；
- `rs1`：第一源操作数寄存器（Source 1）；
- `rs2`：第二源操作数寄存器（Source 2）。

| 指令 | 名称 | 语义（Verilog 记法，`R[x]` 表示寄存器 `x` 中的值） |
| :--- | :--- | :--- |
| `add rd rs1 rs2` | ADD | `R[rd] = R[rs1] + R[rs2]` |
| `sub rd rs1 rs2` | SUBtract | `R[rd] = R[rs1] - R[rs2]` |

> **注意操作数顺序**：加法满足交换律，但减法不满足交换律，`sub rd rs1 rs2` 永远是 `R[rs1] - R[rs2]`。另外，补码的加减法在硬件上对有符号和无符号数使用同一套电路。

**例题 1**：翻译 `a = b + c + d - e;`（映射：`a→x10, b→x1, c→x2, d→x3, e→x4`）：
```asm
add x10 x1 x2    # a_temp = b + c
add x10 x10 x3   # a_temp = a_temp + d
sub x10 x10 x4   # a = a_temp - e
```

**例题 2**：翻译 `f = (g + h) - (i + j);`（映射：`f→x19, g→x20, h→x21, i→x22, j→x23`）：
```asm
# 解法 A：使用临时寄存器，严格按 C 表达式求值顺序（会覆盖 x5、x6）
add x5  x20 x21
add x6  x22 x23
sub x19 x5  x6

# 解法 B：利用代数等价 f = g + h - i - j，无需额外临时寄存器
add x19 x20 x21
sub x19 x19 x22
sub x19 x19 x23
```

---

### 2.2 立即数（Immediates）与 `addi`

**立即数（Immediate）** 是直接编码在机器指令中的数值常量（因此硬件译码后可“立即”获得）。格式为 `opname rd rs1 imm`。

| 指令 | 名称 | 语义 |
| :--- | :--- | :--- |
| `addi rd rs1 imm` | ADD Immediate | `R[rd] = R[rs1] + imm`（`imm` 为 12 位有符号补码，范围 $-2048 \sim 2047$，运算前符号扩展至 32 位） |

> **为什么没有 `subi` 指令？**
> RISC 的 “R” 代表精简（Reduced）。因为 RISC-V 的立即数是<strong>有符号（Signed）</strong>的，减法直接加负数即可：C 语句 `f = g - 10;` 直接翻译为 `addi x3 x4 -10`。

---

### 2.3 利用 `x0` 与伪指令（Pseudoinstructions）

**伪指令（Pseudoinstructions）** 不是硬件真正执行的指令，而是为方便程序员和编译器书写提供的语法糖；<strong>汇编器（Assembler）</strong>会在汇编阶段将其展开为一条或多条真实指令。

| 伪指令 | 名称 | 语义 | 真实指令展开 |
| :--- | :--- | :--- | :--- |
| `mv rd rs1` | MoVe | `R[rd] = R[rs1]` | `addi rd rs1 0` |
| `li rd imm` | Load Immediate | `R[rd] = imm` | 若 `imm` 在 $[-2048, 2047]$：`addi rd x0 imm`；否则：`lui` + `addi`（详见第 6.5 节） |
| `nop` | No OPeration | 什么都不做 | `addi x0 x0 0` |
| `neg rd rs1` | NEGate | `R[rd] = -R[rs1]` | `sub rd x0 rs1` |
| `not rd rs1` | Bitwise NOT | `R[rd] = ~R[rs1]` | `xori rd rs1 -1` |

---

### 2.4 按位逻辑、移位与比较指令

按位运算（Bitwise Operations）对 32 位操作数逐位独立计算：

| 运算 | 寄存器版（R-Type） | 立即数版（I-Type / I\*-Type） | 说明 |
| :--- | :--- | :--- | :--- |
| **按位与 AND** | `and rd rs1 rs2` | `andi rd rs1 imm` | 逐位与，常用于掩码清零 |
| **按位或 OR** | `or rd rs1 rs2` | `ori rd rs1 imm` | 逐位或，常用于置 1 |
| **按位异或 XOR** | `xor rd rs1 rs2` | `xori rd rs1 imm` | 逐位异或，与 1 异或即取反 |
| **按位取反 NOT** | `not rd rs1`（伪指令） | 无 `noti` | 展开为 `xori rd rs1 -1`（`-1` 的 32 位补码为全 1） |
| **逻辑左移** | `sll rd rs1 rs2` | `slli rd rs1 imm` | 低位补 `0`（无 `sla`，因算术左移与逻辑左移等价） |
| **逻辑右移** | `srl rd rs1 rs2` | `srli rd rs1 imm` | **高位补 `0`**（零扩展，视为无符号数） |
| **算术右移** | `sra rd rs1 rs2` | `srai rd rs1 imm` | **高位补符号位**（符号扩展，视为有符号数） |
| **小于置 1（有符号）** | `slt rd rs1 rs2` | `slti rd rs1 imm` | 若 `R[rs1] < R[rs2]`（或 `imm`），`R[rd] = 1`，否则 `0` |
| **小于置 1（无符号）** | `sltu rd rs1 rs2` | `sltiu rd rs1 imm` | 无符号比较版本 |

> **高频考点问答**：
> 1. **为什么没有 `noti` 指令？** 如果要对一个常量取反再存入寄存器，直接在汇编代码里写取反后的常量即可，无需浪费一条指令。
> 2. **为什么右移分 `srl` 和 `sra`，而左移只有 `sll`？** C 语言中 `>>` 的填充方式由变量类型决定，但 RISC-V 寄存器无类型，必须由指令决定高位补 `0`（`srl`）还是补符号位（`sra`）；而左移时低位永远补 `0`，所以无需 `sla`。
> 3. **乘法 `mul`**：通用乘法电路比移位复杂得多，不属于基础 RV32I，而是属于 **M 扩展**（`mul rd rs1 rs2`），课程中偶尔会用到。

**例题 3（位运算追踪）**：执行以下指令后，`x12` 的值是多少？
```asm
li    x10 0x34FF      # x10 = 0x000034FF
slli  x12 x10 0x10    # x12 = 0x34FF0000 (左移 16 位)
srli  x12 x12 0x08    # x12 = 0x0034FF00 (逻辑右移 8 位，高位补 0)
and   x12 x12 x10     # 0x0034FF00 & 0x000034FF = 0x00003400
```
**答案**：`0x3400`。

> **概念易错判断**：
> - **“因为只有 32 个寄存器，所以无法翻译包含超过 32 个变量的 C 表达式”** → **错（False）**。可以拆分为多步计算复用临时寄存器，或者溢出（spill）到内存栈上。
> - **“若 `p` 是 `int*` 指针且存在 `x9` 中，则 `p++;` 翻译为 `addi x9 x9 1`”** → **错（False）**。RV32I 中 `sizeof(int) = 4` 字节，指针加 1 实际移动 4 字节，应为 `addi x9 x9 4`。

---

## 三、数据传输与内存访问指令（Load / Store）

### 3.1 Load-Store 架构与基本访存

RISC-V 是 **Load-Store 架构**，以处理器为中心记忆方向：
- **Load *from* memory**：从内存读取数据到寄存器；
- **Store *to* memory**：将寄存器中的数据写入内存。

![Load 与 Store 方向](/blog-assets/cs61c/rv-data-transfer/load-store.webp)

要对内存中的数据进行运算，必须分三步：(1) `load` 到寄存器 → (2) 在寄存器间运算 → (3) 若需写回则 `store` 到内存。

#### 字访存：`lw` 与 `sw`
| 指令 | 名称 | 语义 |
| :--- | :--- | :--- |
| `lw rd imm(rs1)` | Load Word | `R[rd] = M[R[rs1] + imm][31:0]` |
| `sw rs2 imm(rs1)` | Store Word | `M[R[rs1] + imm][31:0] = R[rs2][31:0]` |

- `rs1` 称为**基址寄存器（Base Register）**，`imm` 称为**字节偏移量（Offset）**（必须是汇编期已知的常量，12 位有符号数）。
- **设计直觉**：这与 C 数组索引 `arr[i]` 完美对应——基址寄存器存放数组首地址 `&arr[0]`，偏移量对应字节步长 `i * sizeof(elem)`。

**字节序（Endianness）与自然对齐（Alignment）**：
- 本课程默认采用**小端序（Little-endian）**：数据的**最低有效字节（LSB）存放在最低内存地址**。
  - 例如 `x10 = 0x12345678`，执行 `sw x10 0(x5)`（`R[x5] = 0x100`），则内存中 `0x100` 存 `0x78`，`0x101` 存 `0x56`，`0x102` 存 `0x34`，`0x103` 存 `0x12`。
- **字对齐要求**：RV32I 中 `lw`/`sw` 的有效地址 `R[rs1] + imm` **应当是 4 的倍数**（自然对齐）；非对齐访问行为依赖具体实现且性能极差，考试和编程中视为必须对齐。

---

### 3.2 部分字访存：字节与半字（Partial Loads & Stores）

当处理 `char`（1 字节）或 `short`（2 字节）时，使用部分字访存指令：

#### Store 指令（写入内存）
| 指令 | 名称 | 语义 |
| :--- | :--- | :--- |
| `sb rs2 imm(rs1)` | Store Byte | `M[R[rs1] + imm][7:0] = R[rs2][7:0]` |
| `sh rs2 imm(rs1)` | Store Half-word | `M[R[rs1] + imm][15:0] = R[rs2][15:0]` |
| `sw rs2 imm(rs1)` | Store Word | `M[R[rs1] + imm][31:0] = R[rs2][31:0]` |

> **为什么没有 `sbu` / `shu`（无符号存储）？**
> Store 只截取源寄存器 `rs2` 的最低 8 位或 16 位直接覆盖内存对应位置，不影响相邻内存字节，**不需要也不应该做符号/零扩展**。

#### Load 指令（读入 32 位寄存器）
因为目的寄存器固定为 32 位，读入 8 位或 16 位后必须决定如何填充高位（`R[rd][31:8]` 或 `R[rd][31:16]`），因此有**符号扩展**与**零扩展**两个版本：

| 指令 | 名称 | 语义 | 扩展方式 |
| :--- | :--- | :--- | :--- |
| `lb rd imm(rs1)` | Load Byte | `R[rd] = M[R[rs1] + imm][7:0]` | **符号扩展（Sign-extend）**：高 24 位全填第 7 位（符号位） |
| `lbu rd imm(rs1)` | Load Byte Unsigned | `R[rd] = M[R[rs1] + imm][7:0]` | **零扩展（Zero-extend）**：高 24 位全填 `0` |
| `lh rd imm(rs1)` | Load Half-word | `R[rd] = M[R[rs1] + imm][15:0]` | **符号扩展（Sign-extend）**：高 16 位全填第 15 位 |
| `lhu rd imm(rs1)` | Load Half-word Unsigned | `R[rd] = M[R[rs1] + imm][15:0]` | **零扩展（Zero-extend）**：高 16 位全填 `0` |
| `lw rd imm(rs1)` | Load Word | `R[rd] = M[R[rs1] + imm][31:0]` | 完整 32 位，无需扩展（因此无 `lwu`） |

![lb 符号扩展示意图](/blog-assets/cs61c/rv-data-transfer/loadbyte.webp)

例如从内存加载字节 `0xEF`（`0b1110_1111`，最高位为 `1`）：
- `lb` 结果为 `0xFFFFFFEF`；
- `lbu` 结果为 `0x000000EF`。

---

### 3.3 经典内存访问例题

#### 例题 1：小端序 + `lb` 符号扩展
假设 `R[x5] = 0x100`，执行以下代码后 `x12` 的值是多少？
```asm
li x11 0x93F5     # x11 = 0x000093F5
sw x11 0(x5)      # 小端序写入 0x100..0x103: [0x100]=0xF5, [0x101]=0x93, [0x102]=0x00, [0x103]=0x00
lb x12 1(x5)      # 从 0x100 + 1 = 0x101 读出字节 0x93 (0b1001_0011)，符号位为 1
```
**答案**：`x12 = 0xFFFFFF93`。

#### 例题 2：指针解引用赋值 `*x = *y;`
假设 `int *x` 在 `x3` 中，`int *y` 在 `x5` 中，如何翻译 `*x = *y;`？
- 必须先用 `lw` 从 `y` 指向的内存读取值到临时寄存器，再用 `sw` 写入 `x` 指向的内存：
```asm
lw x8 0(x5)       # x8 = *y
sw x8 0(x3)       # *x = x8
```
> 常见错误：`lw x3 0(x5)` 会把 `*y` 的值直接覆盖掉指针 `x` 本身！

#### 例题 3（综合）：栈上局部数组、字符串打包与变长索引
仅使用 `t0`, `t1`, `t2` 和栈指针 `sp`，翻译如下 C 代码：
```c
int a = 5;
char b[] = "string";   // 7 字节（含 '\0'）
int c[10];             // 40 字节
uint8_t d = b[3];
c[4] = a + d;
c[a] = 20;
```
**栈帧布局设计**（相对 `sp` 偏移）：
- `int a`：`0(sp)`（占 `0..3`）
- `char b[7]`：`4(sp)`（占 `4..10`，第 11 字节填充对齐）
- `int c[10]`：`12(sp)`（占 `12..51`）
- `uint8_t d`：`52(sp)`

**完整 RISC-V 翻译与逐行解析**：
```asm
# 1. int a = 5;
li  t0 5              # R[t0] = 5
sw  t0 0(sp)          # 存入 a

# 2. char b[] = "string";  ('s'=0x73, 't'=0x74, 'r'=0x72, 'i'=0x69, 'n'=0x6E, 'g'=0x67, '\0'=0x00)
# 巧妙优化：按 4 字节字打包，注意小端序需将 4 个字符字节顺序反转！
# "stri" -> {0x73, 0x74, 0x72, 0x69} -> 小端序字 0x69727473（低地址 4(sp) 放 's'=0x73）
# "ng\0" -> {0x6E, 0x67, 0x00, 0x00} -> 小端序字 0x0000676E（低地址 8(sp) 放 'n'=0x6E）
li  t0 0x69727473
sw  t0 4(sp)
li  t1 0x0000676E
sw  t1 8(sp)

# 3. int c[10];  (未初始化，无需生成任何指令)

# 4. uint8_t d = b[3];  (&b[3] = sp + 4 + 3 = 7(sp))
lb  t0 7(sp)          # 取出 'i' (0x69)
sb  t0 52(sp)         # 存入 d

# 5. c[4] = a + d;  (&c[4] = sp + 12 + 4*4 = 28(sp))
lw  t0 0(sp)          # 加载 int a
lbu t1 52(sp)         # 加载 uint8_t d（无符号，必须用 lbu 零扩展！）
add t2 t0 t1          # t2 = a + d
sw  t2 28(sp)         # 存入 c[4]

# 6. c[a] = 20;  (下标 a 是运行期变量，不能写死立即数偏移，必须动态计算绝对地址 &c[a])
li   t0 20            # 要写入的值 20
lw   t1 0(sp)         # t1 = a
slli t1 t1 2          # t1 = a * 4 = a << 2 (sizeof(int) = 4)
addi t1 t1 12         # t1 = a * 4 + 12 (加上数组 c 相对 sp 的偏移)
add  t1 t1 sp         # t1 = sp + 12 + a * 4 = &c[a]
sw   t0 0(t1)         # c[a] = 20
```

---

## 四、控制流：条件分支与循环

### 4.1 程序计数器（PC）与控制转移

存储程序（Stored-Program）概念指出：指令本身也是二进制数据，存放在内存的<strong>代码段（Text Segment）</strong>中。处理器每条指令的执行周期为：
1. 读取 `PC`；
2. 从内存中取指（Fetch）；
3. 通过数据通路执行指令；
4. 更新 `PC`（默认 `PC = PC + 4`；分支/跳转指令会将 `PC` 更新为目标指令地址）。

![程序计数器取指过程](/blog-assets/cs61c/rv-decision-making/program-counter.webp)

RISC-V 控制转移指令分为两类：
- **无条件跳转（Unconditional Jump）**：如 `j Label`，无条件将 `PC` 设为 `Label` 地址。
- **条件分支（Conditional Branch）**：比较两个寄存器的值，若满足条件则 `PC = <Label 地址>`，否则顺序执行 `PC = PC + 4`。

> **标签（Labels）**：如 `Loop:`、`End:`，用于标记某条指令的位置，自身**不是指令**，也不会在机器码中存在，仅用于汇编器计算跳转偏移量。标签名必须唯一。

---

### 4.2 条件分支指令集

| 真实指令 | 名称 | 条件（成立则跳转） |
| :--- | :--- | :--- |
| `beq rs1 rs2 Label` | Branch if Equal | `R[rs1] == R[rs2]` |
| `bne rs1 rs2 Label` | Branch if Not Equal | `R[rs1] != R[rs2]` |
| `blt rs1 rs2 Label` | Branch if Less Than (signed) | `R[rs1] < R[rs2]`（有符号） |
| `bge rs1 rs2 Label` | Branch if Greater or Equal (signed) | `R[rs1] >= R[rs2]`（有符号） |
| `bltu rs1 rs2 Label` | Branch if Less Than (unsigned) | `R[rs1] < R[rs2]`（无符号） |
| `bgeu rs1 rs2 Label` | Branch if Greater or Equal (unsigned) | `R[rs1] >= R[rs2]`（无符号） |

> **为什么没有 `bgt`、`ble`、`bgtu`、`bleu` 真实指令？**
> 只需**交换 `rs1` 和 `rs2` 的位置**即可用上面 4 条指令等价合成，因此它们都是**伪指令**：
> - `bgt rs1 rs2 Label` $\equiv$ `blt rs2 rs1 Label`
> - `ble rs1 rs2 Label` $\equiv$ `bge rs2 rs1 Label`
> - `bgtu rs1 rs2 Label` $\equiv$ `bltu rs2 rs1 Label`
> - `bleu rs1 rs2 Label` $\equiv$ `bgeu rs2 rs1 Label`

---

### 4.3 C 控制结构到 RISC-V 的归约模式

编写高效 RISC-V 分支的核心技巧：**对条件取反（Negate the branch condition）**，让最常见的顺次执行路径（Fall-through）紧跟在分支指令之后，从而减少指令数和无条件跳转。

#### 1. `if-else` 与 `if`
```c
// C 代码: if (i == j) { x = y + z; } else { x = y - z; }
// 映射: x->x10, y->x11, z->x12, i->x13, j->x14
```
```asm
       bne x13 x14 Else   # 条件取反：若 i != j 则跳到 Else
       add x10 x11 x12    # if 分支体
       j   End            # 跳过 Else
Else:  sub x10 x11 x12    # else 分支体
End:   # ...
```
对于单独的 `if (i == j) { x = y + z; }`，取反后只需 **2 条指令**（无需 `j End`）：
```asm
       bne x13 x14 End
       add x10 x11 x12
End:   # ...
```

#### 2. 各类循环的 `goto` 归约模板
| 循环类型 | `goto` 归约等价形式 |
| :--- | :--- |
| **`while (cond) { body; }`** | `Loop: if (!cond) goto AfterLoop; body; goto Loop; AfterLoop:` |
| **`for (init; cond; inc) { body; }`** | `init; Loop: if (!cond) goto AfterLoop; body; inc; goto Loop; AfterLoop:` |
| **`do { body; } while (cond);`** | `Loop: body; if (cond) goto Loop;`（先执行一次，再判断条件） |
| **`break`** | 直接翻译为 `j AfterLoop` |

---

### 4.4 完整 `for` 循环例题：数组求和

```c
int arr[20]; // 假设 &arr[0] 存在 x8 中
int sum = 0;
for (int i = 0; i < 20; i++) {
    sum += arr[i];
}
```
**寄存器分配**：`x8 = &arr[0]`，`x9 = &arr[i]`（移动指针），`x10 = sum`，`x11 = i`，`x12 = arr[i]`，`x13 = 20`（因为分支指令只能比较寄存器，不能直接与立即数 20 比较）。

```asm
    add  x9  x8  x0    # x9 = &arr[0]
    add  x10 x0  x0    # sum = 0
    add  x11 x0  x0    # i = 0
    addi x13 x0  20    # x13 = 20（供 bge 比较）
Loop:
    bge  x11 x13 End   # 若 i >= 20，退出循环
    lw   x12 0(x9)     # x12 = arr[i]
    add  x10 x10 x12   # sum += arr[i]
    addi x9  x9  4     # 指针后移一个 int (&arr[i+1])
    addi x11 x11 1     # i++
    j    Loop          # 回到循环头
End:
    # ...
```

---

## 五、过程调用、栈帧与调用约定（Procedures & Calling Convention）

### 5.1 跳转指令：`jal` 与 `jalr`

过程调用涉及两方：**调用者（Caller）**与**被调用者（Callee）**。无条件跳转只有 **2 条真实指令**（`jal` 和 `jalr`），其余均为伪指令：

| 指令/伪指令 | 名称 | 语义 | 若为伪指令，其展开 |
| :--- | :--- | :--- | :--- |
| `jal rd label` | Jump And Link | `R[rd] = PC + 4; PC = PC + offset` | —（真实指令，J-Type） |
| `jalr rd rs1 imm` | Jump And Link Register | `R[rd] = PC + 4; PC = R[rs1] + imm` | —（真实指令，I-Type） |
| `j label` | Jump | `PC = PC + offset` | `jal x0 label`（丢弃返回地址） |
| `jal label` | Jump And Link (Pseudo) | `R[ra] = PC + 4; PC = PC + offset` | `jal ra label` |
| `jr rs1` | Jump Register | `PC = R[rs1]` | `jalr x0 rs1 0` |
| `ret` | RETurn | `PC = R[ra]` | `jalr x0 ra 0`（等价于 `jr ra`） |

> **为什么同时需要 `jal` 和 `jalr`？**
> - `jal` 通过**标签（PC 相对偏移）**跳转，适用于**函数调用**（调用者知道目标函数名），同时将返回地址 `PC + 4` 链接（Link）保存到 `ra`（`x1`）。
> - `jalr` 通过**寄存器（绝对地址）**跳转，适用于**函数返回**（被调用者可能从程序任何地方被调用，不知道调用者名字，只能跳回保存在 `ra` 中的返回地址）以及函数指针/超远距离绝对跳转。

---

### 5.2 栈帧（Stack Frames）管理

- 内存中的栈**向下增长（向低地址方向增长）**。
- 栈指针 `sp`（`x2`）始终指向**当前栈顶**（即当前栈帧的最低地址处）。
- **分配栈帧（Prologue / 序言）**：**减小** `sp`（如 `addi sp sp -12`），腾出 12 字节空间。
- **释放栈帧（Epilogue / 尾声）**：**增大** `sp`（如 `addi sp sp 12`），恢复调用者的 `sp`。

> **注意**：并非所有函数都需要栈帧！如果一个叶子函数（Leaf Procedure，不再调用其他函数）只使用 `t0`–`t6` 和 `a0`–`a7` 寄存器且没有栈上局部数组，就可以完全不操作 `sp`，避免昂贵的访存。此外，弹栈仅增大 `sp`，旧栈帧中的内存数据不会被自动清零。

---

### 5.3 调用约定（Calling Convention）：Caller-saved vs. Callee-saved

在嵌套调用（如 `main` → `sum_square` → `mult`）或递归调用（`factorial(2)` → `factorial(1)`）中，由于全机共用同一套 32 个寄存器，`ra`、`a0` 等寄存器的值很容易被后续调用**覆盖破坏（Clobber）**。如果每次调用都把全部 31 个寄存器压栈，访存开销过大。

因此 RISC-V 规定了**双向契约（Calling Convention）**：
1. **Callee-saved（被调用者保存：`sp`, `s0`–`s11`）**：
   - **调用者期望**：函数调用返回后，这些寄存器的值**保证不变**。
   - **被调用者责任**：可以自由使用它们，但**必须在 Prologue 中先保存到栈上，在 Epilogue 返回前从栈上恢复原值**。
2. **Caller-saved（调用者保存：`ra`, `a0`–`a7`, `t0`–`t6`）**：
   - **调用者期望**：函数调用返回后，这些寄存器的值**可能已被改写（不可信赖）**。如果调用者在调用之后还需要它们的旧值，**调用者必须在调用前自行保存**（存到栈上或挪到 `s` 寄存器中），调用后再恢复。
   - **被调用者责任**：可以随意修改，**无需恢复**。

> **重要澄清**：调用约定并不意味着任何寄存器是“禁止使用”的，只是规定了“谁负责保存”。另外，`ra` 在表格中属于 **Caller-saved**（因为调用子函数会覆盖 `ra`），但在习惯上，非叶子函数通常在 Prologue 开头统一保存 `ra`、在 Epilogue 结尾统一恢复 `ra`。

---

### 5.4 过程调用的六个基本步骤（Six Fundamental Steps）

| 步骤 | 责任方 | 操作内容 |
| :---: | :---: | :--- |
| **1** | **Caller** | **准备调用**：若有需要跨调用保留的 Caller-saved 寄存器（`t0`–`t6`, `a0`–`a7`, `ra`），先保存到栈或 `s` 寄存器；将参数放入 `a0`–`a7`（超出 8 个参数放栈上） |
| **2** | **Caller** | **转移控制**：执行 `jal ra fnLabel`（保存 `PC + 4` 到 `ra` 并跳转至被调用者） |
| **3** | **Callee** | **Prologue（序言）**：减小 `sp` 分配栈帧；保存本函数会用到的 Callee-saved 寄存器（`s0`–`s11`）；若本函数会调用子函数，保存 `ra`；为局部数组等分配栈空间 |
| **4** | **Callee** | **执行函数体**：完成具体计算任务 |
| **5** | **Callee** | **Epilogue（尾声）**：将返回值放入 `a0`（必要时还有 `a1`）；从栈上恢复 `ra` 和之前保存的 `s` 寄存器；增大 `sp` 释放栈帧 |
| **6** | **Callee** | **返回控制**：执行 `jr ra`（或 `ret`）跳回调用者 |

#### 标准示例：同时展示 Callee-saved 与 Caller-saved
```asm
func_a:
    # Prologue：保存 ra 和用到的 callee-saved 寄存器 s0
    addi sp sp -8
    sw   ra 0(sp)
    sw   s0 4(sp)

    addi t1 x0 10       # 使用 t1
    addi s0 x0 20       # 使用 s0

    # 调用 func_b 前：若之后还需使用 t1（caller-saved），必须由调用者自行保存！
    addi sp sp -4
    sw   t1 0(sp)

    jal  ra func_b      # 调用子函数

    # 调用返回后：恢复 t1 并释放临时栈空间
    lw   t1 0(sp)
    addi sp sp 4
    addi t1 t1 5        # 继续使用 t1
    addi s0 s0 5        # s0 由 func_b 保证未被破坏

    # Epilogue：恢复 ra、s0 并释放栈帧
    lw   ra 0(sp)
    lw   s0 4(sp)
    addi sp sp 8
    ret
```

---

### 5.5 完整递归过程调用例题

#### 例题 1：递归阶乘 `factorial(n)`
```c
// 假设 n >= 1
int factorial(int n) {
    if (n == 1) return 1;
    int a = n * factorial(n - 1);
    return a;
}
```
```asm
main:
    li  a0 3
    jal ra factorial
    # ...

factorial:
    # --- Prologue ---
    addi sp sp -8        # 分配 8 字节栈帧（存放 ra 和 s0）
    sw   ra 0(sp)        # 保存返回地址（因为下面有递归调用）
    sw   s0 4(sp)        # 保存调用者的 s0（callee-saved）
    # --- Body ---
    mv   s0 a0           # 将参数 n 存入 s0（保证跨递归调用后 n 不丢失）
    li   t0 1            # 准备常量 1 供 bne 比较
    bne  s0 t0 recurse   # 若 n != 1，跳至递归分支
    # --- Base Case ---
    li   a0 1            # 返回值 = 1
    j    epilogue        # 注意：必须跳到 epilogue，不能直接 jr ra！
recurse:
    addi a0 s0 -1        # 准备参数 n - 1
    jal  ra factorial    # 递归调用 factorial(n - 1)，返回值在 a0
    mul  a0 s0 a0        # a0 = n * factorial(n - 1)
epilogue:
    # --- Epilogue ---
    lw   ra 0(sp)        # 先从栈恢复寄存器
    lw   s0 4(sp)
    addi sp sp 8         # 再弹栈恢复 sp
    jr   ra              # 返回调用者
```
> **高频考点解析**：
> 1. **为什么把 `a0` 搬到 `s0`？** 因为 `a0` 是 Caller-saved，递归调用返回时 `a0` 会被覆盖为 `factorial(n-1)` 的返回值，而 `s0` 是 Callee-saved，递归返回后仍保留原来的 `n`。
> 2. **为什么 Base Case 写 `j epilogue` 而不是 `jr ra`？** 即使命中基准情况，Prologue 已经压栈修改了 `sp` 和 `s0`，必须经过 Epilogue 恢复 `s0`、`ra` 并弹栈，否则会破坏调用约定导致栈泄漏！
> 3. **Epilogue 顺序**：必须**先 `lw` 恢复寄存器，再 `addi sp sp 8` 弹栈**（不可颠倒，否则逻辑上访问的是已释放的栈空间）。

#### 例题 2：递归累加 `foo(i)` 与 `main` 多次调用
```c
int foo(int i) {
    if (i == 0) return 0;
    int a = i + foo(i - 1);
    return a;
}
int j = foo(3);
int k = foo(100);
int m = j + k;
```
```asm
    j main
foo:
    addi sp sp -8        # Prologue
    sw   ra 0(sp)
    sw   s0 4(sp)
    mv   s0 a0           # s0 = i
    bne  s0 x0 Next      # 若 i != 0 跳到递归
    li   a0 0            # base case 返回 0
    j    Epilogue
Next:
    addi a0 s0 -1        # 参数 i - 1
    jal  ra foo          # a0 = foo(i - 1)
    add  a0 s0 a0        # a0 = i + foo(i - 1)
Epilogue:
    lw   ra 0(sp)
    lw   s0 4(sp)
    addi sp sp 8
    jr   ra
main:
    li   a0 3
    jal  ra foo          # j = foo(3)
    mv   s0 a0           # 把 j 存入 s0（防止下次调用 foo 时被覆盖）
    li   a0 100
    jal  ra foo          # k = foo(100)
    mv   s1 a0           # s1 = k
    add  a0 s0 s1        # m = j + k
```

> **调用约定概念易错题**：
> - **“函数返回后 `t` 寄存器可能改变，但 `a` 寄存器一定不变”** → **错（False）**。`a0`–`a7` 全都是 Caller-saved，且 `a0`/`a1` 直接用于传回返回值。
> - **“栈指针 `sp` 只能在函数开头和结尾修改”** → **错（False）**。虽然通常在 Prologue/Epilogue 统一操作，但在函数体中间调用子函数前，完全可以临时 `addi sp sp -4` 保存 Caller-saved 寄存器，调用后再恢复。

---

## 六、RISC-V 指令编码格式（Instruction Formats）

### 6.1 指令编码核心原则与六大格式总表

RV32I 的所有真实指令都是 **32 位定长**（与数据字长相同，复用访存硬件）。RISC-V 定义了 **6 种基本指令格式**（外加移位立即数特例 `I*`）：**R、I（I\*）、S、B、U、J**。

**硬件简化的三大黄金设计原则**：
1. **最低 7 位（`inst[6:0]`）永远是 `opcode`**：每种指令格式拥有互不重叠的 `opcode` 集合，硬件译码器先看 `opcode` 即可唯一确定指令格式。
2. **寄存器字段位置尽量固定**：只要指令包含 `rs1`、`rs2`、`rd`，它们永远分别位于 `inst[19:15]`、`inst[24:20]`、`inst[11:7]`（各 5 位无符号数，对应 `x0`–`x31`）。硬件甚至在完全译码前就能提前读取寄存器堆！
3. **立即数的符号位永远在最高位 `inst[31]`**：便于硬件快速做符号扩展（Sign Extension）。

#### 六大指令格式逐位字段总表

| 格式 | `31:25` (7b) | `24:20` (5b) | `19:15` (5b) | `14:12` (3b) | `11:7` (5b) | `6:0` (7b) | 典型指令 |
| :---: | :---: | :---: | :---: | :---: | :---: | :---: | :--- |
| **R** | `funct7` | `rs2` | `rs1` | `funct3` | `rd` | `opcode` | `add`, `sub`, `xor`, `sll`, `slt` |
| **I** | `imm[11:0]` (12b: `31:20`) | ← | `rs1` | `funct3` | `rd` | `opcode` | `addi`, `lw`, `lb`, `jalr` |
| **I\*** | `imm[11:5]` (类似 `funct7`) | `imm[4:0]` | `rs1` | `funct3` | `rd` | `opcode` | `slli`, `srli`, `srai` |
| **S** | `imm[11:5]` | `rs2` | `rs1` | `funct3` | `imm[4:0]` | `opcode` | `sw`, `sh`, `sb` |
| **B** | `imm[12\|10:5]` | `rs2` | `rs1` | `funct3` | `imm[4:1\|11]` | `opcode` | `beq`, `bne`, `blt`, `bge` |
| **U** | `imm[31:12]` (20b: `31:12`) | ← | ← | ← | `rd` | `opcode` | `lui`, `auipc` |
| **J** | `imm[20\|10:1\|11\|19:12]` (20b: `31:12`) | ← | ← | ← | `rd` | `opcode` | `jal` |

---

### 6.2 寻址模式（Addressing Modes）与 PC 相对偏移计算

RISC-V 有三种常见寻址方式：
1. **基址偏移寻址（Base / Displacement Addressing）**：用于 Load/Store，`Addr = R[rs1] + imm`。
2. **PC 相对寻址（PC-Relative Addressing）**：用于顺序执行（`PC + 4`）、**所有 B-Type 分支**、**J-Type `jal`** 和 `auipc`，计算方式为 `PC = PC + offset`。
   - **优势：位置无关代码（Position-Independent Code, PIC）**——整段代码在内存中整体搬移时，内部相对偏移量完全不变！
3. **绝对寻址（Absolute Addressing）**：仅用于 **`jalr`**（`PC = R[rs1] + imm`），对代码搬移敏感（Position-Dependent）。

**PC 相对偏移计算例题**：
```asm
0x0C  Loop: beq  x19 x10 End
0x10        add  x18 x18 x10
0x14        addi x19 x19 -1
0x18        j    Loop
0x1C  End:  # target instr
```
- `beq` **不跳转**：`PC` 更新偏移为 **`+4`**（到 `0x10`）；
- `beq` **跳转**（`0x0C` → `0x1C`）：`offset = 0x1C - 0x0C = 0x10 = +16`（向后第 4 条指令）；
- `j Loop`（`0x18` → `0x0C`）：`offset = 0x0C - 0x18 = -12`（向前第 3 条指令）。

![PC 相对偏移计算示例](/blog-assets/cs61c/rv-isa-formats-ii/offsets.webp)

---

### 6.3 R-Type、I-Type（含 I\*）与 S-Type 详解

![R/I/S 三种格式字段对比](/blog-assets/cs61c/rv-isa-formats-i/R-I-S-type-comparison.webp)

#### 1. R-Type（寄存器-寄存器运算）
- 全部 10 条 R-Type 指令共用唯一 `opcode = 0110011`。
- `funct3` 有 8 种取值，其中两组共享 `funct3`，仅靠 **`funct7` 的第 30 位（`inst[30]`）** 区分以复用硬件：
  - `funct3 = 000`：`add`（`funct7 = 0000000`） vs. `sub`（`funct7 = 0100000`，bit 30 置 1 表示对 `rs2` 取补码再相加）。
  - `funct3 = 101`：`srl`（`funct7 = 0000000`） vs. `sra`（`funct7 = 0100000`，bit 30 置 1 表示高位符号扩展）。

**编码例题**：将 `add x18 x19 x10` 编码为机器码：
- `opcode = 0110011`，`funct3 = 000`，`funct7 = 0000000`
- `rd = x18 = 10010`，`rs1 = x19 = 10011`，`rs2 = x10 = 01010`
- 拼接：`0000000 | 01010 | 10011 | 000 | 10010 | 0110011` = `0x00A98933`。

**反汇编例题**：将 `0x01B342B3` 反汇编为 RISC-V 指令：
1. 转二进制：`0000 0001 1011 0011 0100 0010 1011 0011`
2. 看最低 7 位 `opcode = 0110011` → 确定为 **R-Type**
3. 按 R-Type 切分：
   - `funct7 = 0000000`、`funct3 = 100` → 查表为 `xor`
   - `rd = 00101` = 5 (`x5` / `t0`)
   - `rs1 = 00110` = 6 (`x6` / `t1`)
   - `rs2 = 11011` = 27 (`x27` / `s11`)
4. 结果：**`xor t0 t1 s11`**（即 `xor x5 x6 x27`）。

#### 2. I-Type 与 I\*-Type（立即数运算、Load、`jalr`）
- **4 个不同 `opcode`**：算术立即数 `0010011`、Load `0000011`、`jalr` `1100111`、系统调用 `ecall`/`ebreak` `1110011`。
- **`imm[11:0]`**：12 位有符号补码（范围 $-2048 \sim 2047$），参与运算前由硬件**符号扩展为 32 位**。
- **为什么 Load 和 `jalr` 也用 I-Type？** 因为它们同样需要 `rd`、`rs1` 和 12 位 `imm`，且都需要计算 `R[rs1] + imm`，可直接复用 I-Type 算术数据通路。
- **I\*-Type（移位立即数 `slli`, `srli`, `srai`）**：32 位寄存器最大有效移位量为 31，只需 **5 位无符号移位量** 放在 `imm[4:0]`（`inst[24:20]`），高 7 位 `imm[11:5]`（`inst[31:25]`）用作功能区分（与 R-Type 一致，`srai` 的 `inst[30] = 1`）。

**编码例题 1**：`addi x15 x1 -50`
- `opcode = 0010011`，`funct3 = 000`，`rd = 01111` (15)，`rs1 = 00001` (1)
- `-50` 的 12 位补码：`+50 = 0000 0011 0010` → 取反加 1 得 `1111 1100 1110`
- 拼接：`111111001110 | 00001 | 000 | 01111 | 0010011` = `0xFCE08793`。

**编码例题 2**：`lw x14 8(x2)`
- `opcode = 0000011`，`funct3 = 010`（word），`rd = 01110` (14)，`rs1 = 00010` (2)，`imm = 000000001000` (8)
- 拼接：`000000001000 | 00010 | 010 | 01110 | 0000011` = `0x00812703`。

#### 3. S-Type（Store 指令：`sb`, `sh`, `sw`）
- 唯一 `opcode = 0100011`；`funct3` 与 Load 完全对应：`sb`/`lb` 为 `000`，`sh`/`lh` 为 `001`，`sw`/`lw` 为 `010`。
- **为什么要把 12 位立即数拆成 `imm[11:5]`（bits 31–25）和 `imm[4:0]`（bits 11–7）？**
  - Store 需要两个源寄存器 `rs1`（基址）和 `rs2`（待存数据），不需要目的寄存器 `rd`。为了**保持 `rs1` 和 `rs2` 的位位置与 R-Type 完全一致**，就把 `imm` 拆开填入原本 `funct7` 和 `rd` 的空位中！

**编码例题**：`sw x14 36(x2)`
- `opcode = 0100011`，`funct3 = 010`，`rs1 = x2 = 00010`，`rs2 = x14 = 01110`
- `imm = 36 = 0b0000_0010_0100` → 拆分为 `imm[11:5] = 0000001`、`imm[4:0] = 00100`
- 拼接：`0000001 | 01110 | 00010 | 010 | 00100 | 0100011` = `0x02E12223`。

---

### 6.4 B-Type（条件分支）详解

- 全部 6 条分支指令共用 `opcode = 1100011`，由 `funct3` 区分：`beq (000)`, `bne (001)`, `blt (100)`, `bge (101)`, `bltu (110)`, `bgeu (111)`。
- **13 位有符号字节偏移量，隐含最低位 `imm[0] = 0`**：
  - 指令中实际只编码 12 位 `imm[12:1]`，硬件自动在末尾补 `0` 形成 13 位有符号字节偏移 `{imm[12:1], 0}`。
  - **为什么以半字（2 字节）为单位而非 4 字节？** 为了兼容 RISC-V 的 **16 位压缩指令扩展（C Extension）**。在纯 32 位指令程序（RV32I）中，分支目标永远是 4 的倍数，因此 `imm[1]`（即指令的 bit 8）和 `imm[0]` 永远为 `0`。
  - **跳转范围**：13 位有符号偶数偏移范围为 $[-4096, +4094]$ 字节；对于 32 位对齐的指令，实际可达范围为 $[-4096, +4092]$ 字节，即当前 `PC` 前后 **$\pm 2^{10}$ 条（$-1024 \sim +1023$ 条）32 位指令**。
- **为什么 B-Type 立即数位序看起来很乱（`imm[12|10:5]` 和 `imm[4:1|11]`）？**
  - 对比 S-Type 与 B-Type 可见：**只有 2 个比特位含义发生了变化**！
    - `inst[31]` 始终保留为立即数符号位（S-Type 中是 `imm[11]`，B-Type 中是 `imm[12]`）；
    - `imm[10:5]` 仍留在 `inst[30:25]`，`imm[4:1]` 仍留在 `inst[11:8]`；
    - 原本 S-Type 中放 `imm[0]` 的 `inst[7]`，因为 B-Type 隐含 `imm[0]=0`，刚好腾出来放 `imm[11]`！
  - 这种“位重排（Swirling）”极大减少了硬件多路选择器的复杂度。

![I/S/B 三种格式立即数位对齐对比](/blog-assets/cs61c/rv-isa-formats-ii/ISB-type-comparison.webp)

**编码例题**：`beq x19 x10 End`（假设 `End` 在当前指令之后 `+16` 字节处）
- `opcode = 1100011`，`funct3 = 000`，`rs1 = x19 = 10011`，`rs2 = x10 = 01010`
- 13 位偏移 `+16 = 0b0_0000_0001_0000`：
  - `imm[12] = 0`，`imm[11] = 0`，`imm[10:5] = 000000`，`imm[4:1] = 1000`（最低位 `imm[0]=0` 舍弃不编码）
- 填入字段：`imm[12|10:5] = 0000000`，`imm[4:1|11] = 10000`
- 拼接：`0000000 | 01010 | 10011 | 000 | 10000 | 1100011` = `0x00A98863`。

---

### 6.5 U-Type（`lui`、`auipc`）与大立即数构造陷阱

I-Type 立即数只有 12 位，无法直接构造 32 位大常量。RISC-V 通过 **U-Type（Upper Immediate）** 配合 I-Type 用两条指令拼出任意 32 位常量：

| 指令 | `imm[31:12]` (20b) | `rd` (5b) | `opcode` (7b) | 语义 |
| :--- | :---: | :---: | :---: | :--- |
| `lui rd immu` | `immu` | `rd` | `0110111` | `R[rd] = immu << 12`（高 20 位设为 `immu`，低 12 位清零） |
| `auipc rd immu` | `immu` | `rd` | `0010111` | `R[rd] = PC + (immu << 12)`（用于 PC 相对大偏移寻址） |

#### 考试必考陷阱：`li rd imm` 展开与 `addi` 符号扩展 `+1` 修正！
当 `imm` 超出 $[-2048, 2047]$ 时，`li` 展开为 `lui` + `addi`（**共 2 条指令 = 64 位**）。
**致命陷阱**：`addi` 会对低 12 位立即数做**符号扩展**！若低 12 位的最高位（即 `imm[11]`，十六进制第 3 位 $\ge \text{0x8}$）为 `1`，`addi` 实际上会加上一个负数（高 20 位全为 `F`，等价于对高 20 位**减 1**）！

**解决方法**：检查低 12 位 `lo12` 的最高位（`bit 11`）：
- **若 `bit 11 == 0`**（低 12 位为正数，`0x000`–`0x7FF`）：直接拆成 `hi20` 和 `lo12`。
  - 例：`li x10 0x87654321`（`0x321` 最高位为 0）：
    ```asm
    lui  x10 0x87654       # x10 = 0x87654000
    addi x10 x10 0x321     # x10 = 0x87654000 + 0x00000321 = 0x87654321
    ```
- **若 `bit 11 == 1`**（低 12 位为负数，`0x800`–`0xFFF`）：**必须预先给 `lui` 的高 20 位加 1（`hi20 + 1`）**，以抵消 `addi` 符号扩展带来的减 1！
  - 例：`li x10 0xB0BACAFE`（`0xAFE = 0b1010_1111_1110`，最高位为 1，符号扩展后为 `0xFFFFFAFE`）：
    ```asm
    # 错误写法：lui 0xB0BAC + addi 0xAFE -> 0xB0BAC000 + 0xFFFFFAFE = 0xB0BABAFE (少了 0x1000!)
    # 正确写法：
    lui  x10 0xB0BAD       # 0xB0BAC + 1 = 0xB0BAD -> x10 = 0xB0BAD000
    addi x10 x10 0xAFE     # 0xB0BAD000 + 0xFFFFFAFE = 0xB0BACAFE ✓
    ```

![lui+addi 未加 1 修正导致的错误](/blog-assets/cs61c/rv-isa-formats-ii/li-lui-strawman.webp)

---

### 6.6 J-Type（`jal`）与超远距离跳转

- 唯一指令：`jal rd label`，`opcode = 1101111`。
- **21 位有符号字节偏移量，隐含 `imm[0] = 0`**：编码在 `inst[31:12]` 中，位序为 **`imm[20 | 10:1 | 11 | 19:12]`**（保持 `inst[31]` 为符号位、`imm[10:1]` 与 I-Type 对齐、`imm[19:12]` 与 U-Type 对齐）。
- **跳转范围**：21 位有符号偶数偏移，可达当前 `PC` 前后 **$\pm 2^{20}$ 字节（$\pm 1\text{ MiB}$）**，即 **$\pm 2^{18}$ 条（$-262144 \sim +262143$ 条）32 位指令**。

#### 超出范围如何跳转？
1. **超出 B-Type 范围（$\pm 2^{10}$ 条指令）的条件分支**（如 `beq x10 x0 far`）：用反向条件分支跳过一条 J-Type 跳转：
   ```asm
       bne x10 x0 next
       j   far            # 可跳 ±2^18 条指令
   next:
   ```
2. **超出 J-Type 范围（任意 32 位地址）的绝对/远距跳转**：用 **U-Type + `jalr`**（同样要注意 `lo12` 为负时 `hi20` 加 1！）：
   - 任意绝对地址函数调用：
     ```asm
     lui  ra <hi20bits*>
     jalr ra ra <lo12bits>   # 同时保存 PC+4 到 ra 并跳往绝对地址
     ```
   - 任意 32 位 PC 相对跳转：
     ```asm
     auipc ra <hi20bits*>
     jalr  x0 ra <lo12bits>
     ```

> **指令编码高频判断易错题**：
> - **“`li x5 0x44331416` 翻译成二进制后占 32 位”** → **错（False）**。`li` 是伪指令，该立即数超过 12 位，会展开为 `lui` + `addi` 两条指令，共占 **64 位**！
> - **“可以用分支指令让 PC 偏移 1 个字节”** → **错（False）**。B-Type 偏移隐含最低位 `imm[0] = 0`，只能偏移 2 的倍数（纯 RV32I 下为 4 的倍数）。

---

## 七、CALL：编译、汇编、链接与加载

### 7.1 CALL 四阶段总览

从 C 源码到程序在内存中运行，完整流程称为 **CALL**（**C**ompile → **A**ssemble → **L**ink → **L**oad）：

![CALL 完整流程图](/blog-assets/cs61c/call/call-flow.webp)

| 阶段 | 输入 | 输出 | 核心职责 |
| :--- | :--- | :--- | :--- |
| **Compiler（编译器）** | 高级语言源码（`foo.c`） | 汇编代码（`foo.s`） | 翻译高级语法；输出可包含**伪指令**（`mv`, `li`, `la`, `call`, `ret`）和**汇编指示符（Directives）** |
| **Assembler（汇编器）** | 汇编代码（`foo.s`） | 目标文件（`foo.o`） | 展开伪指令为真实指令；**两遍汇编**解析模块内 PC 相对偏移；生成二进制目标文件（含符号表、重定位表） |
| **Linker（链接器）** | 多个目标文件（`foo.o`, `lib.o` / `.a`） | 可执行文件（`a.out`） | 拼接各模块的 Text 段与 Data 段；**解析外部引用与绝对地址（重定位）**；支持**独立编译（Separate Compilation）** |
| **Loader（加载器）** | 可执行文件（`a.out`） | 进程在内存中运行 | 读取文件头并创建地址空间；拷贝代码、数据、命令行参数到内存；初始化寄存器与 `sp`；跳至启动例程运行 `main` |

---

### 7.2 Compiler 与汇编指示符（Directives）

编译器将单个 `.c` 文件翻译为单个 `.s` 文件。其中<strong>汇编指示符（Directives）</strong>不产生机器指令，只用于指导汇编器组织目标文件：

| 指示符 | 作用 |
| :--- | :--- |
| `.text` | 后续内容放入代码段（Text Segment） |
| `.data` / `.section .rodata` | 后续内容放入数据段 / 只读数据段 |
| `.globl sym`（或 `.global`） | 声明符号 `sym` 为全局可见，允许其他文件引用 |
| `.string "str"` | 在内存中存放以 `\0` 结尾的字符串 |
| `.word w1, w2, ...` | 在连续内存中存放 32 位字数据 |
| `.align n` / `.balign n` | 内存地址对齐（`.align 2` 对齐到 $2^2=4$ 字节；`.balign 4` 对齐到 4 字节） |

---

### 7.3 Assembler：两遍汇编与目标文件（`.o`）结构

#### 1. 为什么需要两遍汇编（Two-Pass Assembly）？
展开伪指令后，汇编器必须扫描代码 **两遍**：
- **第 1 遍（Pass 1）**：扫描整个文件，记录所有标签（Label）在当前模块中的相对地址，存入**符号表（Symbol Table）**。
- **第 2 遍（Pass 2）**：利用符号表将标签替换为数值偏移，生成机器码。如果只扫一遍，遇到<strong>前向引用（Forward Reference，跳转到后文尚未出现的标签）</strong>时无法知道目标地址！

#### 2. 汇编器能解析什么？不能解析什么？
- **能解析**：算术/逻辑指令、**本模块内部的 PC 相对分支与跳转**（`beq`, `bne`, 内部 `jal`）。
- **不能解析（留给 Linker）**：
  1. **外部函数/标签引用**（如调用标准库 `printf`、`strlen`）；
  2. **静态数据区（`.data` / `.rodata`）的绝对地址**（如 `la` 展开的 `lui`+`addi`）。
  - 汇编器在机器码中先填入 **0 占位符（Placeholders）**，并把这些待修复项登记到**重定位表**中。

#### 3. 目标文件（Object File, `.o`）的 6 大组成部分
1. **Object File Header（文件头）**：类似目录，记录其余各部分的大小与位置；
2. **Text Segment（代码段）**：机器码（未解析地址处为占位符）；
3. **Data Segment（数据段）**：本文件静态数据的二进制表示；
4. **Symbol Table（符号表）**：本文件定义的、**可被其他文件引用**的标签（函数名、全局数据）及其在段内的相对地址；
5. **Relocation Table（重定位表）**：**“待办清单”**，记录哪些指令包含外部引用或静态数据地址，需要 Linker 在合并后修补；
6. **Debugging Information（调试信息）**：供 `gdb` 等调试器使用的行号、变量名等映射。

---

### 7.4 Linker：重定位与静态/动态链接

**独立编译（Separate Compilation）的意义**：修改一个 `.c` 文件只需重新编译/汇编该文件，无需重新编译数百万行的标准库（如 `stdio`）和其他未修改模块，最后由 Linker 统一拼接。

#### Linker 的 3 个核心步骤
1. **拼接 Text 段**：将所有 `.o` 文件的代码段依次拼在一起（RV32 约定首地址默认从 **`0x10000`** 开始）；
2. **拼接 Data 段**：将所有 `.o` 文件的数据段拼在一起，紧接在合并后的 Text 段之后；
3. **解析引用（重定位 Relocate）**：已知各段长度与顺序后，算出所有符号的最终绝对地址；先在用户模块的符号表中查找，找不到再去库文件（`.a`）中查找，然后按**重定位表**逐一修改机器码中的占位符。

#### 哪些指令需要 Linker 重定位？哪些不需要？
- **需要 Linker 修改**：
  - J-Type 外部函数跳转（如 `jal printf`）；
  - 含绝对地址或静态数据引用的指令（`lui`/`auipc`/`addi`/`jalr`、`la`、访问 `.data` 的 `lw`/`sw`）。
- **不需要 Linker 修改**：
  - 模块内部的 **B-Type 条件分支**和内部 PC 相对跳转（已在汇编阶段确定，且整段代码平移不改变相对偏移）。

#### 静态链接库（Static Linking）vs. 动态链接库（DLL / Dynamic Linking）

| 对比维度 | 静态链接（Statically-linked） | 动态链接（Dynamically-linked, DLL / `.so`） |
| :--- | :--- | :--- |
| **链接时机** | 链接期把整个库打包进 `a.out` | 加载期/运行期（Load-time / Runtime）由加载器动态接入 |
| **磁盘与内存占用** | 可执行文件体积大；多个程序各自持有一份库副本 | 可执行文件小、传输快；多进程可在内存中共享同一份库 |
| **运行速度** | 无额外运行期链接开销 | 存在一定的加载/运行期动态链接开销 |
| **升级与维护** | 库修复安全漏洞后，**每个程序都必须重新编译链接并分发** | 只需替换系统中的 `libXYZ.so`，所有依赖程序自动生效 |
| **部署复杂度** | 自包含（单个 `a.out` 即可运行） | 依赖外部多个共享库文件，增加 OS/链接器/部署复杂度 |

---

### 7.5 Loader（加载器）执行四步骤

当运行 `a.out` 时，操作系统的 Loader 执行：
1. **创建地址空间并载入内存**：读取可执行文件头获取 Text/Data 段大小，创建容纳 Text、Data 和 Stack 的新地址空间，将指令与静态数据拷入内存，并将命令行参数（`argc`/`argv`）拷到栈上；
2. **初始化寄存器**：清空通用寄存器，将栈指针 `sp` 设为栈顶首个空闲位置；
3. **跳转至启动例程（Start-up Routine）**：把参数从栈拷入参数寄存器（`a0`, `a1`），设置 `PC` 跳转到 `main`；
4. **运行与退出**：执行 `main`，当 `main` 返回时调用 `exit` 系统调用终止进程。

---

### 7.6 完整端到端 CAL 实例：`hello.c`

#### 1. Compiler：`hello.c` → `hello.s`
```c
#include <stdio.h>
int main() {
    printf("Hello, %s\n", "world");
    return 0;
}
```
编译生成 `hello.s`（含伪指令 `la`, `call`, `li`, `ret` 与指示符 `.text`, `.global`, `.rodata`, `.string`）：
```asm
.text
    .align 2
    .global main
main:
    addi sp sp -4
    sw   ra 0(sp)
    la   a0 str1
    la   a1 str2
    call printf
    lw   ra 0(sp)
    addi sp sp 4
    li   a0 0
    ret
.section .rodata
    .balign 4
str1:
    .string "Hello, %s!\n"
str2:
    .string "world"
```

#### 2. Assembler：`hello.s` → `hello.o`
**Text 段**（展开伪指令，未解析地址填 `0` 占位符）：
```asm
00000000 <main>:
 0: ffc10113  addi sp sp -4
 4: 00112023  sw   ra 0(sp)
 8: 00000537  lui  a0 0x0          # 占位符 -> 待 Linker 填 %hi(str1)
 c: 00050513  addi a0 a0 0         # 占位符 -> 待 Linker 填 %lo(str1)
10: 000005b7  lui  a1 0x0          # 占位符 -> 待 Linker 填 %hi(str2)
14: 00058593  addi a1 a1 0         # 占位符 -> 待 Linker 填 %lo(str2)
18: 000080e7  jalr ra 0            # 占位符 -> 待 Linker 填 printf
1c: 00012083  lw   ra 0(sp)
20: 00410113  addi sp sp 4
24: 00000513  addi a0 zero 0       # li a0 0 展开
28: 00008067  jalr ra              # ret 展开 (jalr x0 ra 0)
```
**`hello.o` 符号表（Symbol Table）**：

| Label | 段内相对地址 | 类型 |
| :--- | :--- | :--- |
| `main` | `0x00000000` | global text |
| `str1` | `0x00000000` | local data |
| `str2` | `0x0000000c` | local data |

**`hello.o` 重定位表（Relocation Table）**：

| 指令偏移地址 | 指令类型 | 依赖符号 |
| :--- | :--- | :--- |
| `0x00000008` | `lui` | `%hi(str1)` |
| `0x0000000c` | `addi` | `%lo(str1)` |
| `0x00000010` | `lui` | `%hi(str2)` |
| `0x00000014` | `addi` | `%lo(str2)` |
| `0x00000018` | `jal` / `jalr` | `printf` |

#### 3. Linker：`hello.o` + 库文件 → `a.out`
合并所有段后，`main` 位于 `0x101b0`，`str1` 位于 `0x20a10`，`str2` 位于 `0x20a1c`，`printf` 位于 `0x10450`：
```asm
000101b0 <main>:
  101b0: ffc10113  addi sp sp -4
  101b4: 00112023  sw   ra 0(sp)
  101b8: 00021537  lui  a0 0x21          # 注意！0x20a10 的低 12 位 0xa10 (-1520) 为负，高 20 位 0x20+1 = 0x21！
  101bc: a1050513  addi a0 a0 -1520      # 0x21000 - 1520 = 0x20a10 <str1>
  101c0: 000215b7  lui  a1 0x21          # 0x20a1c 的低 12 位 0xa1c (-1508) 为负，高 20 位 0x20+1 = 0x21！
  101c4: a1c58593  addi a1 a1 -1508      # 0x21000 - 1508 = 0x20a1c <str2>
  101c8: 288000ef  jal  ra 10450         # <printf> (0x10450 - 0x101c8 = 0x288)
  101cc: 00012083  lw   ra 0(sp)
  101d0: 00410113  addi sp sp 4
  101d4: 00000513  addi a0 zero 0
  101d8: 00008067  jalr ra
```

> **随堂快问**：以下两条指令分别在哪个阶段完全确定全部 32 位机器码？
> - `add x6 x7 x8` → **Assembler（汇编后）**，无外部地址依赖。
> - `jal x1 fprintf` → **Linker（链接后）**，`fprintf` 是标准库外部函数。

---

### 7.7 补充对比：解释（Interpretation）vs. 翻译/编译（Translation）

从易编程到高执行效率的语言执行连续谱：**Python（纯解释）→ Java（先编译为字节码再解释/JIT）→ C/C++（编译为机器码）→ 汇编 → 机器码（硬件直接执行）**。

| 对比维度 | 解释（Interpretation，如 Python、Venus 模拟器、Apple Rosetta） | 翻译/编译（Translation，如 C → RISC-V 机器码） |
| :--- | :--- | :--- |
| **实现难度** | 相对简单（编写解释器） | 复杂（需针对目标 ISA 做代码生成与优化） |
| **调试体验** | 极佳（贴近源码、易单步调试与报错） | 需额外嵌入调试符号信息 |
| **运行性能** | 较慢（通常慢 10 倍以上） | **快得多**（直接针对特定硬件执行） |
| **可移植性** | **高**（与指令集无关，有解释器即可跨平台运行，且代码体积小） | 差（绑定特定 ISA） |
| **源码保护** | 需分发源码 | 可隐藏源代码（只分发二进制） |

---

## 八、附录：RV32I 常用指令与伪指令速查表（Green Card）

### 8.1 算术与逻辑指令（Arithmetic & Bitwise）

| 指令 | 语义 | 类型 | Opcode | Funct3 | Funct7 |
| :--- | :--- | :---: | :---: | :---: | :---: |
| `add rd rs1 rs2` | `R[rd] = R[rs1] + R[rs2]` | R | `0110011` | `000` | `0000000` |
| `sub rd rs1 rs2` | `R[rd] = R[rs1] - R[rs2]` | R | `0110011` | `000` | `0100000` |
| `and rd rs1 rs2` | `R[rd] = R[rs1] & R[rs2]` | R | `0110011` | `111` | `0000000` |
| `or rd rs1 rs2` | `R[rd] = R[rs1] \| R[rs2]` | R | `0110011` | `110` | `0000000` |
| `xor rd rs1 rs2` | `R[rd] = R[rs1] ^ R[rs2]` | R | `0110011` | `100` | `0000000` |
| `sll rd rs1 rs2` | `R[rd] = R[rs1] << R[rs2]` | R | `0110011` | `001` | `0000000` |
| `srl rd rs1 rs2` | `R[rd] = R[rs1] >> R[rs2]` (零扩展) | R | `0110011` | `101` | `0000000` |
| `sra rd rs1 rs2` | `R[rd] = R[rs1] >> R[rs2]` (符号扩展) | R | `0110011` | `101` | `0100000` |
| `slt rd rs1 rs2` | `R[rd] = (R[rs1] < R[rs2]) ? 1 : 0` (有符号) | R | `0110011` | `010` | `0000000` |
| `sltu rd rs1 rs2` | `R[rd] = (R[rs1] < R[rs2]) ? 1 : 0` (无符号) | R | `0110011` | `011` | `0000000` |
| `addi rd rs1 imm` | `R[rd] = R[rs1] + imm` | I | `0010011` | `000` | — |
| `andi rd rs1 imm` | `R[rd] = R[rs1] & imm` | I | `0010011` | `111` | — |
| `ori rd rs1 imm` | `R[rd] = R[rs1] \| imm` | I | `0010011` | `110` | — |
| `xori rd rs1 imm` | `R[rd] = R[rs1] ^ imm` | I | `0010011` | `100` | — |
| `slli rd rs1 imm` | `R[rd] = R[rs1] << imm[4:0]` | I\* | `0010011` | `001` | `0000000` |
| `srli rd rs1 imm` | `R[rd] = R[rs1] >> imm[4:0]` (零扩展) | I\* | `0010011` | `101` | `0000000` |
| `srai rd rs1 imm` | `R[rd] = R[rs1] >> imm[4:0]` (符号扩展) | I\* | `0010011` | `101` | `0100000` |
| `slti rd rs1 imm` | `R[rd] = (R[rs1] < imm) ? 1 : 0` (有符号) | I | `0010011` | `010` | — |
| `sltiu rd rs1 imm` | `R[rd] = (R[rs1] < imm) ? 1 : 0` (无符号) | I | `0010011` | `011` | — |
| `mul rd rs1 rs2` | `R[rd] = R[rs1] * R[rs2]` (**M 扩展**) | R | `0110011` | `000` | `0000001` |

### 8.2 内存访存指令（Memory）

| 指令 | 语义 | 类型 | Opcode | Funct3 |
| :--- | :--- | :---: | :---: | :---: |
| `lb rd imm(rs1)` | `R[rd] = SignExt(M[R[rs1] + imm][7:0])` | I | `0000011` | `000` |
| `lh rd imm(rs1)` | `R[rd] = SignExt(M[R[rs1] + imm][15:0])` | I | `0000011` | `001` |
| `lw rd imm(rs1)` | `R[rd] = M[R[rs1] + imm][31:0]` | I | `0000011` | `010` |
| `lbu rd imm(rs1)` | `R[rd] = ZeroExt(M[R[rs1] + imm][7:0])` | I | `0000011` | `100` |
| `lhu rd imm(rs1)` | `R[rd] = ZeroExt(M[R[rs1] + imm][15:0])` | I | `0000011` | `101` |
| `sb rs2 imm(rs1)` | `M[R[rs1] + imm][7:0] = R[rs2][7:0]` | S | `0100011` | `000` |
| `sh rs2 imm(rs1)` | `M[R[rs1] + imm][15:0] = R[rs2][15:0]` | S | `0100011` | `001` |
| `sw rs2 imm(rs1)` | `M[R[rs1] + imm][31:0] = R[rs2][31:0]` | S | `0100011` | `010` |

### 8.3 控制流与其他指令（Control & Other）

| 指令 | 语义 | 类型 | Opcode | Funct3 |
| :--- | :--- | :---: | :---: | :---: |
| `beq rs1 rs2 label` | `if (R[rs1] == R[rs2]) PC = PC + offset` | B | `1100011` | `000` |
| `bne rs1 rs2 label` | `if (R[rs1] != R[rs2]) PC = PC + offset` | B | `1100011` | `001` |
| `blt rs1 rs2 label` | `if (R[rs1] < R[rs2]) PC = PC + offset` (有符号) | B | `1100011` | `100` |
| `bge rs1 rs2 label` | `if (R[rs1] >= R[rs2]) PC = PC + offset` (有符号) | B | `1100011` | `101` |
| `bltu rs1 rs2 label` | `if (R[rs1] < R[rs2]) PC = PC + offset` (无符号) | B | `1100011` | `110` |
| `bgeu rs1 rs2 label` | `if (R[rs1] >= R[rs2]) PC = PC + offset` (无符号) | B | `1100011` | `111` |
| `jal rd label` | `R[rd] = PC + 4; PC = PC + offset` | J | `1101111` | — |
| `jalr rd rs1 imm` | `R[rd] = PC + 4; PC = R[rs1] + imm` | I | `1100111` | `000` |
| `auipc rd immu` | `R[rd] = PC + (immu << 12)` | U | `0010111` | — |
| `lui rd immu` | `R[rd] = immu << 12` | U | `0110111` | — |
| `ecall` | 环境调用（请求操作系统服务，`imm = 0`） | I | `1110011` | `000` |
| `ebreak` | 断点（请求调试器介入，`imm = 1`） | I | `1110011` | `000` |

### 8.4 常用伪指令展开表（Pseudoinstructions）

| 伪指令 | 语义 | 真实指令展开 |
| :--- | :--- | :--- |
| `beqz rs1 label` | 若 `R[rs1] == 0` 跳转 | `beq rs1 x0 label` |
| `bnez rs1 label` | 若 `R[rs1] != 0` 跳转 | `bne rs1 x0 label` |
| `bgt` / `ble` / `bgtu` / `bleu` | 反向比较分支 | 交换 `rs1`/`rs2` 转为 `blt`/`bge`/`bltu`/`bgeu` |
| `j label` | 无条件跳转 | `jal x0 label` |
| `jal label` | 跳转并链接到 `ra` | `jal ra label` |
| `jr rs1` | 跳转至寄存器地址 | `jalr x0 rs1 0` |
| `ret` | 从过程返回 | `jalr x0 ra 0` |
| `la rd label` | 加载标签地址 `R[rd] = &label` | `auipc` + `addi`（或 `lui` + `addi`） |
| `li rd imm` | 加载立即数 `R[rd] = imm` | `lui`（需要时）+ `addi` |
| `mv rd rs1` | 寄存器拷贝 `R[rd] = R[rs1]` | `addi rd rs1 0` |
| `neg rd rs1` | 取负 `R[rd] = -R[rs1]` | `sub rd x0 rs1` |
| `not rd rs1` | 按位取反 `R[rd] = ~R[rs1]` | `xori rd rs1 -1` |
| `nop` | 空操作 | `addi x0 x0 0` |
