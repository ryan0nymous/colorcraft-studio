import { VectorProject } from './models/VectorProject.js';
import { storage } from './storage/ProjectStorage.js';
import { MandalaGenerator } from './vector/generators/MandalaGenerator.js';

// ─── Shape Library (matches generator) ──────────────────────
const SHAPES = MandalaGenerator.SHAPES;

// ─── Palette Schemes ────────────────────────────────────────
const PALETTE_SCHEMES = [
    ['#FFFFFF', '#1a1a2e', '#e94560', '#0f3460', '#16213e', '#533483', '#d4a843', '#2d6a4f'],
    ['#FFFFFF', '#264653', '#2a9d8f', '#e9c46a', '#f4a261', '#e76f51', '#606c38', '#283618'],
    ['#FFFFFF', '#6a0572', '#ab83a1', '#f15bb5', '#fee440', '#00bbf9', '#00f5d4', '#9b5de5'],
    ['#FFFFFF', '#582f0e', '#7f4f24', '#936639', '#a68a64', '#b6ad90', '#c2c5aa', '#a4ac86'],
    ['#FFFFFF', '#ff006e', '#8338ec', '#3a86ff', '#fb5607', '#ffbe0b', '#06d6a0', '#118ab2'],
    ['#FFFFFF', '#1b1b2f', '#e43f5a', '#1f4068', '#162447', '#e8d21d', '#45a29e', '#c5c6c7'],
];

// ─── Default layers ─────────────────────────────────────────
function createDefaultLayers() {
    return [
        { shape: 'leaf', count: 8, rotation: 0, size: 50 },
        { shape: 'teardrop', count: 8, rotation: 22, size: 35 },
        { shape: 'circle', count: 16, rotation: 0, size: 20 },
    ];
}

function randomizeLayers() {
    const shapeKeys = Object.keys(SHAPES);
    const pick = arr => arr[Math.floor(Math.random() * arr.length)];
    const counts = [4, 6, 8, 10, 12, 16];
    const layerCount = 2 + Math.floor(Math.random() * 4); // 2-5 layers
    const layers = [];

    for (let i = 0; i < layerCount; i++) {
        layers.push({
            shape: pick(shapeKeys),
            count: pick(counts),
            rotation: Math.floor(Math.random() * 45),
            size: 25 + Math.floor(Math.random() * 55),
        });
    }
    return layers;
}


/**
 * Vector CBN Editor — Stamp-based Mandala
 */
class VectorEditor {
    constructor() {
        this.project = null;
        this.selectedRegionId = null;
        this.isSaving = false;
        this.zoom = 1;
        this.generator = new MandalaGenerator();
        this.layers = createDefaultLayers();
        this.init();
    }

    async init() {
        try {
            await storage.init();
            await this.loadProject();
            this.setupEventListeners();
            this.renderLayerList();
            this.buildMandala();
            console.log('[VectorEditor] Initialized');
        } catch (error) {
            console.error('[VectorEditor] Init failed:', error);
        }
    }

    async loadProject() {
        try {
            const workspace = await storage.getOrCreateWorkspace();

            if (!workspace) {
                alert('Failed to load workspace');
                window.location.href = './';
                return;
            }

            const type = workspace.workspaceType || workspace.type || 'pixel';
            if (type === 'pixel') {
                window.location.replace('editor.html');
                return;
            } else if (type === 'nonogram') {
                window.location.replace('nonogram-editor.html');
                return;
            } else if (type === 'pixelreveal') {
                window.location.replace('pixel-reveal-editor.html');
                return;
            }

            this.project = new VectorProject(workspace);
            this.project.workspaceId = workspace?.id || storage.getActiveWorkspaceId();
            if (workspace.layers) this.layers = workspace.layers;

            // Populate workspace name in header
            const workspaceTitleInput = document.getElementById('workspaceTitleInput');
            if (workspaceTitleInput && workspace) {
                workspaceTitleInput.value = workspace.workspaceName || workspace.name || 'New Workspace';
            }
        } catch (error) {
            console.error('[VectorEditor] Failed to load:', error);
            this.project = new VectorProject();
        }

        const puzzleTitleInput = document.getElementById('puzzleTitleInput');
        if (puzzleTitleInput) {
            puzzleTitleInput.value = this.project.name || 'Untitled Vector Design';
        }
    }

    setupEventListeners() {
        document.getElementById('saveBtn')?.addEventListener('click', () => this.save());
        document.getElementById('saveAsNewBtn')?.addEventListener('click', () => this.saveAsNew());
        document.getElementById('saveToCollectionBtn')?.addEventListener('click', () => this.saveToCollection());

        document.getElementById('workspaceTitleInput')?.addEventListener('change', async (e) => {
            const newName = e.target.value.trim();
            if (!newName) return;
            const activeId = storage.getActiveWorkspaceId();
            await storage.renameWorkspace(activeId, newName);
            if (this.project) this.project.workspaceName = newName;
            console.log(`[VectorEditor] Renamed workspace to: ${newName}`);
        });

        document.getElementById('puzzleTitleInput')?.addEventListener('input', (e) => {
            this.project.name = e.target.value;
        });

        document.getElementById('clearCanvasBtn')?.addEventListener('click', () => {
            this.layers = [];
            this.project.regions = [];
            this.renderLayerList();
            this.render();
        });

        // Sidebars
        const lToggle = document.getElementById('toggleLeftSidebar');
        const lSidebar = document.getElementById('sidebarLeft');
        if (lToggle && lSidebar) lToggle.addEventListener('click', () => {
            lSidebar.classList.toggle('collapsed'); lToggle.classList.toggle('toggled');
        });
        const rToggle = document.getElementById('toggleRightSidebar');
        const rSidebar = document.getElementById('sidebarRight');
        if (rToggle && rSidebar) rToggle.addEventListener('click', () => {
            rSidebar.classList.toggle('collapsed'); rToggle.classList.toggle('toggled');
        });

        // Accordions
        document.querySelectorAll('.accordion-header').forEach(h => {
            h.addEventListener('click', () => {
                const body = document.getElementById(h.dataset.target);
                if (body) { body.classList.toggle('collapsed'); h.classList.toggle('collapsed'); }
            });
        });

        // Zoom
        document.getElementById('zoomInBtn')?.addEventListener('click', () => this.setZoom(this.zoom + 0.1));
        document.getElementById('zoomOutBtn')?.addEventListener('click', () => this.setZoom(this.zoom - 0.1));

        // Border
        const bs = document.getElementById('borderWidthSlider');
        if (bs) bs.addEventListener('input', (e) => {
            this.project.borderWidth = parseFloat(e.target.value);
            document.getElementById('borderWidthValue').textContent = `${e.target.value}px`;
            this.render();
        });

        // Numbers
        document.getElementById('showNumbersToggle')?.addEventListener('change', (e) => {
            this.project.showNumbers = e.target.checked;
            this.render();
        });

        // Spread slider
        const ss = document.getElementById('spreadSlider');
        if (ss) ss.addEventListener('input', (e) => {
            document.getElementById('spreadValue').textContent = `${e.target.value}%`;
            this.buildMandala();
        });

        // Randomize
        document.getElementById('generatePatternBtn')?.addEventListener('click', () => {
            this.layers = randomizeLayers();
            this._generateColorPalette();
            this.renderLayerList();
            this.buildMandala();
        });

        // Add Layer
        document.getElementById('addRingBtn')?.addEventListener('click', () => {
            this.layers.push({ shape: 'leaf', count: 8, rotation: 0, size: 50 });
            this.renderLayerList();
            this.buildMandala();
        });

        // Canvas click
        const svg = document.getElementById('vectorCanvas');
        if (svg) svg.addEventListener('click', (e) => {
            const path = e.target.closest('.vector-region');
            this.selectRegion(path ? path.dataset.regionId : null);
        });

        // Book size
        document.getElementById('bookSizeSelect')?.addEventListener('change', (e) => {
            this.project.bookSize = e.target.value;
            const [w, h] = e.target.value.split('x').map(Number);
            this.project.viewBox = { x: 0, y: 0, width: w * 100, height: h * 100 };
            const svg = document.getElementById('vectorCanvas');
            if (svg) svg.setAttribute('viewBox', `0 0 ${w * 100} ${h * 100}`);
            this.buildMandala();
        });

        // File upload
        document.getElementById('browseBtn')?.addEventListener('click', () => {
            document.getElementById('imageUpload')?.click();
        });
    }

    // ─── Layer List UI ──────────────────────────────────────────

    renderLayerList() {
        const container = document.getElementById('ringLayerList');
        if (!container) return;

        const shapeOptions = Object.entries(SHAPES).map(([key, info]) =>
            `<option value="${key}">${info.label}</option>`
        ).join('');

        container.innerHTML = this.layers.map((layer, i) => `
            <div class="ring-row" data-layer="${i}">
                <span class="ring-row-label">${i + 1}</span>
                <select class="layer-shape" data-idx="${i}">
                    ${Object.entries(SHAPES).map(([k, v]) =>
            `<option value="${k}" ${layer.shape === k ? 'selected' : ''}>${v.label}</option>`
        ).join('')}
                </select>
                <button class="ring-delete" data-idx="${i}" title="Remove">✕</button>
            </div>
            <div class="layer-controls" data-layer="${i}">
                <div class="layer-control-row">
                    <label>Count</label>
                    <select class="layer-count" data-idx="${i}">
                        ${[4, 6, 8, 10, 12, 16, 20, 24].map(n =>
            `<option value="${n}" ${layer.count === n ? 'selected' : ''}>${n}</option>`
        ).join('')}
                    </select>
                </div>
                <div class="layer-control-row">
                    <label>Rotation</label>
                    <input type="range" class="layer-rotation" data-idx="${i}" min="0" max="360" value="${layer.rotation}">
                    <span class="layer-val">${layer.rotation}°</span>
                </div>
                <div class="layer-control-row">
                    <label>Size</label>
                    <input type="range" class="layer-size" data-idx="${i}" min="10" max="150" value="${layer.size}">
                    <span class="layer-val">${layer.size}%</span>
                </div>
            </div>
        `).join('');

        // Wire events
        container.querySelectorAll('.layer-shape').forEach(el => {
            el.addEventListener('change', e => {
                this.layers[+e.target.dataset.idx].shape = e.target.value;
                this.buildMandala();
            });
        });

        container.querySelectorAll('.layer-count').forEach(el => {
            el.addEventListener('change', e => {
                this.layers[+e.target.dataset.idx].count = +e.target.value;
                this.buildMandala();
            });
        });

        container.querySelectorAll('.layer-rotation').forEach(el => {
            el.addEventListener('input', e => {
                const idx = +e.target.dataset.idx;
                this.layers[idx].rotation = +e.target.value;
                e.target.nextElementSibling.textContent = `${e.target.value}°`;
                this.buildMandala();
            });
        });

        container.querySelectorAll('.layer-size').forEach(el => {
            el.addEventListener('input', e => {
                const idx = +e.target.dataset.idx;
                this.layers[idx].size = +e.target.value;
                e.target.nextElementSibling.textContent = `${e.target.value}%`;
                this.buildMandala();
            });
        });

        container.querySelectorAll('.ring-delete').forEach(el => {
            el.addEventListener('click', e => {
                const idx = +e.target.dataset.idx;
                if (this.layers.length <= 1) return;
                this.layers.splice(idx, 1);
                this.renderLayerList();
                this.buildMandala();
            });
        });
    }

    // ─── Build Mandala ──────────────────────────────────────────

    buildMandala() {
        const spread = parseInt(document.getElementById('spreadSlider')?.value || '50');

        if (this.project.palette.length < 3) this._generateColorPalette();

        const regions = this.generator.generate({
            spread,
            layers: this.layers,
            canvasWidth: this.project.viewBox.width,
            canvasHeight: this.project.viewBox.height,
            colorCount: this.project.palette.length
        });

        this.project.regions = regions;
        this.project.updatedAt = new Date().toISOString();
        this.render();
    }

    // ─── Palette ────────────────────────────────────────────────

    _generateColorPalette() {
        const scheme = PALETTE_SCHEMES[Math.floor(Math.random() * PALETTE_SCHEMES.length)];
        const count = Math.min(scheme.length, 6 + Math.floor(Math.random() * 3));
        this.project.palette = [];
        for (let i = 0; i < count; i++) {
            const getLabel = n => n <= 9 ? n.toString() : String.fromCharCode(65 + (n - 10));
            this.project.palette.push({
                id: `color_${i}`, name: i === 0 ? 'Background' : `Color ${i}`,
                hex: scheme[i], number: i, letter: getLabel(i), isVisible: i !== 0
            });
        }
    }

    // ─── Standard Methods ───────────────────────────────────────

    setZoom(z) {
        this.zoom = Math.max(0.25, Math.min(3, z));
        const svg = document.getElementById('vectorCanvas');
        if (svg) svg.style.transform = `scale(${this.zoom})`;
        const label = document.getElementById('zoomLevel');
        if (label) label.textContent = `${Math.round(this.zoom * 100)}%`;
    }

    selectRegion(id) {
        this.selectedRegionId = id;
        document.querySelectorAll('.vector-region').forEach(el =>
            el.classList.toggle('selected', el.dataset.regionId === id));
    }

    render() {
        const rg = document.getElementById('regionsGroup');
        const lg = document.getElementById('labelsGroup');
        if (!rg || !lg) return;
        rg.innerHTML = ''; lg.innerHTML = '';

        const svg = document.getElementById('vectorCanvas');
        if (svg && this.project.viewBox) {
            const vb = this.project.viewBox;
            svg.setAttribute('viewBox', `${vb.x} ${vb.y} ${vb.width} ${vb.height}`);
        }

        this.project.regions.forEach(region => {
            const color = this.project.palette[region.colorIndex];
            const fill = color ? color.hex : '#CCC';

            const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
            p.setAttribute('d', region.path);
            p.setAttribute('fill', fill);
            p.setAttribute('stroke', this.project.borderColor);
            p.setAttribute('stroke-width', this.project.borderWidth);
            p.setAttribute('class', `vector-region ${this.selectedRegionId === region.id ? 'selected' : ''}`);
            p.dataset.regionId = region.id;
            rg.appendChild(p);

            if (this.project.showNumbers && region.centroid && color) {
                const t = document.createElementNS('http://www.w3.org/2000/svg', 'text');
                t.setAttribute('x', region.centroid.x);
                t.setAttribute('y', region.centroid.y);
                t.setAttribute('text-anchor', 'middle');
                t.setAttribute('dominant-baseline', 'central');
                t.setAttribute('class', 'region-label');
                t.setAttribute('font-size', '14');
                t.setAttribute('font-weight', 'bold');
                t.setAttribute('fill', '#000');
                t.setAttribute('stroke', '#fff');
                t.setAttribute('stroke-width', '3');
                t.setAttribute('paint-order', 'stroke');
                t.textContent = color.number;
                lg.appendChild(t);
            }
        });
        this.renderPalette();
    }

    renderPalette() {
        const c = document.getElementById('colorPalette');
        if (!c) return;
        c.innerHTML = this.project.palette.map((col, i) => `
            <div class="color-swatch ${i === this.project.currentColorIndex ? 'active' : ''}"
                 data-index="${i}" style="--swatch-color: ${col.hex}">
                <div class="swatch-fill" style="background: ${col.hex}"></div>
                <span class="swatch-label">${col.number}</span>
            </div>`).join('');
        c.querySelectorAll('.color-swatch').forEach(s => {
            s.addEventListener('click', () => {
                const idx = +s.dataset.index;
                this.project.currentColorIndex = idx;
                if (this.selectedRegionId) { this.project.setRegionColor(this.selectedRegionId, idx); this.render(); }
                else this.renderPalette();
            });
        });
    }

    async save(silent = false) {
        if (this.isSaving) return;
        this.isSaving = true;

        const btn = document.getElementById('saveBtn');
        const o = btn?.innerHTML;
        if (!silent && btn) btn.disabled = true;

        try {
            this.project.updatedAt = new Date().toISOString();
            const activeWorkspaceId = storage.getActiveWorkspaceId();

            if (!this.project.collectionId) {
                this.project.collectionId = `collection_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
            }

            const workspaceData = this.project.toJSON();
            workspaceData.id = activeWorkspaceId;
            workspaceData.folderId = this.project.folderId; // Preserve folderId
            await storage.saveWorkspace(workspaceData);

            const thumbnail = await this.generateThumbnail();
            const collectionData = {
                ...this.project.toJSON(),
                id: this.project.collectionId,
                folderId: this.project.folderId, // Preserve folderId
                thumbnail: thumbnail
            };
            await storage.saveCollection(collectionData);

            if (!silent && btn) {
                btn.innerHTML = '<span style="color:var(--color-success)">✓ Saved</span>';
                setTimeout(() => {
                    btn.innerHTML = o;
                    btn.disabled = false;
                }, 1500);
            }
        } catch (e) {
            console.error('[VectorEditor] Save failed:', e);
            if (!silent && btn) {
                btn.innerHTML = 'Error';
                btn.disabled = false;
                setTimeout(() => btn.innerHTML = o, 1500);
            }
        } finally {
            this.isSaving = false;
            // Always re-enable for safety, especially for silent saves
            if (btn && (silent || !btn.innerHTML.includes('Saved'))) {
                btn.disabled = false;
            }
        }
    }

    async saveAsNew() {
        if (this.isSaving) return;
        this.isSaving = true;

        const btn = document.getElementById('saveAsNewBtn');
        const o = btn?.innerHTML;
        if (btn) btn.disabled = true;

        try {
            const activeWorkspaceId = storage.getActiveWorkspaceId();

            // 1. Generate new IDs for the clone
            const newCollectionId = `collection_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
            this.project.collectionId = newCollectionId;
            this.project.id = `vproject_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;

            // Strip existing "(Copy)" sequences to prevent infinite chaining
            const baseName = this.project.name.replace(/\s*\(Copy\)[\d\s]*/g, '');
            this.project.name = `${baseName} (Copy) ${Date.now().toString().slice(-4)}`;

            // Update UI input to reflect the new name so standard save stays in sync
            const puzzleTitleInput = document.getElementById('projectTitle');
            if (puzzleTitleInput) puzzleTitleInput.value = this.project.name;

            // 2. Update active workspace to point to this new design
            const workspaceData = this.project.toJSON();
            workspaceData.id = activeWorkspaceId;
            workspaceData.collectionId = newCollectionId;
            workspaceData.folderId = this.project.folderId; // Keep folder during clone
            await storage.saveWorkspace(workspaceData);

            // 3. Save the clone to collection store (Dashboard)
            const thumbnail = await this.generateThumbnail();
            const collectionData = {
                ...this.project.toJSON(),
                id: newCollectionId,
                folderId: this.project.folderId, // Keep folder during clone
                thumbnail: thumbnail
            };
            await storage.saveCollection(collectionData);

            if (btn) {
                btn.innerHTML = '<span style="color:var(--color-success)">✓ Saved as New</span>';
                setTimeout(() => {
                    btn.innerHTML = o;
                    btn.disabled = false;
                }, 1500);
            }
        } catch (e) {
            console.error('[VectorEditor] Save as New failed:', e);
            if (btn) {
                btn.innerHTML = 'Error';
                btn.disabled = false;
                setTimeout(() => btn.innerHTML = o, 1500);
            }
        } finally {
            this.isSaving = false;
            if (btn) btn.disabled = false;
        }
    }

    async generateThumbnail() {
        const tc = document.createElement('canvas');
        tc.width = 200;
        tc.height = 260;
        const ctx = tc.getContext('2d');
        ctx.fillStyle = '#111';
        ctx.fillRect(0, 0, 200, 260);

        const svgEl = document.getElementById('vectorCanvas');
        if (svgEl) {
            const sd = new XMLSerializer().serializeToString(svgEl);
            const blob = new Blob([sd], { type: 'image/svg+xml;charset=utf-8' });
            const url = URL.createObjectURL(blob);
            const img = new Image();
            await new Promise((res, rej) => {
                img.onload = res;
                img.onerror = rej;
                img.src = url;
            });
            ctx.drawImage(img, 0, 0, 200, 260);
            URL.revokeObjectURL(url);
        }
        return tc.toDataURL('image/png');
    }

    async saveToCollection() {
        try {
            const data = this.project.toJSON();
            data.layers = this.layers;
            data.id = this.project.generateId();
            const tc = document.createElement('canvas'); tc.width = 200; tc.height = 260;
            const ctx = tc.getContext('2d'); ctx.fillStyle = '#111'; ctx.fillRect(0, 0, 200, 260);
            const svgEl = document.getElementById('vectorCanvas');
            if (svgEl) {
                const sd = new XMLSerializer().serializeToString(svgEl);
                const blob = new Blob([sd], { type: 'image/svg+xml;charset=utf-8' });
                const url = URL.createObjectURL(blob);
                const img = new Image();
                await new Promise((res, rej) => { img.onload = res; img.onerror = rej; img.src = url; });
                ctx.drawImage(img, 0, 0, 200, 260); URL.revokeObjectURL(url);
            }
            data.thumbnail = tc.toDataURL('image/png');
            await storage.saveCollection(data);
            const btn = document.getElementById('saveToCollectionBtn');
            if (btn) { const o = btn.innerHTML; btn.textContent = '✓ Saved!'; setTimeout(() => btn.innerHTML = o, 2000); }
        } catch (e) { console.error('[VectorEditor] Collection save failed:', e); }
    }
}

new VectorEditor();
