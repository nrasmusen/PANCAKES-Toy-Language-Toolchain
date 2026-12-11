# PANCAKES 🥞

**A stack-based instruction set, virtual machine, and assembler, with a
programming language on the way, built from scratch in TypeScript.**

> Why "PANCAKES"? The machine has no registers. Every instruction works on a **stack** of values, or pancakes? 

## Version history

| Version | Date | Commit | Changes |
|---|---|---|---|
| **v0.4** | *in progress* | *not yet pushed* | VM runs 13 of 35 instructions: added `nOp`, `pop`, `dup`, `swap`, `sub`, `mul`, `neg`, `div`, `mod` (floor division, Python-style; divide-by-zero is a runtime error). 15 tests, one per instruction plus error cases. |
| v0.3 | 2026-12-11 | `30f3b24` | Project named PANCAKES. README written. Spec expanded: registers and memory model, assembly syntax, byte encodings for every instruction, three worked example programs, `~` comments, file types (`.batter` source, `.stack` assembly, `.pancake` bytecode), and the 8-byte `PANCAKE` + version file header. *(Final Project I submission)* |
| v0.2 | 2026-12-04 | `33250fd` | Full ISA designed (35 instructions, opcodes `0x00`–`0x22`). VM core built: fetch-decode-execute loop, stack with overflow/underflow checks, step limit. First program runs: `2 + 3` prints `5`. |
| v0.1 | 2026-10-22 | `0389e8d` | Project setup: folder structure, TypeScript + Vite + Vitest tooling. |

**Currently working on:** Phase 1, the virtual machine (implementing the
rest of the instruction set).

---

## What it is

PANCAKES is a complete programming-language toolchain built from the
ground up, with no outside tools: its own instruction set, its own
assembler and disassembler, its own virtual machine to run the bytecode,
and (in later phases) its own high-level language and compiler.

### A stack machine, not a register machine

Most real CPUs, including the MIPS processors used in many computer
organization courses, are **register machines**. Instructions name the
registers they read and write:

```
add $t0, $t1, $t2      # MIPS: $t0 = $t1 + $t2
```

PANCAKES has **no general-purpose registers**. It's a **stack machine**:
instructions take their inputs from the top of a stack and push their
results back on top, so most instructions need no operands at all.

```
push 2      # stack: [2]
push 3      # stack: [2, 3]
add         # pops 3 and 2, pushes 5  → stack: [5]
sys 1       # system call 1: print the top value → prints 5
halt
```

This makes instructions very compact: `add` is a single byte. It's the
same design used by the Java Virtual Machine, Python's bytecode
interpreter, and WebAssembly.

### How it relates to assembly

PANCAKES follows the same layers as a real assembly-language system,
just with a custom instruction set:

| Layer | In the MIPS world | In PANCAKES |
|---|---|---|
| Instruction set (what instructions exist, how they're encoded) | MIPS ISA (R/I/J formats) | PANCAKES ISA: [docs/isa.md](docs/isa.md) |
| Machine that runs the binary | a MIPS CPU, or MARS simulating one | the PANCAKES virtual machine (`src/vm/`) |
| Text ↔ binary conversion | MARS's assembler | PANCAKES assembler + disassembler (Phase 2) |
| A higher-level language on top | C compiled to MIPS | the PANCAKES language and compiler (Phases 3–5) |

Programs are written in PANCAKES assembly, assembled into bytecode
(variable-length instructions: a 1-byte opcode, plus a 4-byte
little-endian operand for instructions that need one), and executed
instruction by instruction by the VM's fetch-decode-execute loop.

---

## Capabilities

**Working now (prototype)**
- Virtual machine with a 1024-value stack, 256 variable slots, and a
  program counter
- Fetch-decode-execute loop with a one-instruction `step()` and a
  `run()` loop
- Instructions: `halt`, `push`, `add`, `sys 1` (print integer)
- Safety checks: stack overflow and underflow, running past the end of
  the program, unknown opcodes, a 1-billion-step limit for infinite loops

**Specified, being built**
- All 35 instructions: stack, arithmetic (with Python-style floor
  division), comparison, bitwise and shifts, variables (including indexed
  access for arrays), jumps, function calls, and system calls
- Console input and output through numbered system calls (like MIPS
  `syscall`)

---

## Specification

The full spec is in **[docs/isa.md](docs/isa.md)**:

1. Machine model: registers (PC, SP, step counter) and memory model
   (code memory, stack, variable slots)
2. Data: 32-bit signed integers, little-endian, floor division
3. Machine limits: stack size, variable slots, step limit, `halt` rules
4. Instruction encoding (light = 1 byte, heavy = 5 bytes) and assembly
   syntax (labels, operands, comments)
5. Instruction table: all 35 instructions with opcode, stack effect,
   behavior, and byte encoding
6. System calls (console, files, display, misc)
7. Program file format (8-byte header: `PANCAKE` magic number +
   version byte)
8. Planned floating-point instructions
9. **Three example programs** with assembly, exact bytes, and expected
   output

---

## Running the prototype

**Requirements:** [Node.js](https://nodejs.org) 24 or newer, and Git.

```
git clone https://github.com/nrasmusen/PANCAKES-Toy-Language-Toolchain.git
cd PANCAKES-Toy-Language-Toolchain
npm install
npm run test:run
```

This runs the VM's test suite: one test per implemented instruction,
plus error cases. The first test is Example 1 from the spec: the 17
hand-encoded bytes for `push 2, push 3, add, sys 1, halt`.

```
02 02 00 00 00   02 03 00 00 00   06    22 01 00 00 00   00
push 2           push 3           add   sys 1            halt
```

**Expected result:** the Example 1 test checks that the VM printed `5`,
and Vitest reports every test passing:

```
 Test Files  1 passed (1)
      Tests  15 passed (15)
```

To inspect it:
- **The VM:** [src/vm/vm.ts](src/vm/vm.ts). `step()` holds the
  fetch-decode-execute loop.
- **Opcode numbers:** [src/vm/opcodes.ts](src/vm/opcodes.ts)
- **The test program:** [tests/vm.test.ts](tests/vm.test.ts)

Other commands: `npm test` (re-runs tests on every save),
`npm run typecheck` (TypeScript type check).

---

## Roadmap

The project is built **bottom-up**: the machine first, then the language.
That way, if a compiled program misbehaves and the VM is already proven
correct, there's only one place to look for the bug.

| Phase | What | Status |
|---|---|---|
| 0 | Design the instruction set | ✅ Done |
| 1 | Virtual machine | 🔨 **In progress** (core done, adding instructions) |
| 2 | Assembler (two-pass, with labels) and disassembler | Planned |
| 3 | Language v1: lexer, parser, AST, code generation (variables, arithmetic, print) | Planned |
| 4 | Control flow: `if` / `else` / `while`, comparisons | Planned |
| 5 | Functions: calls, returns, local variables, recursion | Planned |
| 6 | Polish: clear error messages, browser playground, debugger, public deployment | Planned |

### The end goal

- **A downloadable command-line tool** for running, compiling,
  assembling, and disassembling PANCAKES programs from any terminal.
- **A browser playground**, hosted free on GitHub Pages, so anyone can try
  the language from a link with nothing to install. It will have a code
  editor, live panels showing the generated assembly, the bytecode in hex,
  and the program's output, plus a built-in terminal that runs the same
  commands as the CLI.
- **A step-by-step debugger:** single-step, breakpoints, and a live view
  of the stack and variables (a MARS-style view for a stack machine).
- **Clear error messages at every stage**, with the stage and line number.
- **Milestone program:** console tic-tac-toe written in the PANCAKES
  language, using user input, character output, and arrays.

### Future additions

- Floating-point numbers (IEEE 754, opcodes already reserved)
- Strings, booleans as a real type, and arrays on a heap
- A type checker (the language is strictly typed, with explicit casts)
- A standard library written in PANCAKES itself (`abs`, `min`, `max`,
  `pow`, `sqrt`)
- Packages and imports (e.g. `import display;`)
- File I/O and display features (colors, cursor, pixels) through system
  calls
- Assembler pseudo-instructions
- Garbage collection

---

## Tech stack

TypeScript (strict), Vitest for testing, Vite for the web playground
build. Everything runs in the browser or in Node, so the playground needs
no server.

## AI use disclosure

I made the design decisions for the instruction set and wrote the
implementation code (the VM, opcodes, and tests) myself. I used Claude
(Anthropic) as a tutor and code reviewer: it explained concepts and design
options, reviewed my code, and helped write the documentation, including
this README and the specification in [docs/isa.md](docs/isa.md).
