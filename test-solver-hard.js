import { NonogramSolver } from './src/js/nonogram/NonogramSolver.js';

// Let's create a 10x10 puzzle that requires backtracking or has many blanks
const grid = [
    [1, 0, 1, 0, 1, 0, 1, 0, 1, 0],
    [0, 1, 0, 1, 0, 1, 0, 1, 0, 1],
    [1, 0, 1, 0, 1, 0, 1, 0, 1, 0],
    [0, 1, 0, 1, 0, 1, 0, 1, 0, 1],
    [1, 0, 1, 0, 1, 0, 1, 0, 1, 0],
    [0, 1, 0, 1, 0, 1, 0, 1, 0, 1],
    [1, 0, 1, 0, 1, 0, 1, 0, 1, 0],
    [0, 1, 0, 1, 0, 1, 0, 1, 0, 1],
    [1, 0, 1, 0, 1, 0, 1, 0, 1, 0],
    [0, 1, 0, 1, 0, 1, 0, 1, 0, 1]
];

// Compute clues
const rows = 10, cols = 10;
const rowClues = [], colClues = [];
for (let r = 0; r < rows; r++) {
    const clue = []; let count = 0;
    for (let c = 0; c < cols; c++) {
        if (grid[r][c] === 1) count++; else { if (count > 0) clue.push(count); count = 0; }
    }
    if (count > 0) clue.push(count);
    rowClues.push(clue.length > 0 ? clue : [0]);
}
for (let c = 0; c < cols; c++) {
    const clue = []; let count = 0;
    for (let r = 0; r < rows; r++) {
        if (grid[r][c] === 1) count++; else { if (count > 0) clue.push(count); count = 0; }
    }
    if (count > 0) clue.push(count);
    colClues.push(clue.length > 0 ? clue : [0]);
}

try {
    const result = NonogramSolver.validate(grid, rowClues, colClues);
    console.log("Validation Result:", result);
} catch (e) {
    console.error("Error:", e);
}
