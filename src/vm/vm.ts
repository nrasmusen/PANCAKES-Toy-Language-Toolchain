//vm.ts: the virtual machine. Runs bytecode instructions one by one.
import { Op } from "./opcodes";
const STACK_SIZE = 1024; //Max stack size
const VAR_SLOTS = 256; // # of variable slots (ld/sto use 0-255)
const STEP_LIMIT = 1_000_000_000;

export class VM {
    code: Uint8Array; //the program's bytes
    pc: number; //which byte the VM is on
    stack: Int32Array; //the stack's 1024 slots
    stackPos: number; //how many values are on the stack
    slots: Int32Array; //the 256 variables
    steps: number; //how many instructions have run
    halted: boolean; // whether the program has stopped
    output: string[]; // text printed by program (sys 1)
    
    constructor(code: Uint8Array){
        this.code = code;
        this.pc = 0;
        this.stack = new Int32Array(STACK_SIZE);
        this.stackPos = 0;
        this.slots = new Int32Array(VAR_SLOTS);
        this.steps = 0;
        this.halted = false;
        this.output = [];
    }

    push(value: number): void { //slots values into the stack
        if(this.stackPos < STACK_SIZE){
            this.stack[this.stackPos] = value;
            this.stackPos++;
        } else {
            throw new Error("[vm] stack overflow");
        }
    }

    pop(): number { //returns the next value in stack
        if(this.stackPos !== 0){
            this.stackPos--;
            return this.stack[this.stackPos]!;
        } else {
            throw new Error("[vm] stack underflow");
        }
    }

    readOperand(): number { //returns the 4 operand bytes glued together
        if((this.pc + 4) <= this.code.length){
            const value = this.code[this.pc]! << 0 |
                this.code[this.pc + 1]! << 8 |
                this.code[this.pc + 2]! << 16 |
                this.code[this.pc + 3]! << 24;
            this.pc += 4;
            return value;
        } else {
            throw new Error("[vm] ran past end of program");
        }
    }

    step(): void {
        // if the machine has already stopped do nothing
        if(this.halted){
            return;
        }

        // error when programs ends without halt
        if(this.pc >= this.code.length){
            throw new Error("[vm] ran past end of program without halt");
        }

        // error when step limit is reached
        this.steps++;
        if(this.steps > STEP_LIMIT){
            throw new Error("[vm] step limit reached");
        }

        // grab the opcode byte, move the pc forward 1
        const op = this.code[this.pc]!;
        this.pc++;

        // decode and run
        switch(op){
            case Op.halt: { // Sets the halted flag, makes run()'s loop stop
                this.halted = true;
                break;
            }
            case Op.nOp: { // Do nothing: step() already counted it and moved the pc past it
                break;
            }
            case Op.push: { // Reads the 4-byte operand after the opcode, puts it on the stack,
                // moves the PC 4 more bytes, so the next step() lands on the next opcode.
                const value = this.readOperand();
                this.push(value);
                break;
            }
            case Op.pop: { // throw away the top value (pop() errors if the stack is empty)
                this.pop();
                break;
            }
            case Op.dup: { // pushes a copy of the top value

                const a = this.pop();
                this.push(a);
                this.push(a);
                break;
            }
            case Op.swap: { // flips the top two values
                const b = this.pop();
                const a = this.pop();
                this.push(b);
                this.push(a);
                break;
            }
            case Op.add: { // pops b, then a, top is the second operand, wraps overflow 32 bit sums
                const b = this.pop();
                const a = this.pop();
                this.push(a + b);
                break;
            }
            case Op.sub: { // same as add, pops b, then a, to preserve order
                const b = this.pop();
                const a = this.pop();
                this.push(a - b);
                break;
            }
            case Op.mul: { // same as add, just multiplying
                //Math.imul (not *) so the low 32 bits stay exact for big products
                const b = this.pop();
                const a = this.pop();
                this.push(Math.imul(a, b));
                break;
            }
            case Op.div: { // floor division, zero check
                const b = this.pop();
                const a = this.pop();
                if (b === 0) {
                    throw new Error("[vm] division by zero");
                }
                this.push(Math.floor(a / b));
                break;
            }
            case Op.mod: { // mod of a and b using formula
                const b = this.pop();
                const a = this.pop();
                if (b === 0) {
                    throw new Error("[vm] division by zero");
                }
                this.push(a - (Math.floor(a / b)) * b);
                break;
            }
            case Op.neg: { // flips top value's sign
                const a = this.pop();
                this.push(-a);
                break;
            }
            case Op.sys: { // The operand says which service to run
                const service = this.readOperand();
                if(service === 1){ // print the top value as int
                    const value = this.pop();
                    this.output.push(String(value));
                } else {
                    throw new Error("[vm] unknown system call");
                }
                break;
            }
            default: { //Any byte that isn't a known opcode, error
                throw new Error("[vm] unknown opcode");
            }
        }
    }

    run(): void { // keeps calling step() until program halts
        while(!this.halted){
            this.step();
        }
    }
}


