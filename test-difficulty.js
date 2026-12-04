
import { NonogramSolver } from './src/js/nonogram/NonogramSolver.js';

const rowClues = [
    [5],
    [1, 4],
    [9],
    [1, 2],
    [2, 2, 1],
    [1, 2],
    [6],
    [2, 2, 1],
    [2, 3, 2],
    [1, 3]
];

const colClues = [
    [1, 2],
    [1, 1],
    [4, 2],
    [1, 1, 1, 3],
    [1, 1, 2, 1],
    [3, 1, 3],
    [3, 1, 2],
    [4, 2, 1],
    [5, 3],
    [2]
];

// Mock grid for totalCells
const gridData = Array.from({ length: 10 }, () => Array(10).fill(0));

const result = NonogramSolver.simulateDifficulty(rowClues, colClues, 10, 10);
console.log('Difficulty Result:', result);
