import { NonogramSolver } from './src/js/nonogram/NonogramSolver.js';

// Scorpion puzzle size is 30x30
const rows = 30, cols = 30;
const grid = Array.from({ length: rows }, () => Array(cols).fill(0));
// Let's make it complex to force arrangements > 50000 and force Level 4 lookahead
for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
        // A sparse, checkered pattern
        if (Math.random() > 0.6) grid[r][c] = 1;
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

console.log("Starting simulateDifficulty...");
try {
    const startTime = Date.now();
    const difficulty = NonogramSolver.simulateDifficulty(rowClues, colClues, rows, cols);
    const endTime = Date.now();
    console.log(`Finished simulateDifficulty in ${endTime - startTime}ms`);
    console.log("Difficulty:", difficulty);
} catch (e) {
    console.error("Error:", e);
}
