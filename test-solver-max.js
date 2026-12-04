import { NonogramSolver } from './src/js/nonogram/NonogramSolver.js';

const rows = 25, cols = 25;
const grid = Array.from({ length: rows }, () => Array(cols).fill(0));
// Add some random but sparse clues
for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
        if (Math.random() > 0.8) grid[r][c] = 1;
    }
}

// Compute clues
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
    const state = Array.from({ length: rows }, () => Array(cols).fill(-1));
    const result = NonogramSolver._solve(rowClues, colClues, rows, cols);
    console.log("Validate Result:", result);
} catch (e) {
    console.error("Error:", e);
}
