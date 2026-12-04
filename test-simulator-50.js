import { NonogramSolver } from './src/js/nonogram/NonogramSolver.js';

const rows = 50, cols = 50;
const grid = Array.from({ length: rows }, () => Array(cols).fill(0));
for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
        if (Math.random() > 0.6) grid[r][c] = 1;
    }
}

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

console.log("Starting simulateDifficulty 50x50...");
try {
    const startTime = Date.now();
    const difficulty = NonogramSolver.simulateDifficulty(rowClues, colClues, rows, cols);
    const endTime = Date.now();
    console.log(`Finished simulateDifficulty in ${endTime - startTime}ms`);
    console.log("Difficulty:", difficulty);
} catch (e) {
    console.error("Error:", e);
}
