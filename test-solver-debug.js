import { NonogramSolver } from './src/js/nonogram/NonogramSolver.js';

const rowClues = [[1], [1], [1]];
const colClues = [[1], [1], [1]];

// Test a basic 3x3 line
console.log("=== Basic 3x3 Diagonal ===");
try {
    const result = NonogramSolver.validate(
        [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
        rowClues, colClues
    );
    console.log("Validation Result:", result);
} catch (e) {
    console.error("Basic threw error:", e);
}

// Test a blank one
console.log("\n=== Blank 3x3 ===");
try {
    const resultBlank = NonogramSolver.validate(
        [[0, 0, 0], [0, 0, 0], [0, 0, 0]],
        [[], [], []], [[], [], []]
    );
    console.log("Blank Result:", resultBlank);
} catch (e) {
    console.error("Blank threw error:", e);
}

// Test boundary force directly
console.log("\n=== Direct Method Tests ===");
try {
    const state = Array.from({ length: 3 }, () => Array(3).fill(-1));
    NonogramSolver._applyLevel2(state, rowClues, colClues, 3, 3);
    console.log("Level 2 State after:", state);
} catch (e) {
    console.error("Level 2 threw error:", e);
}
