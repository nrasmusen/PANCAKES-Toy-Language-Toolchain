// vm.test.ts: tests for the virtual machine (src/vm/vm.ts)
import { describe, it, expect } from "vitest";
import { VM } from "../src/vm/vm";     // "../" = go up one folder, out of tests/

// returns only the real values on the stack (from 0 to stackPos - 1) 
// as a plain array, so tests can compare with toEqual([...])
function stackOf(vm: VM): number[] {
    return Array.from(vm.stack.slice(0, vm.stackPos));
}

describe("VM", () => { // a group of related tests
    it("runs push 2, push 3, add, sys 1, halt and prints 5", () => {
        const code = new Uint8Array([
            0x02, 0x02, 0x00, 0x00, 0x00, // push 2
            0x02, 0x03, 0x00, 0x00, 0x00, // push 3
            0x06, // add
            0x22, 0x01, 0x00, 0x00, 0x00, // sys 1
            0x00 // halt
        ]);
        const vm = new VM(code);
        vm.run();
        expect(vm.output).toEqual(["5"]);  // the check
    });

    it("push 7, nOp, nOp, halt leaves [7]", () => {
        const code = new Uint8Array([
            0x02, 0x07, 0x00, 0x00, 0x00, // push 7
            0x01, // no operation
            0x01, // no operation
            0x00 // halt
        ]);
        const vm = new VM(code);
        vm.run();
        expect(stackOf(vm)).toEqual([7]); // nOp didn't touch the stack
        expect(vm.steps).toBe(4); // push + 2 nOps + halt = 4 instructions
    });

    it("push 5, push 9, pop, halt leaves [5]", () => {
        const code = new Uint8Array([
            0x02, 0x05, 0x00, 0x00, 0x00, // push 5
            0x02, 0x09, 0x00, 0x00, 0x00, // push 9
            0x03, // pop
            0x00 // halt
        ]);
        const vm = new VM(code);
        vm.run();
        expect(stackOf(vm)).toEqual([5]);   // pop removed the 9 (the top), not the 5
    });

    it("pop on an empty stack throws stack underflow", () => {
        const code = new Uint8Array([
            0x03, // pop
            0x00 // halt
        ]);
        const vm = new VM(code);
        expect(() => vm.run()).toThrow("stack underflow"); // popping an empty stack is a bug, so the VM must stop with an error
    });

    it("push 4, dup, halt -> stackOf(vm) is [4, 4]", () => {
        const code = new Uint8Array([
            0x02, 0x04, 0x00, 0x00, 0x00, // push 4
            0x04, // dup
            0x00 // halt
        ]);
        const vm = new VM(code);
        vm.run();
        expect(stackOf(vm)).toEqual([4, 4]);   // dup pushed a copy of the top value
    });

    it("push 1, push 2, swap, halt -> stackOf(vm) is [2, 1]", () => {
        const code = new Uint8Array([
            0x02, 0x01, 0x00, 0x00, 0x00, // push 1
            0x02, 0x02, 0x00, 0x00, 0x00, // push 2
            0x05, // swap
            0x00 // halt
        ]);
        const vm = new VM(code);
        vm.run();
        expect(stackOf(vm)).toEqual([2, 1]);   // swap flipped top two values
    });

    it("push 10, push 3, sub, halt -> [7]", () => {
        const code = new Uint8Array([
            0x02, 0x0A, 0x00, 0x00, 0x00, // push 10
            0x02, 0x03, 0x00, 0x00, 0x00, // push 3
            0x07, // sub 
            0x00 // halt
        ]);
        const vm = new VM(code);
        vm.run();
        expect(stackOf(vm)).toEqual([7]); // subtraction 3 from 10 giving 7
    });

    it("push 7, push 6, mul, halt -> [42]", () => {
        const code = new Uint8Array([
            0x02, 0x07, 0x00, 0x00, 0x00, // push 7
            0x02, 0x06, 0x00, 0x00, 0x00, // push 6
            0x08, // mul 
            0x00 // halt
        ]);
        const vm = new VM(code);
        vm.run();
        expect(stackOf(vm)).toEqual([42]); // multiply 7 and 6 to get 42
    });

    it("push 5, neg, halt -> [-5]", () => {
        const code = new Uint8Array([
            0x02, 0x05, 0x00, 0x00, 0x00, // push 5
            0x0B, // neg 
            0x00 // halt
        ]);
        const vm = new VM(code);
        vm.run();
        expect(stackOf(vm)).toEqual([-5]); // changed sign of 5
    });

    it("push 7, push 2, div, halt -> [3]", () => {
        const code = new Uint8Array([
            0x02, 0x07, 0x00, 0x00, 0x00, // push 7
            0x02, 0x02, 0x00, 0x00, 0x00, // push 2
            0x09, // div 
            0x00 // halt
        ]);
        const vm = new VM(code);
        vm.run();
        expect(stackOf(vm)).toEqual([3]); // 7 divided by 2 gives 3
    });

    it("push -7, push 2, div, halt -> [-4]", () => {
        const code = new Uint8Array([
            0x02, 0xF9, 0xFF, 0xFF, 0xFF, // push -7
            0x02, 0x02, 0x00, 0x00, 0x00, // push 2
            0x09, // div 
            0x00 // halt
        ]);
        const vm = new VM(code);
        vm.run();
        expect(stackOf(vm)).toEqual([-4]); // -7 divided by 2 gives -4
    });

    it("push 7, push 2, mod, halt -> [1]", () => {
        const code = new Uint8Array([
            0x02, 0x07, 0x00, 0x00, 0x00, // push 7
            0x02, 0x02, 0x00, 0x00, 0x00, // push 2
            0x0A, // mod 
            0x00 // halt
        ]);
        const vm = new VM(code);
        vm.run();
        expect(stackOf(vm)).toEqual([1]); // 7 mod 2 gives 1
    });
    
    it("push -7, push 2, mod, halt -> [1]", () => {
        const code = new Uint8Array([
            0x02, 0xF9, 0xFF, 0xFF, 0xFF, // push -7
            0x02, 0x02, 0x00, 0x00, 0x00, // push 2
            0x0A, // mod 
            0x00 // halt
        ]);
        const vm = new VM(code);
        vm.run();
        expect(stackOf(vm)).toEqual([1]); // -7 mod 2 gives 1
    });

    it("push 7, push 0, div, halt -> throws division by zero", () => {
        const code = new Uint8Array([
            0x02, 0x07, 0x00, 0x00, 0x00, // push 7
            0x02, 0x00, 0x00, 0x00, 0x00, // push 0
            0x09, // div 
            0x00 // halt
        ]);
        const vm = new VM(code);
        expect(() => vm.run()).toThrow("division by zero"); // can't divide by zero!
    });

    it("push 7, push 0, mod, halt -> throws division by zero", () => {
        const code = new Uint8Array([
            0x02, 0x07, 0x00, 0x00, 0x00, // push 7
            0x02, 0x00, 0x00, 0x00, 0x00, // push 0
            0x0A, // mod 
            0x00 // halt
        ]);
        const vm = new VM(code);
        expect(() => vm.run()).toThrow("division by zero"); // can't divide by zero!
    });
});