# Instruction Set Architecture (ISA)

This document is the full spec for the machine's instruction set: every
instruction, what it does to the stack, and how it's encoded in bytes.
The VM, assembler, disassembler, and compiler all follow this document.
If code and this doc disagree, one of them has a bug.

> Status: **draft complete** (Phase 0). Program file header still TBD;
> `call`/`ret` details get finalized in Phase 5.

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
   People writing in the toy language never write `halt` themselves.
2. **Assembler:** hand-written assembly with no `halt` anywhere is an error:
   `[asm] program has no halt instruction`.
3. **VM:** if execution ever runs past the last byte anyway (for example, a
   jump skips the only `halt`), it stops with
   `[vm] ran past end of program without halt`.

These limits are single constants in the VM, so they're easy to change later.

---

## 4. Instruction encoding: light and heavy instructions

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

**Names are case-sensitive.** The assembler accepts exactly the names in
the table below (`shL`, not `shl` or `SHL`).

---

## 5. Instruction table

**Stack effect notation:** `[a, b] → [r]` means the instruction pops `b`
(the top), then pops `a`, then pushes `r`. `[] → [n]` means it pops
nothing and pushes `n`.

Opcode `0x00` is `halt` on purpose. Unused memory is usually all zeros, so
if a bug makes the VM run off the end of the program into zeros, it stops
instead of doing random things. Any byte that isn't a valid opcode is a
runtime error: `[vm] unknown opcode 0x41 at byte 12`. Opcodes `0x23`–`0x2D`
are reserved for the float instructions (section 8) and are errors until
built. Opcodes are written in **hex** (base 16); the `0x` prefix just means
"this number is hex", so `0x1A` = 1×16 + 10 = 26.

### Stack & constants

| Opcode | Name | Format | Stack effect | What it does |
|---|---|---|---|---|
| 0x00 | `halt`  | light | — | stop the machine |
| 0x01 | `nOp`   | light | — | do nothing |
| 0x02 | `push n`| heavy | `[] → [n]` | push the number n |
| 0x03 | `pop`   | light | `[a] → []` | throw away the top value |
| 0x04 | `dup`   | light | `[a] → [a, a]` | push a copy of the top value |
| 0x05 | `swap`  | light | `[a, b] → [b, a]` | swap the top two values |

### Arithmetic

| Opcode | Name | Format | Stack effect | What it does |
|---|---|---|---|---|
| 0x06 | `add` | light | `[a, b] → [a+b]` | add (wraps on overflow) |
| 0x07 | `sub` | light | `[a, b] → [a-b]` | subtract |
| 0x08 | `mul` | light | `[a, b] → [a*b]` | multiply |
| 0x09 | `div` | light | `[a, b] → [a div b]` | divide, rounded down; error if b = 0 |
| 0x0A | `mod` | light | `[a, b] → [a mod b]` | remainder, Python-style; error if b = 0 |
| 0x0B | `neg` | light | `[a] → [-a]` | flip the sign |

### Comparison & logic (1 = true, 0 = false)

| Opcode | Name | Format | Stack effect | What it does |
|---|---|---|---|---|
| 0x0C | `equ` | light | `[a, b] → [a==b]` | 1 if equal |
| 0x0D | `leT` | light | `[a, b] → [a<b]`  | 1 if a is less than b |
| 0x0E | `grT` | light | `[a, b] → [a>b]`  | 1 if a is greater than b |
| 0x0F | `not` | light | `[a] → [!a]` | logical not: 0 → 1, anything else → 0 |

The other comparisons are combinations: `!=` is `equ, not`; `>=` is
`leT, not`; `<=` is `grT, not`.

### Bitwise (applied to each of the 32 bits)

| Opcode | Name | Format | Stack effect | What it does |
|---|---|---|---|---|
| 0x10 | `and`  | light | `[a, b] → [r]` | bit is 1 if both bits are 1 |
| 0x11 | `or`   | light | `[a, b] → [r]` | bit is 1 if either bit is 1 |
| 0x12 | `xor`  | light | `[a, b] → [r]` | bit is 1 if the bits are different |
| 0x13 | `nand` | light | `[a, b] → [r]` | NOT and |
| 0x14 | `nor`  | light | `[a, b] → [r]` | NOT or |
| 0x15 | `xnor` | light | `[a, b] → [r]` | bit is 1 if the bits are the same |
| 0x16 | `shL`  | light | `[a, b] → [r]` | shift a left by b bits, filling with 0s |
| 0x17 | `shRF` | light | `[a, b] → [r]` | shift a right by b bits, **filling** with 0s (MIPS `srl`) |
| 0x18 | `shRP` | light | `[a, b] → [r]` | shift a right by b bits, **preserving** the sign bit (MIPS `sra`) |

There's no bitwise not: `dup, nand` flips every bit (`x nand x` = NOT x).
Shift amounts use only the low 5 bits of b (0–31), like MIPS.

### Variables

| Opcode | Name | Format | Stack effect | What it does |
|---|---|---|---|---|
| 0x19 | `ld i`   | heavy | `[] → [slot i]` | push the value in slot i |
| 0x1A | `sto i`  | heavy | `[a] → []` | pop a value into slot i |
| 0x1B | `ldx`    | light | `[i] → [slot i]` | pop the slot number, push that slot's value (for `board[i]`) |
| 0x1C | `stox`   | light | `[i, a] → []` | pop a value, pop the slot number, store the value there |

### Jumps & functions

| Opcode | Name | Format | Stack effect | What it does |
|---|---|---|---|---|
| 0x1D | `jmp addr`   | heavy | — | jump to byte addr |
| 0x1E | `jmpZ addr`  | heavy | `[a] → []` | pop; jump if it was 0 |
| 0x1F | `jmpNZ addr` | heavy | `[a] → []` | pop; jump if it was not 0 |
| 0x20 | `call addr`  | heavy | — | save the return address, jump to a function (details: Phase 5) |
| 0x21 | `ret`        | light | — | jump back to the saved return address (details: Phase 5) |

### System

| Opcode | Name | Format | Stack effect | What it does |
|---|---|---|---|---|
| 0x22 | `sys n` | heavy | depends on n | request outside-world service n (section 6) |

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
Phase 2–3), each file will start with a 4-byte header:

| Bytes | Contents | Purpose |
|---|---|---|
| 0–2 | magic number (3 bytes, value TBD) | "this really is a toy program file" |
| 3   | version (0–255) | which ISA version the program was built for (this ISA = `0x01`) |
| 4…  | the program's instructions | |

The header is **data, not an instruction**. The VM checks it when loading
a file, then starts executing at the first byte after it. A wrong magic
number gives `[vm] not a toy program file`. An unsupported version gives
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
