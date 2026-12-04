// vm.test.ts: tests for the virtual machine (src/vm/vm.ts)
import { describe, it, expect } from "vitest";
import { VM } from "../src/vm/vm";     // "../" = go up one folder, out of tests/

describe("VM", () => {                  // a group of related tests
    it("runs push 2, push 3, add, sys 1, halt and prints 5", () => {   // one test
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
});