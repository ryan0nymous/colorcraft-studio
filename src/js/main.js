import { Project } from './models/Project.js';
import { storage } from './storage/ProjectStorage.js';
import JSZip from 'jszip';
import { NonogramSolver } from './nonogram/NonogramSolver.js';
import { NonogramRenderer } from './nonogram/NonogramRenderer.js';
import { NonogramProject } from './models/NonogramProject.js';

class Dashboard {
  constructor() {
    this.collections = [];
    this.folders = [];
    this.workspaces = [];
    this.activeFolderId = localStorage.getItem('kdp_active_folder_id') || 'all';
    this.itemToMove = null;
    this.forceAlphanumeric = false;
    this.searchQuery = '';
    this.sortBy = localStorage.getItem('kdp_sort_by') || 'updated_desc';
    this.activeTypeFilter = 'all'; // 'all' | 'pixel' | 'nonogram' | 'vector'
    this.selectedIds = new Set();
    this.presentationMode = false;
    this.init();
  }

  async init() {
    console.log('[Dashboard] Initializing Dashboard v2 (with Refresh Previews)...');
    const status = document.getElementById('dbStatus');
    try {
      if (status) status.innerText = 'Connecting to database...';
      await storage.init();

      // Check Persistence status
      const pStatus = await storage.requestPersistence();
      const isDismissed = localStorage.getItem('kdp_storage_warning_dismissed');

      if (pStatus.denied && !isDismissed) {
        const warning = document.getElementById('storageWarning');
        const dismissBtn = document.getElementById('dismissStorageWarning');

        if (warning) {
          warning.classList.remove('hidden');
          document.getElementById('retryPersistence').onclick = (e) => {
            e.preventDefault();
            location.reload();
          };
        }

        if (dismissBtn) {
          dismissBtn.onclick = () => {
            warning.classList.add('hidden');
            localStorage.setItem('kdp_storage_warning_dismissed', 'true');
          };
        }
      }

      if (status) status.innerText = 'Loading data...';
      await this.loadData();
      await storage.healCollectionImages(); // Auto-heal missing thumbnails
      await this.loadData(); // Re-load after healing for up-to-date thumbnails

      this.setupEventListeners();
      this.render();

      if (status) {
        status.innerText = `Connected. ${this.collections.length} items.`;
      }
    } catch (error) {
      console.error('Dashboard Init Failed:', error);
      if (status) {
        status.innerText = 'ERROR: Failed to connect to database.';
        status.style.color = '#ef4444';
      }
    }
  }

  async loadData() {
    try {
      let rawWorkspaces = await storage.getAllWorkspaces();
      // Legacy patch for strong typing
      let patched = false;
      for (const raw of rawWorkspaces) {
        if (!raw.workspaceType || !raw.workspaceName) {
          const type = raw.workspaceType || raw.type || 'pixel';
          const name = raw.workspaceName || raw.name || 'Untitled Workspace';
          raw.workspaceType = type;
          raw.workspaceName = name;
          await storage.saveWorkspace(raw);
          patched = true;
        }
      }
      if (patched) {
        rawWorkspaces = await storage.getAllWorkspaces();
      }
      this.workspaces = rawWorkspaces;
      this.collections = await storage.getAllCollections();
      this.folders = await storage.getFolders();
      console.log(`[Dashboard] Loaded ${this.collections.length} collections and ${this.folders.length} folders for workspace: ${storage.getActiveWorkspaceId()}`);
    } catch (error) {
      console.error('Failed to load data:', error);
    }
  }

  setupEventListeners() {
    // Open Editor — open directly based on workspace type
    document.getElementById('openEditorBtn')?.addEventListener('click', async () => {
      const activeWorkspaceId = storage.getActiveWorkspaceId();
      const ws = await storage.getWorkspace(activeWorkspaceId);
      const type = ws?.workspaceType || ws?.type || 'pixel';
      if (type === 'vector') {
        window.location.href = 'vector-editor.html';
      } else if (type === 'nonogram') {
        window.location.href = 'nonogram-editor.html';
      } else if (type === 'pixelreveal') {
        window.location.href = 'pixel-reveal-editor.html';
      } else if (type === 'chess') {
        window.location.href = 'chess-editor.html';
      } else {
        window.location.href = 'editor.html';
      }
    });

    // Quick Start Cards
    document.getElementById('qsPixelBtn')?.addEventListener('click', () => {
      this.createNewWorkspace('pixel');
    });
    document.getElementById('qsVectorBtn')?.addEventListener('click', () => {
      this.createNewWorkspace('vector');
    });
    document.getElementById('qsNonogramBtn')?.addEventListener('click', () => {
      this.createNewWorkspace('nonogram');
    });
    document.getElementById('qsChessBtn')?.addEventListener('click', () => {
      this.createNewWorkspace('chess');
    });
    document.getElementById('qsPixelRevealBtn')?.addEventListener('click', () => {
      this.createNewWorkspace('pixelreveal');
    });

    // Mode Modal buttons (Now used for workspace creation)
    document.getElementById('modePixelBtn')?.addEventListener('click', () => {
      this.createNewWorkspace('pixel');
    });
    document.getElementById('modeVectorBtn')?.addEventListener('click', () => {
      this.createNewWorkspace('vector');
    });
    document.getElementById('modeNonogramBtn')?.addEventListener('click', () => {
      this.createNewWorkspace('nonogram');
    });
    document.getElementById('modeChessBtn')?.addEventListener('click', () => {
      this.createNewWorkspace('chess');
    });
    document.getElementById('modePixelRevealBtn')?.addEventListener('click', () => {
      this.createNewWorkspace('pixelreveal');
    });
    document.getElementById('closeModeModal')?.addEventListener('click', () => this.hideModeModal());
    document.getElementById('cancelModeBtn')?.addEventListener('click', () => this.hideModeModal());

    // Workspace: Add (Shows Mode / Create Workspace Modal)
    document.getElementById('addWorkspaceBtn')?.addEventListener('click', () => {
      const input = document.getElementById('workspaceNameInput');
      if (input) input.value = '';
      this.showModeModal();
    });

    // Sidebar: All Designs
    document.getElementById('navAll')?.addEventListener('click', (e) => {
      e.preventDefault();
      this.switchFolder('all');
    });

    // Sidebar: Add Folder
    document.getElementById('addFolderBtn')?.addEventListener('click', () => {
      this.showNewFolderInput();
    });

    // Move Modal: Close
    document.getElementById('closeMoveModal')?.addEventListener('click', () => this.hideMoveModal());
    document.getElementById('cancelMoveBtn')?.addEventListener('click', () => this.hideMoveModal());

    // Tools
    console.log('[Dashboard] Attaching Tools listeners...');
    document.getElementById('revalidateAllBtn')?.addEventListener('click', () => this.handleRevalidateAll());
    document.getElementById('refreshThumbnailsBtn')?.addEventListener('click', () => {
      console.log('[Dashboard] Refresh Button Clicked!');
      this.handleRefreshAllThumbnails();
    });

    // Global Esc
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        this.hideMoveModal();
      }
    });

    // Backup All
    document.getElementById('backupAllBtn')?.addEventListener('click', () => {
      storage.backupAll();
    });

    // Bulk Export All as ZIP
    document.getElementById('bulkExportBtn')?.addEventListener('click', async () => {
      await this.handleBulkExport();
    });

    // Bulk Export All as PDF
    document.getElementById('bulkPdfBtn')?.addEventListener('click', async () => {
      await this.handlePDFExport();
    });

    document.getElementById('exportVol1Btn')?.addEventListener('click', async () => {
      await this.handleVolumeExport(1);
    });

    document.getElementById('exportVol2Btn')?.addEventListener('click', async () => {
      await this.handleVolumeExport(2);
    });

    // Bulk Clean Titles
    document.getElementById('bulkCleanTitlesBtn')?.addEventListener('click', async () => {
      await this.handleBulkCleanupTitles();
    });

    // Restore Backup
    const restoreBtn = document.getElementById('restoreBtn');
    const restoreFileInput = document.getElementById('restoreFileInput');

    restoreBtn?.addEventListener('click', () => {
      restoreFileInput.click();
    });

    restoreFileInput?.addEventListener('change', async (e) => {
      const file = e.target.files[0];
      if (!file) return;

      const reader = new FileReader();
      reader.onload = async (event) => {
        try {
          const data = JSON.parse(event.target.result);
          // Check if it's a "Super Backup" or a regular one
          if (data.databases && data.databases.PixelArtDesigner) {
            // It's a super backup, use superRestore logic
            await storageRescue.superRestore(data);
          } else {
            await storage.restoreAll(data);
          }
        } catch (err) {
          console.error('Failed to parse backup file:', err);
          alert('Invalid backup file format.');
        }
      };
      reader.readAsText(file);
    });

    document.getElementById('forceAlphanumericToggle')?.addEventListener('change', (e) => {
      this.forceAlphanumeric = e.target.checked;
    });
    
    document.getElementById('presentationModeToggle')?.addEventListener('change', (e) => {
      this.presentationMode = e.target.checked;
      this.renderGrid();
    });

    // Search filter
    const searchInput = document.getElementById('searchInput');
    if (searchInput) {
      searchInput.addEventListener('input', (e) => {
        this.searchQuery = e.target.value.toLowerCase().trim();
        this.renderGrid();
      });
    }

    // Sort control
    const sortSelect = document.getElementById('sortSelect');
    if (sortSelect) {
      sortSelect.value = this.sortBy;
      sortSelect.addEventListener('change', (e) => {
        this.sortBy = e.target.value;
        localStorage.setItem('kdp_sort_by', this.sortBy);
        this.renderGrid();
      });
    }

    // Sidebar collapse toggle
    const sidebarToggle = document.getElementById('toggleDashboardSidebar');
    const sidebar = document.getElementById('dashboardSidebar');
    if (sidebarToggle && sidebar) {
      sidebarToggle.addEventListener('click', () => {
        sidebar.classList.toggle('sidebar-collapsed');
        sidebarToggle.classList.toggle('toggled');
      });
    }

    // Tools section toggle
    const toolsToggle = document.getElementById('toolsSectionToggle');
    const toolsBody = document.getElementById('toolsBody');
    if (toolsToggle && toolsBody) {
      toolsToggle.addEventListener('click', () => {
        toolsBody.classList.toggle('collapsed');
        toolsToggle.classList.toggle('collapsed');
      });
    }

    // Folders section toggle
    const folderToggle = document.getElementById('folderSectionToggle');
    const folderList = document.getElementById('folderList');
    if (folderToggle && folderList) {
      folderToggle.addEventListener('click', (e) => {
        // Don't toggle if clicking the add button
        if (e.target.closest('#addFolderBtn')) return;

        folderList.classList.toggle('collapsed');
        folderToggle.classList.toggle('collapsed');
      });
    }

  }

  async handleRevalidateAll() {
    const btn = document.getElementById('revalidateAllBtn');
    const nonograms = this.collections.filter(c => c.type === 'nonogram');
    await this._runRevalidation(nonograms, btn, 'Re-validation complete!');
  }

  async handleRevalidateFolder(folderId) {
    const btn = document.getElementById('revalidateFolderBtn');
    const isUnsorted = folderId === 'unsorted';
    const folderItems = this.collections.filter(c => {
      const matchFolder = isUnsorted ? !c.folderId : (c.folderId === folderId);
      return matchFolder && c.type === 'nonogram';
    });

    if (folderItems.length === 0) {
      alert('No Nonograms found in this folder to re-validate.');
      return;
    }

    await this._runRevalidation(folderItems, btn, 'Folder re-validation complete!');
  }

  async handleCleanFolderClues(folderId) {
    const isUnsorted = folderId === 'unsorted';
    const folderItems = this.collections.filter(c => {
      const matchFolder = isUnsorted ? !c.folderId : (c.folderId === folderId);
      return matchFolder && c.type === 'nonogram';
    });

    const toDelete = [];
    for (const proj of folderItems) {
      if (this._getMaxClueStack(proj) > 20) {
        toDelete.push(proj);
      }
    }

    if (toDelete.length === 0) {
      alert('No puzzles in this folder have a clue stack larger than 20.');
      return;
    }

    const confirmed = confirm(`Found ${toDelete.length} puzzles in this folder with a clue stack > 20. Are you sure you want to permanently delete them?`);
    if (!confirmed) return;

    try {
      for (const proj of toDelete) {
        await storage.deleteCollection(proj.id);
      }
      this.selectedIds.clear();
      await this.loadData();
      this.render();
      alert(`Successfully deleted ${toDelete.length} puzzles.`);
    } catch (e) {
      console.error('[CleanClues] Error deleting puzzles:', e);
      alert('Error occurred while deleting puzzles.');
    }
  }

  _getMaxClueStack(proj) {
    let max = 0;
    if (proj.rowClues) {
      proj.rowClues.forEach(c => { if (c.length > max) max = c.length; });
    }
    if (proj.colClues) {
      proj.colClues.forEach(c => { if (c.length > max) max = c.length; });
    }
    if (proj.rowColorClues) {
      proj.rowColorClues.forEach(c => {
        const activeCount = c.filter(entry => entry.count > 0).length;
        if (activeCount > max) max = activeCount;
      });
    }
    if (proj.colColorClues) {
      proj.colColorClues.forEach(c => {
        const activeCount = c.filter(entry => entry.count > 0).length;
        if (activeCount > max) max = activeCount;
      });
    }
    return max;
  }

  async _runRevalidation(items, btn, successMessage) {
    if (!btn || items.length === 0) return;
    const originalContent = btn.innerHTML;

    try {
      btn.disabled = true;
      let updatedCount = 0;

      for (let i = 0; i < items.length; i++) {
        const proj = items[i];

        // Skip if already validated (unless it timed out, has no state, or was edited and marked 'unvalidated')
        const isAlreadyValidated = proj.validationState && 
                                   proj.validationState !== 'unvalidated' && 
                                   proj.validationState !== 'timeout' && 
                                   proj.validationState !== 'empty';

        if (isAlreadyValidated) {
          console.log(`[Revalidate] Skipping puzzle ${i + 1}/${items.length}: "${proj.name || 'Unnamed'}" (Already validated: ${proj.validationState})`);
          continue;
        }

        const rows = proj.gridData ? proj.gridData.length : 0;
        const cols = proj.gridData && proj.gridData[0] ? proj.gridData[0].length : 0;
        const nameStr = proj.name || 'Unnamed Puzzle';
        const displayLabel = nameStr.length > 20 ? nameStr.substring(0, 17) + '...' : nameStr;

        // Display progress and current puzzle name/dimensions on the button itself
        btn.innerHTML = `<span>⏳ ${i + 1}/${items.length}: "${displayLabel}" (${rows}x${cols})</span>`;

        // Log to console so it's clear what puzzle is currently being processed
        console.log(`[Revalidate] Starting puzzle ${i + 1}/${items.length}: "${nameStr}" (ID: ${proj.id}) - Grid size: ${rows}x${cols}`);

        // Yield execution to the browser before each puzzle to ensure the DOM paints
        // and keeps the page responsive, avoiding browser "tab frozen" warnings.
        await new Promise(r => setTimeout(r, 10));

        if (!proj.gridData || !proj.rowClues || !proj.colClues) {
          console.warn(`[Revalidate] Puzzle "${nameStr}" (ID: ${proj.id}) is missing gridData, rowClues, or colClues. Skipping.`);
          continue;
        }
        if (rows === 0 || cols === 0) {
          console.warn(`[Revalidate] Puzzle "${nameStr}" (ID: ${proj.id}) has invalid grid dimensions ${rows}x${cols}. Skipping.`);
          continue;
        }

        const simResult = NonogramSolver.simulateDifficulty(proj.rowClues, proj.colClues, rows, cols);
        const solverResult = NonogramSolver._solve(proj.rowClues, proj.colClues, rows, cols);

        // Determine new validation state
        let newVS = 'invalid';
        if (solverResult.unique === true) newVS = 'unique';
        else if (solverResult.unique === 'timeout') newVS = 'timeout';
        else if (solverResult.solved) newVS = 'multiple';

        console.log(`[Revalidate] Finished puzzle ${i + 1}/${items.length}: "${nameStr}". Solved: ${solverResult.solved}, Unique: ${solverResult.unique}, ValidationState: ${newVS}`);

        const statsChanged = proj.difficulty !== simResult.difficultyLabel || 
                             proj.solvable !== solverResult.solved || 
                             proj.unique !== solverResult.unique;
        
        const stateChanged = proj.validationState !== newVS;

        if (statsChanged || stateChanged) {
          proj.difficulty = simResult.difficultyLabel;
          proj.difficultyMetrics = simResult;
          proj.solvable = solverResult.solved;
          proj.unique = solverResult.unique;
          proj.validationState = newVS;

          await storage.saveCollection(proj);
          updatedCount++;
        }
      }

      alert(`${successMessage}\nProcessed ${items.length} puzzles, updated ${updatedCount}.`);
      await this.loadData();
      this.render();
    } catch (e) {
      console.error('[Revalidate] Error:', e);
      alert('Error during re-validation.');
    } finally {
      btn.innerHTML = originalContent;
      btn.disabled = false;
    }
  }

  async handleBulkCleanupTitles() {
    if (this.selectedIds.size === 0) return;

    const items = this.collections.filter(c => this.selectedIds.has(c.id));
    if (items.length === 0) return;

    const btn = document.getElementById('bulkCleanTitlesBtn');
    const originalContent = btn.innerHTML;

    try {
      btn.disabled = true;
      btn.innerHTML = `<span>⏳ Cleaning...</span>`;

      let updatedCount = 0;
      for (const item of items) {
        const originalName = item.name;
        // Strip "(Copy)", "(copy)", and any trailing digits like "(Copy) 1234"
        // Also handle Multiple (Copy)(Copy) cases
        let newName = originalName.replace(/\s*\(Copy\)[\d\s]*/gi, '');

        // Final trim and safety fallback
        newName = newName.trim() || 'Untitled Design';

        if (newName !== originalName) {
          item.name = newName;
          await storage.saveCollection(item);
          updatedCount++;
        }
      }

      console.log(`[Dashboard] Cleaned titles for ${updatedCount} items.`);

      // Update UI
      await this.loadData();
      this.render();

      btn.innerHTML = `<span>✅ Done!</span>`;
      setTimeout(() => {
        btn.innerHTML = originalContent;
        btn.disabled = false;
      }, 2000);

    } catch (err) {
      console.error('Failed to cleanup titles:', err);
      alert('Failed to cleanup titles.');
      btn.innerHTML = originalContent;
      btn.disabled = false;
    }
  }

  async handleBulkExport() {
    const btnText = document.getElementById('bulkExportText');
    if (!btnText) return;

    // Safety check
    if (this.collections.length === 0) {
      alert("No designs to export.");
      return;
    }

    const originalText = btnText.innerText;
    btnText.innerText = 'Creating ZIP (0%)...';

    // Disable button safely
    const btn = document.getElementById('bulkExportBtn');
    if (btn) btn.disabled = true;

    try {
      const zip = new JSZip();
      const { Exporter } = await import('./export/Exporter.js');

      let processed = 0;
      const total = this.collections.length;

      // Fisher-Yates Shuffle
      const shuffled = [...this.collections];
      for (let i = shuffled.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
      }

      const previewsForSheets = [];

      // Categorized structure setup
      const previewsFolder = zip.folder("Previews");
      const patternsFolder = zip.folder("Patterns");
      const palettesFolder = zip.folder("Palettes");

      for (let i = 0; i < shuffled.length; i++) {
        const item = shuffled[i];
        const project = new Project(item);

        // Apply global override if enabled
        if (this.forceAlphanumeric) {
          project.useLetters = true;
        }

        const exporter = new Exporter(project, null);

        const prefix = (i + 1).toString().padStart(3, '0');
        let safeName = project.name.replace(/[^a-z0-9 -]/gi, '').trim() || 'Untitled';
        const fileBase = `${prefix}_${safeName}`;

        // Efficiency: Generate canvas once and reuse for blob and sheets
        const previewCanvas = exporter.getPreviewCanvas();

        // Get blobs as Promises
        const previewBlobPromise = new Promise(r => previewCanvas.toBlob(r, 'image/png'));
        const patternBlobPromise = exporter.getPatternBlob();
        const paletteBlobPromise = exporter.getPaletteBlob();

        // Wait for all blobs for this item
        const [previewBlob, patternBlob, paletteBlob] = await Promise.all([
          previewBlobPromise,
          patternBlobPromise,
          paletteBlobPromise
        ]);

        // Collect for contact sheets
        previewsForSheets.push({
          canvas: previewCanvas,
          prefix: prefix
        });

        previewsFolder.file(`${fileBase}_preview.png`, previewBlob);
        patternsFolder.file(`${fileBase}_pattern.png`, patternBlob);
        palettesFolder.file(`${fileBase}_palette.png`, paletteBlob);

        processed++;
        btnText.innerText = `Creating ZIP (${Math.floor((processed / total) * 100)}%)...`;
      }

      // Generate Contact Sheets (ContactSheets folder)
      const sheetsFolder = zip.folder("ContactSheets");
      const PAGE_WIDTH = 2550; // 8.5" @ 300DPI
      const PAGE_HEIGHT = 3300; // 11" @ 300DPI
      const COLS = 4;
      const ROWS = 5;
      const MARGIN = 150;
      const CELL_W = (PAGE_WIDTH - (MARGIN * 2)) / COLS;
      const CELL_H = (PAGE_HEIGHT - (MARGIN * 2)) / ROWS;

      // Ensure we only process up to 100 items for 5 pages (as requested "5 separate images")
      // User said "each with a 4 wide, 5 deep... 5 separate images" -> 100 total.
      const maxItems = Math.min(previewsForSheets.length, 100);

      for (let p = 0; p < 5; p++) {
        const startIdx = p * 20;
        if (startIdx >= maxItems) break;

        const sheetCanvas = document.createElement('canvas');
        sheetCanvas.width = PAGE_WIDTH;
        sheetCanvas.height = PAGE_HEIGHT;
        const sCtx = sheetCanvas.getContext('2d');

        sCtx.fillStyle = 'black';
        sCtx.fillRect(0, 0, PAGE_WIDTH, PAGE_HEIGHT);

        for (let i = 0; i < 20; i++) {
          const itemIdx = startIdx + i;
          if (itemIdx >= maxItems) break;

          const data = previewsForSheets[itemIdx];
          const col = i % COLS;
          const row = Math.floor(i / COLS);

          const x = MARGIN + col * CELL_W;
          const y = MARGIN + row * CELL_H;

          // Draw image (centered in top 80% of cell)
          const imgSize = CELL_W * 0.8;
          const imgX = x + (CELL_W - imgSize) / 2;
          const imgY = y + (CELL_H - imgSize - 60) / 2;

          sCtx.strokeStyle = '#333';
          sCtx.strokeRect(imgX, imgY, imgSize, imgSize);
          sCtx.drawImage(data.canvas, imgX, imgY, imgSize, imgSize);

          // Add Label
          sCtx.fillStyle = 'white';
          sCtx.font = 'bold 60px sans-serif';
          sCtx.textAlign = 'center';
          sCtx.fillText(`Pattern(${data.prefix})`, x + CELL_W / 2, imgY + imgSize + 80);
        }

        const sheetBlob = await new Promise(r => sheetCanvas.toBlob(r, 'image/png'));
        sheetsFolder.file(`ContactSheet_${p + 1}.png`, sheetBlob);
      }

      btnText.innerText = 'Compressing...';
      const zipBlob = await zip.generateAsync({ type: 'blob' });

      const link = document.createElement('a');
      link.href = URL.createObjectURL(zipBlob);
      link.download = `KDP_Bulk_Export_${new Date().toISOString().split('T')[0]}.zip`;
      link.click();

      setTimeout(() => URL.revokeObjectURL(link.href), 10000);

      if (btn) btn.disabled = false;
      btnText.innerText = originalText;

    } catch (err) {
      console.error('Failed to export zip:', err);
      alert('Failed to export bulk ZIP. Check console for details.');
      const btn = document.getElementById('bulkExportBtn');
      if (btn) btn.disabled = false;
      btnText.innerText = 'Bulk Export All';
    }
  }

  async handlePDFExport() {
    const btnText = document.getElementById('bulkPdfText');
    if (!btnText) return;

    if (this.collections.length === 0) {
      alert("No designs to export.");
      return;
    }

    const originalText = btnText.innerText;
    const btn = document.getElementById('bulkPdfBtn');

    // Branching logic for Nonogram workspace vs Generic (Pixel)
    const activeWsId = storage.getActiveWorkspaceId();
    const ws = this.workspaces.find(w => w.id === activeWsId);
    if (ws?.workspaceType === 'nonogram') {
      const targetItems = this.collections.filter(c => c.type === 'nonogram');
      if (targetItems.length === 0) {
        alert("No Nonograms found in this collection to export.");
        return;
      }
      const confirmed = confirm(`Export your FULL collection (${targetItems.length} Nonograms) from all folders into one KDP book?`);
      if (!confirmed) return;

      await this._executeNonogramFullExport(targetItems, "Full_Collection", btn);
      return;
    }

    // Default Pixel Logic
    btnText.innerText = 'Initializing PDF...';
    if (btn) btn.disabled = true;

    try {
      const { jsPDF } = await import('jspdf');
      const { Exporter } = await import('./export/Exporter.js');

      const bookSize = this.collections[0]?.bookSize || '8.5x11';
      const [bookWidth, bookHeight] = bookSize.split('x').map(Number);

      const pdf = new jsPDF({
        orientation: bookHeight > bookWidth ? 'p' : 'l',
        unit: 'in',
        format: [bookWidth, bookHeight],
        compress: true
      });

      // Fisher-Yates Shuffle
      const shuffled = [...this.collections];
      for (let i = shuffled.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
      }

      const PAGE_WIDTH = 2550;
      const PAGE_HEIGHT = 3300;
      const COLS = 4;
      const ROWS = 5;
      const MARGIN = 150;
      const CELL_W = (PAGE_WIDTH - (MARGIN * 2)) / COLS;
      const CELL_H = (PAGE_HEIGHT - (MARGIN * 2)) / ROWS;

      const total = shuffled.length;
      const previewsForSheets = [];
      const yieldToMain = () => new Promise(r => setTimeout(r, 0));

      // 1. Pass 1: Collect Previews for Contact Sheets (Low memory usage)
      for (let i = 0; i < total; i++) {
        btnText.innerText = `Preparing Previews ${i + 1}/${total}...`;
        const item = shuffled[i];

        let previewCanvas;
        if (item.type === 'nonogram') {
          const { NonogramProject } = await import('./models/NonogramProject.js');
          const { NonogramRenderer } = await import('./nonogram/NonogramRenderer.js');
          const project = new NonogramProject(item);
          const renderer = new NonogramRenderer(document.createElement('canvas'), project);
          previewCanvas = renderer.renderForExport('solution', 72);
        } else if (item.type === 'vector') {
          // Placeholder for vector previews if they exist
          previewCanvas = document.createElement('canvas');
          previewCanvas.width = 100; previewCanvas.height = 100;
        } else {
          const project = new Project(item);
          const exporter = new Exporter(project, null);
          previewCanvas = exporter.getPreviewCanvas();
        }

        const prefix = (i + 1).toString().padStart(3, '0');
        previewsForSheets.push({
          canvas: previewCanvas,
          prefix: prefix
        });

        if (i % 10 === 0) await yieldToMain();
      }

      // 2. Add Contact Sheets (Pages 1-5)
      btnText.innerText = 'Generating Contact Sheets...';
      const maxContactItems = Math.min(previewsForSheets.length, 100);

      for (let p = 0; p < 5; p++) {
        const startIdx = p * 20;
        if (startIdx >= maxContactItems) break;

        if (p > 0) pdf.addPage();

        const sheetCanvas = document.createElement('canvas');
        sheetCanvas.width = PAGE_WIDTH;
        sheetCanvas.height = PAGE_HEIGHT;
        const sCtx = sheetCanvas.getContext('2d');

        sCtx.fillStyle = 'black';
        sCtx.fillRect(0, 0, PAGE_WIDTH, PAGE_HEIGHT);

        for (let i = 0; i < 20; i++) {
          const itemIdx = startIdx + i;
          if (itemIdx >= maxContactItems) break;

          const data = previewsForSheets[itemIdx];
          const col = i % COLS;
          const row = Math.floor(i / COLS);

          const x = MARGIN + col * CELL_W;
          const y = MARGIN + row * CELL_H;

          const imgSize = CELL_W * 0.8;
          const imgX = x + (CELL_W - imgSize) / 2;
          const imgY = y + (CELL_H - imgSize - 60) / 2;

          sCtx.strokeStyle = '#333';
          sCtx.strokeRect(imgX, imgY, imgSize, imgSize);
          sCtx.drawImage(data.canvas, imgX, imgY, imgSize, imgSize);

          sCtx.fillStyle = 'white';
          sCtx.font = 'bold 60px sans-serif';
          sCtx.textAlign = 'center';
          sCtx.fillText(`Pattern(${data.prefix})`, x + CELL_W / 2, imgY + imgSize + 80);
        }

        pdf.addImage(sheetCanvas, 'PNG', 0, 0, bookWidth, bookHeight, undefined, 'FAST');
        await yieldToMain();
      }

      // 3. Pass 2: Add Individual Design Pages (Sequential, High memory efficiency)
      for (let i = 0; i < total; i++) {
        btnText.innerText = `Adding pages for design ${i + 1}/${total}...`;
        const item = shuffled[i];

        if (item.type === 'nonogram') {
          const { NonogramProject } = await import('./models/NonogramProject.js');
          const { NonogramRenderer } = await import('./nonogram/NonogramRenderer.js');
          const project = new NonogramProject(item);
          const renderer = new NonogramRenderer(document.createElement('canvas'), project);

          const puzzleCanvas = renderer.renderForExport('puzzle', 300);
          pdf.addPage();
          pdf.addImage(puzzleCanvas.toDataURL('image/png'), 'PNG', 0, 0, bookWidth, bookHeight, undefined, 'FAST');
        } else if (item.type === 'vector') {
          // Placeholder
        } else {
          const project = new Project(item);

          // Apply global override if enabled
          if (this.forceAlphanumeric) {
            project.useLetters = true;
          }

          const exporter = new Exporter(project, null);

          // Palette
          const palette = exporter.getPaletteCanvas();
          pdf.addPage();
          pdf.addImage(palette, 'PNG', 0, 0, bookWidth, bookHeight, undefined, 'FAST');

          // Pattern
          const pattern = exporter.getPatternCanvas();
          pdf.addPage();
          pdf.addImage(pattern, 'PNG', 0, 0, bookWidth, bookHeight, undefined, 'FAST');
        }

        // Yield after each design to allow GC to harvest the large canvases
        await yieldToMain();
      }

      btnText.innerText = 'Finalizing PDF...';
      pdf.save(`KDP_Full_Book_${new Date().toISOString().split('T')[0]}.pdf`);

      if (btn) btn.disabled = false;
      btnText.innerText = originalText;

    } catch (err) {
      console.error('Failed to export PDF:', err);
      alert('Failed to generate PDF. Check console for details.');
      if (btn) btn.disabled = false;
      btnText.innerText = 'Bulk PDF Export';
    }
  }

  async handleVolumeExport(volumeNum) {
    const btnId = volumeNum === 1 ? 'exportVol1Btn' : 'exportVol2Btn';
    const btn = document.getElementById(btnId);
    if (!btn) return;
    const btnText = btn.querySelector('span');
    const originalText = btnText ? btnText.innerText : 'Export';

    try {
      if (this.collections.length === 0) {
        alert("No designs found in the collection.");
        return;
      }

      // 1. Gather all Nonograms and classify by size
      const nonograms = this.collections.filter(c => c.type === 'nonogram');
      const bySize = new Map();
      
      for (const item of nonograms) {
        let cols = 0, rows = 0;
        if (item.gridSize) {
          const parts = item.gridSize.split('x').map(Number);
          cols = parts[0] || 0; rows = parts[1] || 0;
        } else if (item.gridData && item.gridData.length) {
          rows = item.gridData.length;
          cols = item.gridData[0].length || 0;
        }
        const maxDim = Math.max(cols, rows) || 0;
        if (!bySize.has(maxDim)) bySize.set(maxDim, []);
        bySize.get(maxDim).push(item);
      }

      let targetItems = [];
      let estPages = 0;
      let puzzleCount = 0;

      const shuffle = (arr) => {
        for (let i = arr.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [arr[i], arr[j]] = [arr[j], arr[i]];
        }
        return arr;
      };

      if (volumeNum === 1) {
        // Volume 1: All 10s, 15s, 20s, 25s
        const sizes = [10, 15, 20, 25];
        sizes.forEach(sz => {
          if (bySize.has(sz)) targetItems.push(...bySize.get(sz));
        });

        // Split estimation logic (manual sync with layout engine)
        const p10 = (bySize.get(10)?.length || 0) + (bySize.get(15)?.length || 0);
        const p20 = (bySize.get(20)?.length || 0);
        const p25 = (bySize.get(25)?.length || 0);
        estPages = Math.ceil(p10 / 4) + Math.ceil(p20 / 2) + p25 + Math.ceil(targetItems.length / 12);
        puzzleCount = targetItems.length;

      } else {
        // Volume 2: 26 random 30s + All 40s/45s
        if (bySize.has(40)) targetItems.push(...bySize.get(40));
        if (bySize.has(45)) targetItems.push(...bySize.get(45));
        
        const thirty = bySize.get(30) || [];
        if (thirty.length > 0) {
          const shuffled30 = shuffle([...thirty]);
          targetItems.push(...shuffled30.slice(0, 24));
        }

        estPages = targetItems.length + Math.ceil(targetItems.length / 12);
        puzzleCount = targetItems.length;
      }

      if (targetItems.length === 0) {
        alert(`No puzzles found for Volume ${volumeNum}.`);
        return;
      }

      const confirmed = confirm(`Export KDP Volume ${volumeNum}?\n\n- Puzzles: ${puzzleCount}\n- Estimated Pages: ~${estPages}\n- Includes: ${volumeNum === 1 ? '10x10 to 25x25' : '30x30 to 45x45'}\n\nProceed?`);
      if (!confirmed) return;

      if (btn) btn.disabled = true;
      if (btnText) btnText.innerText = "Generating...";

      await this._executeNonogramFullExport(targetItems, `Volume_${volumeNum}`, btn);

    } catch (err) {
      console.error('Volume Export Error:', err);
      alert('Failed to generate Volume export.');
    } finally {
      if (btn) btn.disabled = false;
      if (btnText) btnText.innerText = originalText;
    }
  }

  async handleFolderKDPExport(folderId, folderName, btnElement = null) {
    if (this.collections.length === 0) return;

    // Filter for current workspace AND the target folder AND is nonogram
    let targetItems = this.collections.filter(c => c.type === 'nonogram');

    if (folderId === 'unsorted') {
      targetItems = targetItems.filter(c => !c.folderId);
    } else {
      targetItems = targetItems.filter(c => c.folderId === folderId);
    }

    if (targetItems.length === 0) {
      alert("No Nonograms found in this folder to export.");
      return;
    }

    const exportConfirm = confirm(`Are you sure you want to export ${targetItems.length} Nonograms from "${folderName}" to a KDP Ready PDF?`);
    if (!exportConfirm) return;

    await this._executeNonogramFullExport(targetItems, folderName, btnElement);
  }

  /**
   * Core logic for high-quality Nonogram PDF export.
   * Shared between Folder export and Global Collection export.
   */
  async _executeNonogramFullExport(targetItems, folderName, btnElement = null) {
    // Dynamic Grouped Shuffle: Bucket by max dimension (10x10, 15x15... 45x45)
    // Sort buckets smallest to largest, then randomize inside each bucket
    const groups = new Map();
    for (const item of targetItems) {
      let cols = 0, rows = 0;
      if (item.gridSize) {
         const parts = item.gridSize.split('x').map(Number);
         cols = parts[0] || 0; rows = parts[1] || 0;
      } else if (item.gridData && item.gridData.length) {
         rows = item.gridData.length;
         cols = item.gridData[0].length || 0;
      }
      
      const maxDim = Math.max(cols, rows) || 0;
      if (!groups.has(maxDim)) groups.set(maxDim, []);
      groups.get(maxDim).push(item);
    }

    const shuffle = (arr) => {
      for (let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [arr[i], arr[j]] = [arr[j], arr[i]];
      }
      return arr;
    };

    const sortedKeys = Array.from(groups.keys()).sort((a, b) => a - b);
    const shuffled = [];
    for (const key of sortedKeys) {
      shuffled.push(...shuffle(groups.get(key)));
    }

    const originalHtml = btnElement ? btnElement.innerHTML : null;
    if (btnElement) {
      btnElement.innerHTML = `<span style="font-size:10px; font-weight:bold; width:100%; text-align:center;">0%</span>`;
      btnElement.disabled = true;
    }

    try {
      const { jsPDF } = await import('jspdf');
      const { NonogramProject } = await import('./models/NonogramProject.js');
      const { NonogramRenderer } = await import('./nonogram/NonogramRenderer.js');
      const { NonogramExporter } = await import('./nonogram/NonogramExporter.js');

      const bookWidth = 8.5;
      const bookHeight = 11;

      const pdf = new jsPDF({
        orientation: 'p',
        unit: 'in',
        format: [bookWidth, bookHeight],
        compress: true
      });

      const yieldToMain = () => new Promise(r => setTimeout(r, 0));

      const marginL = 0.5;  // outer margin / gutter (1/2")
      const marginR = 0.5;  // outer margin / gutter (1/2")
      const marginT = 0.25; // reduced top for more vertical space
      const marginB = 0.25; // reduced bottom for more vertical space
      const hInset = 0.15;
      const vInset = 0.15;

      const usableWidth = bookWidth - marginL - marginR;
      const effectiveUsableWidth = usableWidth - (hInset * 2);
      const limitY = bookHeight - marginB;

      const spacingX = 0.5;
      const spacingY = 0.5;
      const solutions = [];
      const usedIndices = new Set();
      let pagesCreated = 0;

      const folderDimensionMaxes = {};
      const puzzleDpi = 300;
      const solDpi = 150;

      for (const item of shuffled) {
        const p = new NonogramProject(item);
        p.computeClues();
        const { cols, rows } = p.getGridDimensions();
        const key = `${cols}x${rows}`;
        const rowMax = (p.isColorMode && p.rowColorClues?.length)
            ? Math.max(1, ...p.rowColorClues.map(c => c.length))
            : Math.max(1, ...p.rowClues.map(c => c.length));
        const colMax = (p.isColorMode && p.colColorClues?.length)
            ? Math.max(1, ...p.colColorClues.map(c => c.length))
            : Math.max(1, ...p.colClues.map(c => c.length));

        if (!folderDimensionMaxes[key]) {
          folderDimensionMaxes[key] = { maxRow: rowMax, maxCol: colMax };
        } else {
          folderDimensionMaxes[key].maxRow = Math.max(folderDimensionMaxes[key].maxRow, rowMax);
          folderDimensionMaxes[key].maxCol = Math.max(folderDimensionMaxes[key].maxCol, colMax);
        }
      }

      for (const key in folderDimensionMaxes) {
        const [cols, rows] = key.split('x').map(Number);
        const dMax = folderDimensionMaxes[key];

        const maxDim = Math.max(cols, rows);
        let gridCols = 1;
        let gridRows = 1;
        if (maxDim <= 15) {
            gridCols = 2;
            gridRows = 2;
        } else if (maxDim <= 20) {
            gridCols = 1;
            gridRows = 2;
        }

        const batchSpacingX = 0.5;
        const colWidth = (effectiveUsableWidth - (gridCols - 1) * batchSpacingX) / gridCols;
        const targetWidthPx = colWidth * puzzleDpi;
        const localLimitY = (gridCols * gridRows === 1) ? (limitY - 0.7) : limitY;
        const maxPuzzleHeight = (localLimitY - vInset - (marginT + vInset) - (gridRows - 1) * 0.5) / gridRows - 0.4;
        const targetHeightPx = maxPuzzleHeight * puzzleDpi;

        const hasColor = targetItems.some(item => item.isColorMode);

        let pCellSize;
        if (hasColor) {
            const padX = 22;
            const padY = 18;
            const factorX = dMax.maxRow * 0.45 * 1.65;
            const factorY = dMax.maxCol * 0.45 * 1.3;
            
            const cellW = (targetWidthPx - padX) / (cols + factorX);
            const cellH = (targetHeightPx - padY) / (rows + factorY);
            pCellSize = Math.min(cellW, cellH);
        } else {
            const padX = 22;
            const padY = 18;
            const factorX = dMax.maxRow * 0.8325 - 0.2025;
            const factorY = (dMax.maxCol - 1) * 0.63 + 0.45;
            
            const cellW = (targetWidthPx - padX) / (cols + factorX);
            const cellH = (targetHeightPx - padY) / (rows + factorY);
            pCellSize = Math.min(cellW, cellH);
        }
        dMax.puzzleCellSize = Math.max(5, Math.floor(pCellSize));

        // Now calculate cell size for the 2-column solution page
        const estSolCols = 2;
        const solGap = 0.8;
        const solHInset = 0.05;
        const solSolWidth = (bookWidth - marginL - marginR - (solHInset * 2) - (solGap * (estSolCols - 1))) / estSolCols;
        const solTargetWidthPx = solSolWidth * solDpi;

        let solRows = 3; // Standardized to 6-up (3 rows) for all sizes to prevent mid-book partial pages

        const solVInset = 0.05;
        const gapY = 0.12;
        const availH = (limitY - solVInset) - (marginT + solVInset);
        const slotH = (availH - (solRows - 1) * gapY) / solRows;
        const maxSolHeight = slotH - 0.14 - 0.18; // labelRoom = 0.14, nameRoom = 0.18
        const solTargetHeightPx = maxSolHeight * solDpi;

        const solutionSize = Math.min(solSolWidth, maxSolHeight);
        dMax.solCellSize = Math.max(5, Math.floor((solutionSize * solDpi) / Math.max(cols, rows)));
      }

      for (let i = 0; i < shuffled.length; i++) {
        if (usedIndices.has(i)) continue;

        const firstItem = shuffled[i];
        const sampleProj = new NonogramProject(firstItem);
        const firstMaxDim = Math.max(sampleProj.gridData.length, (sampleProj.gridData[0]?.length || 15));
        const { cols: firstCols, rows: firstRows } = sampleProj.getGridDimensions();

        let gridCols = 1;
        let gridRows = 1;
        if (firstMaxDim <= 15) { 
            gridCols = 2; 
            gridRows = 2; 
        } else if (firstMaxDim <= 20) { 
            gridCols = 1; 
            gridRows = 2; 
        }

        const puzzlesPerPage = gridCols * gridRows;
        const batchSpacingX = 0.5;
        let batchSpacingY = (gridRows > 2) ? 0.6 : 0.5;

        // Tidy alignment fix: add extra spacing for color legends in multi-up layouts
        const hasColor = targetItems.some(item => item.isColorMode);
        if (puzzlesPerPage > 1 && hasColor) {
            batchSpacingY = 0.75; // Increased buffer for legends
        }

        const colWidth = (effectiveUsableWidth - (gridCols - 1) * batchSpacingX) / gridCols;
        
        const batchIndices = [i];
        usedIndices.add(i);

        if (puzzlesPerPage > 1) {
          for (let j = i + 1; j < shuffled.length; j++) {
            if (usedIndices.has(j)) continue;
            if (batchIndices.length >= puzzlesPerPage) break;

            const nextItem = shuffled[j];
            const nextProj = new NonogramProject(nextItem);
            const { cols: nextCols, rows: nextRows } = nextProj.getGridDimensions();

            const sameBucket = (firstCols === nextCols && firstRows === nextRows);

            if (sameBucket) {
              batchIndices.push(j);
              usedIndices.add(j);
            }
          }
        }

        if (pagesCreated > 0) pdf.addPage();
        pagesCreated++;

        const localLimitY = (puzzlesPerPage === 1) ? (limitY - 0.7) : limitY;
        NonogramExporter.drawPageDecorations(pdf, bookWidth, bookHeight, marginL, marginR, marginT, marginB, (puzzlesPerPage === 1));

        // (Page divider lines removed)

        let headerOffset = 0;
        const labelRoom = 0.4;

        const batchData = [];
        for (let b = 0; b < batchIndices.length; b++) {
          const idx = batchIndices[b];
          const item = shuffled[idx];
          const project = new NonogramProject(item);
          const { cols, rows } = project.getGridDimensions();
          const dimKey = `${cols}x${rows}`;
          const globalMax = folderDimensionMaxes[dimKey];

          const renderer = new NonogramRenderer(document.createElement('canvas'), project);

          let puzzleWidth = colWidth;
          if (puzzlesPerPage === 2) {
            puzzleWidth = Math.min(colWidth, usableWidth - 2.8);
          }

          const puzzleCanvas = renderer.renderCroppedExport('puzzle', puzzleDpi, puzzleWidth, globalMax.maxRow, globalMax.maxCol, globalMax.puzzleCellSize);
          
          // Use exact physical cell size mapping to prevent stretching
          let finalWidth = puzzleCanvas.width / puzzleDpi;
          let finalHeight = puzzleCanvas.height / puzzleDpi;

          const maxPuzzleHeight = (localLimitY - vInset - (marginT + vInset) - headerOffset - (gridRows - 1) * batchSpacingY) / gridRows - labelRoom;
          if (finalHeight > maxPuzzleHeight) {
            const scale = maxPuzzleHeight / finalHeight;
            finalHeight = maxPuzzleHeight;
            finalWidth = finalWidth * scale;
          }

          solutions.push(item);
          batchData.push({
            canvas: puzzleCanvas,
            width: finalWidth,
            height: finalHeight,
            puzzleNumber: solutions.length,
            name: project.name || 'Untitled',
            project: project
          });

          if (btnElement) {
            const percent = Math.round((solutions.length / shuffled.length) * 100);
            btnElement.innerHTML = `<span style="font-size:10px; font-weight:bold; width:100%; text-align:center;">${percent}%</span>`;
          }
          await yieldToMain();
        }

        const rowHeightsPlusLabels = [];
        for (let r = 0; r < gridRows; r++) {
          let maxH = 0;
          for (let c = 0; c < gridCols; c++) {
            const bIdx = r * gridCols + c;
            if (bIdx < batchData.length) {
              maxH = Math.max(maxH, batchData[bIdx].height + labelRoom);
            }
          }
          if (maxH > 0) rowHeightsPlusLabels.push(maxH);
        }

        const totalBlockHeight = rowHeightsPlusLabels.reduce((sum, h) => sum + h, 0) + (rowHeightsPlusLabels.length - 1) * batchSpacingY;
        const startY = (marginT + vInset) + headerOffset + Math.max(0, ((localLimitY - vInset) - (marginT + vInset) - headerOffset - totalBlockHeight) / 2);

        let currentY = startY;
        for (let r = 0; r < rowHeightsPlusLabels.length; r++) {
          const rowH = rowHeightsPlusLabels[r];
          for (let c = 0; c < gridCols; c++) {
            const bIdx = r * gridCols + c;
            if (bIdx >= batchData.length) continue;

            const data = batchData[bIdx];
            let edge;
            if (gridCols === 1) {
              if (puzzlesPerPage === 1) {
                edge = marginL + hInset + (effectiveUsableWidth - data.width) / 2;
              } else {
                const pageIndex = Math.floor((data.puzzleNumber - 1) / 2);
                const isTop = (data.puzzleNumber - 1) % 2 === 0;
                let isRightAligned;
                if (pageIndex % 2 === 0) { isRightAligned = isTop; }  // recto: top-RIGHT, bottom-LEFT
                else { isRightAligned = !isTop; }                      // verso: top-LEFT, bottom-RIGHT
                edge = isRightAligned ? (bookWidth - marginR - hInset - data.width) : (marginL + hInset);
                if (puzzlesPerPage === 2) {
                  const palette = (data.project && data.project.isColorMode && data.project.palette && Object.keys(data.project.palette).length > 2) ? data.project.palette : null;
                  NonogramExporter.drawPuzzleMetadataBeside(pdf, edge, currentY, data.width, data.height, !isRightAligned, bookWidth, marginR, palette);
                }
              }
            } else {
              const cellX = marginL + hInset + c * (colWidth + batchSpacingX);
              edge = cellX + (colWidth - data.width) / 2;
            }

            pdf.setFontSize(11);
            pdf.setFont(undefined, 'bold');
            pdf.setTextColor(0, 0, 0);
            const labelY = currentY + 0.15;
            const labelCenterX = edge + data.width / 2;
            pdf.text(`Puzzle ${data.puzzleNumber}`, labelCenterX, labelY, { align: 'center', baseline: 'middle' });
            pdf.setFont(undefined, 'normal');
            
            const imgData = data.canvas.toDataURL('image/png');
            pdf.addImage(imgData, 'PNG', edge, currentY + labelRoom, data.width, data.height, undefined, 'FAST');

            if (puzzlesPerPage !== 2) {
                if (data.project && data.project.isColorMode && data.project.palette && Object.keys(data.project.palette).length > 2) {
                    NonogramExporter.drawColorLegend(pdf, data.project.palette, edge, currentY + labelRoom + data.height + 0.05, data.width);
                }
            }
          }
          currentY += rowH + batchSpacingY;
        }
      }

      if (solutions.length > 0) {
        const solCols = 2;
        const gapX = 0.8;
        const gapY = 0.12;
        const labelRoom = 0.14;
        const nameRoom = 0.18;
        const solHInset = 0.05;
        const solVInset = 0.05;
        const availW = bookWidth - marginL - marginR - (solHInset * 2);
        const availH = (limitY - solVInset) - (marginT + solVInset);

        for (let start = 0; start < solutions.length; ) {
          const solRows = 3; // Standardized 6-up (3 rows × 2 cols) for all puzzle sizes

          const itemsPerPage = solCols * solRows;
          const slotW = (availW - (solCols - 1) * gapX) / solCols;
          const slotH = (availH - (solRows - 1) * gapY) / solRows;
          const maxSolHeight = slotH - labelRoom - nameRoom;

          pdf.addPage();
          NonogramExporter.drawPageDecorations(pdf, bookWidth, bookHeight, marginL, marginR, marginT, marginB, false);
          
          const batch = solutions.slice(start, Math.min(start + itemsPerPage, solutions.length));
          const numRowsOnPage = Math.ceil(batch.length / solCols);

          // Calculate exact row heights and cache rendering data to prevent collisions and avoid double-rendering
          const rowHeights = [];
          const rowDataCache = [];
          
          for (let r = 0; r < numRowsOnPage; r++) {
            let maxH = 0;
            const rowItems = [];
            
            for (let c = 0; c < solCols; c++) {
              const bIdx = r * solCols + c;
              if (bIdx < batch.length) {
                const item = batch[bIdx];
                const project = new NonogramProject(item);
                project.computeClues();
                const { cols: pCols, rows: pRows } = project.getGridDimensions();
                
                const renderer = new NonogramRenderer(document.createElement('canvas'), project);

                // Calculate cell size directly based on slot boundaries without clue stacks
                const solutionSize = Math.min(slotW, maxSolHeight);
                const dynamicSolCellSize = Math.max(5, Math.floor((solutionSize * solDpi) / Math.max(pCols, pRows)));

                const sCanvas = renderer.renderCroppedExport('solution', solDpi, slotW, null, null, dynamicSolCellSize);
                
                // Scale up proportionally inside the target square slot
                let sWidth = solutionSize;
                let sHeight = solutionSize;
                if (pCols > pRows) {
                  sHeight = solutionSize * (pRows / pCols);
                } else if (pRows > pCols) {
                  sWidth = solutionSize * (pCols / pRows);
                }
                
                rowItems.push({
                  canvas: sCanvas,
                  width: sWidth,
                  height: sHeight,
                  project: project,
                  puzzleNumber: start + bIdx + 1
                });
                
                maxH = Math.max(maxH, sHeight);
              }
            }
            rowHeights.push(maxH);
            rowDataCache.push(rowItems);
          }

          const totalBlockH = rowHeights.reduce((sum, h) => sum + h, 0) + numRowsOnPage * (labelRoom + nameRoom) + (numRowsOnPage - 1) * gapY;
          const startY = (marginT + solVInset) + Math.max(0, (availH - totalBlockH) / 2);
          
          const totalW = 2 * slotW + gapX;
          const layoutStartX = marginL + solHInset + (availW - totalW) / 2;

          let currentY = startY;
          for (let r = 0; r < numRowsOnPage; r++) {
            const rowH = rowHeights[r];
            const actualRowH = labelRoom + rowH + nameRoom;
            const rowItems = rowDataCache[r];
            
            for (let c = 0; c < rowItems.length; c++) {
              const data = rowItems[c];
              const imgX = layoutStartX + c * (slotW + gapX);
              const gridCenterX = imgX + slotW / 2;
              const sX = imgX + (slotW - data.width) / 2;
              const sY = currentY + labelRoom + (maxSolHeight - data.height) / 2;

              pdf.setFontSize(8);
              pdf.setFont(undefined, 'bold');
              pdf.text(`Puzzle ${data.puzzleNumber}`, gridCenterX, currentY + 0.12, { align: 'center' });
              
              const sImgData = data.canvas.toDataURL('image/png');
              pdf.addImage(sImgData, 'PNG', sX, sY, data.width, data.height, undefined, 'FAST');
              
              pdf.setFontSize(8);
              pdf.setFont(undefined, 'normal');
              pdf.text(data.project.name || 'Untitled', gridCenterX, currentY + labelRoom + maxSolHeight + 0.12, { align: 'center' });

              if (btnElement) {
                const totalItems = targetItems.length + solutions.length;
                const currentProgress = targetItems.length + data.puzzleNumber;
                const percent = Math.round((currentProgress / totalItems) * 100);
                btnElement.innerHTML = `<span style="font-size:10px; font-weight:bold; width:100%; text-align:center;">${percent}%</span>`;
              }
            }
            currentY += actualRowH + gapY;
            await yieldToMain();
          }
          start += batch.length;
        }
      }

      const safeFolderName = folderName.replace(/[^a-z0-9]/gi, '_');
      pdf.save(`KDP_${safeFolderName}_${new Date().toISOString().split('T')[0]}.pdf`);
      if (btnElement) {
        btnElement.innerHTML = originalHtml;
        btnElement.disabled = false;
      }
    } catch (err) {
      console.error('Failed to export Nonogram PDF:', err);
      alert('Failed to generate PDF. Check console for details.');
      if (btnElement) {
        btnElement.innerHTML = originalHtml;
        btnElement.disabled = false;
      }
    }
  }

  async switchWorkspace(id) {
    storage.setActiveWorkspaceId(id);
    this.activeFolderId = 'all';
    localStorage.setItem('kdp_active_folder_id', 'all');
    await this.loadData();
    this.render();
  }

  switchFolder(id) {
    this.activeFolderId = id;
    localStorage.setItem('kdp_active_folder_id', id);
    this.render();
  }

  async createNewWorkspace(type) {
    const input = document.getElementById('workspaceNameInput');
    const name = input ? input.value.trim() || 'Untitled Workspace' : 'Untitled Workspace';

    this.hideModeModal();
    const { Project } = await import('./models/Project.js');

    let wsData = { name, type, workspaceName: name, workspaceType: type };
    if (type === 'pixelreveal') {
      wsData = {
        ...wsData,
        gridSize: '30x30',
        bookSize: '8.5x11',
        gridData: Array(30).fill(0).map(() => Array(30).fill(0)),
        mode: 'mono',
        shadeCount: 6,
        title: '',
        collectionId: null
      };
    }
    if (type === 'nonogram') {
      wsData = {
        ...wsData,
        gridSize: '15x15',
        bookSize: '8.5x11',
        gridData: Array(15).fill(0).map(() => Array(15).fill(0)),
        rowClues: [],
        colClues: [],
        difficulty: 'medium',
        title: '',
        collectionId: null
      };
    }

    const ws = new Project(wsData);
    await storage.saveWorkspace(ws.toJSON());
    await this.loadData();
    await this.switchWorkspace(ws.id);
  }

  showNewFolderInput() {
    const container = document.getElementById('folderList');
    if (!container) return;

    // Remove existing if any
    const existing = container.querySelector('.new-folder-input-container');
    if (existing) existing.remove();

    const template = document.getElementById('newFolderTemplate');
    const clone = template.content.cloneNode(true);

    container.prepend(clone);
    const input = document.getElementById('newFolderName');
    input.focus();

    const confirmBtn = document.getElementById('confirmNewFolder');

    confirmBtn.onclick = async () => {
      const name = input.value.trim();
      if (name) {
        try {
          confirmBtn.disabled = true;
          confirmBtn.textContent = 'Saving...';

          await storage.saveFolder({ name });
          await this.loadData();
          this.render();
        } catch (error) {
          console.error('[Dashboard] Create folder failed:', error);
          alert('Failed to create folder: ' + error.message);
          confirmBtn.disabled = false;
          confirmBtn.textContent = 'Create';
        }
      }
    };

    document.getElementById('cancelNewFolder').onclick = () => {
      const el = container.querySelector('.new-folder-input-container');
      if (el) el.remove();
    };

    input.onkeydown = (e) => {
      if (e.key === 'Enter') document.getElementById('confirmNewFolder').click();
      if (e.key === 'Escape') document.getElementById('cancelNewFolder').click();
    };
  }

  async render() {
    this.renderWorkspaces();
    this.renderSidebar();
    this.renderGrid();
    this.updateStats();
    this.renderBulkActionsBar();
    this.renderToolsVisibility();
  }

  renderToolsVisibility() {
    const activeWsId = storage.getActiveWorkspaceId();
    const ws = this.workspaces.find(w => w.id === activeWsId) || this.workspaces[0];
    const type = ws ? ws.workspaceType : 'pixel';

    const alphaToggle = document.getElementById('forceAlphanumericToggle')?.closest('.tool-checkbox');
    const bulkExportBtn = document.getElementById('bulkExportBtn');
    const bulkPdfBtn = document.getElementById('bulkPdfBtn');
    const revalidateBtn = document.getElementById('revalidateAllBtn');

    // Default hiding scheme based on type
    if (type === 'nonogram') {
      if (alphaToggle) alphaToggle.style.display = 'none';
      if (bulkExportBtn) bulkExportBtn.style.display = 'none';
      if (bulkPdfBtn) {
        bulkPdfBtn.style.display = 'flex';
        const bulkPdfText = document.getElementById('bulkPdfText');
        if (bulkPdfText) bulkPdfText.innerText = 'KDP Full Book (All Folders)';
      }
      if (revalidateBtn) revalidateBtn.style.display = 'flex';

      // Splitting Buttons
      const vol1Btn = document.getElementById('exportVol1Btn');
      const vol2Btn = document.getElementById('exportVol2Btn');
      if (vol1Btn) vol1Btn.style.display = 'flex';
      if (vol2Btn) vol2Btn.style.display = 'flex';
    } else if (type === 'vector') {
      if (alphaToggle) alphaToggle.style.display = 'none';
      if (bulkExportBtn) bulkExportBtn.style.display = 'none';
      if (bulkPdfBtn) bulkPdfBtn.style.display = 'none';
      if (revalidateBtn) revalidateBtn.style.display = 'none';
      
      const vol1Btn = document.getElementById('exportVol1Btn');
      const vol2Btn = document.getElementById('exportVol2Btn');
      if (vol1Btn) vol1Btn.style.display = 'none';
      if (vol2Btn) vol2Btn.style.display = 'none';
    } else {
      // Pixel mode (Default)
      if (alphaToggle) alphaToggle.style.display = 'flex';
      if (bulkExportBtn) bulkExportBtn.style.display = 'flex';
      if (bulkPdfBtn) bulkPdfBtn.style.display = 'flex';
      if (revalidateBtn) revalidateBtn.style.display = 'none';

      const vol1Btn = document.getElementById('exportVol1Btn');
      const vol2Btn = document.getElementById('exportVol2Btn');
      if (vol1Btn) vol1Btn.style.display = 'none';
      if (vol2Btn) vol2Btn.style.display = 'none';
    }
  }

  updateStats() {
    const designsEl = document.getElementById('statDesigns');
    const foldersEl = document.getElementById('statFolders');
    const updatedEl = document.getElementById('statLastUpdated');

    if (designsEl) designsEl.textContent = this.collections.length;
    if (foldersEl) foldersEl.textContent = this.folders.length;
    if (updatedEl) {
      if (this.collections.length > 0) {
        const latest = this.collections.reduce((a, b) => {
          return new Date(a.updatedAt || 0) > new Date(b.updatedAt || 0) ? a : b;
        });
        const d = new Date(latest.updatedAt);
        const diffMins = Math.floor((Date.now() - d) / 60000);
        if (diffMins < 1) updatedEl.textContent = 'Just now';
        else if (diffMins < 60) updatedEl.textContent = `${diffMins}m ago`;
        else if (diffMins < 1440) updatedEl.textContent = `${Math.floor(diffMins / 60)}h ago`;
        else updatedEl.textContent = d.toLocaleDateString();
      } else {
        updatedEl.textContent = '—';
      }
    }
  }

  renderWorkspaces() {
    const list = document.getElementById('workspaceList');
    if (!list) return;

    const activeId = storage.getActiveWorkspaceId();
    list.innerHTML = '';

    this.workspaces.forEach(ws => {
      let iconHtml = '';
      if (ws.workspaceType === 'vector') iconHtml = '🔶 ';
      else if (ws.workspaceType === 'nonogram') iconHtml = '🟩 ';
      else if (ws.workspaceType === 'pixelreveal') iconHtml = '🔳 ';
      else iconHtml = '🟦 ';

      const item = document.createElement('div');
      item.className = `workspace-item ${ws.id === activeId ? 'active' : ''}`;

      const isDefault = ws.id === 'workspace_main';

      item.innerHTML = `
        <span style="display:flex; align-items:center; gap:8px;">${iconHtml} ${this.escapeHtml(ws.workspaceName || ws.name || 'Untitled Workspace')}</span>
        ${!isDefault ? `
          <div class="workspace-actions">
            <button class="icon-btn danger btn-delete-workspace" data-id="${ws.id}" title="Delete Workspace">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <polyline points="3 6 5 6 21 6"></polyline>
                <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
              </svg>
            </button>
          </div>
        ` : ''}
      `;

      item.onclick = (e) => {
        if (!e.target.closest('.btn-delete-workspace')) {
          this.switchWorkspace(ws.id);
        }
      };

      const delBtn = item.querySelector('.btn-delete-workspace');
      if (delBtn) {
        delBtn.onclick = async (e) => {
          e.stopPropagation();
          const confirmed = confirm(`Are you sure you want to delete the workspace "${ws.workspaceName || ws.name}"?\n\nThis will permanently delete ALL designs and folders inside this workspace. This action cannot be undone.`);

          if (confirmed) {
            try {
              await storage.deleteWorkspace(ws.id);

              // If we deleted the active workspace, switch to main
              if (ws.id === activeId) {
                storage.setActiveWorkspaceId('workspace_main');
              }

              await this.loadData();
              this.render();
            } catch (error) {
              console.error('[Dashboard] Workspace deletion failed:', error);
              alert('Failed to delete workspace. Check console for details.');
            }
          }
        };
      }

      list.appendChild(item);
    });
  }

  renderSidebar() {
    const folderList = document.getElementById('folderList');
    if (!folderList) return;

    folderList.innerHTML = '';

    // Unsorted Folder Item
    const unsortedCount = this.collections.filter(c => !c.folderId).length;
    const unsortedActive = this.activeFolderId === 'unsorted';
    const unsortedItem = document.createElement('div');
    unsortedItem.className = `folder-item ${unsortedActive ? 'active' : ''}`;
    unsortedItem.innerHTML = `
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/>
      </svg>
      <span>Unsorted</span>
      <span class="item-count">${unsortedCount}</span>
      <div class="folder-actions" style="margin-left: auto; display: flex;">
        <button class="icon-btn btn-batch-import" data-id="unsorted" title="Batch Import PNGs into Unsorted">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <polyline points="16 16 12 12 8 16"/><line x1="12" y1="12" x2="12" y2="21"/>
            <path d="M20.39 18.39A5 5 0 0 0 18 9h-1.26A8 8 0 1 0 3 16.3"/>
          </svg>
        </button>
        <button class="icon-btn btn-export-folder" data-id="unsorted" title="Export to KDP PDF">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
            <polyline points="14 2 14 8 20 8" />
            <line x1="16" y1="13" x2="8" y2="13" />
            <line x1="16" y1="17" x2="8" y2="17" />
          </svg>
        </button>
      </div>
    `;
    unsortedItem.onclick = (e) => {
      if (!e.target.closest('.btn-export-folder') && !e.target.closest('.btn-batch-import')) {
        this.switchFolder('unsorted');
      }
    };

    // Wire unsorted batch import
    const unsortedBatchBtn = unsortedItem.querySelector('.btn-batch-import');
    if (unsortedBatchBtn) {
      unsortedBatchBtn.onclick = (e) => {
        e.stopPropagation();
        this.handleBatchImport(null, 'Unsorted');
      };
    }

    // Wire unsorted export
    const unsortedExportBtn = unsortedItem.querySelector('.btn-export-folder');
    if (unsortedExportBtn) {
      unsortedExportBtn.onclick = (e) => {
        e.stopPropagation();
        this.handleFolderKDPExport('unsorted', 'Unsorted', unsortedExportBtn);
      };
    }

    folderList.appendChild(unsortedItem);

    // Custom Folders
    this.folders.forEach(folder => {
      const count = this.collections.filter(c => c.folderId === folder.id).length;
      const active = this.activeFolderId === folder.id;
      const item = document.createElement('div');
      item.className = `folder-item ${active ? 'active' : ''}`;
      item.innerHTML = `
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/>
        </svg>
        <span>${this.escapeHtml(folder.name)}</span>
        <span class="item-count">${count}</span>
        <div class="folder-actions">
          <button class="icon-btn btn-batch-import" data-id="${folder.id}" title="Batch Import PNGs into this folder">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <polyline points="16 16 12 12 8 16"/><line x1="12" y1="12" x2="12" y2="21"/>
              <path d="M20.39 18.39A5 5 0 0 0 18 9h-1.26A8 8 0 1 0 3 16.3"/>
            </svg>
          </button>
          <button class="icon-btn btn-export-folder" data-id="${folder.id}" title="Export to KDP PDF">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
              <polyline points="14 2 14 8 20 8" />
              <line x1="16" y1="13" x2="8" y2="13" />
              <line x1="16" y1="17" x2="8" y2="17" />
            </svg>
          </button>
          <button class="icon-btn btn-rename-folder" data-id="${folder.id}" title="Rename Folder">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path>
              <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path>
            </svg>
          </button>
          <button class="icon-btn danger btn-delete-folder" data-id="${folder.id}" title="Delete Folder">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <polyline points="3 6 5 6 21 6"></polyline>
              <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
            </svg>
          </button>
        </div>
      `;
      item.onclick = (e) => {
        if (!e.target.closest('.btn-delete-folder') && !e.target.closest('.btn-rename-folder') &&
            !e.target.closest('.btn-export-folder') && !e.target.closest('.btn-batch-import')) {
          this.switchFolder(folder.id);
        }
      };

      const batchImportBtn = item.querySelector('.btn-batch-import');
      if (batchImportBtn) {
        batchImportBtn.onclick = (e) => {
          e.stopPropagation();
          this.handleBatchImport(folder.id, folder.name);
        };
      }

      const exportBtn = item.querySelector('.btn-export-folder');
      if (exportBtn) {
        exportBtn.onclick = (e) => {
          e.stopPropagation();
          this.handleFolderKDPExport(folder.id, folder.name, exportBtn);
        };
      }

      const delBtn = item.querySelector('.btn-delete-folder');
      delBtn.onclick = async (e) => {
        e.stopPropagation();
        if (confirm(`Delete folder "${folder.name}" and ALL designs inside? This cannot be undone.`)) {
          await storage.deleteFolder(folder.id);
          if (this.activeFolderId === folder.id) this.activeFolderId = 'all';
          await this.loadData();
          this.render();
        }
      };

      const renameBtn = item.querySelector('.btn-rename-folder');
      renameBtn.onclick = (e) => {
        e.stopPropagation();
        this.enableTitleEditing(folder, 'folder');
      };

      folderList.appendChild(item);
    });

    // Update main nav active state
    const navAll = document.getElementById('navAll');
    if (navAll) {
      navAll.classList.toggle('active', this.activeFolderId === 'all');

      // Update All Designs count
      let allCountSpan = navAll.querySelector('.item-count');
      if (!allCountSpan) {
        allCountSpan = document.createElement('span');
        allCountSpan.className = 'item-count';
        navAll.appendChild(allCountSpan);
      }
      allCountSpan.innerText = this.collections.length;
    }
  }

  renderGrid() {
    const grid = document.getElementById('projectsGrid');
    if (!grid) return;

    if (this.presentationMode) {
      grid.classList.add('presentation-mode');
    } else {
      grid.classList.remove('presentation-mode');
    }

    let filteredData = this.collections;
    if (this.activeFolderId === 'unsorted') {
      filteredData = this.collections.filter(c => !c.folderId);
    } else if (this.activeFolderId !== 'all') {
      filteredData = this.collections.filter(c => c.folderId === this.activeFolderId);
    }

    // Apply search filter
    if (this.searchQuery) {
      filteredData = filteredData.filter(c => (c.name || '').toLowerCase().includes(this.searchQuery));
    }

    // Apply type filter
    if (this.activeTypeFilter !== 'all') {
      filteredData = filteredData.filter(c => {
        const type = c.type || 'pixel';
        return type === this.activeTypeFilter;
      });
    }

    // Apply sorting
    const difficultyMap = { 'expert': 4, 'hard': 3, 'medium': 2, 'easy': 1, 'unknown': 0 };
    filteredData.sort((a, b) => {
      if (this.sortBy === 'updated_desc') return new Date(b.updatedAt) - new Date(a.updatedAt);
      if (this.sortBy === 'created_desc') return new Date(b.createdAt) - new Date(a.createdAt);
      if (this.sortBy === 'name_asc') return (a.name || '').localeCompare(b.name || '');

      if (this.sortBy === 'timeout') {
        const isTimeoutA = (a.validationState === 'timeout' || a.unique === 'timeout') ? 1 : 0;
        const isTimeoutB = (b.validationState === 'timeout' || b.unique === 'timeout') ? 1 : 0;
        if (isTimeoutA !== isTimeoutB) return isTimeoutB - isTimeoutA;
        return new Date(b.updatedAt) - new Date(a.updatedAt);
      }

      if (this.sortBy === 'difficulty_asc' || this.sortBy === 'difficulty_desc') {
        const getDiffLabel = (d) => (typeof d === 'string' ? d : (d?.difficultyLabel || 'unknown'));
        const diffA = difficultyMap[getDiffLabel(a.difficulty)] || 0;
        const diffB = difficultyMap[getDiffLabel(b.difficulty)] || 0;
        if (diffA !== diffB) {
          return this.sortBy === 'difficulty_asc' ? diffA - diffB : diffB - diffA;
        }
        return (a.name || '').localeCompare(b.name || '');
      }

      if (this.sortBy === 'size_asc' || this.sortBy === 'size_desc') {
        const getArea = (item) => {
          if (item.gridSize) {
            const [w, h] = item.gridSize.split('x').map(Number);
            return (w || 0) * (h || 0);
          }
          if (item.gridData && item.gridData.length) {
            return item.gridData.length * (item.gridData[0].length || 0);
          }
          return 0;
        };
        const areaA = getArea(a);
        const areaB = getArea(b);
        if (areaA !== areaB) {
          return this.sortBy === 'size_asc' ? areaA - areaB : areaB - areaA;
        }
        return (a.name || '').localeCompare(b.name || '');
      }

      if (this.sortBy === 'cluestack_asc' || this.sortBy === 'cluestack_desc') {
        const getClueStackSize = (item) => {
          if (item.type !== 'nonogram') return 0;
          const rows = item.isColorMode ? (item.rowColorClues || []) : (item.rowClues || []);
          const cols = item.isColorMode ? (item.colColorClues || []) : (item.colClues || []);
          
          const getRealClueCount = (line) => {
            if (!line || line.length === 0) return 0;
            if (line.length === 1) {
              const first = line[0];
              if (first === 0 || (first && first.count === 0)) return 0;
            }
            return line.length;
          };
          
          const maxRowClues = rows.reduce((max, r) => Math.max(max, getRealClueCount(r)), 0);
          const maxColClues = cols.reduce((max, c) => Math.max(max, getRealClueCount(c)), 0);
          return Math.max(maxRowClues, maxColClues);
        };
        const sizeA = getClueStackSize(a);
        const sizeB = getClueStackSize(b);
        if (sizeA !== sizeB) {
          return this.sortBy === 'cluestack_asc' ? sizeA - sizeB : sizeB - sizeA;
        }
        return (a.name || '').localeCompare(b.name || '');
      }
      return 0;
    });

    // Identify unique sizes for "Select by Size"
    const uniqueSizes = new Set();
    filteredData.forEach(item => {
      if (item.gridSize) uniqueSizes.add(item.gridSize);
      else if (item.gridData && item.gridData.length) {
        uniqueSizes.add(`${item.gridData[0].length || 0}x${item.gridData.length}`);
      }
    });
    const sortedSizes = Array.from(uniqueSizes).sort((a, b) => {
      const [wa, ha] = a.split('x').map(Number);
      const [wb, hb] = b.split('x').map(Number);
      return (wa * ha) - (wb * hb);
    });

    // Count by type for tab badges
    const allData = this.collections;
    const pixelCount = allData.filter(c => !c.type || c.type === 'pixel').length;
    const nonogramCount = allData.filter(c => c.type === 'nonogram').length;
    const vectorCount = allData.filter(c => c.type === 'vector').length;
    const pixelRevealCount = allData.filter(c => c.type === 'pixelreveal').length;

    // Type filter tabs
    const typeTabsHtml = `
      <div class="type-filter-tabs" id="typeFilterTabs">
        <button class="type-tab ${this.activeTypeFilter === 'all' ? 'active' : ''}" data-type="all">
          All <span class="tab-count">${allData.length}</span>
        </button>
        ${pixelCount > 0 ? `<button class="type-tab ${this.activeTypeFilter === 'pixel' ? 'active' : ''}" data-type="pixel">
          🟦 Pixel <span class="tab-count">${pixelCount}</span>
        </button>` : ''}
        ${nonogramCount > 0 ? `<button class="type-tab ${this.activeTypeFilter === 'nonogram' ? 'active' : ''}" data-type="nonogram">
          🟩 Nonogram <span class="tab-count">${nonogramCount}</span>
        </button>` : ''}
        ${vectorCount > 0 ? `<button class="type-tab ${this.activeTypeFilter === 'vector' ? 'active' : ''}" data-type="vector">
          🔶 Mandala <span class="tab-count">${vectorCount}</span>
        </button>` : ''}
        ${pixelRevealCount > 0 ? `<button class="type-tab ${this.activeTypeFilter === 'pixelreveal' ? 'active' : ''}" data-type="pixelreveal">
          🔳 Pixel Reveal <span class="tab-count">${pixelRevealCount}</span>
        </button>` : ''}
      </div>
    `;

    if (filteredData.length === 0) {
      const msg = this.searchQuery
        ? `No designs matching "${this.escapeHtml(this.searchQuery)}"`
        : (this.activeTypeFilter !== 'all' ? `No ${this.activeTypeFilter} designs yet` : (this.activeFolderId === 'all' ? 'Collection is empty' : 'No items in this folder'));
      grid.innerHTML = `
        ${typeTabsHtml}
        <div class="empty-state">
          <svg width="64" height="64" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
            <rect x="3" y="3" width="18" height="18" rx="2"/>
            <path d="M12 2L2 7l10 5 10-5-10-5z"/><path d="M2 17l10 5 10-5M2 12l10 5 10-5"/>
          </svg>
          <h3>${msg}</h3>
          <p>Create or move designs to see them here</p>
        </div>
      `;
    } else {
      grid.innerHTML = typeTabsHtml + filteredData.map((item, i) => this.renderCard(item, i)).join('');
      this.attachGridListeners();
    }

    // Wire type filter tabs
    document.querySelectorAll('.type-tab').forEach(tab => {
      tab.addEventListener('click', () => {
        this.activeTypeFilter = tab.dataset.type;
        this.render();
      });
    });

    // Wire Select All button
    const selectAllBtn = document.getElementById('selectAllBtn');
    if (selectAllBtn) {
      // Check if all filtered items are currently selected
      const allSelected = filteredData.length > 0 && filteredData.every(item => this.selectedIds.has(item.id));

      // Update button text/icon based on state
      if (allSelected) {
        selectAllBtn.innerHTML = `
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
            <line x1="9" y1="9" x2="15" y2="15" />
            <line x1="15" y1="9" x2="9" y2="15" />
          </svg>
          Deselect All
        `;
      } else {
        selectAllBtn.innerHTML = `
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
            <path d="M9 12l2 2 4-4" />
          </svg>
          Select All
        `;
      }

      selectAllBtn.onclick = () => {
        if (allSelected) {
          // Deselect everything
          filteredData.forEach(item => {
            this.selectedIds.delete(item.id);
            const card = document.querySelector(`.project-card[data-id="${item.id}"]`);
            if (card) card.classList.remove('selected');
          });
        } else {
          // Select everything in view
          filteredData.forEach(item => {
            this.selectedIds.add(item.id);
            const card = document.querySelector(`.project-card[data-id="${item.id}"]`);
            if (card) card.classList.add('selected');
          });
        }
        this.renderBulkActionsBar();
        // Re-render grid to update button state
        this.renderGrid();
      };
    }

    // Add Select by Size Dropdown logic
    const selectAllContainer = selectAllBtn?.parentElement;
    if (selectAllContainer && sortedSizes.length > 0) {
      // Remove existing dropdown if any
      const existing = document.getElementById('selectBySizeDropdown');
      if (existing) existing.remove();

      const dropdown = document.createElement('select');
      dropdown.id = 'selectBySizeDropdown';
      dropdown.className = 'sort-select';
      dropdown.style.minWidth = '140px';
      dropdown.style.height = '38px';
      dropdown.style.padding = '0 30px 0 12px';
      dropdown.style.fontSize = '12px';

      const defaultOpt = document.createElement('option');
      defaultOpt.value = '';
      defaultOpt.textContent = 'Select by size...';
      dropdown.appendChild(defaultOpt);

      sortedSizes.forEach(size => {
        const count = filteredData.filter(item => {
          if (item.gridSize) return item.gridSize === size;
          if (item.gridData && item.gridData.length) {
            return `${item.gridData[0].length || 0}x${item.gridData.length}` === size;
          }
          return false;
        }).length;

        const opt = document.createElement('option');
        opt.value = size;
        opt.textContent = `${size} (${count})`;
        dropdown.appendChild(opt);
      });

      dropdown.onchange = () => {
        const size = dropdown.value;
        if (!size) return;

        filteredData.forEach(item => {
          let itemSize = '';
          if (item.gridSize) itemSize = item.gridSize;
          else if (item.gridData && item.gridData.length) {
            itemSize = `${item.gridData[0].length || 0}x${item.gridData.length}`;
          }

          if (itemSize === size) {
            this.selectedIds.add(item.id);
            const card = document.querySelector(`.project-card[data-id="${item.id}"]`);
            if (card) card.classList.add('selected');
          }
        });

        this.renderBulkActionsBar();
        this.renderGrid();
      };

      // Insert after Select All button
      selectAllBtn.insertAdjacentElement('afterend', dropdown);
    }

    // Add Select by Validation Status Dropdown logic (for nonograms)
    if (selectAllContainer && nonogramCount > 0) {
      const existingStatus = document.getElementById('selectByStatusDropdown');
      if (existingStatus) existingStatus.remove();

      const statusDropdown = document.createElement('select');
      statusDropdown.id = 'selectByStatusDropdown';
      statusDropdown.className = 'sort-select';
      statusDropdown.style.minWidth = '140px';
      statusDropdown.style.height = '38px';
      statusDropdown.style.padding = '0 30px 0 12px';
      statusDropdown.style.fontSize = '12px';

      const defaultOptStatus = document.createElement('option');
      defaultOptStatus.value = '';
      defaultOptStatus.textContent = 'Select by validation...';
      statusDropdown.appendChild(defaultOptStatus);

      const statusOpts = ['unique', 'multiple', 'timeout', 'invalid', 'unvalidated'];
      const statusLabels = {
        'unique': 'Unique',
        'multiple': 'Multiple',
        'timeout': 'Timeout',
        'invalid': 'Invalid',
        'unvalidated': 'Unvalidated'
      };

      let hasOptions = false;
      statusOpts.forEach(status => {
        const count = filteredData.filter(item => {
           let vs = item.validationState || 'empty';
           if (vs === 'solvable_large') vs = 'multiple';
           if (vs === 'empty') vs = 'unvalidated';
           return vs === status;
        }).length;
        
        if (count > 0) {
          hasOptions = true;
          const opt = document.createElement('option');
          opt.value = status;
          opt.textContent = `${statusLabels[status]} (${count})`;
          statusDropdown.appendChild(opt);
        }
      });

      if (hasOptions) {
        statusDropdown.onchange = () => {
          const selStatus = statusDropdown.value;
          if (!selStatus) return;

          filteredData.forEach(item => {
            let vs = item.validationState || 'empty';
            if (vs === 'solvable_large') vs = 'multiple';
            if (vs === 'empty') vs = 'unvalidated';

            if (vs === selStatus) {
              this.selectedIds.add(item.id);
              const card = document.querySelector(`.project-card[data-id="${item.id}"]`);
              if (card) card.classList.add('selected');
            }
          });

          this.renderBulkActionsBar();
          this.renderGrid();
        };

        // Insert after size dropdown if it exists, otherwise after Select All
        const sizeDropdown = document.getElementById('selectBySizeDropdown');
        if (sizeDropdown) {
          sizeDropdown.insertAdjacentElement('afterend', statusDropdown);
        } else {
          selectAllBtn.insertAdjacentElement('afterend', statusDropdown);
        }
      }
    }

    // Update Header Text & Actions (Always show Workspace Name)
    const headerTitleContainer = document.getElementById('dashboardTitle');
    const headerSubtitle = document.getElementById('dashboardSubtitle');
    const activeWsId = storage.getActiveWorkspaceId();
    const currentWorkspace = this.workspaces.find(w => w.id === activeWsId);
    const isNonogramWS = currentWorkspace?.workspaceType === 'nonogram';
    const isFolderActive = this.activeFolderId !== 'all';

    const wsName = currentWorkspace ? (currentWorkspace.workspaceName || currentWorkspace.name) : 'All Designs';

    headerTitleContainer.innerHTML = `
      <span id="headerTitleText">${this.escapeHtml(wsName)}</span>
      <div class="dashboard-actions">
        ${(isNonogramWS && isFolderActive) ? `
          <button class="action-btn-header" id="revalidateFolderBtn" title="Re-validate Nonograms in this folder">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M21.5 2v6h-6M2 11.5a10 10 0 0 1 18.8-4.3M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
              <path d="M2.5 22v-6h6M22 12.5a10 10 0 0 1-18.8 4.2" />
            </svg>
            Re-validate Folder
          </button>
          <button class="action-btn-header danger" id="cleanFolderCluesBtn" title="Remove puzzles with clue stack > 20 in this folder">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <polyline points="3 6 5 6 21 6"></polyline>
              <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
              <line x1="10" y1="11" x2="10" y2="17"></line>
              <line x1="14" y1="11" x2="14" y2="17"></line>
            </svg>
            Remove >20 Clues
          </button>
        ` : ''}
        <button class="action-btn-header" id="renameWorkspaceBtn" title="Rename Workspace">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path>
            <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path>
          </svg>
        </button>
        ${activeWsId !== 'workspace_main' ? `
        <button class="action-btn-header danger" id="deleteWorkspaceBtn" title="Delete Workspace">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <polyline points="3 6 5 6 21 6"></polyline>
            <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
          </svg>
        </button>` : ''}
      </div>
    `;

    // Wire re-validate folder
    const revFolderBtn = document.getElementById('revalidateFolderBtn');
    if (revFolderBtn) {
      revFolderBtn.onclick = () => this.handleRevalidateFolder(this.activeFolderId);
    }

    // Wire clean folder clues
    const cleanFolderCluesBtn = document.getElementById('cleanFolderCluesBtn');
    if (cleanFolderCluesBtn) {
      cleanFolderCluesBtn.onclick = () => this.handleCleanFolderClues(this.activeFolderId);
    }

    // Wire workspace actions
    document.getElementById('renameWorkspaceBtn').onclick = () => this.enableTitleEditing(currentWorkspace, 'workspace');
    if (document.getElementById('deleteWorkspaceBtn')) {
      document.getElementById('deleteWorkspaceBtn').onclick = async () => {
        if (confirm(`Delete workspace "${wsName}"? All data inside will be lost.`)) {
          await storage.deleteWorkspace(activeWorkspaceId);
          await this.switchWorkspace('workspace_main');
        }
      };
    }

    // Update Subtitle based on Folder
    if (headerSubtitle) {
      if (this.activeFolderId === 'all') {
        headerSubtitle.innerText = 'All items in this workspace';
      } else if (this.activeFolderId === 'unsorted') {
        headerSubtitle.innerText = 'Unsorted Items';
      } else {
        const folder = this.folders.find(f => f.id === this.activeFolderId);
        headerSubtitle.innerText = folder ? `Folder: ${folder.name}` : 'Filtered Collection';
      }
    }
  }

  enableTitleEditing(item, type = 'folder') {
    const container = document.getElementById('dashboardTitle');
    const input = document.createElement('input');
    input.type = 'text';
    input.value = type === 'workspace' ? (item.workspaceName || item.name) : item.name;
    input.className = 'title-input';

    container.innerHTML = '';
    container.appendChild(input);
    input.focus();

    const save = async () => {
      const newName = input.value.trim();
      if (newName && newName !== item.name) {
        try {
          if (type === 'workspace') {
            await storage.renameWorkspace(item.id, newName);
          } else {
            await storage.renameFolder(item.id, newName);
          }
          await this.loadData();
        } catch (error) {
          console.error('Rename failed:', error);
          alert(`Failed to rename ${type}`);
        }
      }
      this.render();
    };

    input.onblur = save;
    input.onkeydown = (e) => {
      if (e.key === 'Enter') input.blur();
      if (e.key === 'Escape') this.render();
    };
  }

  renderCard(item, i = 0) {
    const updatedDate = new Date(item.updatedAt).toLocaleDateString();
    const isVector = item.type === 'vector';
    const isNonogram = item.type === 'nonogram';

    // Dimension display
    let dimensionText = '';
    if (isVector) {
      const regionCount = (item.regions && item.regions.length) || 0;
      dimensionText = `${regionCount} regions`;
    } else {
      const [width, height] = (item.gridSize || '31x41').split('x');
      dimensionText = `${width}×${height}`;
    }

    let clueStackMetaHtml = '';
    if (isNonogram) {
      const rows = item.isColorMode ? (item.rowColorClues || []) : (item.rowClues || []);
      const cols = item.isColorMode ? (item.colColorClues || []) : (item.colClues || []);
      
      const getRealClueCount = (line) => {
        if (!line || line.length === 0) return 0;
        if (line.length === 1) {
          const first = line[0];
          if (first === 0 || (first && first.count === 0)) return 0;
        }
        return line.length;
      };
      
      const maxRowClues = rows.reduce((max, r) => Math.max(max, getRealClueCount(r)), 0);
      const maxColClues = cols.reduce((max, c) => Math.max(max, getRealClueCount(c)), 0);
      const maxClues = Math.max(maxRowClues, maxColClues);
      
      clueStackMetaHtml = `
        <span class="project-meta-item" title="Max Clue Stack (Rows: ${maxRowClues}, Cols: ${maxColClues})">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <line x1="4" y1="6" x2="20" y2="6"/>
            <line x1="4" y1="12" x2="20" y2="12"/>
            <line x1="4" y1="18" x2="20" y2="18"/>
          </svg>
          Clues: ${maxClues}
        </span>`;
    }

    // Type badge & Validation Badge
    let typeBadge;
    let validationBadge = '';
    let difficultyBadge = '';

    if (isNonogram) {
      typeBadge = '<span class="type-badge type-nonogram">🟩 Nonogram</span>';

      const vs = item.validationState || 'empty';
      switch (vs) {
        case 'unique':
          validationBadge = '<span class="type-badge" style="background: rgba(30,200,80,0.2); color: #10b981;">✅ Unique</span>';
          break;
        case 'timeout':
          validationBadge = '<span class="type-badge" style="background: rgba(249,115,22,0.15); color: #f97316;">⏳ Timeout?</span>';
          break;
        case 'solvable_large':
        case 'multiple':
          validationBadge = '<span class="type-badge" style="background: rgba(245,158,11,0.15); color: #f59e0b;">⚠️ Multiple</span>';
          break;
        case 'invalid':
          validationBadge = '<span class="type-badge" style="background: rgba(220,50,50,0.2); color: #ef4444;">❌ Invalid</span>';
          break;
        case 'unvalidated':
        case 'empty':
        default:
          validationBadge = '';
          break;
      }

      let diff = item.difficulty;
      if (!diff) diff = 'medium'; // Default for nonograms
      if (typeof diff !== 'string') diff = diff.difficultyLabel || 'medium';

      if (diff) {
        let diffColor = '#9ca3af'; // default gray

        switch (diff.toLowerCase()) {
          case 'easy':
            diffColor = '#10b981'; // green
            break;
          case 'medium':
            diffColor = '#eab308'; // yellow/orange
            break;
          case 'hard':
            diffColor = '#f97316'; // orange
            break;
          case 'expert':
            diffColor = '#ef4444'; // red
            break;
        }

        const capDiff = diff.charAt(0).toUpperCase() + diff.slice(1);
        difficultyBadge = `
          <span class="project-meta-item" style="color: ${diffColor}; font-weight: 600;">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" style="margin-right: 4px;">
              <circle cx="12" cy="12" r="10"/>
              <circle cx="12" cy="12" r="6"/>
              <circle cx="12" cy="12" r="2"/>
            </svg>
            ${capDiff}
          </span>`;
      }

    } else if (isVector) {
      typeBadge = '<span class="type-badge type-vector">🔶 Vector</span>';
    } else if (item.type === 'pixelreveal') {
      typeBadge = '<span class="type-badge type-pixelreveal" style="background: rgba(245,158,11,0.15); color: #f59e0b;">🔳 Pixel Reveal</span>';
    } else {
      typeBadge = '<span class="type-badge type-pixel">🟦 Pixel</span>';
    }

    const thumbnailHtml = item.thumbnail
      ? `<img src="${item.thumbnail}" alt="${item.name}" class="project-thumbnail-img">`
      : `<div class="project-thumbnail-placeholder">
            <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
              ${isVector
        ? '<circle cx="12" cy="12" r="9"/><path d="M12 3v18M3 12h18" stroke-dasharray="3 3"/>'
        : '<rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/>'
      }
            </svg>
          </div>`;

    // Palette strip: show first 8 colors
    let paletteStripHtml = '';
    if (item.palette && item.palette.length > 0) {
      const colors = item.palette.slice(0, 8);
      paletteStripHtml = `<div class="card-palette-strip">${colors.map(c => `<div class="palette-color" style="background:${c.hex}"></div>`).join('')}</div>`;
    }

    let maxGridDimension = 60;
    if (item.gridSize) {
      const [gw, gh] = item.gridSize.split('x').map(Number);
      maxGridDimension = Math.max(gw || 60, gh || 60);
    }

    return `
      <div class="project-card ${this.selectedIds.has(item.id) ? 'selected' : ''}" data-id="${item.id}" style="--i:${i}">
        <div class="card-checkbox-wrapper">
          <div class="card-checkbox"></div>
        </div>
        <div class="project-thumbnail" style="--grid-max: ${maxGridDimension}">
          ${thumbnailHtml}
          <div class="badge-wrapper">
              ${typeBadge}
              ${validationBadge}
          </div>
        </div>
        ${paletteStripHtml}
        <div class="project-info">
          <h3 class="project-name">${this.escapeHtml(item.name)}</h3>
          <div class="project-meta">
            <span class="project-meta-item">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <rect x="3" y="3" width="18" height="18" rx="2"/>
              </svg>
              ${dimensionText}
            </span>
            ${clueStackMetaHtml}
            ${difficultyBadge ? difficultyBadge : `<span class="project-meta-item">Updated ${updatedDate}</span>`}
          </div>
          <div class="project-actions">
            <button class="project-action-btn" data-action="open">Open</button>
            <button class="project-action-btn" data-action="move">Move To...</button>
            <button class="project-action-btn danger" data-action="delete">Delete</button>
          </div>
        </div>
      </div>
    `;
  }

  attachGridListeners() {
    document.querySelectorAll('.project-card').forEach(card => {
      const id = card.dataset.id;

      // Card Selection via Checkbox
      const checkbox = card.querySelector('.card-checkbox-wrapper');
      if (checkbox) {
        checkbox.onclick = (e) => {
          e.stopPropagation();
          this.toggleSelection(id);
        };
      }

      card.addEventListener('click', (e) => {
        // If we are in multi-select mode, toggle instead of opening
        if (this.selectedIds.size > 0 && !e.target.closest('.project-action-btn') && !e.target.closest('.project-name')) {
          this.toggleSelection(id);
          return;
        }

        // Card Action Buttons
        const actionBtn = e.target.closest('.project-action-btn');
        if (actionBtn) {
          const action = actionBtn.dataset.action;
          if (action === 'open') this.loadFromCollection(id);
          else if (action === 'move') this.showMoveModal(id);
          else if (action === 'delete') this.deleteCollection(id);
          return;
        }

        if (!e.target.closest('.project-name') && !e.target.closest('.project-name-input')) {
          this.loadFromCollection(id);
        }
      });

      // Inline title editing
      const nameEl = card.querySelector('.project-name');
      if (nameEl) {
        nameEl.addEventListener('click', (e) => {
          e.stopPropagation();
          if (card.querySelector('.project-name-input')) return; // Already editing

          const currentName = nameEl.textContent;
          const input = document.createElement('input');
          input.type = 'text';
          input.value = currentName;
          input.className = 'project-name-input';
          nameEl.replaceWith(input);
          input.focus();
          input.select();

          const save = async () => {
            const newName = input.value.trim();
            if (newName && newName !== currentName) {
              try {
                const collection = await storage.getCollection(id);
                if (collection) {
                  collection.name = newName;
                  await storage.saveCollection(collection);
                  // Update local data too
                  const local = this.collections.find(c => c.id === id);
                  if (local) local.name = newName;
                }
              } catch (err) {
                console.error('Rename failed:', err);
              }
            }
            // Replace input back with h3
            const h3 = document.createElement('h3');
            h3.className = 'project-name';
            h3.textContent = newName || currentName;
            input.replaceWith(h3);
            // Re-attach click listener to the new h3
            h3.addEventListener('click', (ev) => {
              ev.stopPropagation();
              nameEl.click && this.attachGridListeners();
            });
          };

          input.addEventListener('blur', save);
          input.addEventListener('keydown', (ev) => {
            if (ev.key === 'Enter') { ev.preventDefault(); input.blur(); }
            if (ev.key === 'Escape') {
              input.value = currentName; // Reset
              input.blur();
            }
          });
        });
      }

      card.querySelectorAll('.project-action-btn').forEach(btn => {
        btn.addEventListener('click', async (e) => {
          e.stopPropagation();
          const action = btn.dataset.action;

          switch (action) {
            case 'open':
              await this.loadFromCollection(id);
              break;
            case 'move':
              await this.showMoveModal(id);
              break;
            case 'delete':
              await this.deleteCollection(id);
              break;
          }
        });
      });
    });
  }

  toggleSelection(id) {
    const card = document.querySelector(`.project-card[data-id="${id}"]`);
    if (this.selectedIds.has(id)) {
      this.selectedIds.delete(id);
      if (card) card.classList.remove('selected');
    } else {
      this.selectedIds.add(id);
      if (card) card.classList.add('selected');
    }
    this.renderBulkActionsBar(); // Only update the bar
  }

  renderBulkActionsBar() {
    const bar = document.getElementById('bulkActionsBar');
    const countEl = document.getElementById('selectionCount');
    if (!bar || !countEl) return;

    const count = this.selectedIds.size;
    countEl.innerText = count;

    if (count > 0) {
      bar.classList.add('active');
    } else {
      bar.classList.remove('active');
    }

    // Since we call this frequently without re-rendering the whole DOM, 
    // we should ensure listeners are only added once or clean them up.
    // The safest way is to clone and replace buttons if we need to change listeners,
    // but here the callback uses `Array.from(this.selectedIds)` dynamically,
    // so setting `onclick` repeatedly is safe and effectively updates it.
    const moveBtn = document.getElementById('bulkMoveBtn');
    const deleteBtn = document.getElementById('bulkDeleteBtn');
    const clearBtn = document.getElementById('clearSelectionBtn');
    const prReapplyBtn = document.getElementById('bulkPrReapplyBtn');

    if (moveBtn) moveBtn.onclick = () => this.showMoveModal(Array.from(this.selectedIds));
    if (deleteBtn) deleteBtn.onclick = () => this.deleteCollection(Array.from(this.selectedIds));
    if (clearBtn) clearBtn.onclick = () => {
      this.selectedIds.clear();
      document.querySelectorAll('.project-card.selected').forEach(card => card.classList.remove('selected'));
      this.renderBulkActionsBar();
    };

    // Show Re-apply button only in pixel reveal workspaces
    if (prReapplyBtn) {
      const activeWs = this.workspaces?.find(w => w.id === storage.getActiveWorkspaceId());
      const isPixelReveal = activeWs?.workspaceType === 'pixelreveal';
      prReapplyBtn.style.display = isPixelReveal ? '' : 'none';
      if (isPixelReveal) prReapplyBtn.onclick = () => this.handleBulkPixelRevealReapply();
    }
  }

  async handleBulkPixelRevealReapply() {
    const items = this.collections.filter(c => this.selectedIds.has(c.id) && c.type === 'pixelreveal');
    if (!items.length) return;

    const withData = items.filter(c => c.importSource || c.importLuma?.length);
    const noData   = items.length - withData.length;

    const opts = await this._promptBulkReapplySettings(withData.length, noData);
    if (!opts) return;

    const { PixelRevealProject }  = await import('./models/PixelRevealProject.js');
    const { PixelRevealImporter } = await import('./pixelreveal/PixelRevealImporter.js');

    this._showBatchProgressModal('Re-applying settings', withData.length);

    let succeeded = 0, failed = 0;
    for (let i = 0; i < withData.length; i++) {
      const item = withData[i];
      this._updateBatchProgress(i + 1, withData.length, item.name);
      try {
        const project = PixelRevealProject.fromJSON(item);
        // Use importSource when available (supports fit changes); fall back to luma-only
        if (item.importSource) {
          await PixelRevealImporter.reapplyFromSource(project, opts);
        } else {
          PixelRevealImporter.reapplyFromLuma(project, opts);
        }
        const thumb = await this._generatePixelRevealThumbnail(project);
        await storage.saveCollection({
          ...project.toJSON(),
          id:          item.id,
          collectionId: item.collectionId || item.id,
          folderId:    item.folderId,
          workspaceId: item.workspaceId,
          thumbnail:   thumb || item.thumbnail,
          createdAt:   item.createdAt,
          updatedAt:   new Date().toISOString()
        });
        succeeded++;
      } catch (err) {
        console.error('[BulkReapply] Failed:', item.name, err);
        failed++;
      }
      await new Promise(r => setTimeout(r, 0));
    }

    this._closeBatchProgressModal(succeeded, failed, 'Re-apply');
    await this.loadData();
    this.render();
  }

  async _promptBulkReapplySettings(count, skippedCount = 0) {
    return new Promise(resolve => {
      const overlay = document.createElement('div');
      overlay.style.cssText = `position:fixed;inset:0;z-index:9999;background:rgba(0,0,0,0.6);backdrop-filter:blur(4px);display:flex;align-items:center;justify-content:center;`;

      const inp = `width:100%;padding:7px 10px;border-radius:7px;box-sizing:border-box;background:var(--bg-input,#2a2a3e);border:1px solid var(--border,#444);color:var(--text-primary,#e2e8f0);font-size:13px;`;
      const lbl = `display:block;font-size:11px;font-weight:600;color:var(--text-muted,#94a3b8);margin-bottom:5px;text-transform:uppercase;letter-spacing:.04em;`;

      overlay.innerHTML = `
        <div style="background:var(--bg-card,#1e1e2e);border:1px solid var(--border,#333);border-radius:12px;padding:28px 32px;min-width:320px;max-width:380px;box-shadow:0 20px 60px rgba(0,0,0,0.5);font-family:var(--font-base,'Inter',sans-serif);color:var(--text-primary,#e2e8f0);">
          <h3 style="margin:0 0 6px;font-size:16px;font-weight:600;">⚙️ Bulk Re-apply Settings</h3>
          <p style="margin:0 0 ${skippedCount ? '8' : '20'}px;font-size:12px;color:var(--text-muted,#94a3b8);">
            Apply new settings to <strong>${count}</strong> design${count === 1 ? '' : 's'}.
          </p>
          ${skippedCount ? `<p style="margin:0 0 20px;font-size:11px;color:#f59e0b;">⚠ ${skippedCount} design${skippedCount===1?'':'s'} skipped — no stored luma (re-import to enable).</p>` : ''}

          <div style="margin-bottom:14px;">
            <label style="${lbl}">Fit</label>
            <select id="brFit" style="${inp}">
              <option value="contain" selected>Contain (letterbox)</option>
              <option value="cover">Cover (crop centre)</option>
            </select>
          </div>

          <div style="display:grid;grid-template-columns:1fr 1fr;gap:14px;margin-bottom:14px;">
            <div>
              <label style="${lbl}">White Cut</label>
              <select id="brWhiteCut" style="${inp}">
                <option value="0.04">4%</option>
                <option value="0.06">6%</option>
                <option value="0.08" selected>8%</option>
                <option value="0.10">10%</option>
                <option value="0.12">12%</option>
                <option value="0.15">15%</option>
                <option value="0.20">20%</option>
              </select>
            </div>
            <div>
              <label style="${lbl}">Gamma</label>
              <select id="brGamma" style="${inp}">
                <option value="0.8">0.8 lighter</option>
                <option value="1.0">1.0 linear</option>
                <option value="1.2" selected>1.2 standard</option>
                <option value="1.5">1.5 rich</option>
                <option value="2.0">2.0 dark</option>
              </select>
            </div>
          </div>

          <label style="display:flex;align-items:center;gap:8px;font-size:12px;margin-bottom:22px;cursor:pointer;">
            <input type="checkbox" id="brAutoContrast" checked style="width:14px;height:14px;">
            Auto-contrast <span style="color:var(--text-muted,#94a3b8);">(recommended)</span>
          </label>

          <div style="display:flex;gap:10px;justify-content:flex-end;">
            <button id="brCancel" style="padding:8px 18px;border-radius:8px;border:1px solid var(--border,#444);background:transparent;color:var(--text-muted,#94a3b8);cursor:pointer;font-size:13px;">Cancel</button>
            <button id="brConfirm" style="padding:8px 20px;border-radius:8px;border:none;background:var(--color-primary,#7c3aed);color:#fff;cursor:pointer;font-size:13px;font-weight:600;">Re-apply to ${count} →</button>
          </div>
        </div>`;

      document.body.appendChild(overlay);
      overlay.querySelector('#brCancel').onclick  = () => { overlay.remove(); resolve(null); };
      overlay.querySelector('#brConfirm').onclick = () => {
        resolve({
          fit:          overlay.querySelector('#brFit').value,
          whiteCutoff:  parseFloat(overlay.querySelector('#brWhiteCut').value),
          gamma:        parseFloat(overlay.querySelector('#brGamma').value),
          autoContrast: overlay.querySelector('#brAutoContrast').checked
        });
        overlay.remove();
      };
    });
  }

  async showMoveModal(itemIds) {
    // Convert single ID to array if needed
    const ids = Array.isArray(itemIds) ? itemIds : [itemIds];
    if (ids.length === 0) return;

    // Use the first item as a reference for existing folder/workspace
    const firstItem = this.collections.find(c => c.id === ids[0]);
    if (!firstItem) return;

    this.itemsToMove = ids; // Store the array of IDs to move
    const moveItemName = document.getElementById('moveItemName');
    if (moveItemName) {
      moveItemName.innerText = ids.length === 1 ? firstItem.name : `${ids.length} Selected Designs`;
    }

    const modalTitle = document.querySelector('#moveModal h3');
    if (modalTitle) {
      modalTitle.innerText = ids.length === 1 ? 'Move Design' : `Move ${ids.length} Designs`;
    }

    const modal = document.getElementById('moveModal');
    if (modal) modal.classList.remove('hidden');

    // 1. Load Workspaces
    const workspaceOptions = document.getElementById('moveWorkspaceOptions');
    if (workspaceOptions) {
      workspaceOptions.innerHTML = '';
      const workspaces = await storage.getAllWorkspaces();
      const activeWorkspaceId = storage.getActiveWorkspaceId();

      workspaces.forEach(ws => {
        const option = document.createElement('div');
        const isCurrentWorkspace = firstItem.workspaceId === ws.id;
        option.className = `move-option ${isCurrentWorkspace ? 'selected' : ''}`;
        option.innerHTML = `
          <span>${this.escapeHtml(ws.name || ws.workspaceName)}</span>
          <small style="opacity:0.6;font-size:10px;margin-left:8px;">${ws.id === 'workspace_main' ? '(Main)' : ''}</small>
        `;
        if (ws.id !== activeWorkspaceId) {
          option.onclick = () => this.executeMoveToWorkspace(ws.id);
        }
        workspaceOptions.appendChild(option);
      });
    }

    // 2. Load Folders
    const folderOptions = document.getElementById('moveFolderOptions');
    if (folderOptions) {
      folderOptions.innerHTML = '';

      // Unsorted option
      const unsortedOption = document.createElement('div');
      unsortedOption.className = `move-option ${firstItem.folderId === null ? 'selected' : ''}`;
      unsortedOption.innerText = 'Unsorted (Root)';
      unsortedOption.onclick = () => this.executeMoveToFolder(null);
      folderOptions.appendChild(unsortedOption);

      this.folders.forEach(folder => {
        const option = document.createElement('div');
        option.className = `move-option ${firstItem.folderId === folder.id ? 'selected' : ''}`;
        option.innerText = folder.name;
        option.onclick = () => this.executeMoveToFolder(folder.id);
        folderOptions.appendChild(option);
      });
    }
  }

  async executeMoveToFolder(folderId) {
    if (!this.itemsToMove || this.itemsToMove.length === 0) return;

    try {
      for (const id of this.itemsToMove) {
        await storage.updateItemFolder(id, folderId);
      }
      this.hideMoveModal();
      this.selectedIds.clear();
      await this.loadData();
      this.render();
    } catch (error) {
      console.error('Move to Folder Failed:', error);
      alert('Failed to move item(s) to folder.');
    }
  }

  async executeMoveToWorkspace(workspaceId) {
    if (!this.itemsToMove || this.itemsToMove.length === 0) return;

    try {
      for (const id of this.itemsToMove) {
        await storage.moveCollectionToWorkspace(id, workspaceId);
      }
      this.hideMoveModal();
      this.selectedIds.clear();
      await this.loadData();
      this.render();
    } catch (error) {
      console.error('Move to Workspace Failed:', error);
      alert('Failed to move item(s) to workspace.');
    }
  }

  hideMoveModal() {
    document.getElementById('moveModal')?.classList.add('hidden');
    this.itemsToMove = null;
  }

  async loadFromCollection(id) {
    const collection = this.collections.find(c => c.id === id);
    if (!collection) return;

    try {
      const activeWorkspaceId = storage.getActiveWorkspaceId();
      const currentWorkspace = await storage.getWorkspace(activeWorkspaceId);
      const isVector = collection.type === 'vector';
      const isNonogram = collection.type === 'nonogram';
      const isPixelReveal = collection.type === 'pixelreveal';

      let workspaceData;
      if (isPixelReveal) {
        workspaceData = {
          id: activeWorkspaceId,
          collectionId: collection.id,
          folderId: collection.folderId,
          type: 'pixelreveal',
          workspaceType: 'pixelreveal',
          workspaceName: currentWorkspace?.workspaceName || currentWorkspace?.name || 'Untitled Workspace',
          name: collection.name,
          gridSize: collection.gridSize || '30x30',
          bookSize: collection.bookSize || '8.5x11',
          gridData: JSON.parse(JSON.stringify(collection.gridData)),
          mode: collection.mode || 'mono',
          shadeCount: collection.shadeCount || 6,
          penColor: collection.penColor || '#000000',
          duoColors: collection.duoColors ? JSON.parse(JSON.stringify(collection.duoColors)) : ['#1d4ed8', '#dc2626'],
          levels: collection.levels ? JSON.parse(JSON.stringify(collection.levels)) : null,
          importLuma:   collection.importLuma   ? Array.from(collection.importLuma) : null,
          importSource: collection.importSource || null,
          importFit:    collection.importFit    || 'contain',
          cropAnchorX:  collection.cropAnchorX  ?? 0.5,
          cropAnchorY:  collection.cropAnchorY  ?? 0.5,
          title: collection.title || '',
          updatedAt: new Date().toISOString()
        };
      } else if (isNonogram) {
        // Nonogram project
        workspaceData = {
          id: activeWorkspaceId,
          collectionId: collection.id,
          folderId: collection.folderId,
          type: 'nonogram',
          workspaceName: currentWorkspace?.workspaceName || currentWorkspace?.name || 'Untitled Workspace',
          name: collection.name,
          gridSize: collection.gridSize || '15x15',
          bookSize: collection.bookSize || '8.5x11',
          gridData: JSON.parse(JSON.stringify(collection.gridData)),
          rowClues: collection.rowClues || [],
          colClues: collection.colClues || [],
          difficulty: collection.difficulty || 'medium',
          title: collection.title || '',
          isColorMode: collection.isColorMode || false,
          palette: collection.palette ? JSON.parse(JSON.stringify(collection.palette)) : null,
          rowColorClues: collection.rowColorClues ? JSON.parse(JSON.stringify(collection.rowColorClues)) : [],
          colColorClues: collection.colColorClues ? JSON.parse(JSON.stringify(collection.colColorClues)) : [],
          updatedAt: new Date().toISOString()
        };
      } else if (isVector) {
        // Vector project — copy vector-specific fields
        workspaceData = {
          id: activeWorkspaceId,
          collectionId: collection.id,
          folderId: collection.folderId,
          type: 'vector',
          workspaceName: currentWorkspace?.workspaceName || currentWorkspace?.name || 'Untitled Workspace',
          name: collection.name,
          bookSize: collection.bookSize || '8.5x11',
          palette: JSON.parse(JSON.stringify(collection.palette)),
          regions: JSON.parse(JSON.stringify(collection.regions || [])),
          layers: JSON.parse(JSON.stringify(collection.layers || [])),
          borderWidth: collection.borderWidth || 3,
          borderColor: collection.borderColor || '#000000',
          viewBox: collection.viewBox || { x: 0, y: 0, width: 800, height: 1035 },
          showNumbers: collection.showNumbers !== undefined ? collection.showNumbers : true,
          updatedAt: new Date().toISOString()
        };
      } else {
        // Pixel project — existing behavior
        workspaceData = {
          id: activeWorkspaceId,
          collectionId: collection.id,
          folderId: collection.folderId,
          type: 'pixel',
          workspaceName: currentWorkspace?.workspaceName || currentWorkspace?.name || 'Untitled Workspace',
          name: collection.name,
          gridSize: collection.gridSize,
          bookSize: collection.bookSize || '8.5x11',
          shape: collection.shape || 'square',
          strokeWidth: collection.strokeWidth || 0.02,
          palette: JSON.parse(JSON.stringify(collection.palette)),
          gridData: JSON.parse(JSON.stringify(collection.gridData)),
          currentColorIndex: 0,
          updatedAt: new Date().toISOString()
        };
      }

      await storage.saveWorkspace(workspaceData);

      // Build folder navigation context — snapshot the current folder's sorted order
      // so the editor can step prev/next through the same list the user sees here.
      try {
        const navFolderId = collection.folderId || 'unsorted';
        let folderItems = navFolderId === 'unsorted'
          ? this.collections.filter(c => !c.folderId)
          : this.collections.filter(c => c.folderId === navFolderId);

        // Apply the same sort the workspace grid is currently using
        const difficultyMap = { 'expert': 4, 'hard': 3, 'medium': 2, 'easy': 1, 'unknown': 0 };
        folderItems = [...folderItems].sort((a, b) => {
          if (this.sortBy === 'updated_desc') return new Date(b.updatedAt) - new Date(a.updatedAt);
          if (this.sortBy === 'created_desc') return new Date(b.createdAt) - new Date(a.createdAt);
          if (this.sortBy === 'name_asc') return (a.name || '').localeCompare(b.name || '');
          if (this.sortBy === 'timeout') {
            const isTimeoutA = (a.validationState === 'timeout' || a.unique === 'timeout') ? 1 : 0;
            const isTimeoutB = (b.validationState === 'timeout' || b.unique === 'timeout') ? 1 : 0;
            if (isTimeoutA !== isTimeoutB) return isTimeoutB - isTimeoutA;
            return new Date(b.updatedAt) - new Date(a.updatedAt);
          }
          if (this.sortBy === 'difficulty_asc' || this.sortBy === 'difficulty_desc') {
            const getDiffLabel = (d) => (typeof d === 'string' ? d : (d?.difficultyLabel || 'unknown'));
            const diffA = difficultyMap[getDiffLabel(a.difficulty)] || 0;
            const diffB = difficultyMap[getDiffLabel(b.difficulty)] || 0;
            if (diffA !== diffB) return this.sortBy === 'difficulty_asc' ? diffA - diffB : diffB - diffA;
            return (a.name || '').localeCompare(b.name || '');
          }
          if (this.sortBy === 'size_asc' || this.sortBy === 'size_desc') {
            const getArea = (item) => {
              if (item.gridSize) { const [w, h] = item.gridSize.split('x').map(Number); return (w||0)*(h||0); }
              return item.gridData?.length ? item.gridData.length * (item.gridData[0].length||0) : 0;
            };
            const areaA = getArea(a), areaB = getArea(b);
            if (areaA !== areaB) return this.sortBy === 'size_asc' ? areaA - areaB : areaB - areaA;
            return (a.name || '').localeCompare(b.name || '');
          }
          return 0;
        });

        const sortedIds = folderItems.map(c => c.id);
        const currentIndex = sortedIds.indexOf(collection.id);
        const folderName = navFolderId === 'unsorted'
          ? 'Unsorted'
          : (this.folders?.find(f => f.id === navFolderId)?.name || 'Folder');

        workspaceData.navFolderContext = { folderId: navFolderId, folderName, sortedIds, currentIndex };
        await storage.saveWorkspace(workspaceData);
      } catch (navErr) {
        console.warn('[Nav] Could not build folder context:', navErr);
      }

      const dest = isPixelReveal ? 'pixel-reveal-editor.html' : isNonogram ? 'nonogram-editor.html' : isVector ? 'vector-editor.html' : 'editor.html';
      window.location.href = dest;
    } catch (error) {
      console.error('Load Failed:', error);
    }
  }

  async deleteCollection(idOrIds) {
    const ids = Array.isArray(idOrIds) ? idOrIds : [idOrIds];
    if (ids.length === 0) return;

    const message = ids.length === 1
      ? 'Are you sure you want to delete this design?'
      : `Are you sure you want to delete ${ids.length} selected designs?`;

    if (!confirm(message)) return;

    try {
      // Save scroll positions to prevent jumping
      const scrollTop = window.scrollY || document.documentElement.scrollTop;
      const gridScrollTop = document.getElementById('projectsGrid')?.parentElement?.scrollTop || 0;

      for (const id of ids) {
        await storage.deleteCollection(id);
      }
      this.selectedIds.clear();
      await this.loadData();
      await this.render();

      // Restore scroll positions
      window.scrollTo(0, scrollTop);
      const scrollParent = document.getElementById('projectsGrid')?.parentElement;
      if (scrollParent) scrollParent.scrollTop = gridScrollTop;
    } catch (error) {
      console.error('Delete failed:', error);
      alert('Failed to delete one or more designs.');
    }
  }

  showModeModal() {
    document.getElementById('modeSelectionModal')?.classList.remove('hidden');
  }

  hideModeModal() {
    document.getElementById('modeSelectionModal')?.classList.add('hidden');
  }

  async handleRefreshAllThumbnails() {
    const btn = document.getElementById('refreshThumbnailsBtn');
    if (!btn) return;

    if (!confirm('This will re-render thumbnails for all designs on the dashboard. This may take a moment. Proceed?')) return;

    console.log('[Dashboard] Starting bulk thumbnail refresh...');
    const originalHtml = btn.innerHTML;
    btn.disabled = true;
    btn.innerHTML = '⏳ Refreshing...';

    let successCount = 0;
    let failCount = 0;

    try {
      // 1. Get all collections
      const collections = await storage.getAllCollections();
      const total = collections.length;
      console.log(`[Dashboard] Found ${total} items to refresh.`);

      for (let i = 0; i < total; i++) {
        const item = collections[i];
        btn.innerHTML = `⏳ Refreshing (${i + 1}/${total})...`;

        try {
          let newThumb = null;

          // Data Healing: Ensure gridData is an object
          if (typeof item.gridData === 'string') {
            try {
              item.gridData = JSON.parse(item.gridData);
            } catch (e) {
              console.warn(`[Dashboard] Failed to parse gridData for ${item.id}`);
            }
          }

          if (item.type === 'nonogram') {
            const project = new NonogramProject(item);
            const renderer = new NonogramRenderer(document.createElement('canvas'), project);
            const canvas = renderer.renderThumbnail();
            newThumb = canvas.toDataURL('image/png');
          } else {
            // Pixel projects
            const canvas = document.createElement('canvas');
            // Ensure palette exists
            const palette = item.palette || {};
            Project.renderToCanvas(item.gridData, palette, canvas, 4, true);
            newThumb = canvas.toDataURL('image/png');
          }

          if (newThumb) {
            item.thumbnail = newThumb;
            await storage.saveCollection(item);
            successCount++;
          }
        } catch (err) {
          console.error(`[Dashboard] Failed to refresh thumbnail for ${item.name || item.id}:`, err);
          failCount++;
        }

        // Yield to UI every 10 items
        if (i % 10 === 0) await new Promise(r => setTimeout(r, 0));
      }

      console.log(`[Dashboard] Refresh complete. Success: ${successCount}, Fail: ${failCount}`);
      btn.innerHTML = `✅ ${successCount} Updated`;

      setTimeout(() => {
        btn.innerHTML = originalHtml;
        btn.disabled = false;
        this.loadData().then(() => this.render());
      }, 3000);

    } catch (error) {
      console.error('[Dashboard] Bulk refresh failed:', error);
      btn.innerHTML = '❌ Failed';
      btn.disabled = false;
      setTimeout(() => btn.innerHTML = originalHtml, 3000);
    }
  }

  // ── Batch Folder Import ──────────────────────────────────────────────────

  /**
   * Open a folder picker and import all PNG/JPEG files into the given folder.
   * Uses NonogramEditor.parseImageFileIntoProject (static) for zero-editor parsing.
   * @param {string|null} folderId  - target folder id (null = Unsorted)
   * @param {string}      folderName - display name for UI feedback
   */
  async handleBatchImport(folderId, folderName) {
    // Route to the correct importer based on workspace type
    const activeWsId = storage.getActiveWorkspaceId();
    const currentWorkspace = this.workspaces.find(w => w.id === activeWsId);
    if (currentWorkspace?.workspaceType === 'pixelreveal') {
      return this._handlePixelRevealBatchImport(folderId, folderName);
    }

    // Step 1: ask the user for the grid size they want to import at
    const gridSizeChoice = await this._promptBatchGridSize(folderName);
    if (!gridSizeChoice) return; // user cancelled

    // Step 2: open folder / multi-file picker
    const input = document.createElement('input');
    input.type = 'file';
    input.multiple = true;
    input.accept = 'image/png,image/jpeg,image/jpg';
    input.webkitdirectory = true;

    input.onchange = async () => {
      const files = Array.from(input.files || [])
        .filter(f => f.type.startsWith('image/'));
      if (!files.length) return;

      this._showBatchProgressModal(folderName, files.length);

      const { NonogramProject } = await import('./models/NonogramProject.js');
      const { NonogramEditor }  = await import('./nonogram-editor.js').catch(() => ({ NonogramEditor: null }));

      const workspaceId = storage.getActiveWorkspaceId();
      let succeeded = 0, failed = 0;

      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        this._updateBatchProgress(i + 1, files.length, file.name);

        try {
          // Create fresh project at chosen grid size
          const project = new NonogramProject({ gridSize: gridSizeChoice });

          // Parse image into project (static method on NonogramEditor)
          if (NonogramEditor && NonogramEditor.parseImageFileIntoProject) {
            await NonogramEditor.parseImageFileIntoProject(file, project);
          } else {
            // Fallback: dynamic import for static access if class not bundled into main
            const mod = await import('./nonogram-editor.js');
            const EditorClass = mod.NonogramEditor || mod.default;
            await EditorClass.parseImageFileIntoProject(file, project);
          }

          project.computeClues();

          // Generate thumbnail
          const thumb = this._generateNonogramThumbnail(project);

          // Save to collection
          const newId = `collection_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
          await storage.saveCollection({
            ...project.toJSON(),
            id:           newId,
            collectionId: newId,
            folderId:     folderId || null,
            workspaceId,
            thumbnail:    thumb,
            createdAt:    new Date().toISOString(),
            updatedAt:    new Date().toISOString()
          });

          succeeded++;
        } catch (err) {
          console.error(`[BatchImport] Failed: ${file.name}`, err);
          failed++;
        }

        // Yield to keep UI responsive
        await new Promise(r => setTimeout(r, 0));
      }

      this._closeBatchProgressModal(succeeded, failed, folderName);
      await this.loadData();
      this.render();
    };

    input.click();
  }

  /** Pixel Reveal batch import — uses PixelRevealProject + PixelRevealImporter */
  async _handlePixelRevealBatchImport(folderId, folderName) {
    const opts = await this._promptPixelRevealImportSettings(folderName);
    if (!opts) return;

    const input = document.createElement('input');
    input.type = 'file';
    input.multiple = true;
    input.accept = 'image/png,image/jpeg,image/jpg';
    input.webkitdirectory = true;

    input.onchange = async () => {
      const files = Array.from(input.files || []).filter(f => f.type.startsWith('image/'));
      if (!files.length) return;

      this._showBatchProgressModal(folderName, files.length);

      const { PixelRevealProject } = await import('./models/PixelRevealProject.js');
      const { PixelRevealImporter } = await import('./pixelreveal/PixelRevealImporter.js');

      const workspaceId = storage.getActiveWorkspaceId();
      let succeeded = 0, failed = 0;

      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        this._updateBatchProgress(i + 1, files.length, file.name);

        try {
          const project = new PixelRevealProject({ gridSize: opts.gridSize });
          // parseImageFileIntoProject sets project.name from the filename automatically
          await PixelRevealImporter.parseImageFileIntoProject(file, project, {
            fit: opts.fit || 'contain',
            autoContrast: opts.autoContrast,
            whiteCutoff: opts.whiteCutoff,
            gamma: opts.gamma
          });

          const thumb = await this._generatePixelRevealThumbnail(project);
          const newId = `collection_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
          await storage.saveCollection({
            ...project.toJSON(),
            id:           newId,
            collectionId: newId,
            folderId:     folderId || null,
            workspaceId,
            thumbnail:    thumb,
            createdAt:    new Date().toISOString(),
            updatedAt:    new Date().toISOString()
          });
          succeeded++;
        } catch (err) {
          console.error(`[PixelReveal BatchImport] Failed: ${file.name}`, err);
          failed++;
        }

        await new Promise(r => setTimeout(r, 0));
      }

      this._closeBatchProgressModal(succeeded, failed, folderName);
      await this.loadData();
      this.render();
    };

    input.click();
  }

  /** Modal for Pixel Reveal batch import — grid presets + best-default import settings */
  async _promptPixelRevealImportSettings(folderName) {
    return new Promise(resolve => {
      const overlay = document.createElement('div');
      overlay.style.cssText = `
        position:fixed; inset:0; z-index:9999;
        background:rgba(0,0,0,0.6); backdrop-filter:blur(4px);
        display:flex; align-items:center; justify-content:center;
      `;

      const inputStyle = `
        width:100%; padding:7px 10px; border-radius:7px; box-sizing:border-box;
        background:var(--bg-input,#2a2a3e); border:1px solid var(--border,#444);
        color:var(--text-primary,#e2e8f0); font-size:13px;
      `;
      const labelStyle = `display:block; font-size:11px; font-weight:600;
        color:var(--text-muted,#94a3b8); margin-bottom:5px; text-transform:uppercase; letter-spacing:.04em;`;

      overlay.innerHTML = `
        <div style="
          background:var(--bg-card,#1e1e2e); border:1px solid var(--border,#333);
          border-radius:12px; padding:28px 32px; min-width:320px; max-width:400px;
          box-shadow:0 20px 60px rgba(0,0,0,0.5);
          font-family:var(--font-base,'Inter',sans-serif); color:var(--text-primary,#e2e8f0);
        ">
          <h3 style="margin:0 0 6px; font-size:16px; font-weight:600;">📥 Pixel Reveal Import</h3>
          <p style="margin:0 0 20px; font-size:12px; color:var(--text-muted,#94a3b8);">
            Importing into "<strong>${this.escapeHtml(folderName)}</strong>"
          </p>

          <div style="margin-bottom:16px;">
            <label style="${labelStyle}">Grid Size</label>
            <div style="display:flex; gap:6px; flex-wrap:wrap; margin-bottom:6px;">
              <button class="pr-preset" data-size="30x40"  style="flex:1; padding:6px 4px; border-radius:6px; border:1px solid var(--border,#444); background:var(--bg-input,#2a2a3e); color:var(--text-primary,#e2e8f0); cursor:pointer; font-size:12px;">30×40</button>
              <button class="pr-preset" data-size="44x60"  style="flex:1; padding:6px 4px; border-radius:6px; border:2px solid var(--color-primary,#7c3aed); background:rgba(124,58,237,0.15); color:var(--color-primary,#7c3aed); cursor:pointer; font-size:12px; font-weight:700;">44×60 ★</button>
              <button class="pr-preset" data-size="56x76"  style="flex:1; padding:6px 4px; border-radius:6px; border:1px solid var(--border,#444); background:var(--bg-input,#2a2a3e); color:var(--text-primary,#e2e8f0); cursor:pointer; font-size:12px;">56×76</button>
              <button class="pr-preset" data-size="30x30"  style="flex:1; padding:6px 4px; border-radius:6px; border:1px solid var(--border,#444); background:var(--bg-input,#2a2a3e); color:var(--text-primary,#e2e8f0); cursor:pointer; font-size:12px;">30×30</button>
            </div>
            <input id="prGridSizeVal" type="text" value="44x60" style="${inputStyle}" placeholder="e.g. 44x60" />
          </div>

          <div style="margin-bottom:14px;">
            <label style="${labelStyle}">Fit</label>
            <select id="prFit" style="${inputStyle}">
              <option value="contain" selected>Contain (letterbox)</option>
              <option value="cover">Cover (crop center)</option>
            </select>
          </div>

          <div style="display:grid; grid-template-columns:1fr 1fr; gap:14px; margin-bottom:20px;">
            <div>
              <label style="${labelStyle}">White Cut</label>
              <select id="prWhiteCut" style="${inputStyle}">
                <option value="0.04">4%</option>
                <option value="0.06">6%</option>
                <option value="0.08" selected>8%</option>
                <option value="0.10">10%</option>
                <option value="0.12">12%</option>
              </select>
            </div>
            <div>
              <label style="${labelStyle}">Gamma</label>
              <select id="prGamma" style="${inputStyle}">
                <option value="0.8">0.8 lighter</option>
                <option value="1.0">1.0 linear</option>
                <option value="1.2" selected>1.2 standard</option>
                <option value="1.5">1.5 rich</option>
                <option value="2.0">2.0 dark</option>
              </select>
            </div>
          </div>

          <label style="display:flex; align-items:center; gap:8px; font-size:12px; margin-bottom:22px; cursor:pointer;">
            <input type="checkbox" id="prAutoContrast" checked style="width:14px; height:14px;">
            Auto-contrast <span style="color:var(--text-muted,#94a3b8);">(recommended)</span>
          </label>

          <div style="display:flex; gap:10px; justify-content:flex-end;">
            <button id="prCancel" style="
              padding:8px 18px; border-radius:8px; border:1px solid var(--border,#444);
              background:transparent; color:var(--text-muted,#94a3b8); cursor:pointer; font-size:13px;
            ">Cancel</button>
            <button id="prConfirm" style="
              padding:8px 20px; border-radius:8px; border:none;
              background:var(--color-primary,#7c3aed); color:#fff; cursor:pointer; font-size:13px; font-weight:600;
            ">Choose Folder →</button>
          </div>
        </div>
      `;

      document.body.appendChild(overlay);

      // Wire preset buttons — clicking sets the text input and highlights the button
      overlay.querySelectorAll('.pr-preset').forEach(btn => {
        btn.addEventListener('click', () => {
          overlay.querySelector('#prGridSizeVal').value = btn.dataset.size;
          overlay.querySelectorAll('.pr-preset').forEach(b => {
            b.style.border = '1px solid var(--border,#444)';
            b.style.background = 'var(--bg-input,#2a2a3e)';
            b.style.color = 'var(--text-primary,#e2e8f0)';
            b.style.fontWeight = 'normal';
          });
          btn.style.border = '2px solid var(--color-primary,#7c3aed)';
          btn.style.background = 'rgba(124,58,237,0.15)';
          btn.style.color = 'var(--color-primary,#7c3aed)';
          btn.style.fontWeight = '700';
        });
      });

      overlay.querySelector('#prCancel').onclick = () => { overlay.remove(); resolve(null); };
      overlay.querySelector('#prConfirm').onclick = () => {
        const raw = overlay.querySelector('#prGridSizeVal').value.trim();
        const match = raw.match(/^(\d+)[x×](\d+)$/i);
        const gridSize = match ? `${match[1]}x${match[2]}` : '44x60';
        resolve({
          gridSize,
          fit:          overlay.querySelector('#prFit').value,
          autoContrast: overlay.querySelector('#prAutoContrast').checked,
          whiteCutoff:  parseFloat(overlay.querySelector('#prWhiteCut').value),
          gamma:        parseFloat(overlay.querySelector('#prGamma').value)
        });
        overlay.remove();
      };
    });
  }

  /** Render a pixel-reveal thumbnail using the real renderer (symbols + grid). */
  async _generatePixelRevealThumbnail(project) {
    try {
      const { PixelRevealRenderer } = await import('./pixelreveal/PixelRevealRenderer.js');
      const { cols, rows } = project.getGridDimensions();
      // ~10 px/cell for 44×60 → 440×600 canvas; crisp enough for card display
      const cs = Math.max(6, Math.floor(600 / Math.max(cols, rows)));
      const canvas = document.createElement('canvas');
      canvas.width  = cols * cs;
      canvas.height = rows * cs;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      PixelRevealRenderer.drawGrid(ctx, project, 0, 0, cs, {
        mode: 'solution',
        dotGrid: true
      });
      return canvas.toDataURL('image/png');
    } catch (e) {
      console.error('[PixelReveal Thumbnail]', e);
      return null;
    }
  }

  /** Show a simple prompt asking the user for the target grid size */
  async _promptBatchGridSize(folderName) {
    return new Promise(resolve => {
      // Build modal overlay
      const overlay = document.createElement('div');
      overlay.id = 'batchGridSizeModal';
      overlay.style.cssText = `
        position:fixed; inset:0; z-index:9999;
        background:rgba(0,0,0,0.6); backdrop-filter:blur(4px);
        display:flex; align-items:center; justify-content:center;
      `;

      const sizes = ['10x10','15x15','20x20','25x25','30x30','30x40','35x35','35x45','40x40','40x45','45x45'];
      const optionsHtml = sizes.map(s =>
        `<option value="${s}">${s}</option>`
      ).join('');

      overlay.innerHTML = `
        <div style="
          background:var(--bg-card,#1e1e2e); border:1px solid var(--border,#333);
          border-radius:12px; padding:28px 32px; min-width:300px;
          box-shadow:0 20px 60px rgba(0,0,0,0.5);
          font-family:var(--font-base,'Inter',sans-serif); color:var(--text-primary,#e2e8f0);
        ">
          <h3 style="margin:0 0 8px; font-size:16px; font-weight:600;">
            📥 Batch Import into "${this.escapeHtml(folderName)}"
          </h3>
          <p style="margin:0 0 18px; font-size:13px; color:var(--text-muted,#94a3b8);">
            Select the grid size for all imported puzzles:
          </p>
          <select id="batchGridSizeSelect" style="
            width:100%; padding:8px 12px; border-radius:8px;
            background:var(--bg-input,#2a2a3e); border:1px solid var(--border,#444);
            color:var(--text-primary,#e2e8f0); font-size:14px; margin-bottom:20px;
          ">
            ${optionsHtml}
          </select>
          <div style="display:flex; gap:10px; justify-content:flex-end;">
            <button id="batchGridSizeCancel" style="
              padding:8px 18px; border-radius:8px; border:1px solid var(--border,#444);
              background:transparent; color:var(--text-muted,#94a3b8); cursor:pointer; font-size:13px;
            ">Cancel</button>
            <button id="batchGridSizeConfirm" style="
              padding:8px 18px; border-radius:8px; border:none;
              background:var(--color-primary,#7c3aed); color:#fff; cursor:pointer; font-size:13px; font-weight:600;
            ">Choose Folder →</button>
          </div>
        </div>
      `;

      document.body.appendChild(overlay);

      // Default to 20x20
      const select = overlay.querySelector('#batchGridSizeSelect');
      if (select) select.value = '20x20';

      overlay.querySelector('#batchGridSizeCancel').onclick = () => {
        overlay.remove(); resolve(null);
      };
      overlay.querySelector('#batchGridSizeConfirm').onclick = () => {
        const val = overlay.querySelector('#batchGridSizeSelect').value;
        overlay.remove(); resolve(val);
      };
    });
  }

  _showBatchProgressModal(folderName, total) {
    // Remove any existing
    document.getElementById('batchProgressModal')?.remove();

    const modal = document.createElement('div');
    modal.id = 'batchProgressModal';
    modal.style.cssText = `
      position:fixed; inset:0; z-index:9999;
      background:rgba(0,0,0,0.55); backdrop-filter:blur(4px);
      display:flex; align-items:center; justify-content:center;
      pointer-events:none;
    `;
    modal.innerHTML = `
      <div style="
        background:var(--bg-card,#1e1e2e); border:1px solid var(--border,#333);
        border-radius:12px; padding:28px 32px; min-width:340px; max-width:480px;
        box-shadow:0 20px 60px rgba(0,0,0,0.5);
        font-family:var(--font-base,'Inter',sans-serif); color:var(--text-primary,#e2e8f0);
        pointer-events:auto;
      ">
        <h3 style="margin:0 0 6px; font-size:15px; font-weight:600;">
          📥 Importing into "${this.escapeHtml(folderName)}"
        </h3>
        <p id="batchProgressFile" style="margin:0 0 14px; font-size:12px; color:var(--text-muted,#94a3b8); white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">
          Starting…
        </p>
        <div style="background:var(--bg-input,#2a2a3e); border-radius:6px; height:8px; overflow:hidden; margin-bottom:10px;">
          <div id="batchProgressFill" style="height:100%; width:0%; background:var(--color-primary,#7c3aed); border-radius:6px; transition:width 0.2s;"></div>
        </div>
        <p id="batchProgressCount" style="margin:0; font-size:13px; font-weight:600; text-align:right;">
          0 / ${total}
        </p>
      </div>
    `;
    document.body.appendChild(modal);
  }

  _updateBatchProgress(current, total, filename) {
    const fill  = document.getElementById('batchProgressFill');
    const count = document.getElementById('batchProgressCount');
    const file  = document.getElementById('batchProgressFile');
    if (fill)  fill.style.width  = `${Math.round((current / total) * 100)}%`;
    if (count) count.textContent = `${current} / ${total}`;
    if (file)  file.textContent  = filename;
  }

  _closeBatchProgressModal(succeeded, failed, folderName) {
    const modal = document.getElementById('batchProgressModal');
    if (!modal) return;

    const failNote = failed > 0 ? ` (${failed} failed)` : '';
    modal.innerHTML = `
      <div style="
        background:var(--bg-card,#1e1e2e); border:1px solid var(--border,#333);
        border-radius:12px; padding:28px 32px; min-width:340px; max-width:480px;
        box-shadow:0 20px 60px rgba(0,0,0,0.5);
        font-family:var(--font-base,'Inter',sans-serif); color:var(--text-primary,#e2e8f0);
        pointer-events:auto; text-align:center;
      ">
        <div style="font-size:36px; margin-bottom:12px;">✅</div>
        <h3 style="margin:0 0 8px; font-size:16px; font-weight:600;">Import Complete</h3>
        <p style="margin:0 0 20px; font-size:13px; color:var(--text-muted,#94a3b8);">
          <strong>${succeeded}</strong> puzzle${succeeded !== 1 ? 's' : ''} saved into
          "<strong>${this.escapeHtml(folderName)}</strong>"${failNote}
        </p>
        <button id="batchProgressClose" style="
          padding:9px 24px; border-radius:8px; border:none;
          background:var(--color-primary,#7c3aed); color:#fff;
          cursor:pointer; font-size:13px; font-weight:600;
        ">Done</button>
      </div>
    `;
    modal.style.pointerEvents = 'auto';
    modal.querySelector('#batchProgressClose').onclick = () => modal.remove();

    // Auto-close after 4 seconds
    setTimeout(() => modal.remove(), 4000);
  }

  /**
   * Generate a dashboard thumbnail from a NonogramProject (no renderer needed).
   * Renders an 8px/cell grid-only miniature in a canvas.
   */
  _generateNonogramThumbnail(project) {
    try {
      const { cols, rows } = project.getGridDimensions();
      const cs = 8;
      const canvas = document.createElement('canvas');
      canvas.width  = cols * cs;
      canvas.height = rows * cs;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      const isColor = project.isColorMode && Array.isArray(project.palette);
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          if (!project.gridData[r]) continue;
          const val = project.gridData[r][c];
          if (isColor ? val > 0 : val === 1) {
            ctx.fillStyle = (isColor && project.palette[val]) ? project.palette[val].hex : '#1a1a2e';
            ctx.fillRect(c * cs, r * cs, cs, cs);
          }
        }
      }

      // Light grid lines
      ctx.strokeStyle = '#cccccc';
      ctx.lineWidth = 0.5;
      for (let c = 0; c <= cols; c++) { ctx.beginPath(); ctx.moveTo(c * cs, 0); ctx.lineTo(c * cs, rows * cs); ctx.stroke(); }
      for (let r = 0; r <= rows; r++) { ctx.beginPath(); ctx.moveTo(0, r * cs); ctx.lineTo(cols * cs, r * cs); ctx.stroke(); }

      return canvas.toDataURL('image/png');
    } catch (e) {
      console.error('[BatchImport] Thumbnail error:', e);
      return null;
    }
  }

  escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
  }
}

new Dashboard();
