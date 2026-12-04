// IndexedDB wrapper for project storage
export class ProjectStorage {
    constructor() {
        this.dbName = 'PixelArtDesigner';
        this.version = 8; // Bumped to 8 for Workspace Isolation
        this.storeName = 'projects'; // Legacy
        this.workspaceStoreName = 'workspace';
        this.collectionStoreName = 'collections';
        this.folderStoreName = 'folders'; // New folders store
        this.db = null;
        this.initPromise = null;
        this.migrationCompleted = false;
    }

    async init() {
        if (this.initPromise) return this.initPromise;

        this.initPromise = new Promise((resolve, reject) => {
            console.log(`[Storage] Initializing ${this.dbName} (v${this.version})...`);
            const request = indexedDB.open(this.dbName, this.version);

            request.onerror = () => reject(request.error);
            request.onsuccess = async () => {
                this.db = request.result;
                console.log(`[Storage] Database ${this.dbName} opened successfully. Stores:`, Array.from(this.db.objectStoreNames));

                // Request Armored Storage (Persistence)
                await this.requestPersistence();

                // Run migration if needed
                await this.runMigration();

                resolve();
            };

            request.onupgradeneeded = (event) => {
                const db = event.target.result;
                const oldVersion = event.oldVersion;
                const tx = event.target.transaction;

                console.log(`[Storage] Upgrading from version ${oldVersion} to ${this.version}`);

                // Create workspace store (single persistent workspace)
                if (!db.objectStoreNames.contains(this.workspaceStoreName)) {
                    const workspaceStore = db.createObjectStore(this.workspaceStoreName, { keyPath: 'id' });
                    workspaceStore.createIndex('updatedAt', 'updatedAt', { unique: false });
                    console.log('[Storage] Created workspace store');
                }

                // Create collections store (renamed from designs)
                if (!db.objectStoreNames.contains(this.collectionStoreName)) {
                    const collectionStore = db.createObjectStore(this.collectionStoreName, { keyPath: 'id' });
                    collectionStore.createIndex('updatedAt', 'updatedAt', { unique: false });
                    collectionStore.createIndex('createdAt', 'createdAt', { unique: false });
                    collectionStore.createIndex('folderId', 'folderId', { unique: false });
                    collectionStore.createIndex('workspaceId', 'workspaceId', { unique: false }); // V8: Workspace isolation
                    console.log('[Storage] Created collections store');
                } else {
                    const collectionStore = tx.objectStore(this.collectionStoreName);
                    if (!collectionStore.indexNames.contains('folderId')) {
                        collectionStore.createIndex('folderId', 'folderId', { unique: false });
                    }
                    if (!collectionStore.indexNames.contains('workspaceId')) {
                        collectionStore.createIndex('workspaceId', 'workspaceId', { unique: false }); // V8: Workspace isolation
                        console.log('[Storage] Added workspaceId index to collections');
                    }
                }

                // Create folders store
                if (!db.objectStoreNames.contains(this.folderStoreName)) {
                    const folderStore = db.createObjectStore(this.folderStoreName, { keyPath: 'id' });
                    folderStore.createIndex('updatedAt', 'updatedAt', { unique: false });
                    folderStore.createIndex('workspaceId', 'workspaceId', { unique: false }); // V8: Workspace isolation
                    console.log('[Storage] Created folders store');
                } else {
                    const folderStore = tx.objectStore(this.folderStoreName);
                    if (!folderStore.indexNames.contains('workspaceId')) {
                        folderStore.createIndex('workspaceId', 'workspaceId', { unique: false }); // V8: Workspace isolation
                        console.log('[Storage] Added workspaceId index to folders');
                    }
                }

                // Migrate old 'designs' to 'collections' if needed
                if (db.objectStoreNames.contains('designs') && !db.objectStoreNames.contains(this.collectionStoreName)) {
                    console.log('[Storage] Migrating designs to collections...');
                    // Note: Can't migrate during upgrade, will handle in init()
                }

                // Keep legacy 'projects' store for migration (will be removed after migration)
                if (!db.objectStoreNames.contains(this.storeName)) {
                    const projectStore = db.createObjectStore(this.storeName, { keyPath: 'id' });
                    projectStore.createIndex('updatedAt', 'updatedAt', { unique: false });
                    projectStore.createIndex('createdAt', 'createdAt', { unique: false });
                }
            };
        });
    }

    async runMigration() {
        // Migration V8: Workspace Isolation
        const migrationV8 = localStorage.getItem('kdp_workspace_migration_v8');
        if (migrationV8 !== 'completed') {
            console.log('[Storage] Running Workspace Isolation Migration (V8)...');

            try {
                // 1. Ensure a default workspace exists
                await this.getOrCreateWorkspace();

                // 2. Patch all current collections to belong to workspace_main if they don't have a workspaceId
                const collections = await this._getAllFromStore(this.collectionStoreName);
                for (const item of collections) {
                    if (!item.workspaceId) {
                        item.workspaceId = 'workspace_main';
                        await this.saveCollection(item);
                    }
                }

                // 3. Patch all current folders
                const folders = await this._getAllFromStore(this.folderStoreName);
                for (const folder of folders) {
                    if (!folder.workspaceId) {
                        folder.workspaceId = 'workspace_main';
                        await this.saveFolder(folder);
                    }
                }

                localStorage.setItem('kdp_workspace_migration_v8', 'completed');
                console.log('[Storage] V8 Workspace Migration completed.');
            } catch (err) {
                console.error('[Storage] V8 Migration failed:', err);
            }
        }

        // Migration V9: Heal Bad Names from Duplicate Bug
        const migrationV9 = localStorage.getItem('kdp_name_heal_v9');
        if (migrationV9 !== 'completed') {
            console.log('[Storage] Running Name Healing Migration (V9)...');
            try {
                const collections = await this._getAllFromStore(this.collectionStoreName);
                let healedCount = 0;
                for (const item of collections) {
                    if (item.name) {
                        const originalName = item.name;
                        // Strip trailing 4-digit sequences indicating the infinite append bug
                        let healedName = originalName.replace(/\s*\(Copy\)[\d\s]*/g, ' (Copy)');
                        // Also catch the edge case of pure numbers if (Copy) was somehow removed but numbers remained
                        healedName = healedName.replace(/(\s\d{4}){3,}$/, ''); // Only strip if there are 3+ appended

                        if (healedName !== originalName) {
                            item.name = healedName.trim() || 'Untitled Design';
                            await this.saveCollection(item);
                            healedCount++;
                        }
                    }
                }
                localStorage.setItem('kdp_name_heal_v9', 'completed');
                console.log(`[Storage] V9 Name Healing completed. Healed ${healedCount} items.`);
            } catch (err) {
                console.error('[Storage] V9 Migration failed:', err);
            }
        }

        // Check if old migration already completed
        const migrationFlag = localStorage.getItem('kdp_workspace_migration_v5');
        if (migrationFlag === 'completed') {
            return;
        }

        console.log('[Storage] Checking for legacy migration needs...');
        // ... (legacy migration code continues below)
    }

    // --- Active Workspace Management ---

    getActiveWorkspaceId() {
        return localStorage.getItem('kdp_active_workspace_id') || 'workspace_main';
    }

    setActiveWorkspaceId(id) {
        localStorage.setItem('kdp_active_workspace_id', id);
    }

    /**
     * Deep Validation: Ensures gridData is never null before a write.
     * Repairs corrupt rows or missing grids on the fly.
     */
    _validateAndHealProjectData(data) {
        if (!data) return data;

        // Vector projects don't have gridData — skip grid validation
        if (data.type === 'vector') return data;

        // 1. Ensure gridData exists
        if (!data.gridData || !Array.isArray(data.gridData)) {
            console.error(`%c[Storage] CRITICAL: Invalid gridData detected for "${data.name || 'Unknown'}" (${data.id})! Repairing...`, "color: #ff0000; font-weight: bold;");
            // Reconstruct from gridSize
            const [width, height] = (data.gridSize || '31x41').split('x').map(Number);
            data.gridData = Array(height).fill(0).map(() => Array(width).fill(0));
        }

        // 2. Ensure no null rows
        const height = data.gridData.length;
        const [expectedWidth] = (data.gridSize || '31x41').split('x').map(Number);

        for (let y = 0; y < height; y++) {
            if (!data.gridData[y] || !Array.isArray(data.gridData[y])) {
                data.gridData[y] = Array(expectedWidth).fill(0);
            } else {
                // 3. Ensure no null pixels in row
                for (let x = 0; x < data.gridData[y].length; x++) {
                    if (data.gridData[y][x] === null || data.gridData[y][x] === undefined) {
                        data.gridData[y][x] = 0;
                    }
                }
            }
        }

        return data;
    }

    async _getAllFromStore(storeName) {
        return new Promise((resolve, reject) => {
            const transaction = this.db.transaction([storeName], 'readonly');
            const objectStore = transaction.objectStore(storeName);
            const request = objectStore.getAll();

            request.onsuccess = () => resolve(request.result || []);
            request.onerror = () => reject(request.error);
        });
    }

    async saveProject(project) {
        if (!this.db || (this.db && this.db.readyState === 'closed')) {
            this.initPromise = null;
            await this.init();
        }

        return new Promise((resolve, reject) => {
            try {
                const transaction = this.db.transaction([this.storeName], 'readwrite');
                const objectStore = transaction.objectStore(this.storeName);

                const dataToSave = this._validateAndHealProjectData(project.toJSON());
                const request = objectStore.put(dataToSave);

                request.onsuccess = () => resolve(request.result);
                request.onerror = () => reject(request.error);
            } catch (err) {
                reject(err);
            }
        });
    }

    async getProject(id) {
        if (!this.db) await this.init();

        return new Promise((resolve, reject) => {
            const transaction = this.db.transaction([this.storeName], 'readonly');
            const objectStore = transaction.objectStore(this.storeName);
            const request = objectStore.get(id);

            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
        });
    }

    async getAllProjects() {
        if (!this.db) await this.init();
        console.log(`[Storage] Fetching all projects from store: ${this.storeName}`);

        return new Promise((resolve, reject) => {
            const transaction = this.db.transaction([this.storeName], 'readonly');
            const objectStore = transaction.objectStore(this.storeName);

            // Log absolute count for debugging
            const countReq = objectStore.count();
            countReq.onsuccess = () => console.log(`[Storage] Absolute record count for ${this.storeName}: ${countReq.result}`);

            try {
                const index = objectStore.index('updatedAt');
                const request = index.openCursor(null, 'prev');
                const projects = [];

                request.onsuccess = (event) => {
                    const cursor = event.target.result;
                    if (cursor) {
                        projects.push(cursor.value);
                        cursor.continue();
                    } else {
                        // Success - but if empty, try direct scan as fallback
                        if (projects.length === 0) {
                            this._fetchDirectly(objectStore).then(resolve).catch(reject);
                        } else {
                            resolve(projects);
                        }
                    }
                };
                request.onerror = () => this._fetchDirectly(objectStore).then(resolve).catch(reject);
            } catch (e) {
                this._fetchDirectly(objectStore).then(resolve).catch(reject);
            }
        });
    }

    async _fetchDirectly(objectStore) {
        return new Promise((resolve, reject) => {
            const request = objectStore.openCursor();
            const results = [];
            request.onsuccess = (event) => {
                const cursor = event.target.result;
                if (cursor) {
                    results.push(cursor.value);
                    cursor.continue();
                } else {
                    // Sort in memory (fallback)
                    results.sort((a, b) => {
                        const dateA = new Date(a.updatedAt || a.createdAt || 0);
                        const dateB = new Date(b.updatedAt || b.createdAt || 0);
                        return dateB - dateA;
                    });
                    resolve(results);
                }
            };
            request.onerror = () => reject(request.error);
        });
    }

    async deleteProject(id) {
        if (!this.db) await this.init();

        return new Promise((resolve, reject) => {
            const transaction = this.db.transaction([this.storeName], 'readwrite');
            const objectStore = transaction.objectStore(this.storeName);
            const request = objectStore.delete(id);

            request.onsuccess = () => resolve();
            request.onerror = () => reject(request.error);
        });
    }

    async duplicateProject(id) {
        const original = await this.getProject(id);
        if (!original) throw new Error('Project not found');

        const baseName = original.name.replace(/\s*\(Copy\)[\d\s]*/g, '');
        const duplicate = {
            ...original,
            id: `project_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
            name: `${baseName} (Copy) ${Date.now().toString().slice(-4)}`,
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString()
        };

        await this.saveProject({ toJSON: () => duplicate });
        return duplicate;
    }

    async clearAll() {
        if (!this.db) await this.init();

        return Promise.all([
            this._clearStore(this.storeName),
            this._clearStore(this.designStoreName)
        ]);
    }

    async _clearStore(storeName) {
        return new Promise((resolve, reject) => {
            const transaction = this.db.transaction([storeName], 'readwrite');
            const objectStore = transaction.objectStore(storeName);
            const request = objectStore.clear();
            request.onsuccess = () => resolve();
            request.onerror = () => reject(request.error);
        });
    }

    // --- Workspace Methods ---

    async getOrCreateWorkspace() {
        if (!this.db) await this.init();

        const activeId = this.getActiveWorkspaceId();

        return new Promise(async (resolve, reject) => {
            const transaction = this.db.transaction([this.workspaceStoreName], 'readonly');
            const objectStore = transaction.objectStore(this.workspaceStoreName);
            const request = objectStore.get(activeId);

            request.onsuccess = async () => {
                if (request.result) {
                    resolve(request.result);
                } else {
                    // Create default workspace if none found
                    const { Project } = await import('../models/Project.js');
                    const defaultWorkspace = new Project({
                        name: activeId === 'workspace_main' ? 'Default Workspace' : 'New Workspace',
                        gridSize: '31x41',
                        bookSize: '8.5x11'
                    });
                    defaultWorkspace.id = activeId;
                    await this.saveWorkspace(defaultWorkspace.toJSON());
                    resolve(defaultWorkspace.toJSON());
                }
            };
            request.onerror = () => reject(request.error);
        });
    }

    async getAllWorkspaces() {
        if (!this.db) await this.init();
        return this._getAllFromStore(this.workspaceStoreName);
    }

    async saveWorkspace(workspace) {
        if (!this.db) await this.init();

        console.log(`[Storage] saveWorkspace called for ID: ${workspace.id || (typeof workspace.toJSON === 'function' ? workspace.toJSON().id : 'unknown')}`);
        // console.trace('[Storage] saveWorkspace trace');

        if (typeof workspace.toJSON === 'function') {
            workspace = workspace.toJSON();
        }

        workspace = this._validateAndHealProjectData(workspace);
        if (!workspace.id) workspace.id = `workspace_${Date.now()}`;
        workspace.updatedAt = new Date().toISOString();

        return new Promise((resolve, reject) => {
            const transaction = this.db.transaction([this.workspaceStoreName], 'readwrite');
            const objectStore = transaction.objectStore(this.workspaceStoreName);
            const request = objectStore.put(workspace);

            request.onsuccess = () => resolve(workspace);
            request.onerror = () => reject(request.error);
        });
    }

    async renameWorkspace(id, newName) {
        const workspace = await this.getWorkspace(id);
        if (!workspace) return;
        workspace.name = newName;
        workspace.workspaceName = newName;
        return this.saveWorkspace(workspace);
    }

    async getWorkspace(id) {
        if (!this.db) await this.init();
        return new Promise((resolve, reject) => {
            const tx = this.db.transaction([this.workspaceStoreName], 'readonly');
            const store = tx.objectStore(this.workspaceStoreName);
            const req = store.get(id);
            req.onsuccess = () => resolve(req.result);
            req.onerror = () => reject(req.error);
        });
    }

    async deleteWorkspace(id) {
        if (id === 'workspace_main') return; // Cannot delete default
        if (!this.db) await this.init();

        // Delete all collections and folders in this workspace
        const collections = await this.getAllCollections(id);
        for (const c of collections) await this.deleteCollection(c.id);

        const folders = await this.getFolders(id);
        for (const f of folders) await this.deleteFolder(f.id);

        return new Promise((resolve, reject) => {
            const tx = this.db.transaction([this.workspaceStoreName], 'readwrite');
            const req = tx.objectStore(this.workspaceStoreName).delete(id);
            req.onsuccess = () => resolve();
            req.onerror = () => reject(req.error);
        });
    }

    // --- Collection Methods ---

    async saveCollection(collection) {
        if (!this.db) await this.init();

        console.trace('[Storage] saveCollection stack trace');
        console.log(`[Storage] saveCollection called for ID: ${collection.id}, Name: ${collection.name}, workspaceId: ${collection.workspaceId || 'undefined'}`);

        if (!collection.workspaceId) {
            collection.workspaceId = this.getActiveWorkspaceId();
            console.log(`[Storage] Added fallback workspaceId: ${collection.workspaceId}`);
        }

        if (!collection.createdAt) {
            collection.createdAt = new Date().toISOString();
        }
        collection.updatedAt = new Date().toISOString();

        collection = this._validateAndHealProjectData(collection);

        return new Promise((resolve, reject) => {
            const transaction = this.db.transaction([this.collectionStoreName], 'readwrite');
            const objectStore = transaction.objectStore(this.collectionStoreName);
            const request = objectStore.put(collection);

            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
        });
    }

    async getAllCollections(workspaceId = null) {
        if (!this.db) await this.init();
        const targetWorkspaceId = workspaceId || this.getActiveWorkspaceId();

        return new Promise((resolve, reject) => {
            const transaction = this.db.transaction([this.collectionStoreName], 'readonly');
            const objectStore = transaction.objectStore(this.collectionStoreName);
            const index = objectStore.index('workspaceId');
            const request = index.getAll(targetWorkspaceId);

            request.onsuccess = () => {
                const results = request.result || [];
                // Sort by updatedAt descending
                results.sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));
                resolve(results);
            };
            request.onerror = () => reject(request.error);
        });
    }

    async getCollection(id) {
        if (!this.db) await this.init();

        return new Promise((resolve, reject) => {
            const transaction = this.db.transaction([this.collectionStoreName], 'readonly');
            const objectStore = transaction.objectStore(this.collectionStoreName);
            const request = objectStore.get(id);

            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
        });
    }

    async deleteCollection(id) {
        if (!this.db) await this.init();

        return new Promise((resolve, reject) => {
            const transaction = this.db.transaction([this.collectionStoreName], 'readwrite');
            const objectStore = transaction.objectStore(this.collectionStoreName);
            const request = objectStore.delete(id);

            request.onsuccess = () => resolve();
            request.onerror = () => reject(request.error);
        });
    }

    /**
     * Armored Storage: Requests persistence from Chrome to prevent auto-eviction.
     */
    async requestPersistence() {
        if (navigator.storage && navigator.storage.persist) {
            const isPersisted = await navigator.storage.persisted();
            console.log(`[Storage] Current Persistence status: ${isPersisted ? '✅ PERSISTENT (Safe)' : '⚠️ BEST EFFORT (Deletable)'}`);

            if (!isPersisted) {
                console.log('[Storage] Requesting Armored Storage status...');
                const granted = await navigator.storage.persist();
                console.log(`[Storage] Armored status: ${granted ? '✅ GRANTED' : '❌ DENIED (Chrome may still delete data if disk is low)'}`);
                return { isPersisted: granted, denied: !granted };
            }
            return { isPersisted: true, denied: false };
        }
        return { isPersisted: false, denied: false, unsupported: true };
    }

    // --- Legacy Project Methods (kept for backward compatibility during migration) ---

    async getAllDesigns() {
        // Redirect to collections
        return this.getAllCollections();
    }

    async saveDesign(design) {
        // Redirect to collections
        return this.saveCollection(design);
    }

    async deleteDesign(id) {
        // Redirect to collections
        return this.deleteCollection(id);
    }

    // --- Folder Methods ---

    async getFolders(workspaceId = null) {
        if (!this.db) await this.init();
        const targetWorkspaceId = workspaceId || this.getActiveWorkspaceId();

        return new Promise((resolve, reject) => {
            const transaction = this.db.transaction([this.folderStoreName], 'readonly');
            const objectStore = transaction.objectStore(this.folderStoreName);
            const index = objectStore.index('workspaceId');
            const request = index.getAll(targetWorkspaceId);

            request.onsuccess = () => {
                const folders = request.result || [];
                // Sort by name
                folders.sort((a, b) => a.name.localeCompare(b.name));
                resolve(folders);
            };
            request.onerror = () => reject(request.error);
        });
    }

    async saveFolder(folder) {
        if (!this.db) await this.init();

        if (!folder.workspaceId) {
            folder.workspaceId = this.getActiveWorkspaceId();
        }

        folder.updatedAt = new Date().toISOString();
        if (!folder.id) {
            folder.id = `folder_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
        }

        return new Promise((resolve, reject) => {
            const transaction = this.db.transaction([this.folderStoreName], 'readwrite');
            const objectStore = transaction.objectStore(this.folderStoreName);
            const request = objectStore.put(folder);

            request.onsuccess = () => resolve(folder);
            request.onerror = () => reject(request.error);
        });
    }

    async renameFolder(id, newName) {
        if (!this.db) await this.init();

        // 1. Get existing folder directly by ID
        return new Promise((resolve, reject) => {
            const tx = this.db.transaction([this.folderStoreName], 'readwrite');
            const store = tx.objectStore(this.folderStoreName);
            const getReq = store.get(id);

            getReq.onsuccess = async () => {
                const folder = getReq.result;
                if (!folder) return reject(new Error('Folder not found'));
                folder.name = newName;
                folder.updatedAt = new Date().toISOString();
                const putReq = store.put(folder);
                putReq.onsuccess = () => resolve(folder);
                putReq.onerror = () => reject(putReq.error);
            };
            getReq.onerror = () => reject(getReq.error);
        });
    }

    async deleteFolder(id) {
        if (!this.db) await this.init();

        return new Promise(async (resolve, reject) => {
            try {
                // 1. Delete all items in this folder
                const collections = await this.getAllCollections();
                const itemsInFolder = collections.filter(c => c.folderId === id);

                for (const item of itemsInFolder) {
                    await this.deleteCollection(item.id);
                }

                // 2. Delete the folder itself
                const transaction = this.db.transaction([this.folderStoreName], 'readwrite');
                const objectStore = transaction.objectStore(this.folderStoreName);
                const request = objectStore.delete(id);

                request.onsuccess = () => resolve();
                request.onerror = () => reject(request.error);
            } catch (err) {
                reject(err);
            }
        });
    }

    async updateItemFolder(itemId, folderId) {
        if (!this.db) await this.init();

        const collection = await this.getCollection(itemId);
        if (!collection) return;

        collection.folderId = folderId;
        collection.updatedAt = new Date().toISOString();

        return this.saveCollection(collection);
    }

    async moveCollectionToWorkspace(itemId, workspaceId) {
        if (!this.db) await this.init();

        const collection = await this.getCollection(itemId);
        if (!collection) return;

        collection.workspaceId = workspaceId;
        collection.folderId = null; // Reset folder when moving to a new workspace
        collection.updatedAt = new Date().toISOString();

        return this.saveCollection(collection);
    }

    // healCollectionImages - Automatically regenerate missing thumbnails
    async healCollectionImages() {
        if (!this.db) await this.init();

        console.log('[Storage] Healing collection images...');
        const collections = await this.getAllCollections();
        const missing = collections.filter(c => !c.thumbnail);

        if (missing.length === 0) {
            console.log('[Storage] No missing thumbnails found.');
            return;
        }

        console.log(`[Storage] Found ${missing.length} items with missing thumbnails. Healing...`);
        const { Project } = await import('../models/Project.js');

        for (const item of missing) {
            try {
                const tempCanvas = document.createElement('canvas');
                // Use a standard small cell size (4px) for dashboard performance
                Project.renderToCanvas(item.gridData, item.palette, tempCanvas, 4);
                item.thumbnail = tempCanvas.toDataURL('image/png');
                await this.saveCollection(item);
            } catch (err) {
                console.error(`[Storage] Failed to heal item ${item.id}:`, err);
            }
        }
        console.log('[Storage] Healing complete.');
    }

    // backupAll - Export all data (stores) to a single JSON blob
    async backupAll() {
        if (!this.db) await this.init();
        console.log('[Storage] Starting full backup...');

        const stores = Array.from(this.db.objectStoreNames);
        const backup = {
            version: this.version,
            timestamp: new Date().toISOString(),
            origin: window.location.origin,
            data: {}
        };

        for (const storeName of stores) {
            try {
                const items = await this._getAllFromStore(storeName);

                // Convert Blobs to Base64 for JSON serialization
                for (const item of items) {
                    if (item.sourceImage instanceof Blob) {
                        item.sourceImage = await this._blobToBase64(item.sourceImage);
                    }
                }

                backup.data[storeName] = items;
            } catch (err) {
                console.warn(`[Storage] Failed to backup store: ${storeName}`, err);
            }
        }

        const json = JSON.stringify(backup, null, 2);
        const blob = new Blob([json], { type: 'application/json' });
        const url = URL.createObjectURL(blob);

        const fileName = `kdp_backup_${window.location.port || '80'}_${new Date().toISOString().split('T')[0]}.json`;
        const link = document.createElement('a');
        link.href = url;
        link.download = fileName;
        link.click();

        console.log('[Storage] Backup triggered successfully.');
        return backup;
    }

    async restoreAll(backupData) {
        if (!backupData) {
            const input = prompt('Paste backup JSON here:');
            if (!input) return;
            try {
                backupData = JSON.parse(input);
            } catch (e) {
                alert('Invalid JSON content!');
                return;
            }
        }

        if (!this.db) await this.init();
        console.log('[Storage] Analyzing backup format...');

        // 1. Detect format: Is it a multi-store backup or a single project?
        const isMultiStore = !!(backupData.data && typeof backupData.data === 'object');
        const isSingleProject = !!(backupData.gridData && backupData.id);

        if (!isMultiStore && !isSingleProject) {
            console.error('[Storage] Unknown backup format', backupData);
            alert('Error: This file does not appear to be a valid backup or design file.');
            return;
        }

        if (isSingleProject) {
            console.log('[Storage] Single design detected. Importing into collections...');
            // If it's the main workspace, give it a new ID to avoid overwriting current
            if (backupData.id === 'workspace_main') {
                backupData.id = 'restored_' + Date.now();
                backupData.name = (backupData.name || 'Restored Design') + ' (Imported)';
            }
            await this.saveCollection(backupData);
            alert('Single design imported successfully! Reloading...');
            window.location.reload();
            return;
        }

        console.log('[Storage] Multi-store backup detected. Starting restoration...');
        const stores = Object.keys(backupData.data);
        const activeStores = Array.from(this.db.objectStoreNames);

        for (const storeName of stores) {
            const items = backupData.data[storeName];
            if (!items || !Array.isArray(items)) continue;

            let targetStore = storeName;
            if (!activeStores.includes(targetStore)) {
                if (targetStore === 'designs') targetStore = 'collections';
                else if (targetStore === 'projects') targetStore = 'collections';
                else {
                    console.warn(`[Storage] Skipping unknown store in backup: ${storeName}`);
                    continue;
                }
            }

            console.log(`[Storage] Restoring ${items.length} items to ${targetStore} (from ${storeName})...`);

            // 1. Pre-process items (Base64 -> Blob)
            for (const item of items) {
                if (typeof item.sourceImage === 'string' && item.sourceImage.startsWith('data:image')) {
                    item.sourceImage = await this._base64ToBlob(item.sourceImage);
                }
            }

            // 2. Write to DB
            await new Promise((resolve, reject) => {
                try {
                    const transaction = this.db.transaction([targetStore], 'readwrite');
                    const objectStore = transaction.objectStore(targetStore);

                    transaction.oncomplete = () => {
                        console.log(`[Storage] Successfully restored ${items.length} items to ${targetStore}`);
                        resolve();
                    };
                    transaction.onerror = (e) => {
                        const err = e.target.error;
                        if (err.name === 'QuotaExceededError') {
                            alert('CRITICAL ERROR: Disk Full! Chrome is refusing to write data to storage because your drive is nearly full. Please free up space on your C: drive (aim for 5GB+) and try again.');
                        } else {
                            alert('Restore failed: ' + err.message);
                        }
                        reject(err);
                    };

                    for (const item of items) {
                        objectStore.put(item);
                    }
                } catch (e) {
                    console.error(`[Storage] Transaction failed for store ${targetStore}:`, e);
                    reject(e);
                }
            });
        }

        // Clear migration flags to ensure app state refresh
        localStorage.removeItem('kdp_workspace_migration_v4');
        localStorage.removeItem('kdp_workspace_migration_v5');
        localStorage.removeItem('kdp_storage_warning_dismissed'); // Show warning again if env changed

        console.log('[Storage] Restoration complete! Please reload the page.');
        alert('Data restored successfully! The page will now reload.');
        window.location.reload();
    }

    _blobToBase64(blob) {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onloadend = () => resolve(reader.result);
            reader.onerror = reject;
            reader.readAsDataURL(blob);
        });
    }

    async _base64ToBlob(base64) {
        const res = await fetch(base64);
        return await res.blob();
    }
}

// Singleton instance
export const storage = new ProjectStorage();

// Emergency Rescue Tool (Exposed globally for console use)
window.storageRescue = {
    listDatabases: async () => {
        if (!indexedDB.databases) return "Feature not supported in this browser.";
        const dbs = await indexedDB.databases();
        console.log("Found Databases:", dbs);
        return dbs;
    },
    deepScan: async (dbName) => {
        const req = indexedDB.open(dbName);
        return new Promise((resolve) => {
            req.onsuccess = () => {
                const db = req.result;
                const stores = Array.from(db.objectStoreNames);
                console.log(`Scanning DB: ${dbName}`, stores);
                db.close();
                resolve({ name: dbName, stores });
            };
            req.onerror = () => resolve({ error: req.error });
        });
    },
    // Scan EVERYTHING across all databases
    fullDiagnosticScan: async () => {
        if (!indexedDB.databases) return "Feature not supported.";
        const dbs = await indexedDB.databases();
        const results = {};
        console.log("%c[Storage Rescue] Starting Full Diagnostic Scan...", "color: #007bff; font-weight: bold;");

        for (const dbInfo of dbs) {
            try {
                const db = await new Promise((resolve, reject) => {
                    const req = indexedDB.open(dbInfo.name);
                    req.onsuccess = () => resolve(req.result);
                    req.onerror = () => reject(req.error);
                });

                const stores = Array.from(db.objectStoreNames);
                const counts = {};
                for (const storeName of stores) {
                    const tx = db.transaction(storeName, 'readonly');
                    const store = tx.objectStore(storeName);
                    counts[storeName] = await new Promise((res) => {
                        const countReq = store.count();
                        countReq.onsuccess = () => res(countReq.result);
                        countReq.onerror = () => res('err');
                    });
                }
                results[dbInfo.name] = { version: db.version, stores: counts };
                db.close();
            } catch (e) {
                results[dbInfo.name] = { error: e.message };
            }
        }
        console.table(results);
        return results;
    },
    // The Ultimate Backup: Grabs every single record from every single DB it finds
    superBackup: async () => {
        if (!indexedDB.databases) return "Feature not supported.";
        const dbs = await indexedDB.databases();
        const totalBackup = {
            timestamp: new Date().toISOString(),
            origin: window.location.origin,
            databases: {}
        };
        console.log("[Storage Rescue] Running Super Backup...");
        for (const dbInfo of dbs) {
            console.log(`[Storage Rescue] Backing up DB: ${dbInfo.name}`);
            const db = await new Promise(r => {
                const req = indexedDB.open(dbInfo.name);
                req.onsuccess = () => r(req.result);
            });
            const dbData = {};
            for (const storeName of db.objectStoreNames) {
                const tx = db.transaction(storeName, 'readonly');
                const store = tx.objectStore(storeName);
                dbData[storeName] = await new Promise(res => {
                    const req = store.getAll();
                    req.onsuccess = () => {
                        console.log(`  - ${storeName}: ${req.result.length} items`);
                        res(req.result);
                    }
                    req.onerror = () => res([]);
                });
            }
            totalBackup.databases[dbInfo.name] = dbData;
            db.close();
        }
        const json = JSON.stringify(totalBackup, null, 2);
        const blob = new Blob([json], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const fileName = `SUPER_BACKUP_${window.location.port || '80'}.json`;
        const link = document.createElement('a');
        link.href = url;
        link.download = fileName;
        link.click();
        console.log(`[Storage Rescue] Super Backup complete: ${fileName}`);
        return totalBackup;
    },
    // The Ultimate Restore: Puts data back into the current 'PixelArtDesigner' v7 DB
    superRestore: async (backupData) => {
        if (!backupData) {
            const input = prompt('Paste Super Backup JSON here:');
            if (!input) return;
            try {
                backupData = JSON.parse(input);
            } catch (e) {
                alert('Invalid JSON!');
                return;
            }
        }
        if (!storage.db) await storage.init();

        console.log("[Storage Rescue] Executing Super Restore into active database...");

        const activeStores = Array.from(storage.db.objectStoreNames);

        for (const dbName in backupData.databases) {
            const dbContent = backupData.databases[dbName];
            for (const storeName in dbContent) {
                const items = dbContent[storeName];
                if (!items || items.length === 0) continue;

                let targetStore = storeName;
                if (!activeStores.includes(targetStore)) {
                    if (targetStore === 'designs') targetStore = 'collections';
                    else if (targetStore === 'projects') targetStore = 'collections';
                }

                if (activeStores.includes(targetStore)) {
                    console.log(`[Storage Rescue] Importing ${items.length} items from ${dbName}/${storeName} -> current/${targetStore}`);
                    const transaction = storage.db.transaction([targetStore], 'readwrite');
                    const objectStore = transaction.objectStore(targetStore);
                    for (const item of items) {
                        objectStore.put(item);
                    }
                } else {
                    console.warn(`[Storage Rescue] No target store found for ${storeName}, skipping.`);
                }
            }
        }

        localStorage.removeItem('kdp_workspace_migration_v5');
        alert('Super Restore complete! Reloading...');
        window.location.reload();
    },
    backupAll: () => storage.backupAll(),
    restoreAll: (data) => storage.restoreAll(data)
};
