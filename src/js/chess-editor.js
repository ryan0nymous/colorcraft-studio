/**
 * chess-editor.js — Main controller for the Chess Puzzle Editor.
 * Wires together: LichessAPI, BoardRenderer, FenParser, ChessPuzzleProject.
 */

import { ChessPuzzleProject } from './models/ChessPuzzleProject.js';
import { LichessAPI, LICHESS_THEMES, RATING_BAND_DIFFICULTY } from './chess/LichessAPI.js';
import { BoardRenderer } from './chess/BoardRenderer.js';
import { FenParser } from './chess/FenParser.js';
import { ChessExporter } from './chess/ChessExporter.js';
import { LocalDatabase } from './storage/LocalDatabase.js';
import { ProjectStorage } from './storage/ProjectStorage.js';
import { Chess } from 'chess.js';


// ─── Manual puzzle detection helper ─────────────────────────────────────────
// A puzzle is "manual" if it was created via FEN ingest (not from Lichess DB).
// Manual puzzles have lichessId = 'manual' or a 'MAN-' prefixed id.
// Also catches legacy puzzles stored with id-as-lichessId before the fix.
function isManualPuzzle(p) {
    if (!p) return false;
    const id = p.lichessId || p.id || '';
    return id === 'manual' || id.startsWith('MAN-') || (!p.lichessId && !p.id);
}

// ─── Theme dropdown groups (order + grouping for UI) ──────────────────────────
const THEME_GROUPS = [
    { label: 'Core Tactics',       keys: ['fork','pin','skewer','discoveredAttack','discoveredCheck','doubleCheck','sacrifice','deflection','attraction','quietMove','hangingPiece','capturingDefender','intermezzo','clearance','interference','zugzwang','trappedPiece','xRayAttack'] },
    { label: 'Positional',         keys: ['advancedPawn','exposedKing','kingsideAttack','queensideAttack','attackingF2F7'] },
    { label: 'Checkmate Patterns', keys: ['mateIn1','mateIn2','mateIn3','mateIn4','mateIn5','mate','backRankMate','smotheredMate','operaMate','anastasiasMate','arabianMate','bodensMate','pillsburysMate','dovetailMate','swallowsTailMate','hookMate','lawnMowerMate','suffocationMate','killBoxMate','vukovicMate'] },
    { label: 'Game Phase',         keys: ['opening','middlegame','endgame','rookEndgame','pawnEndgame','knightEndgame','bishopEndgame','queenEndgame','queenRookEndgame'] },
    { label: 'Result Type',        keys: ['crushing','advantage','equality'] },
    { label: 'Special Moves',      keys: ['promotion','underPromotion','enPassant','castling'] },
    { label: 'Sequence Length',    keys: ['oneMove','short','long','veryLong'] },
    { label: 'Prestige',           keys: ['master','masterVsMaster','superGM'] },
];

function populateThemeDropdowns() {
    const selects = [
        document.getElementById('ceThemeSelect'),
        document.getElementById('ceChapterMotif'),
    ].filter(Boolean);

    console.log(`[chess-editor] Populating ${selects.length} theme dropdowns with ${THEME_GROUPS.length} groups...`);

    selects.forEach(sel => {
        sel.innerHTML = '';
        THEME_GROUPS.forEach(group => {
            const og = document.createElement('optgroup');
            og.label = group.label;
            group.keys.forEach(key => {
                const theme = LICHESS_THEMES[key];
                if (!theme) {
                    console.warn(`[chess-editor] Theme key not found in LICHESS_THEMES: ${key}`);
                    return;
                }
                const opt = document.createElement('option');
                opt.value = key;
                opt.textContent = `${theme.icon}  ${theme.label}`;
                og.appendChild(opt);
            });
            if (og.children.length > 0) {
                sel.appendChild(og);
            }
        });
    });

    // Default the filter select to 'fork'
    const themeSelect = document.getElementById('ceThemeSelect');
    if (themeSelect) themeSelect.value = 'fork';
}

// ─── State ───────────────────────────────────────────────────────────────────

let project = null;
let fetchedPuzzles = [];      // Results from last Lichess API fetch
let currentFetchedIdx = -1;   // Index of currently-displayed fetched puzzle
let selectedPuzzle = null;    // Currently previewed puzzle
let boardStates = [];         // FEN states for playback [initial, after move 1, ...]
let currentMoveIdx = 0;       // Index into boardStates
let activePuzzleItemId = null; // Puzzle ID of the keyboard-active chapter list item
let draggedPuzzleId = null;    // Puzzle ID being dragged for reorder
let playInterval = null;      // Playback timer

const api = new LichessAPI();
const renderer = new BoardRenderer();
const localDb = new LocalDatabase();
const storage = new ProjectStorage();

// ─── DOM refs ─────────────────────────────────────────────────────────────────

// ─── DOM refs ─────────────────────────────────────────────────────────────────

const $ = id => document.getElementById(id);

let canvas, boardEmpty, boardWrap, metaPanel, editorLayout, moveList, resultsList, chapterList, targetChapterSelect, targetChapterSelectSidebar, resultsGridWrap, resultsGrid, backToLibraryBtn, gridCountEl, gridAddAllBtn;

function initDomRefs() {
    canvas       = $('ceBoardCanvas');
    boardEmpty   = $('ceBoardEmpty');
    boardWrap    = $('ceBoardWrap');
    metaPanel    = $('ceMetaPanel');
    moveList     = $('ceMoveList');
    resultsList  = $('ceResults');
    chapterList  = $('ceChapterList');
    targetChapterSelect = $('ceTargetChapter');
    targetChapterSelectSidebar = $('ceTargetChapterSidebar');

    // Grid Library Elements
    resultsGridWrap = $('ceResultsGridWrap');
    resultsGrid     = $('ceResultsGrid');
    editorLayout    = $('ceEditorLayout');
    backToLibraryBtn = $('ceBackToLibrary');
    gridCountEl     = $('ceGridCount');
    gridAddAllBtn   = $('ceGridAddAll');
}

// ─── Init ─────────────────────────────────────────────────────────────────────

async function init() {
    initDomRefs();
    populateThemeDropdowns();
    
    // Load pieces
    await renderer.loadPieces();
    console.log('[chess-editor] Initializing...');

    // Initialize Project Storage
    try {
        await storage.init();
    } catch (e) {
        console.error('[chess-editor] Storage failed:', e);
        toast('Storage Initialization Failed', 'error');
    }
    
    // Load project from URL param or create new
    const params = new URLSearchParams(window.location.search);
    const projectId = params.get('id');
    
    if (projectId) {
        await loadProject(projectId);
    } else {
        // Try to load the most recently updated chess project
        const recent = await getRecentChessProject();
        if (recent) {
            project = recent;
        } else {
            project = new ChessPuzzleProject({ name: 'New Chess Book' });
            await storage.saveProject(project);
        }
    }
    
    renderBookMeta();
    updateTokenStatus();
    syncRatingFiltersFromProject();
    syncDataStats();
    renderChapterList();
    bindEvents();
    showEmpty();
}

async function getRecentChessProject() {
    try {
        const all = await storage.getAllProjects();
        const chessOnes = all.filter(p => p.type === 'chess' || p.workspaceType === 'chess')
            .sort((a,b) => new Date(b.updatedAt) - new Date(a.updatedAt));
        if (chessOnes.length > 0) {
            return ChessPuzzleProject.fromJSON(chessOnes[0]);
        }
    } catch (e) {
        console.warn('[chess-editor] Could not find recent project:', e);
    }
    return null;
}

async function loadProject(id) {
    try {
        const data = await storage.getProject(id);
        if (data) {
            project = ChessPuzzleProject.fromJSON(data);
            // If the project was repaired during load (e.g. fixing ID collisions), persist it immediately
            if (project.updatedAt !== data.updatedAt) {
                console.log('[chess-editor] Project repaired during load. Persisting changes...');
                await storage.saveProject(project);
            }
        } else {
            project = new ChessPuzzleProject({ name: 'New Chess Book' });
        }
    } catch (e) {
        console.error('[chess-editor] Project Load Error:', e);
        project = new ChessPuzzleProject({ name: 'New Chess Book' });
    }
}

async function saveCurrentProject() {
    if (!project) return;
    try {
        await storage.saveProject(project);
        updateStats(); // Refresh header count
        syncDataStats(); // Refresh DB health in Data Manager
        console.log('[chess-editor] Auto-saved project:', project.name);
    } catch (e) {
        console.error('[chess-editor] Auto-save failed:', e);
        // Silently fail unless it's a critical error
    }
}

function handleExportProject() {
    if (!project) return;
    const data = JSON.stringify(project.toJSON(), null, 2);
    const blob = new Blob([data], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${project.name.replace(/\s+/g, '_')}_backup.json`;
    a.click();
    URL.revokeObjectURL(url);
    toast('Project backup downloaded');
}

function handleImportProject() {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json';
    input.onchange = async (e) => {
        const file = e.target.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = async (evt) => {
            try {
                const json = JSON.parse(evt.target.result);
                // Ensure it's a chess project
                if (json.type !== 'chess' && json.workspaceType !== 'chess') {
                    throw new Error('Not a valid chess project backup');
                }
                project = ChessPuzzleProject.fromJSON(json);
                await storage.saveProject(project);
                renderBookMeta();
                renderChapterList();
                syncDataStats();
                toast('Project restored successfully ✓', 'success');
            } catch (err) {
                toast(`Import Failed: ${err.message}`, 'error');
            }
        };
        reader.readAsText(file);
    };
    input.click();
}

async function syncDataStats() {
    const stats = await localDb.getStats();
    
    // Update Puzzle Count
    const countEl = document.getElementById('ceLocalCount');
    if (countEl) countEl.textContent = stats.count.toLocaleString();
    
    // Update Storage Health
    const healthEl = document.getElementById('ceStorageHealth');
    const labelEl = document.getElementById('ceStorageLabel');
    if (healthEl && stats.health) {
        const usedGB = (stats.health.usage / (1024 * 1024 * 1024)).toFixed(1);
        const quotaGB = (stats.health.quota / (1024 * 1024 * 1024)).toFixed(0);
        healthEl.textContent = `${stats.health.percent.toFixed(1)}%`;
        labelEl.textContent = `${usedGB}GB of ${quotaGB}GB used`;
        
        // Critical Warning if near quota
        if (stats.health.percent > 90) {
            healthEl.style.color = '#ff4444';
        } else {
            healthEl.style.color = '';
        }
    }

    const statusEl = document.getElementById('ceDataStatus');
    if (statusEl) {
        statusEl.textContent = stats.count > 0 ? 'Local Library Active' : 'No Data — Import Required';
        statusEl.style.color = stats.count > 0 ? '#b58863' : '#8a8884';
    }
}


async function saveProject() {
    try {
        const { ProjectStorage } = await import('./storage/ProjectStorage.js');
        const db = new ProjectStorage();
        await db.init();
        project.updatedAt = new Date().toISOString();
        await db.saveProject(project);
        toast('Saved ✓', 'success');
    } catch (e) {
        console.error('[chess-editor] Save failed:', e);
        toast('Save failed', 'error');
    }
}

// ─── UI Updates ───────────────────────────────────────────────────────────────

function renderBookMeta() {
    $('ceBookTitle').textContent = project.name;
    $('ceBandBadge').textContent = RATING_BAND_DISPLAY[project.ratingBand] || project.ratingBand;
    updateStats();
}

const RATING_BAND_DISPLAY = {
    'beginner':  'Beginner',
    '800-1200':  '800–1200',
    '1200-1600': '1200–1600',
    '1600+':     '1600+',
};

function syncRatingFiltersFromProject() {
    const band = project.ratingBand || 'beginner';
    const config = RATING_BAND_DIFFICULTY[band];
    if (config) {
        if ($('ceRatingMin')) $('ceRatingMin').value = config.min;
        if ($('ceRatingMax')) $('ceRatingMax').value = config.max;
    }
}

function updateStats() {
    $('ceStatPuzzles').textContent = project.puzzles.length;
    $('ceStatChapters').textContent = project.chapters.length;
    // Rough page estimate: 2 puzzles/page + 1 intro page per chapter + solutions
    const pages = Math.ceil(project.puzzles.length / 2) + project.chapters.length * 2;
    $('ceStatPages').textContent = `~${pages}`;
}

// Module-scope so both the remove handler (inside renderChapterList) and
// keyboard nav (inside bindEvents) can call it after DOM re-renders.
function setActivePuzzleItem(el) {
    if (activePuzzleItemId) {
        const old = chapterList?.querySelector(`.ce-puzzle-item[data-puzzle-id="${activePuzzleItemId}"]`);
        if (old) old.classList.remove('ce-pi-active');
    }
    activePuzzleItemId = el ? el.dataset.puzzleId : null;
    if (el) {
        el.classList.add('ce-pi-active');
        el.scrollIntoView({ block: 'nearest' });
        const puzzle = project.getPuzzle(el.dataset.puzzleId);
        if (puzzle) previewProjectPuzzle(puzzle);
    }
}

function renderChapterList() {
    // ── Snapshot state before rebuilding ─────────────────────────────────────
    const expandedIds = new Set(
        [...chapterList.querySelectorAll('.ce-chapter-header.expanded')]
            .map(h => h.dataset.chapterId)
    );
    const savedSelectVal = targetChapterSelect?.value || '';
    const savedSidebarVal = targetChapterSelectSidebar?.value || '';

    const html = project.chapters.map(ch => 
        `<option value="${ch.id}">${ch.title}</option>`
    ).join('');
    
    const placeholder = '<option value="">— select chapter —</option>';
    if (targetChapterSelect) targetChapterSelect.innerHTML = placeholder + html;
    if (targetChapterSelectSidebar) targetChapterSelectSidebar.innerHTML = placeholder + html;

    // Restore dropdown selections
    if (targetChapterSelect && savedSelectVal) targetChapterSelect.value = savedSelectVal;
    if (targetChapterSelectSidebar && savedSidebarVal) targetChapterSelectSidebar.value = savedSidebarVal;

    // Render chapter structure
    if (project.chapters.length === 0) {
        chapterList.innerHTML = '<div class="ce-chapters-empty"><p>No chapters yet.<br>Click + to add one.</p></div>';
        return;
    }

    chapterList.innerHTML = '';
    let globalPuzzleIdx = 1;
    project.chapters.forEach(ch => {
        const puzzles = project.getPuzzlesForChapter(ch.id);
        const isExpanded = expandedIds.has(ch.id);
        const item = document.createElement('div');
        item.className = 'ce-chapter-item';
        item.dataset.chapterId = ch.id;

        item.innerHTML = `
            <div class="ce-chapter-header${isExpanded ? ' expanded' : ''}" data-chapter-id="${ch.id}">
                <span class="ce-chapter-chevron">▶</span>
                <span class="ce-chapter-motif-badge">${LICHESS_THEMES[ch.motif]?.label || ch.motif}</span>
                <span class="ce-chapter-name">${ch.title}</span>
                <span class="ce-chapter-count">${puzzles.length}</span>
                <button class="ce-chapter-delete" data-chapter-id="${ch.id}" title="Delete chapter">✕</button>
            </div>
            <div class="ce-puzzle-list${isExpanded ? ' visible' : ''}" data-chapter-id="${ch.id}">
                ${puzzles.length === 0
                    ? '<div style="padding:8px 32px;font-size:12px;color:#5a5854;">No puzzles yet</div>'
                    : puzzles.map(p => renderPuzzleItem(p, globalPuzzleIdx++)).join('')
                }
            </div>
        `;

        chapterList.appendChild(item);
    });

    // Bind chapter expand/collapse
    chapterList.querySelectorAll('.ce-chapter-header').forEach(header => {
        header.addEventListener('click', e => {
            if (e.target.classList.contains('ce-chapter-delete')) return;
            const chId = header.dataset.chapterId;
            const pl = chapterList.querySelector(`.ce-puzzle-list[data-chapter-id="${chId}"]`);
            
            // Toggle expansion
            const isExpanding = !header.classList.contains('expanded');
            header.classList.toggle('expanded', isExpanding);
            pl?.classList.toggle('visible', isExpanding);

            // AUTO-SELECT in dropdown when expanded
            if (isExpanding) {
                if (targetChapterSelect) targetChapterSelect.value = chId;
                if (targetChapterSelectSidebar) targetChapterSelectSidebar.innerHTML = targetChapterSelect.innerHTML; // Refresh options just in case
                if (targetChapterSelectSidebar) targetChapterSelectSidebar.value = chId;
            }
        });
    });

    // Delete chapter
    chapterList.querySelectorAll('.ce-chapter-delete').forEach(btn => {
        btn.addEventListener('click', e => {
            e.stopPropagation();
            const chId = btn.dataset.chapterId;
            if (confirm('Delete this chapter and all its puzzles?')) {
                project.removeChapter(chId);
                renderChapterList();
                saveCurrentProject();
            }
        });
    });

    // AUTO-RESTORE ACTIVE HIGHLIGHT after re-render
    if (activePuzzleItemId) {
        const item = chapterList.querySelector(`.ce-puzzle-item[data-puzzle-id="${activePuzzleItemId}"]`);
        if (item) item.classList.add('ce-pi-active');
    }

    // Click puzzle in list → preview it
    chapterList.querySelectorAll('.ce-puzzle-item').forEach(item => {
        item.addEventListener('click', e => {
            if (e.target.classList.contains('ce-pi-remove')) return;
            const puzzleId = item.dataset.puzzleId;
            const puzzle = project.getPuzzle(puzzleId);
            if (puzzle) previewProjectPuzzle(puzzle);
        });
        item.querySelector('.ce-pi-remove')?.addEventListener('click', e => {
            e.stopPropagation();
            const puzzleId = item.dataset.puzzleId;

            // Find the next puzzle to highlight before removing this one
            const allItems = [...chapterList.querySelectorAll('.ce-puzzle-item')];
            const currentIdx = allItems.findIndex(i => i.dataset.puzzleId === puzzleId);
            const nextItem = allItems[currentIdx + 1] || allItems[currentIdx - 1] || null;
            const nextPuzzleId = nextItem ? nextItem.dataset.puzzleId : null;

            project.removePuzzle(puzzleId);
            renderChapterList();
            saveCurrentProject();
            toast('Puzzle removed');

            // After re-render, move active highlight to the adjacent puzzle
            if (nextPuzzleId) {
                const nextEl = chapterList.querySelector(`.ce-puzzle-item[data-puzzle-id="${nextPuzzleId}"]`);
                if (nextEl) setActivePuzzleItem(nextEl);
            } else {
                activePuzzleItemId = null;
            }
        });
    });

    // ── Drag-and-drop reordering ─────────────────────────────────────────────
    let autoScrollInterval = null;
    const SCROLL_THRESHOLD = 60; // px from top/bottom
    const SCROLL_SPEED = 10;     // px per tick

    const stopAutoScroll = () => {
        if (autoScrollInterval) {
            clearInterval(autoScrollInterval);
            autoScrollInterval = null;
        }
    };

    chapterList.querySelectorAll('.ce-puzzle-item').forEach(item => {
        item.addEventListener('dragstart', e => {
            draggedPuzzleId = item.dataset.puzzleId;
            item.classList.add('ce-pi-dragging');
            e.dataTransfer.effectAllowed = 'move';
        });

        item.addEventListener('dragend', () => {
            draggedPuzzleId = null;
            item.classList.remove('ce-pi-dragging');
            stopAutoScroll();
            chapterList.querySelectorAll('.ce-pi-drop-above, .ce-pi-drop-below').forEach(el => {
                el.classList.remove('ce-pi-drop-above', 'ce-pi-drop-below');
            });
        });

        item.addEventListener('dragover', e => {
            if (!draggedPuzzleId || draggedPuzzleId === item.dataset.puzzleId) return;
            e.preventDefault();
            e.dataTransfer.dropEffect = 'move';

            // ── Auto-scroll logic ────────────────────────────────────────────
            const listRect = chapterList.getBoundingClientRect();
            const distFromTop = e.clientY - listRect.top;
            const distFromBottom = listRect.bottom - e.clientY;

            stopAutoScroll();

            if (distFromTop < SCROLL_THRESHOLD) {
                autoScrollInterval = setInterval(() => {
                    chapterList.scrollTop -= SCROLL_SPEED;
                }, 16);
            } else if (distFromBottom < SCROLL_THRESHOLD) {
                autoScrollInterval = setInterval(() => {
                    chapterList.scrollTop += SCROLL_SPEED;
                }, 16);
            }
            // ─────────────────────────────────────────────────────────────────

            // Show indicator above or below based on mouse position
            const rect = item.getBoundingClientRect();
            const isAbove = e.clientY < rect.top + rect.height / 2;
            chapterList.querySelectorAll('.ce-pi-drop-above, .ce-pi-drop-below').forEach(el => {
                el.classList.remove('ce-pi-drop-above', 'ce-pi-drop-below');
            });
            item.classList.add(isAbove ? 'ce-pi-drop-above' : 'ce-pi-drop-below');
        });

        item.addEventListener('dragleave', (e) => {
            // Only remove the indicator if the cursor truly left this item
            // (not just moved to a child element)
            if (!item.contains(e.relatedTarget)) {
                item.classList.remove('ce-pi-drop-above', 'ce-pi-drop-below');
            }
        });

        item.addEventListener('drop', e => {
            e.preventDefault();
            stopAutoScroll();
            if (!draggedPuzzleId || draggedPuzzleId === item.dataset.puzzleId) return;

            const rect = item.getBoundingClientRect();
            const isAbove = e.clientY < rect.top + rect.height / 2;

            // Insert before this item, or after (= before the next sibling)
            const targetId = isAbove ? item.dataset.puzzleId : null;
            let insertBeforeId = targetId;
            if (!isAbove) {
                // Find the next sibling puzzle item
                const all = [...chapterList.querySelectorAll('.ce-puzzle-item')];
                const idx = all.indexOf(item);
                insertBeforeId = all[idx + 1]?.dataset.puzzleId || null;
            }

            project.movePuzzleBefore(draggedPuzzleId, insertBeforeId);
            renderChapterList();
            saveCurrentProject();

            // Restore active highlight
            if (activePuzzleItemId) {
                const el = chapterList.querySelector(`.ce-puzzle-item[data-puzzle-id="${activePuzzleItemId}"]`);
                if (el) { el.classList.add('ce-pi-active'); el.scrollIntoView({ block: 'nearest' }); }
            }
        });
    });
}

function renderPuzzleItem(puzzle, index) {
    return `
        <div class="ce-puzzle-item" data-puzzle-id="${puzzle.id}" data-chapter-id="${puzzle.chapterId}" draggable="true">
            <span class="ce-pi-drag" title="Drag to reorder">
                <svg width="10" height="14" viewBox="0 0 10 14" fill="currentColor">
                    <circle cx="2.5" cy="2.5" r="1.5"/><circle cx="7.5" cy="2.5" r="1.5"/>
                    <circle cx="2.5" cy="7" r="1.5"/><circle cx="7.5" cy="7" r="1.5"/>
                    <circle cx="2.5" cy="11.5" r="1.5"/><circle cx="7.5" cy="11.5" r="1.5"/>
                </svg>
            </span>
            <span class="ce-pi-id">${index}. ${puzzle.id}</span>
            <span class="ce-pi-motif">${LICHESS_THEMES[puzzle.motif]?.label || puzzle.motif}</span>
            <span class="ce-pi-rating">${puzzle.puzzleRating}</span>
            <button class="ce-pi-remove" title="Remove">✕</button>
        </div>`;
}

// ─── Puzzle Fetching ──────────────────────────────────────────────────────────

async function fetchPuzzles() {
    const theme = $('ceThemeSelect').value;
    const count = parseInt($('ceFetchCount').value) || 25;
    const ratingMin = parseInt($('ceRatingMin').value) || 400;
    const ratingMax = parseInt($('ceRatingMax').value) || 9999;
    
    const fetchBtn = $('ceFetchBtn');
    const originalContent = fetchBtn.innerHTML;
    
    // Auto-calculate difficulty based on project rating band, fallback to normal
    const difficulty = RATING_BAND_DIFFICULTY[project.ratingBand]?.difficulty || 'normal';
    // Lowered popularity requirement: 30 is enough to filter out pure low-effort junk 
    // while allowing newer, high-quality tactics to pass through.
    const minPop = 30; 

    const strictMove1 = $('ceStrictMove1')?.checked || false;

    fetchBtn.disabled = true;
    fetchBtn.innerHTML = `<span class="ce-spinner"></span> Searching...`;

    try {
        const stats = await localDb.getStats();
        if (stats.count === 0) {
            toast('Local database is empty. Please import Lichess CSV first.', 'error');
            openDataManager();
            return;
        }

        console.log(`[chess-editor] Searching local DB for theme: ${theme}, rating: ${ratingMin}-${ratingMax}, count: ${count}`);
        const puzzles = await localDb.search({
            theme, 
            minRating: ratingMin, 
            maxRating: ratingMax, 
            minPop, 
            count
        });

        console.log(`[chess-editor] Search returned ${puzzles.length} puzzles. First ID: ${puzzles[0]?.id || 'N/A'}`);
        fetchedPuzzles = puzzles;
        renderResults(fetchedPuzzles, theme);
        toast(`Found ${fetchedPuzzles.length} puzzles locally`, fetchedPuzzles.length ? 'success' : '');
    } catch (err) {
        toast(`Search Error: ${err.message}`, 'error');
        console.error(err);
    } finally {
        fetchBtn.disabled = false;
        fetchBtn.innerHTML = originalContent;
    }
}

async function handleFenIngest() {
    const fen = $('ceFenInput').value.trim();
    if (!fen) return;

    try {
        // Validate with FenParser
        const state = FenParser.parse(fen);
        
        // Create a synthetic puzzle object
        const manualPuzzle = {
            id: `MAN-${Date.now().toString(36).toUpperCase()}`,
            lichessId: 'manual',
            fen: fen,
            uciMoves: [],
            moves: [],
            rating: 0,
            popularity: 100,
            nbPlays: 0,
            themes: ['manual'],
            gameUrl: '',
            motif: $('ceThemeSelect').value || 'tactics',
            side: state.activeColor === 'w' ? 'white' : 'black'
        };

        selectedPuzzle = manualPuzzle;
        boardStates = [state];  // Start state only — no moves yet
        currentMoveIdx = 0;     // Puzzle start

        showBoard();
        renderBoard();
        renderMetaPanel(selectedPuzzle);
        
        toast('FEN Ingested ✓', 'success');
    } catch (err) {
        toast(`Invalid FEN: ${err.message}`, 'error');
        console.error(err);
    }
}

function showBoard() {
    boardEmpty.style.display = 'none';
    if (typeof resultsGridWrap !== 'undefined' && resultsGridWrap) resultsGridWrap.style.display = 'none';
    if (editorLayout) editorLayout.style.display = 'flex';
}

function renderResults(puzzles, theme) {
    if (resultsGridWrap) resultsGridWrap.style.display = 'block';
    if (editorLayout) editorLayout.style.display = 'none';
    boardEmpty.style.display = 'none';

    gridCountEl.textContent = puzzles.length;

    if (puzzles.length === 0) {
        resultsGrid.innerHTML = '<div class="ce-results-empty"><p>No puzzles found matching filters.</p></div>';
        return;
    }

    resultsGrid.innerHTML = '';
    const existingIds = getProjectPuzzleIds();

    puzzles.forEach((puzzle, idx) => {
        const isDuplicate = existingIds.has(puzzle.id);
        const card = document.createElement('div');
        card.className = `ce-puzzle-card ${isDuplicate ? 'duplicate' : ''}`;
        card.style.position = 'relative';

        const thumbCanvas = document.createElement('canvas');
        thumbCanvas.width = 180;
        thumbCanvas.height = 180;
        thumbCanvas.className = 'ce-card-thumb';

        // Detect orientation: Lichess puzzles store which side is to move in puzzle.side,
        // or we can derive it from the post-blunder FEN (the side that got blundered on
        // has just moved, so the active colour in the FEN is the solver's side).
        const flipped = puzzle.side === 'black';
        try {
            renderer.renderFen(thumbCanvas, puzzle.fen, { flipped });
        } catch (e) {}

        const rating = puzzle.rating || puzzle.puzzleRating || '0';
        const themes = (puzzle.themes || []).slice(0, 3).map(t => `<span class="ce-theme-chip">${LICHESS_THEMES[t]?.label || t}</span>`).join('');

        card.innerHTML = `
            <button class="ce-card-discard" title="Discard this puzzle" style="
                position:absolute;top:6px;right:6px;z-index:10;
                background:rgba(30,20,15,0.75);border:none;border-radius:50%;
                width:22px;height:22px;cursor:pointer;color:#ccc;font-size:13px;
                line-height:22px;text-align:center;padding:0;
                transition:background 0.15s,color 0.15s;
            ">✕</button>
            <div class="ce-card-thumb-wrap"></div>
            <div class="ce-card-info">
                <div class="ce-card-rating">? ${rating}</div>
                <div class="ce-card-meta">${puzzle.id}</div>
                <div class="ce-result-themes">${themes}</div>
                ${isDuplicate ? '<div class="ce-duplicate-badge">Already in Project</div>' : ''}
            </div>
        `;

        card.querySelector('.ce-card-thumb-wrap').appendChild(thumbCanvas);

        // Per-card discard: remove just this puzzle from the results
        card.querySelector('.ce-card-discard').addEventListener('click', (e) => {
            e.stopPropagation();
            fetchedPuzzles.splice(idx, 1);
            renderResults(fetchedPuzzles, theme);
        });

        card.addEventListener('click', () => selectFetchedPuzzle(idx));
        resultsGrid.appendChild(card);
    });
}


function selectFetchedPuzzle(idx) {
    const puzzle = fetchedPuzzles[idx];
    if (!puzzle) return;

    currentFetchedIdx = idx;

    // Update active state in grid and sidebar list
    [resultsList, resultsGrid].forEach(list => {
        if (!list) return;
        const cards = list.querySelectorAll('.ce-puzzle-card');
        cards.forEach(c => c.classList.remove('active'));
        if (cards[idx]) cards[idx].classList.add('active');
    });

    // Show the Next button when there's more than one puzzle in the batch
    const nextBtn = $('ceNextFetchedPuzzle');
    if (nextBtn) nextBtn.style.display = fetchedPuzzles.length > 1 ? '' : 'none';

    selectedPuzzle = { ...puzzle, isFromFetch: true };
    previewPuzzle(selectedPuzzle);
}

function previewProjectPuzzle(puzzle) {
    previewPuzzle({ ...puzzle, isFromFetch: false });
}

function previewPuzzle(puzzle) {
    stopPlayback();
    
    // Update global state so renderBoard uses the correct puzzle data
    selectedPuzzle = puzzle;

    // Resolve FEN from puzzle data.
    // For Lichess puzzles, puzzle.fen is the PRE-BLUNDER position (Black/White about to blunder).
    // For manual puzzles, puzzle.fen IS the puzzle start (player to move).
    let startFen = puzzle.fen;
    let initialBlunderUci = puzzle.blunderUci || null;

    // Fallback for older projects without baked-in FEN
    if (!startFen && puzzle.pgn && puzzle.initialPly != null) {
        try {
            const parsed = FenParser.fenFromPgn(puzzle.pgn, puzzle.initialPly);
            startFen = FenParser.stateToFen(parsed.state);
            initialBlunderUci = parsed.lastMoveUci;
        } catch (e) {
            console.warn('[chess-editor] Legacy FEN resolution failed:', e);
            startFen = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
        }
    }

    if (!startFen) {
        startFen = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
    }

    boardEmpty.style.display = 'none';
    if (typeof resultsGridWrap !== 'undefined' && resultsGridWrap) resultsGridWrap.style.display = 'none';
    if (editorLayout) {
        editorLayout.style.display = 'flex';
        if (boardWrap) boardWrap.style.display = 'flex';
    }
    
    // Show Next button if we have more than one puzzle to cycle through
    const hasMultipleResults = fetchedPuzzles && fetchedPuzzles.length > 1;
    const hasMultipleInChapter = chapterList.querySelectorAll('.ce-puzzle-item').length > 1;
    if (hasMultipleResults || hasMultipleInChapter) {
        $('ceNextFetchedPuzzle').style.display = 'flex';
    } else {
        $('ceNextFetchedPuzzle').style.display = 'none';
    }

    const allMoves = puzzle.uciMoves || [];
    const isManual = isManualPuzzle(puzzle);

    // ── Build boardStates array ───────────────────────────────────────────────
    // Lichess: startFen = pre-blunder. Apply [blunder, sol1, sol2...].
    //   boardStates[0] = pre-blunder  (skip — don't show to player)
    //   boardStates[1] = post-blunder (puzzle start, player to move) ← display here
    //   boardStates[2+] = after each solution move
    //
    // Manual/backup with solutionMoves set: startFen = puzzle start.
    //   Apply [sol1, sol2...] from solutionMoves.
    //   boardStates[0] = puzzle start ← display here
    //   boardStates[1+] = after each solution move
    //
    // Manual without solutionMoves: same as above using allMoves directly.

    let movesToApply;
    if (isManual) {
        movesToApply = puzzle.solutionMoves?.length > 0 ? puzzle.solutionMoves : allMoves;
    } else if (puzzle.solutionMoves?.length > 0) {
        // Backup Lichess puzzle where user entered solution moves manually.
        // We need to advance past the blunder first, then apply user's solution.
        // Re-apply blunder [0] + user's solution moves.
        movesToApply = [allMoves[0], ...puzzle.solutionMoves].filter(Boolean);
    } else {
        // Standard Lichess: apply all moves (blunder + solution) from pre-blunder FEN.
        movesToApply = allMoves;
    }

    try {
        boardStates = FenParser.applyMoveSequence(startFen, movesToApply);
    } catch (e) {
        console.warn('[chess-editor] Could not apply moves:', e);
        boardStates = [FenParser.parse(startFen)];
    }

    // Attach blunder highlight to pre-blunder state (index 0 for Lichess)
    if (boardStates.length > 0 && initialBlunderUci) {
        boardStates[0]._blunderUci = initialBlunderUci;
    }

    // Set starting display index:
    // Lichess: index 1 (post-blunder, puzzle start)
    // Manual: index 0 (FEN is already puzzle start)
    currentMoveIdx = isManual ? 0 : 1;
    if (currentMoveIdx >= boardStates.length) {
        currentMoveIdx = boardStates.length - 1;
    }
    if (currentMoveIdx < 0) currentMoveIdx = 0;

    renderBoard();

    // For the move list, show only the player's solution moves (not the blunder).
    // Priority: puzzle.solutionMoves (user-set) → uciMoves.slice(1) for Lichess → uciMoves for manual.
    let movesForList;
    if (puzzle.solutionMoves && puzzle.solutionMoves.length > 0) {
        movesForList = puzzle.solutionMoves;
    } else if (isManual) {
        movesForList = allMoves;
    } else {
        movesForList = allMoves.slice(1);
    }
    renderMoveList(puzzle, movesForList);
    renderMetaPanel(puzzle);
    saveCurrentProject();
}

function renderBoard() {
    if (!boardStates[currentMoveIdx]) {
        console.warn('[renderBoard] No state at idx', currentMoveIdx, 'length=', boardStates.length);
        return;
    }
    const state = boardStates[currentMoveIdx];

    // 1. Turn indicator reflects the actual board state being shown
    const sideToMove = (state.activeColor === 'w') ? 'WHITE' : 'BLACK';
    const indicator = $('ceSideIndicator');
    if (indicator) indicator.textContent = `${sideToMove} TO MOVE`;

    // 2. Last-move highlight squares (the move that arrived at this state)
    let fromSq = null, toSq = null;
    if (currentMoveIdx > 0 && selectedPuzzle) {
        // Try solutionMoves first (for manual puzzles), then uciMoves (for Lichess)
        const solMoves = selectedPuzzle.solutionMoves || [];
        const rawMoves = selectedPuzzle.uciMoves || [];
        // For Lichess at idx 1: raw move is uciMoves[0] (blunder), which we DON'T highlight.
        //   Player moves start at idx 2 (uciMoves[1]), or use solutionMoves[0] at idx 1 if set.
        const isManualPuzzle2 = isManualPuzzle(selectedPuzzle);
        let uci;
        if (isManualPuzzle2) {
            // Manual: boardStates[1] = after solutionMoves[0]
            uci = solMoves[currentMoveIdx - 1] || rawMoves[currentMoveIdx - 1];
        } else if (solMoves.length > 0) {
            // Lichess + user solutionMoves: boardStates[1] = puzzle start, boardStates[2] = after solMoves[0]
            uci = currentMoveIdx >= 2 ? solMoves[currentMoveIdx - 2] : null;
        } else {
            // Standard Lichess: boardStates[2] = after uciMoves[1] (player's first move)
            uci = currentMoveIdx >= 2 ? rawMoves[currentMoveIdx - 1] : null;
        }
        if (uci) { fromSq = uci.slice(0, 2); toSq = uci.slice(2, 4); }
    } else if (currentMoveIdx === 0 && state._blunderUci) {
        fromSq = state._blunderUci.slice(0, 2);
        toSq   = state._blunderUci.slice(2, 4);
    }

    // 3. Board orientation (player's perspective)
    let flipped = false;
    if (selectedPuzzle) {
        const side = (selectedPuzzle.side || '').toLowerCase();
        flipped = (side === 'black');
        if (!side && boardStates[0]) {
            // Fallback: if white blundered, player is black (and vice versa)
            flipped = (boardStates[0].activeColor === 'w');
        }
    }

    // 4. First-move solution arrow — shown only at puzzle start position.
    //    Lichess: puzzle starts at boardStates[1], solution move = uciMoves[1].
    //    Manual:  puzzle starts at boardStates[0], solution move = uciMoves[0].
    //    If solutionMoves is set (user override), use solutionMoves[0] always.
    let arrows = [];
    if (selectedPuzzle) {
        const _isManual = isManualPuzzle(selectedPuzzle);
        const puzzleStartIdx = _isManual ? 0 : 1;

        if (currentMoveIdx === puzzleStartIdx) {
            let firstMove = null;
            if (selectedPuzzle.solutionMoves?.length > 0) {
                firstMove = selectedPuzzle.solutionMoves[0];
            } else if (_isManual) {
                firstMove = selectedPuzzle.uciMoves?.[0];
            } else {
                firstMove = selectedPuzzle.uciMoves?.[1];
            }
            if (firstMove && firstMove.length >= 4) arrows.push(firstMove);
        }
    }

    renderer.render(canvas, state, {
        showCoords: true,
        fromSquare: fromSq,
        toSquare:   toSq,
        flipped:    flipped,
        arrows:     arrows,
    });
}

function renderMoveList(puzzle, solutionMovesOnly) {
    // solutionMovesOnly = the player's moves only (no blunder at index 0).
    if (!solutionMovesOnly || solutionMovesOnly.length === 0) {
        moveList.innerHTML = '<div class="ce-movelist-empty">No moves available</div>';
        return;
    }

    const playerIsWhite = (puzzle.side || '').toLowerCase() !== 'black';
    let html = '';
    let moveNum = 1;

    // boardStates[0] = puzzle start, boardStates[1] = after player move 1, etc.
    // For Lichess puzzles, boardStates[1] is the actual puzzle start (after blunder),
    // so the display indices align: move i in solutionMovesOnly corresponds to boardStates[i+1].
    const displayMoves = playerIsWhite ? [...solutionMovesOnly] : [null, ...solutionMovesOnly];
    // For Lichess puzzles, the offset into boardStates shifts by 1 (blunder at [0])
    const _isManualPuzzle = isManualPuzzle(puzzle);
    const boardStateOffset = _isManualPuzzle ? 1 : 2; // idx in boardStates for move i=0

    for (let i = 0; i < displayMoves.length; i += 2) {
        const white = displayMoves[i];
        const black = displayMoves[i+1];
        
        let wSAN = '', bSAN = '';
        let wIdx = -1, bIdx = -1;

        if (white) {
            const sIdx = boardStateOffset + (playerIsWhite ? i : i - 1);
            wSAN = FenParser.uciToSAN(white, boardStates[sIdx - 1], true);
            wIdx = sIdx;
        } else if (i === 0 && !playerIsWhite) {
            wSAN = '—';
        }

        if (black) {
            const sIdx = boardStateOffset + (playerIsWhite ? i + 1 : i);
            bSAN = FenParser.uciToSAN(black, boardStates[sIdx - 1], true);
            bIdx = sIdx;
        }

        html += `
            <div class="ce-movelist-row">
                <span class="ce-move-num">${moveNum}.</span>
                <span class="ce-move ${wIdx === currentMoveIdx ? 'active' : ''}" data-idx="${wIdx}">${wSAN}</span>
                <span class="ce-move ${bIdx === currentMoveIdx ? 'active' : ''}" data-idx="${bIdx}">${bSAN}</span>
            </div>
        `;
        moveNum++;
    }

    moveList.innerHTML = html;
    moveList.querySelectorAll('.ce-move').forEach(el => {
        el.addEventListener('click', () => {
            const idx = parseInt(el.dataset.idx);
            if (idx === -1 || isNaN(idx)) return;
            currentMoveIdx = idx;
            renderBoard();
            updateMoveListHighlight();
        });
    });
}

function updateMoveListHighlight() {
    moveList.querySelectorAll('.ce-move').forEach(el => {
        const idx = parseInt(el.dataset.idx);
        el.classList.toggle('active', idx === currentMoveIdx);
    });
}

function renderMetaPanel(puzzle) {
    metaPanel.style.display = 'flex';
    
    // Header info (ID + Status badge)
    const nextId = `B${project.bookNumber}-${String(project.puzzles.length + 1).padStart(3, '0')}`;
    $('cePuzzleId').textContent = puzzle.id || nextId;

    // Status Tags
    const tags = (puzzle.themes || []).slice(0, 5).map(t =>
        `<span class="ce-theme-chip">${LICHESS_THEMES[t]?.label || t}</span>`
    ).join('');
    $('ceMetaTags').innerHTML = tags;

    // UI Configuration based on Source
    const themeSelect = $('ceThemeSelect');
    const metaMotif = $('ceMetaMotif');
    const saveBtn = $('ceSaveMeta');
    const addBtn = $('ceAddToChapter');

    if (puzzle.isFromFetch) {
        // Mode: NEW PUZZLE (Fetch / Ingest)
        saveBtn.classList.add('hidden');
        addBtn.textContent = 'Add to Chapter';
        
        // Auto-fill theme from search sidebar
        if (themeSelect && metaMotif) {
            const selectedTheme = themeSelect.options[themeSelect.selectedIndex]?.text || '';
            metaMotif.value = selectedTheme.replace(/^[^\s]+\s+/, '').trim();
        }
    } else {
        // Mode: EXISTING PUZZLE (already in book)
        saveBtn.classList.remove('hidden');
        addBtn.textContent = 'Add to Chapter'; // Can be used to copy to another chapter
        metaMotif.value = puzzle.motif || '';
    }

    // Pre-fill fields
    $('ceMetaHint').value = puzzle.hint || '';
    $('ceMetaExplanation').value = puzzle.explanation || '';

    // The Solution Moves field shows the player's solution only (no blunder).
    // If the user has already set solutionMoves explicitly, show those.
    // Otherwise derive from uciMoves: for Lichess puzzles skip [0] (the blunder).
    const isManualForDisplay = isManualPuzzle(puzzle);
    if (puzzle.solutionMoves && puzzle.solutionMoves.length > 0) {
        $('ceMetaMoves').value = puzzle.solutionMoves.join(' ');
    } else if (puzzle.uciMoves && puzzle.uciMoves.length > 0) {
        const displayMoves = isManualForDisplay ? puzzle.uciMoves : puzzle.uciMoves.slice(1);
        $('ceMetaMoves').value = displayMoves.join(' ');
    } else {
        $('ceMetaMoves').value = '';
    }
}

// ─── Add puzzle to book ───────────────────────────────────────────────────────

function addFetchedPuzzle(idx, btn) {
    const puzzle = fetchedPuzzles[idx];
    if (!puzzle) return;

    const chapterId = targetChapterSelect.value || targetChapterSelectSidebar.value;
    if (!chapterId) {
        toast('Select a chapter first', 'error');
        return;
    }

    const role = document.querySelector('#ceRoleGroup .ce-seg-btn.active')?.dataset.value || 'drill';
    project.addPuzzle(chapterId, puzzle, role);
    renderChapterList();
    updateStats();

    btn.textContent = '✓';
    btn.classList.add('added');
    btn.disabled = true;

    toast(`Added to chapter ✓`, 'success');
}

function saveSelectedPuzzleMetadata() {
    if (!selectedPuzzle || selectedPuzzle.isFromFetch) return;

    // Update local object
    selectedPuzzle.hint = $('ceMetaHint').value.trim();
    selectedPuzzle.explanation = $('ceMetaExplanation').value.trim();
    selectedPuzzle.motif = $('ceMetaMotif').value.trim();
    
    // Parse and convert Solution Moves to UCI format.
    // Accepts both SAN (e.g. "Qxe5", "Nf3") and UCI (e.g. "d1e5", "g1f3").
    // A valid UCI move is 4-5 chars: [a-h][1-8][a-h][1-8][qrbn]?
    const movesStr = $('ceMetaMoves').value.trim();
    const rawMoves = movesStr ? movesStr.split(/\s+/) : [];
    const uciPattern = /^[a-h][1-8][a-h][1-8][qrbnQRBN]?$/;

    const solutionMoves = [];
    if (rawMoves.length > 0) {
        const puzzleFen = selectedPuzzle.fen || 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
        try {
            const chess = new Chess(puzzleFen);
            
            // For Lichess puzzles, the FEN is pre-blunder. 
            // We need to apply the blunder move first so user's solution moves (which start after) are legal.
            if (!isManualPuzzle(selectedPuzzle) && selectedPuzzle.uciMoves?.length > 0) {
                chess.move(selectedPuzzle.uciMoves[0]);
            }

            for (let mv of rawMoves) {
                if (!mv) continue;
                let result;
                if (uciPattern.test(mv)) {
                    // Already UCI — apply as object so chess.js validates it. 
                    const fromSq = mv.slice(0,2);
                    const toSq = mv.slice(2,4);
                    const piece = chess.get(fromSq);
                    const isPromotion = piece && piece.type === 'p' && (toSq[1] === '8' || toSq[1] === '1');
                    
                    const promo = mv[4] ? mv[4].toLowerCase() : (isPromotion ? 'q' : undefined);
                    result = chess.move({ from: fromSq, to: toSq, promotion: promo });
                } else {
                    // Try as SAN — chess.js accepts "Qxe5", "Nf3", "O-O", etc.
                    // For promotions, users might enter "a8=b" instead of "a8=B". 
                    // Let's try raw first, then uppercase the promotion piece if it looks like one.
                    result = chess.move(mv);
                    if (!result && /=([qrbn])$/i.test(mv)) {
                        const fixed = mv.replace(/=([qrbn])$/i, (m, p) => `=${p.toUpperCase()}`);
                        result = chess.move(fixed);
                    }
                }
                if (result) {
                    solutionMoves.push(result.from + result.to + (result.promotion || ''));
                } else {
                    console.warn('[saveMetadata] Could not parse move:', mv);
                }
            }
        } catch (e) {
            console.warn('[saveMetadata] Move parsing error:', e.message);
            // Fall back: store only moves that match UCI pattern
            rawMoves.filter(m => uciPattern.test(m)).forEach(m => solutionMoves.push(m));
        }
    }

    selectedPuzzle.solutionMoves = solutionMoves;

    // Update the field to show canonical UCI so the user can confirm
    $('ceMetaMoves').value = solutionMoves.join(' ');

    // Persist to project
    project.updatePuzzle(selectedPuzzle.id, {
        hint: selectedPuzzle.hint,
        explanation: selectedPuzzle.explanation,
        motif: selectedPuzzle.motif,
        solutionMoves: selectedPuzzle.solutionMoves
    });

    renderChapterList();
    saveCurrentProject();
    
    // Recalculate boardStates and redraw everything now that solutionMoves changed!
    previewPuzzle(selectedPuzzle);
    
    toast('Changes saved ✓', 'success');
}

function addSelectedToChapter() {
    if (!selectedPuzzle) { toast('No puzzle selected', 'error'); return; }

    const chapterId = targetChapterSelect.value || targetChapterSelectSidebar.value;
    if (!chapterId) { toast('Select a chapter first', 'error'); return; }

    // Prepare metadata from UI
    const hint = $('ceMetaHint').value.trim();
    const explanation = $('ceMetaExplanation').value.trim();
    const motif = $('ceMetaMotif').value.trim();

    // Parse solution moves directly from the UI field so they persist even if
    // the user hasn't clicked "Save Changes" yet (this is the common path for
    // manual FEN puzzles, where isFromFetch=true blocks saveSelectedPuzzleMetadata).
    const movesStr = $('ceMetaMoves').value.trim();
    const rawMoves = movesStr ? movesStr.split(/\s+/) : [];
    const uciPattern = /^[a-h][1-8][a-h][1-8][qrbnQRBN]?$/;
    const solutionMoves = [];
    if (rawMoves.length > 0) {
        const puzzleFen = selectedPuzzle.fen || 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
        try {
            const chess = new Chess(puzzleFen);
            for (const mv of rawMoves) {
                if (!mv) continue;
                let result;
                if (uciPattern.test(mv)) {
                    result = chess.move({ from: mv.slice(0, 2), to: mv.slice(2, 4), promotion: mv[4] || undefined });
                } else {
                    result = chess.move(mv);
                }
                if (result) {
                    solutionMoves.push(result.from + result.to + (result.promotion || ''));
                }
            }
        } catch (e) {
            // Fall back to any valid-looking UCI strings
            rawMoves.filter(m => uciPattern.test(m)).forEach(m => solutionMoves.push(m));
        }
    }

    // If solutionMoves were parsed successfully, also update the live selectedPuzzle
    // so the arrow stays drawn in the preview after adding.
    if (solutionMoves.length > 0) {
        selectedPuzzle.solutionMoves = solutionMoves;
    }

    // Clone the puzzle with all current UI state merged in
    const puzzleToAdd = {
        ...selectedPuzzle,
        hint,
        explanation,
        motif,
        solutionMoves,
        isFromFetch: true // Mark as 'new' for the target chapter's perspective
    };

    if (selectedPuzzle.lichessId === 'manual') {
        puzzleToAdd.rating = 0;
        puzzleToAdd.popularity = 100;
    }

    project.addPuzzle(chapterId, puzzleToAdd, 'drill');
    renderChapterList();
    updateStats();
    saveCurrentProject();
    toast('Added to chapter ✓', 'success');
}

// ─── Playback ─────────────────────────────────────────────────────────────────

function stepForward() {
    if (currentMoveIdx < boardStates.length - 1) {
        currentMoveIdx++;
        renderBoard();
        updateMoveListHighlight();
    } else {
        stopPlayback();
    }
}

function stepBack() {
    // Don't go before the puzzle start position.
    // Lichess: boardStates[0] = pre-blunder (never show), floor = 1.
    // Manual:  boardStates[0] = puzzle start, floor = 0.
    const isManual = selectedPuzzle && (isManualPuzzle(selectedPuzzle));
    const floor = isManual ? 0 : 1;
    if (currentMoveIdx > floor) {
        currentMoveIdx--;
        renderBoard();
        updateMoveListHighlight();
    }
}

function startPlayback() {
    if (playInterval) return;
    playInterval = setInterval(() => {
        if (currentMoveIdx >= boardStates.length - 1) {
            stopPlayback();
        } else {
            stepForward();
        }
    }, 900);
    $('cePlayPause').textContent = '⏸';
}

function stopPlayback() {
    if (playInterval) { clearInterval(playInterval); playInterval = null; }
    $('cePlayPause').textContent = '▶';
}

// ─── Chapter modal ────────────────────────────────────────────────────────────

function openChapterModal() { 
    $('ceChapterModal').classList.remove('hidden'); 
    $('ceChapterTitle').focus(); 
    
    // Default chapter motif to current search filter
    if ($('ceChapterMotif') && $('ceThemeSelect')) {
        $('ceChapterMotif').value = $('ceThemeSelect').value;
    }
}
function closeChapterModal() { $('ceChapterModal').classList.add('hidden'); }

function confirmAddChapter() {
    const title = $('ceChapterTitle').value.trim();
    const motif = $('ceChapterMotif').value;
    if (!title) { $('ceChapterTitle').focus(); return; }

    project.addChapter({ title, motif });
    renderChapterList();
    updateStats();
    saveCurrentProject();
    closeChapterModal();
    $('ceChapterTitle').value = '';
    toast('Chapter added ✓', 'success');
}

// ─── Settings modal ───────────────────────────────────────────────────────────

function openSettingsModal() {
    $('ceBookNum').value = project.bookNumber;
    $('ceRatingBand').value = project.ratingBand;
    $('ceBookSize').value = project.bookSize;
    $('ceCompanionUrl').value = project.companionBaseUrl;
    $('ceLichessToken').value = project.lichessToken || '';
    $('ceSettingsModal').classList.remove('hidden');
}
function closeSettingsModal() { $('ceSettingsModal').classList.add('hidden'); }

function saveSettings() {
    project.bookNumber = parseInt($('ceBookNum').value) || 1;
    project.ratingBand = $('ceRatingBand').value;
    project.bookSize = $('ceBookSize').value;
    project.companionBaseUrl = $('ceCompanionUrl').value.trim();
    project.lichessToken = $('ceLichessToken').value.trim();
    
    updateTokenStatus();
    syncRatingFiltersFromProject(); // Sync sidebar filters to new band
    renderBookMeta();
    closeSettingsModal();
    saveProject(); 
    toast('Settings saved ✓', 'success');
}

function updateTokenStatus() {
    const badge = $('ceTokenBadge');
    if (!badge) return; // Safety if element is missing

    if (project.lichessToken) {
        badge.textContent = 'Token Active';
        badge.classList.add('active');
        api.setToken(project.lichessToken);
    } else {
        badge.textContent = 'Guest';
        badge.classList.remove('active');
        api.setToken(null);
    }
}

// ─── Export Modal Logic ───────────────────────────────────────────────────────

let pendingExportType = null; // 'book' or 'special_chapter'

function openExportModal(type) {
    if (project.puzzles.length === 0) {
        toast('No puzzles to export. Add puzzles to chapters first.', 'error');
        return;
    }
    
    if (type === 'special_chapter') {
        const chapterId = targetChapterSelect.value || targetChapterSelectSidebar.value || (project.chapters.length > 0 ? project.chapters[0].id : null);
        if (!chapterId) {
            toast('Select a chapter to export first.', 'error');
            return;
        }
    }

    pendingExportType = type;
    
    // Reset modal state
    const modal = $('ceExportModal');
    const header = modal.querySelector('.ce-modal-header h3');
    const radioLabel = modal.querySelector('input[value="all"]').parentElement;

    if (type === 'book') {
        header.textContent = 'Export Full Book PDF';
        radioLabel.innerHTML = '<input type="radio" name="ceExportPages" value="all" checked> All Chapters & Puzzles';
    } else {
        header.textContent = 'Export Chapter (Special Layout)';
        radioLabel.innerHTML = '<input type="radio" name="ceExportPages" value="all" checked> All Puzzles in Current Chapter';
    }

    $('ceExportIncludePuzzles').checked = true;
    $('ceExportIncludeSolutions').checked = true;
    document.querySelector('input[name="ceExportPages"][value="all"]').checked = true;
    $('ceExportPageRange').value = '';
    $('ceExportPageRange').disabled = true;

    modal.classList.remove('hidden');
}

function closeExportModal() {
    $('ceExportModal').classList.add('hidden');
    pendingExportType = null;
}

function handleExportRadioChange(e) {
    if (e.target.name === 'ceExportPages') {
        $('ceExportPageRange').disabled = (e.target.value === 'all');
    }
}

async function executeExport() {
    const includePuzzles = $('ceExportIncludePuzzles').checked;
    const includeSolutions = $('ceExportIncludeSolutions').checked;
    const isCustomRange = document.querySelector('input[name="ceExportPages"]:checked').value === 'custom';
    const puzzleFilter = isCustomRange ? $('ceExportPageRange').value.trim() : null;

    if (!includePuzzles && !includeSolutions) {
        toast('You must select at least Puzzles or Solutions to export.', 'error');
        return;
    }

    const options = { includePuzzles, includeSolutions, puzzleFilter };
    const type = pendingExportType;
    closeExportModal();

    const exporter = new ChessExporter(project);

    if (type === 'book') {
        const btn = $('ceExportBtn');
        btn.disabled = true;
        btn.textContent = 'Building PDF…';
        try {
            await exporter.exportBook(options, (label, pct) => {
                btn.textContent = `${pct}% — ${label}`;
            });
            toast('PDF downloaded ✓', 'success');
        } catch (err) {
            console.error('[chess-editor] PDF export failed:', err);
            toast(`Export failed: ${err.message}`, 'error');
        } finally {
            btn.disabled = false;
            btn.innerHTML = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg> Export PDF`;
        }
    } else if (type === 'special_chapter') {
        const chapterId = targetChapterSelect.value || targetChapterSelectSidebar.value;
        
        if (!chapterId) {
            toast('Please select a chapter in the dropdown first.', 'error');
            return;
        }

        // Calculate starting puzzle number for this chapter in the context of the whole book
        let startNum = 1;
        for (const ch of project.chapters) {
            if (ch.id === chapterId) break;
            const puzzles = project.getPuzzlesForChapter(ch.id);
            startNum += puzzles.length;
        }

        const btn = $('ceExportSpecialBtn');
        btn.disabled = true;
        btn.textContent = 'Building Special PDF…';
        try {
            await exporter.exportSpecialChapter(chapterId, { ...options, startNum }, (label, pct) => {
                btn.textContent = `${pct}% — ${label}`;
            });
            toast('Special PDF downloaded ✓', 'success');
        } catch (err) {
            console.error('[chess-editor] Special PDF export failed:', err);
            toast(`Export failed: ${err.message}`, 'error');
        } finally {
            btn.disabled = false;
            btn.innerHTML = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg> Export Chapter PDF`;
        }
    }
}

// ─── Companion JSON export ────────────────────────────────────────────────────

function exportCompanionData() {
    const data = project.toCompanionData();
    const json = JSON.stringify(data, null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `book-${project.bookNumber}-companion-data.json`;
    a.click();
    URL.revokeObjectURL(url);
    toast('companion-data.json downloaded ✓', 'success');
}

// ─── UI helpers ───────────────────────────────────────────────────────────────

function showEmpty() {
    boardEmpty.style.display = 'flex';
    if (editorLayout) editorLayout.style.display = 'none';
}

function toast(msg, type = '') {
    const el = $('ceToast');
    el.textContent = msg;
    el.className = `ce-toast ${type}`;
    clearTimeout(el._timeout);
    el._timeout = setTimeout(() => el.classList.add('hidden'), 2800);
}

// ─── PDF Export ───────────────────────────────────────────────────────────────


async function exportSinglePuzzlePDF() {
    if (!selectedPuzzle) {
        toast('Select a puzzle to export first.', 'error');
        return;
    }

    const btn = $('ceExportSinglePdf');
    const originalText = btn.textContent;
    btn.disabled = true;
    btn.textContent = 'Exporting...';

    // Build a mock chapter to provide context (title and motif) for the exporter
    let chapter = { title: 'Single Puzzle Export', motif: selectedPuzzle.motif || '' };
    if (selectedPuzzle.chapterId) {
        chapter = project.getChapter(selectedPuzzle.chapterId) || chapter;
    } else if (targetChapterSelect && targetChapterSelect.value) {
        chapter = project.getChapter(targetChapterSelect.value) || chapter;
    }

    try {
        const exporter = new ChessExporter(project);
        await exporter.exportSinglePuzzle(selectedPuzzle, chapter, (label, pct) => {
            btn.textContent = `${pct}%`;
        });
        toast('Single puzzle PDF downloaded ✓', 'success');
    } catch (err) {
        console.error('[chess-editor] Single puzzle export failed:', err);
        toast(`Export failed: ${err.message}`, 'error');
    } finally {
        btn.disabled = false;
        btn.textContent = originalText;
    }
}


function bindEvents() {
    // Top bar
    if (backToLibraryBtn) backToLibraryBtn.addEventListener('click', () => {
        currentFetchedIdx = -1;
        const nextBtn = $('ceNextFetchedPuzzle');
        if (nextBtn) nextBtn.style.display = 'none';
        resultsGridWrap.style.display = 'block';
        if (editorLayout) editorLayout.style.display = 'none';
    });

    // Next Puzzle — steps through fetched batch or chapter
    $('ceNextFetchedPuzzle').addEventListener('click', () => {
        // 1. Try results list first
        if (fetchedPuzzles && fetchedPuzzles.length > 0) {
            let idx = currentFetchedIdx;
            // Robust check: if currentFetchedIdx doesn't match selectedPuzzle, try to find it
            if (idx === -1 || !selectedPuzzle || (fetchedPuzzles[idx]?.id !== selectedPuzzle.id)) {
                idx = fetchedPuzzles.findIndex(p => p.id === selectedPuzzle?.id || p.lichessId === selectedPuzzle?.lichessId);
            }
            
            if (idx !== -1) {
                const nextIdx = (idx + 1) % fetchedPuzzles.length;
                selectFetchedPuzzle(nextIdx);
                return;
            }
        }

        // 2. Fallback: navigate chapter list if editing a project puzzle
        const items = [...chapterList.querySelectorAll('.ce-puzzle-item')];
        if (items.length > 0) {
            const currentEl = activePuzzleItemId
                ? chapterList.querySelector(`.ce-puzzle-item[data-puzzle-id="${activePuzzleItemId}"]`)
                : null;
            const idx = currentEl ? items.indexOf(currentEl) : -1;
            const nextIdx = (idx + 1) % items.length;
            setActivePuzzleItem(items[nextIdx]);
        }
    });

    $('ceBackBtn').addEventListener('click', () => { window.location.href = 'index.html'; });
    $('ceBookTitle').addEventListener('blur', () => { project.name = $('ceBookTitle').textContent.trim(); });
    $('ceSettingsBtn').addEventListener('click', openSettingsModal);
    $('ceExportBtn').addEventListener('click', () => openExportModal('book'));

    // Save project
    $('ceSaveBtn')?.addEventListener('click', () => {
        saveCurrentProject();
        toast('Project saved to local storage ✓', 'success');
    });

    // Backup / Restore
    $('ceBackupBtn')?.addEventListener('click', handleExportProject);
    $('ceRestoreBtn')?.addEventListener('click', handleImportProject);

    // Left panel
    $('ceFetchBtn').addEventListener('click', fetchPuzzles);
    $('ceIngestBtn').addEventListener('click', handleFenIngest);
    $('ceFenInput').addEventListener('keydown', e => { if (e.key === 'Enter') handleFenIngest(); });
    $('ceDataManagerBtn').addEventListener('click', openDataManager);
    if (gridAddAllBtn) gridAddAllBtn.addEventListener('click', () => $('ceAddAllBtn').click());
    $('ceAddAllBtn').addEventListener('click', () => {
        const chapterId = targetChapterSelect.value;
        if (!chapterId) { toast('Select a chapter first', 'error'); return; }
        fetchedPuzzles.forEach((p, i) => {
            try { project.addPuzzle(chapterId, p, 'drill'); } catch (e) {}
        });
        renderChapterList();
        updateStats();
        toast(`Added ${fetchedPuzzles.length} puzzles ✓`, 'success');
    });

    // Sync chapter dropdowns
    if (targetChapterSelect && targetChapterSelectSidebar) {
        targetChapterSelect.addEventListener('change', () => {
            targetChapterSelectSidebar.value = targetChapterSelect.value;
        });
        targetChapterSelectSidebar.addEventListener('change', () => {
            targetChapterSelect.value = targetChapterSelectSidebar.value;
        });
    }

    // Segmented buttons
    document.querySelectorAll('.ce-segmented').forEach(group => {
        group.querySelectorAll('.ce-seg-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                group.querySelectorAll('.ce-seg-btn').forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
            });
        });
    });

    // Center panel playback
    $('ceGoStart').addEventListener('click', () => { currentMoveIdx = 1; renderBoard(); updateMoveListHighlight(); });
    $('ceStepBack').addEventListener('click', stepBack);
    $('cePlayPause').addEventListener('click', () => playInterval ? stopPlayback() : startPlayback());
    $('ceStepFwd').addEventListener('click', stepForward);
    $('ceGoEnd').addEventListener('click', () => { currentMoveIdx = boardStates.length - 1; renderBoard(); updateMoveListHighlight(); });

    $('ceAddToChapter').addEventListener('click', addSelectedToChapter);
    $('ceSaveMeta').addEventListener('click', saveSelectedPuzzleMetadata);
    $('ceExportSinglePdf').addEventListener('click', exportSinglePuzzlePDF);
    $('ceDiscardPuzzle').addEventListener('click', () => {
        // Remove only the currently-viewed puzzle from the fetched results,
        // then return to the grid. If it was the last one, show empty state.
        if (selectedPuzzle && selectedPuzzle.isFromFetch) {
            const idx = fetchedPuzzles.findIndex(
                p => p.lichessId === selectedPuzzle.lichessId || p.id === selectedPuzzle.id
            );
            if (idx !== -1) fetchedPuzzles.splice(idx, 1);
        }
        selectedPuzzle = null;
        if (fetchedPuzzles.length > 0) {
            renderResults(fetchedPuzzles, '');
        } else {
            showEmpty();
        }
    });

    // Right panel
    $('ceAddChapterBtn').addEventListener('click', openChapterModal);
    $('ceExportJsonBtn').addEventListener('click', exportCompanionData);
    $('ceExportSpecialBtn').addEventListener('click', () => openExportModal('special_chapter'));

    // ── Chapter list: arrow key navigation + active highlight ────────────────
    // setActivePuzzleItem is defined at module scope so the remove handler can
    // call it after a re-render. We just wire up the keyboard and click events here.

    chapterList.setAttribute('tabindex', '0');

    chapterList.addEventListener('click', (e) => {
        const item = e.target.closest('.ce-puzzle-item');
        if (item && !e.target.classList.contains('ce-pi-remove')) {
            setActivePuzzleItem(item);
        }
    });

    // Export Modal
    $('ceCloseExportModal').addEventListener('click', closeExportModal);
    $('ceCancelExport').addEventListener('click', closeExportModal);
    $('ceConfirmExport').addEventListener('click', executeExport);
    document.querySelectorAll('input[name="ceExportPages"]').forEach(el => el.addEventListener('change', handleExportRadioChange));

    // Chapter modal
    $('ceCloseChapterModal').addEventListener('click', closeChapterModal);
    $('ceCancelChapter').addEventListener('click', closeChapterModal);
    $('ceConfirmChapter').addEventListener('click', confirmAddChapter);
    $('ceChapterTitle').addEventListener('keydown', e => { if (e.key === 'Enter') confirmAddChapter(); });

    // Settings modal
    const settingsCancel = () => $('ceSettingsModal').classList.add('hidden');
    if ($('ceCloseSettingsModal')) $('ceCloseSettingsModal').addEventListener('click', settingsCancel);
    if ($('ceCancelSettings')) $('ceCancelSettings').addEventListener('click', settingsCancel);
    if ($('ceSaveSettingsBtn')) $('ceSaveSettingsBtn').addEventListener('click', saveSettings);

    // Keyboard shortcuts
    document.addEventListener('keydown', e => {
        if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.isContentEditable) return;
        
        // Puzzle Playback
        if (e.key === 'ArrowRight') stepForward();
        if (e.key === 'ArrowLeft') stepBack();
        if (e.key === ' ') { e.preventDefault(); playInterval ? stopPlayback() : startPlayback(); }

        // Sidebar Navigation
        if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
            const items = [...chapterList.querySelectorAll('.ce-puzzle-item')];
            if (items.length === 0) return;
            e.preventDefault();

            const currentEl = activePuzzleItemId
                ? chapterList.querySelector(`.ce-puzzle-item[data-puzzle-id="${activePuzzleItemId}"]`)
                : null;
            const idx = currentEl ? items.indexOf(currentEl) : -1;
            
            let nextIdx;
            if (e.key === 'ArrowDown') {
                nextIdx = (idx === -1 || idx >= items.length - 1) ? 0 : idx + 1;
            } else {
                nextIdx = (idx <= 0) ? items.length - 1 : idx - 1;
            }
            
            setActivePuzzleItem(items[nextIdx]);
        }
    });

    // Data Manager modal
    if ($('ceCloseDataModal')) $('ceCloseDataModal').addEventListener('click', closeDataManager);
    if ($('ceCloseDataBtn')) $('ceCloseDataBtn').addEventListener('click', closeDataManager);
    
    const dropZone = $('ceImportDropZone');
    const fileInput = $('ceFileInput');
    
    dropZone.addEventListener('click', () => fileInput.click());
    fileInput.addEventListener('change', e => {
        if (e.target.files.length > 0) handleCSVImport(e.target.files[0]);
    });

    dropZone.addEventListener('dragover', e => {
        e.preventDefault();
        dropZone.style.borderColor = '#b58863';
        dropZone.style.background = 'rgba(181,136,99,0.06)';
    });
    dropZone.addEventListener('dragleave', () => {
        dropZone.style.borderColor = '';
        dropZone.style.background = '';
    });
    dropZone.addEventListener('drop', e => {
        e.preventDefault();
        dropZone.style.borderColor = '';
        dropZone.style.background = '';
        if (e.dataTransfer.files.length > 0) handleCSVImport(e.dataTransfer.files[0]);
    });

    $('ceClearDataBtn').addEventListener('click', async () => {
        if (confirm('Are you sure you want to clear the entire local database? You will need to re-import the CSV.')) {
            await localDb.clear();
            syncDataStats();
            toast('Database cleared');
        }
    });

    // Close modals on backdrop click
    document.querySelectorAll('.ce-modal').forEach(modal => {
        modal.addEventListener('click', e => { if (e.target === modal) modal.classList.add('hidden'); });
    });
}

function openDataManager() {
    $('ceDataManagerModal').classList.remove('hidden');
    syncDataStats();
}

function closeDataManager() {
    $('ceDataManagerModal').classList.add('hidden');
}

async function handleCSVImport(file) {
    if (!file.name.toLowerCase().endsWith('.csv')) {
        toast('Please select a .csv file', 'error');
        return;
    }

    // Read selective indexing filters
    const minRating = parseInt($('ceImportMinRating')?.value) || 0;
    const maxRating = parseInt($('ceImportMaxRating')?.value) || 4000;

    const progressWrap = $('ceImportProgressWrap');
    const progressBar = $('ceImportProgressBar');
    const progressLabel = $('ceImportProgressLabel');
    const dropZone = $('ceImportDropZone');

    progressWrap.classList.remove('hidden');
    dropZone.classList.add('hidden');

    try {
        await localDb.importCSV(file, (count, status) => {
            progressLabel.textContent = `${status}: ${count.toLocaleString()} saved...`;
            // For selective indexing, we estimate the bar progress based on ~1M puzzles 
            // per typical rating band (though it will vary)
            const fakePct = Math.min(98, (count / 1000000) * 100); 
            progressBar.style.width = `${fakePct}%`;
        }, { minRating, maxRating });
        
        progressBar.style.width = '100%';
        progressLabel.textContent = 'Import Complete!';
        toast('Lichess database imported successfully ✓', 'success');
        syncDataStats();
        
        setTimeout(() => {
            progressWrap.classList.add('hidden');
            dropZone.classList.remove('hidden');
        }, 2000);
    } catch (err) {
        toast(`Import Failed: ${err.message}`, 'error');
        console.error(err);
        progressWrap.classList.add('hidden');
        dropZone.classList.remove('hidden');
    }
}

function getProjectPuzzleIds() {
    const ids = new Set();
    if (!project || !project.chapters) return ids;
    project.chapters.forEach(ch => {
        if (ch.puzzles) {
            ch.puzzles.forEach(p => {
                if (p.id) ids.add(p.id);
            });
        }
    });
    return ids;
}

// ─── Boot ─────────────────────────────────────────────────────────────────────

init().catch(console.error);




