# PANCAKES Instruction Set Architecture (ISA)

This document is the full spec for the PANCAKES machine's instruction set:
its registers and memory, every instruction, what it does to the stack,
how it's written in assembly, and how it's encoded in bytes.
The VM, assembler, disassembler, and compiler all follow this document.
If code and this doc disagree, one of them has a bug.

> Status: **draft complete** (Phase 0). `call`/`ret` details get finalized
> in Phase 5. Assembly syntax (section 4.1) is implemented in Phase 2.

**Contents:** 1. Machine model (registers, memory) · 2. Data ·
3. Machine limits · 4. Encoding and assembly syntax · 5. Instruction table ·
6. System calls · 7. Program file format · 8. Floating point (planned) ·
9. Example programs

---

## 1. Machine model

The machine is a **stack machine**. Instead of registers (like MIPS's
`$t0`), it has a stack of values. Instructions take their inputs off the
top of the stack and put their results back on top.

Example: computing and printing `2 + 3`

```
push 2     stack: [2]
push 3     stack: [2, 3]
add        pop 3, pop 2, push 5        → stack: [5]
sys 1      service 1 = print int: pop 5 and print it → stack: []
halt       stop
```

### 1.1 Registers

PANCAKES has **no general-purpose registers**. Where MIPS would write
`add $t0, $t1, $t2` (name two input registers and an output register),
PANCAKES just writes `add`: the inputs are always the top two stack
values, and the result always goes back on top. This is why the encoding
is so small: an instruction never has to say *which* registers it uses.

The machine does keep a few **internal registers** that programs can't
name directly. They're changed only as a side effect of instructions:

| Register | Size | Starts at | What it holds |
|---|---|---|---|
| **PC** (program counter) | 32-bit | 0 | byte address of the next instruction to run. Moves forward after every instruction; `jmp`, `jmpZ`, `jmpNZ`, `call`, and `ret` set it directly. |
| **SP** (stack pointer) | 32-bit | 0 | how many values are on the stack. It is also the index of the next free stack slot. `push` raises it by 1; `pop` lowers it by 1. |
| **Step counter** | 32-bit | 0 | how many instructions have run, checked against the step limit (section 3.3). |
| **Halted flag** | 1 bit | 0 | set to 1 by `halt`; the machine stops running. |

### 1.2 Memory model

The machine has three separate memory areas. Code and data live in
different places (a "Harvard" layout), unlike MIPS in MARS where code and
data share one address space. Because of this, a program can't
accidentally overwrite its own instructions.

| Area | Size | Addressed by | Contents | Access |
|---|---|---|---|---|
| **Code memory** | the program's length, in bytes | byte address, starting at 0 | the program's instruction bytes | read-only; read by the PC |
| **Stack** | 1024 values × 32 bits | SP (slot 0 = bottom) | temporary values for every calculation | `push`/`pop` and every instruction that uses the stack |
| **Variable slots** | 256 values × 32 bits | slot number 0–255 | the program's variables; all start at 0 | `ld`, `sto`, `ldx`, `stox` |

Planned later: a **heap** (a separate, larger memory area for strings and
arrays, where only an address goes on the stack) and a **call stack** for
function return addresses and local variables (Phase 5).

All multi-byte values (the 4-byte operands in code memory) are stored
**little-endian** (section 2.2).

---

## 2. Data

### 2.1 Integer size: 32-bit signed

Every value on the stack is a **32-bit signed integer** (two's complement),
the same size as a MIPS register.

- Range: **-2,147,483,648 to 2,147,483,647** (-2^31 to 2^31 - 1)
- No BigInts. (Decimals come later as floating point; see section 8.)
- **Overflow wraps around**, like real hardware. For example,
  `2147483647 + 1` gives `-2147483648`.

### 2.2 Byte order: little-endian

When a 32-bit number is stored as 4 bytes, the **least significant
(smallest) byte comes first**. This is the same order MARS and most real CPUs
(x86, ARM) use.

Example: the number 258 is `0x00000102` in hex (1×256 + 2).

```
offset:   +0   +1   +2   +3
byte:     02   01   00   00
          ^ smallest byte first
```

To read it back, reverse the bytes: `00 00 01 02` → `0x102` → 258.

More examples:

| Value | Hex          | Bytes in memory (little-endian) |
|------:|--------------|---------------------------------|
| 5     | `0x00000005` | `05 00 00 00`                   |
| 258   | `0x00000102` | `02 01 00 00`                   |
| -1    | `0xFFFFFFFF` | `FF FF FF FF`                   |

### 2.3 Division and remainder: floor (like Python)

`div` rounds **down** (toward negative infinity), and `mod` matches it, so
this rule always holds: `a == (a div b) * b + (a mod b)`.

| a  | b  | a div b | a mod b | (Java would give) |
|---:|---:|--------:|--------:|---|
| 7  | 2  | 3       | 1       | 3, 1 |
| -7 | 2  | **-4**  | **1**   | -3, -1 |
| 7  | -2 | -4      | -1      | -3, 1 |

When `b` is positive, `a mod b` is always between 0 and b-1, so
`x mod 2 == 1` correctly detects odd numbers, even negative ones.
Note: JavaScript's `/` and `%` (like MIPS and Java) chop toward zero, so the
VM has to adjust the result for negative numbers.
Dividing or taking mod by 0 is a runtime error.

---

## 3. Machine limits

### 3.1 Stack: 1024 values max

The stack holds at most **1024** 32-bit values. Pushing a 1025th value stops
the program with a runtime error: `[vm] stack overflow`. Popping from an
empty stack is also an error: `[vm] stack underflow`.

Why 1024: normal programs only use a few slots at a time. The stack only
gets tall with deep recursion (Phase 5), and an infinite-recursion bug
should fail fast with a clear message. Big data (strings, arrays) will live
in a separate heap later, with only an address on the stack, so it doesn't
use up stack space.

### 3.2 Variable slots: 256 (numbered 0–255)

`sto i` pops the top value into slot `i`. `ld i` pushes a copy of slot
`i`. There are **256** slots, numbered **0 to 255**. All slots start at 0.
Using a slot outside 0–255 is a runtime error (bounds checking).

### 3.3 Step limit: 1,000,000,000 instructions

The VM counts every instruction it runs. After **1 billion** steps it stops
with `[vm] step limit reached (1,000,000,000 steps): possible infinite loop`.
The limit is the same in the real terminal and the browser playground, so a
program behaves identically in both.

This is separate from the stack limit. The **stack limit** catches
infinite *recursion* (calls piling up). The **step limit** catches infinite
*loops* (`loop: jmp loop` never grows the stack, so only the step count can
catch it).

The VM runs in chunks of steps and hands control back to the page between
chunks, so the browser tab never freezes. Both terminals also get a **stop**
command (Ctrl+C) to end a program early without waiting for the limit.

### 3.4 Ending a program: `halt` is required

There are three layers of protection, each catching what the one before
might miss:

1. **Compiler:** always adds a `halt` at the end of every compiled program.
   People writing in the high-level language never write `halt` themselves.
2. **Assembler:** hand-written assembly with no `halt` anywhere is an error:
   `[asm] program has no halt instruction`.
3. **VM:** if execution ever runs past the last byte anyway (for example, a
   jump skips the only `halt`), it stops with
   `[vm] ran past end of program without halt`.

These limits are single constants in the VM, so they're easy to change later.

---

## 4. Instruction encoding and assembly syntax

Instructions are **variable length** (like x86 and Java bytecode, unlike
MIPS where every instruction is 32 bits). There are two formats:

| Format | Size | Layout | Examples |
|---|---|---|---|
| **light** | 1 byte | opcode | `add`, `pop`, `halt` |
| **heavy** | 5 bytes | opcode + 4-byte operand | `push 2`, `jmp loop`, `sys 1` |

- The **opcode** is 1 byte saying which instruction it is.
- The **operand** is a signed 32-bit integer, little-endian.
- The VM knows whether an instruction is light or heavy from the opcode
  alone, so it knows whether to read 4 more bytes.

Example: `push 2, push 3, add, sys 1, halt` (17 bytes total)

```
address:  0   1  2  3  4    5   6  7  8  9    10   11  12 13 14 15   16
byte:     02  02 00 00 00   02  03 00 00 00   06   22  01 00 00 00   00
          push    2         push    3         add  sys      1        halt
```

**Addresses count bytes, not instructions.** In the example, `add` is the
3rd instruction but lives at byte 10. Jump targets and labels are byte
addresses, so the assembler adds up instruction sizes in pass 1 to find
where each label points.

### 4.1 Assembly syntax

This is the text format the assembler (Phase 2) reads and the
disassembler writes.

```
~ countdown: prints 3, 2, 1
        push 3          ~ comments start with ~ and run to the end of the line
        sto 0
loop:   ld 0            ~ "loop:" is a label naming this instruction's address
        jmpZ done       ~ a label can be used anywhere an address is expected
        ...
done:   halt
```

- **One instruction per line:** the name, then (for heavy instructions)
  one operand, separated by spaces or tabs. Light instructions take no
  operand; giving one, or leaving one off a heavy instruction, is an error.
- **Names are case-sensitive.** The assembler accepts exactly the names in
  the table below (`shL`, not `shl` or `SHL`).
- **Operands** are 32-bit integers written in decimal (`5`, `-12`) or hex
  (`0x1F`), or a **label name** for `jmp`, `jmpZ`, `jmpNZ`, and `call`.
  The assembler replaces each label with its byte address.
- **Labels** are a name followed by `:` at the start of a line. They are
  made of letters, digits, and `_`, can't start with a digit, and must be
  unique. A label can share a line with an instruction or sit alone on the
  line above it.
- **Comments** start with `~` (syrup on the pancakes) and run to the end
  of the line. Blank lines are ignored. (`-` can't be used because it
  marks negative numbers, as in `push -1`. MARS uses `#`.)

### 4.2 File types

| File | Extension | Contents |
|---|---|---|
| High-level source code | `.batter` | programs in the PANCAKES language (Phase 3+). Raw, not cooked yet. |
| Assembly | `.stack` | PANCAKES assembly text, in the syntax above |
| Compiled bytecode | `.pancake` | the header (section 7) followed by instruction bytes |

The toolchain "cooks" batter into pancakes: `.batter` → compiler →
`.stack` → assembler → `.pancake` → VM.

---

## 5. Instruction table

**Stack effect notation:** `[a, b] → [r]` means the instruction pops `b`
(the top), then pops `a`, then pushes `r`. `[] → [n]` means it pops
nothing and pushes `n`.

**Encoding column:** the exact bytes for that instruction, in hex. Light
instructions are their 1 opcode byte. Heavy instructions show an example
operand: the opcode byte, then the operand as 4 little-endian bytes
(so `push 2` = `02` + `02 00 00 00`).

Opcode `0x00` is `halt` on purpose. Unused memory is usually all zeros, so
if a bug makes the VM run off the end of the program into zeros, it stops
instead of doing random things. Any byte that isn't a valid opcode is a
runtime error: `[vm] unknown opcode 0x41 at byte 12`. Opcodes `0x23`–`0x2D`
are reserved for the float instructions (section 8) and are errors until
built. Opcodes are written in **hex** (base 16); the `0x` prefix just means
"this number is hex", so `0x1A` = 1×16 + 10 = 26.

### Stack & constants

| Opcode | Name | Format | Stack effect | What it does | Encoding |
|---|---|---|---|---|---|
| 0x00 | `halt`  | light | — | stop the machine | `00` |
| 0x01 | `nOp`   | light | — | do nothing | `01` |
| 0x02 | `push n`| heavy | `[] → [n]` | push the number n | `push 2` = `02 02 00 00 00`<br>`push -1` = `02 FF FF FF FF` |
| 0x03 | `pop`   | light | `[a] → []` | throw away the top value | `03` |
| 0x04 | `dup`   | light | `[a] → [a, a]` | push a copy of the top value | `04` |
| 0x05 | `swap`  | light | `[a, b] → [b, a]` | swap the top two values | `05` |

### Arithmetic

| Opcode | Name | Format | Stack effect | What it does | Encoding |
|---|---|---|---|---|---|
| 0x06 | `add` | light | `[a, b] → [a+b]` | add (wraps on overflow) | `06` |
| 0x07 | `sub` | light | `[a, b] → [a-b]` | subtract | `07` |
| 0x08 | `mul` | light | `[a, b] → [a*b]` | multiply (wraps on overflow) | `08` |
| 0x09 | `div` | light | `[a, b] → [a div b]` | divide, rounded down; error if b = 0 | `09` |
| 0x0A | `mod` | light | `[a, b] → [a mod b]` | remainder, Python-style; error if b = 0 | `0A` |
| 0x0B | `neg` | light | `[a] → [-a]` | flip the sign | `0B` |

### Comparison & logic (1 = true, 0 = false)

| Opcode | Name | Format | Stack effect | What it does | Encoding |
|---|---|---|---|---|---|
| 0x0C | `equ` | light | `[a, b] → [a==b]` | 1 if equal | `0C` |
| 0x0D | `leT` | light | `[a, b] → [a<b]`  | 1 if a is less than b | `0D` |
| 0x0E | `grT` | light | `[a, b] → [a>b]`  | 1 if a is greater than b | `0E` |
| 0x0F | `not` | light | `[a] → [!a]` | logical not: 0 → 1, anything else → 0 | `0F` |

The other comparisons are combinations: `!=` is `equ, not`; `>=` is
`leT, not`; `<=` is `grT, not`.

### Bitwise (applied to each of the 32 bits)

| Opcode | Name | Format | Stack effect | What it does | Encoding |
|---|---|---|---|---|---|
| 0x10 | `and`  | light | `[a, b] → [r]` | bit is 1 if both bits are 1 | `10` |
| 0x11 | `or`   | light | `[a, b] → [r]` | bit is 1 if either bit is 1 | `11` |
| 0x12 | `xor`  | light | `[a, b] → [r]` | bit is 1 if the bits are different | `12` |
| 0x13 | `nand` | light | `[a, b] → [r]` | NOT and | `13` |
| 0x14 | `nor`  | light | `[a, b] → [r]` | NOT or | `14` |
| 0x15 | `xnor` | light | `[a, b] → [r]` | bit is 1 if the bits are the same | `15` |
| 0x16 | `shL`  | light | `[a, b] → [r]` | shift a left by b bits, filling with 0s | `16` |
| 0x17 | `shRF` | light | `[a, b] → [r]` | shift a right by b bits, **filling** with 0s (MIPS `srl`) | `17` |
| 0x18 | `shRP` | light | `[a, b] → [r]` | shift a right by b bits, **preserving** the sign bit (MIPS `sra`) | `18` |

There's no bitwise not: `dup, nand` flips every bit (`x nand x` = NOT x).
Shift amounts use only the low 5 bits of b (0–31), like MIPS.

### Variables

| Opcode | Name | Format | Stack effect | What it does | Encoding |
|---|---|---|---|---|---|
| 0x19 | `ld i`   | heavy | `[] → [slot i]` | push the value in slot i | `ld 3` = `19 03 00 00 00` |
| 0x1A | `sto i`  | heavy | `[a] → []` | pop a value into slot i | `sto 3` = `1A 03 00 00 00` |
| 0x1B | `ldx`    | light | `[i] → [slot i]` | pop the slot number, push that slot's value (for `board[i]`) | `1B` |
| 0x1C | `stox`   | light | `[i, a] → []` | pop a value, pop the slot number, store the value there | `1C` |

### Jumps & functions

| Opcode | Name | Format | Stack effect | What it does | Encoding |
|---|---|---|---|---|---|
| 0x1D | `jmp addr`   | heavy | — | jump to byte addr | `jmp 10` = `1D 0A 00 00 00` |
| 0x1E | `jmpZ addr`  | heavy | `[a] → []` | pop; jump if it was 0 | `jmpZ 51` = `1E 33 00 00 00` |
| 0x1F | `jmpNZ addr` | heavy | `[a] → []` | pop; jump if it was not 0 | `jmpNZ 10` = `1F 0A 00 00 00` |
| 0x20 | `call addr`  | heavy | — | save the return address, jump to a function (details: Phase 5) | `call 64` = `20 40 00 00 00` |
| 0x21 | `ret`        | light | — | jump back to the saved return address (details: Phase 5) | `21` |

### System

| Opcode | Name | Format | Stack effect | What it does | Encoding |
|---|---|---|---|---|---|
| 0x22 | `sys n` | heavy | depends on n | request outside-world service n (section 6) | `sys 1` = `22 01 00 00 00` |

---

## 6. System calls: `sys n`

The VM itself only does "CPU work": math, the stack, variables, jumps.
Anything touching the outside world (screen, keyboard, files) is a request
to the **host** (the real terminal via Node, or the web terminal in the
browser) using one instruction:

```
sys n      n = the service number (the 4-byte operand)
```

This works like MIPS `syscall`, where the number in `$v0` picks the
service. The difference is that our inputs and outputs go through the
**stack**, not registers. For example, "print int" pops the number to print,
and "read int" pushes the number the user typed.

Each host implements the services its own way. For example, "open file"
uses the real disk in Node and an in-memory file system in the browser.
The program and the bytecode are identical either way.

Services are grouped in ranges so related ones sit together and there's
room to grow. Service 0 is deliberately unused, so a `sys 0` caused by a
missing or zeroed operand gives a clear error. Any unknown service number
is a runtime error: `[vm] unknown system call 57`.

Status: **core** = build in Phase 1. **planned** = build once its needs
exist. **reserved** = number held for later, does nothing yet (error if
used).

| n  | Service | Stack effect | Status |
|---:|---|---|---|
| **1–9** | **Console** | | |
| 1  | print int | pop a value, print it as a number | core |
| 2  | print char | pop a value, print it as a character (88 → `X`, 10 → newline) | core |
| 3  | read int | wait for the user to type a number, push it | core |
| 4  | read char | wait for one key, push its character code | planned |
| 5  | print string | (needs strings) | reserved |
| **10–19** | **Files** | | |
| 10 | open file | (needs strings + heap) push a file handle | reserved |
| 11 | read from file | | reserved |
| 12 | write to file | | reserved |
| 13 | close file | | reserved |
| **20–29** | **Display** | | |
| 20 | clear screen | | reserved |
| 21 | move cursor (x, y) | | reserved |
| 22 | set text color | | reserved |
| 23 | key pressed? (no waiting) | | reserved |
| 24 | draw pixel (x, y, color) | | reserved |
| **30–39** | **Misc** | | |
| 30 | random number | pop max, push a random int from 0 to max-1 | planned |
| 31 | current time (ms) | push milliseconds since start | reserved |
| 32 | sleep (ms) | pop a duration, pause that long | reserved |

---

## 7. Program file format / header

**Draft (not built yet).** For now a program is just the raw instruction
bytes, starting at address 0. Once programs are saved to files (around
Phase 2–3), each `.pancake` file will start with an 8-byte header:

| Bytes | Contents | Purpose |
|---|---|---|
| 0–6 | magic number: the text `PANCAKE` in ASCII = `50 41 4E 43 41 4B 45` | "this really is a PANCAKES program file" |
| 7   | version (0–255) | which ISA version the program was built for (this ISA = `0x01`) |
| 8…  | the program's instructions | |

Full header for this ISA version: `50 41 4E 43 41 4B 45 01`.

A **magic number** is a fixed set of bytes at the start of a file that
identifies the file type. PNG images, for example, start with an 8-byte
signature that includes the letters `PNG`. PANCAKES is the toolchain;
each compiled program is one PANCAKE, so a hex dump of any program starts
with readable text.

The header is **data, not an instruction**. The VM checks it when loading
a file, then starts executing at the first byte after it. Jump addresses
still count from the first instruction (address 0), not from the start of
the file. A wrong magic number gives `[vm] not a PANCAKES program file`. An unsupported version gives
`[vm] program needs ISA version 3, this VM supports up to 2`.

---

## 8. Planned: floating point (later)

Decimals will use **IEEE 754 single precision** (32-bit floats), the same
format as Java's `float`. A float fits in exactly one 32-bit stack slot.

Floats get their **own instructions**, just like MIPS has `add` for ints
and `add.s` for floats. Opcodes are reserved now:

| Opcode | Name | Format | Stack effect | What it does |
|---|---|---|---|---|
| 0x23 | `fadd` | light | `[a, b] → [a+b]` | float add |
| 0x24 | `fsub` | light | `[a, b] → [a-b]` | float subtract |
| 0x25 | `fmul` | light | `[a, b] → [a*b]` | float multiply |
| 0x26 | `fdiv` | light | `[a, b] → [a/b]` | float divide |
| 0x27 | `fmod` | light | `[a, b] → [a mod b]` | float remainder (floor-style, matching `mod`) |
| 0x28 | `fneg` | light | `[a] → [-a]` | flip the sign |
| 0x29 | `fleT` | light | `[a, b] → [a<b]` | 1 if float a is less than float b |
| 0x2A | `fgrT` | light | `[a, b] → [a>b]` | 1 if float a is greater than float b |
| 0x2B | `fequ` | light | `[a, b] → [a==b]` | 1 if floats are equal (`0.0` and `-0.0` count as equal) |
| 0x2C | `conF` | light | `[i] → [f]` | convert int to float (`3` → `3.0`) |
| 0x2D | `conI` | light | `[f] → [i]` | convert float to int, chopping toward zero (`3.7` → `3`, `-3.7` → `-3`); error if the float is too big for 32 bits or isn't a number |

Float comparisons need their own instructions because `leT`/`grT` read the
bits as integers, which gives wrong answers for floats (especially
negative ones).

Still to design when we get here:
- **Types:** variables are declared as int or float, so the compiler always
  knows which instructions to use.
- **Mixing (decided):** the language is **strictly typed with no automatic
  conversion**. `int + float` is a compile error; you must cast explicitly,
  and casting should be easy to write. Casts compile to `conF` / `conI`,
  since `3` and `3.0` have completely different bit patterns.
- **No `fnot` needed:** float conditions get compiled as a comparison with
  `0.0` using `fequ`, which handles `-0.0` correctly, and then the normal
  int instructions take over.

The integer instructions stay integer-only, because:
- `ldx`, `jmp`, `mod`, bitwise ops, and shifts only make sense on whole
  numbers.
- Floats are approximate (`0.1 + 0.2` isn't exactly `0.3`), and counting and
  indexing must be exact.

The bits on the stack don't know whether they're an int or a float. The
instruction used on them decides, and the compiler picks the right
instruction based on each variable's type.

---

## 9. Example programs

Three programs, each shown as assembly, as the exact bytes the assembler
produces, and with the output the VM should give. The bytes for all three
have been checked against a reference simulator.

**Prototype status:** Example 1 runs on the PANCAKES VM today
(`tests/vm.test.ts`). Examples 2 and 3 still need instructions that are
specified but not yet implemented in the VM (`ld`, `sto`, `jmp`, `jmpZ`;
`sub` and `mul` are done); they're the next prototype targets.

### Example 1: add two numbers (runs today)

```
addr  bytes             assembly     stack after
  0   02 02 00 00 00    push 2       [2]
  5   02 03 00 00 00    push 3       [2, 3]
 10   06                add          [5]
 11   22 01 00 00 00    sys 1        []        prints 5
 16   00                halt
```

17 bytes. **Expected output:** `5`

### Example 2: arithmetic with a variable, (10 - 3) × 6

```
addr  bytes             assembly     stack after   slot 0
  0   02 0A 00 00 00    push 10      [10]          0
  5   02 03 00 00 00    push 3       [10, 3]       0
 10   07                sub          [7]           0
 11   1A 00 00 00 00    sto 0        []            7
 16   19 00 00 00 00    ld 0         [7]           7
 21   02 06 00 00 00    push 6       [7, 6]        7
 26   08                mul          [42]          7
 27   22 01 00 00 00    sys 1        []            7     prints 42
 32   00                halt
```

33 bytes. **Expected output:** `42`

This shows the order rule for `sub`: the top of the stack (3) is `b` and
the value under it (10) is `a`, so the result is `10 - 3 = 7`, not `-7`.

### Example 3: countdown loop with labels

Prints 3, 2, 1 using a variable as the counter and a conditional jump to
leave the loop when the counter reaches 0.

```
addr  bytes             assembly
  0   02 03 00 00 00            push 3      ~ counter = 3
  5   1A 00 00 00 00            sto 0
 10   19 00 00 00 00    loop:   ld 0        ~ if counter == 0, exit
 15   1E 33 00 00 00            jmpZ done   ~ done = address 51 = 0x33
 20   19 00 00 00 00            ld 0        ~ print counter
 25   22 01 00 00 00            sys 1
 30   19 00 00 00 00            ld 0        ~ counter = counter - 1
 35   02 01 00 00 00            push 1
 40   07                        sub
 41   1A 00 00 00 00            sto 0
 46   1D 0A 00 00 00            jmp loop    ~ loop = address 10 = 0x0A
 51   00                done:   halt
```

52 bytes. **Expected output:** `3`, `2`, `1` (three separate prints)

This shows why labels matter: the assembler's first pass adds up
instruction sizes to find that `loop` is byte 10 and `done` is byte 51,
then the second pass writes those addresses into the `jmpZ` and `jmp`
operands. Note that `jmpZ done` appears *before* `done` is defined
(a forward reference), which is why one pass isn't enough.
