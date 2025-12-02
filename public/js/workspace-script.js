// Element Registry
class ElementRegistry {
    constructor() { this.elements = new Map(); }
    register(type, cls) { this.elements.set(type, cls); }
    create(type, data) { const C = this.elements.get(type); return C ? new C(data) : null; }
    getTypes() { return [...this.elements.keys()]; }
    getMetadata(type) { return this.elements.get(type)?.metadata; }
}
const registry = new ElementRegistry();

// Page Manager
class PageManager {
    constructor(containerId) {
        this.container = document.getElementById(containerId);
        this.elements = [];
        this.saveTimeout = null;
        this.isSaving = false;
    }

    addElement(type, data = {}) {
        const el = registry.create(type, data);
        if (!el) return null;
        this.elements.push(el);
        this.renderElement(el);
        this.save();
        return el;
    }

    renderElement(el) {
        const w = document.createElement('div');
        w.className = 'element-wrapper';
        w.id = el.id;
        // Redaction zones always at z-index 0, other elements at z-index 1
        const zIndex = el.type === 'redaction-zone' ? '0' : '1';
        Object.assign(w.style, { position: 'absolute', left: el.x + 'px', top: el.y + 'px', width: el.width + 'px', zIndex });
        if (el.height !== 'auto') w.style.height = el.height + 'px';
        const wrapperStyles = typeof el.getWrapperStyles === 'function' ? el.getWrapperStyles() : null;
        if (wrapperStyles && typeof wrapperStyles === 'object') Object.assign(w.style, wrapperStyles);
        w.dataset.visibility = el.visibility;
        w.dataset.visibleRoles = JSON.stringify(el.visibleRoles);
        w.innerHTML = el.render();
        this.addControls(w, el);
        this.container.appendChild(w);
        el.onMount(w);
        if (workspaceState.canEdit) {
            this.makeDraggable(w, el);
            this.makeResizable(w, el);
        }
    }

    addControls(w, el) {
        if (!workspaceState.canEdit) return;
        w.querySelectorAll('.visibility-badge,.settings-icon,.resize-handle').forEach(e => e.remove());
        
        const badge = document.createElement('div');
        badge.className = `visibility-badge ${w.dataset.visibility || el.visibility}`;
        badge.textContent = w.dataset.visibility || el.visibility;
        w.appendChild(badge);

        const settings = document.createElement('div');
        settings.className = 'settings-icon';
        settings.textContent = '⚙️';
        settings.addEventListener('click', function(e) {
            e.stopPropagation();
            openVisibilityModal(w.id);
        });
        w.appendChild(settings);

        const handle = document.createElement('div');
        handle.className = 'resize-handle';
        w.appendChild(handle);
    }

    refreshElement(id) {
        const el = this.elements.find(e => e.id === id);
        const w = document.getElementById(id);
        if (!el || !w) return;
        const wrapperStyles = typeof el.getWrapperStyles === 'function' ? el.getWrapperStyles() : null;
        if (typeof w._resizeCleanup === 'function') {
            w._resizeCleanup();
            delete w._resizeCleanup;
        }
        if (wrapperStyles && typeof wrapperStyles === 'object') Object.assign(w.style, wrapperStyles);
        w.innerHTML = el.render();
        this.addControls(w, el);
        el.onMount(w);
        if (workspaceState.canEdit) {
            this.makeResizable(w, el);
        }
    }

    makeDraggable(w, el) {
        let isDragging = false, draggedEls = [], offsets = [], startX, startY;
        let hasMoved = false;
        const self = this;

        const start = function(e) {
            // Don't drag if we're editing (has input/textarea focused or data-editing flag)
            if (w.dataset.editing === 'true') return;
            
            // Check for any focused input/textarea within the element
            const activeEl = document.activeElement;
            if (activeEl && w.contains(activeEl) && (activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA')) {
                return;
            }
            
            // Don't interfere with interactive elements
            const interactive = e.target.closest('button, input, textarea, a, select, .editable-title, .editable-content, .resize-handle, .settings-icon, .visibility-badge, .item-text, .task-checkbox, .item-check, .del-item, .del-btn');
            if (interactive) return;
            
            e.preventDefault();
            e.stopPropagation();

            if (e.shiftKey || e.ctrlKey || e.metaKey) w.classList.toggle('selected');
            else if (!w.classList.contains('selected')) { self.clearSelection(); w.classList.add('selected'); }

            isDragging = true;
            hasMoved = false;
            startX = e.clientX; startY = e.clientY;

            draggedEls = []; offsets = [];
            document.querySelectorAll('.element-wrapper.selected').forEach(el => {
                draggedEls.push(el);
                offsets.push({ el, startX: parseFloat(el.style.left) || 0, startY: parseFloat(el.style.top) || 0 });
            });
            if (!w.classList.contains('selected')) {
                draggedEls = [w];
                offsets = [{ el: w, startX: parseFloat(w.style.left) || 0, startY: parseFloat(w.style.top) || 0 }];
            }
            w.classList.add('dragging');
        };

        const move = function(e) {
            if (!isDragging) return;
            e.preventDefault();
            const dx = e.clientX - startX, dy = e.clientY - startY;
            
            // Only consider it "moved" if we've dragged more than 3 pixels
            if (Math.abs(dx) > 3 || Math.abs(dy) > 3) {
                hasMoved = true;
            }
            
            const canvasRect = self.container.getBoundingClientRect();
            offsets.forEach(o => {
                const x = Math.max(0, Math.min(o.startX + dx, canvasRect.width - o.el.offsetWidth));
                const y = Math.max(0, Math.min(o.startY + dy, canvasRect.height - 100));
                o.el.style.left = x + 'px'; o.el.style.top = y + 'px';
                const data = self.elements.find(e => e.id === o.el.id);
                if (data) { data.x = x; data.y = y; }
            });
        };

        const end = function() {
            if (isDragging) {
                isDragging = false;
                w.classList.remove('dragging');
                // Only save if we actually moved
                if (hasMoved) {
                    self.save();
                }
                draggedEls = []; offsets = [];
                hasMoved = false;
            }
        };

        w.addEventListener('mousedown', start);
        document.addEventListener('mousemove', move);
        document.addEventListener('mouseup', end);
        w._dragCleanup = function() { 
            w.removeEventListener('mousedown', start); 
            document.removeEventListener('mousemove', move); 
            document.removeEventListener('mouseup', end); 
        };
    }

    makeResizable(w, el) {
        const h = w.querySelector('.resize-handle');
        if (!h) return;
        let isResizing = false, startX, startY, startW, startH;
        const self = this;

        const start = function(e) { 
            e.preventDefault(); 
            e.stopPropagation(); 
            isResizing = true; 
            startX = e.clientX; 
            startY = e.clientY; 
            startW = w.offsetWidth; 
            startH = w.offsetHeight; 
        };
        const move = function(e) {
            if (!isResizing) return;
            e.preventDefault();
            const nw = startW + (e.clientX - startX), nh = startH + (e.clientY - startY);
            if (nw >= 200) { el.width = nw; w.style.width = nw + 'px'; }
            if (nh >= 120) { el.height = nh; w.style.height = nh + 'px'; }
        };
        const end = function() { if (isResizing) { isResizing = false; self.save(); } };

        h.addEventListener('mousedown', start);
        document.addEventListener('mousemove', move);
        document.addEventListener('mouseup', end);
        w._resizeCleanup = function() { 
            h.removeEventListener('mousedown', start); 
            document.removeEventListener('mousemove', move); 
            document.removeEventListener('mouseup', end); 
        };
    }

    removeElement(id) {
        const el = this.elements.find(e => e.id === id);
        if (!el) return;
        el.onDestroy();
        const w = document.getElementById(id);
        if (w) { w._dragCleanup?.(); w._resizeCleanup?.(); w.remove(); }
        this.elements = this.elements.filter(e => e.id !== id);
        this.save();
    }

    save() { 
        clearTimeout(this.saveTimeout); 
        this.saveTimeout = setTimeout(() => this.saveNow(), 1000); 
    }

    showSaveIndicator(status) {
        const indicator = document.getElementById('saveIndicator');
        if (!indicator) return;
        
        indicator.className = 'save-indicator';
        if (status === 'saving') {
            indicator.textContent = 'Saving...';
            indicator.classList.add('saving', 'show');
        } else if (status === 'saved') {
            indicator.textContent = 'Saved';
            indicator.classList.add('show');
            setTimeout(() => indicator.classList.remove('show'), 2000);
        } else if (status === 'error') {
            indicator.textContent = 'Save failed';
            indicator.classList.add('error', 'show');
            setTimeout(() => indicator.classList.remove('show'), 3000);
        }
    }

    async saveNow() {
        if (!workspaceState.canEdit) return;
        if (this.isSaving) {
            // If already saving, schedule another save after current one completes
            this.save();
            return;
        }
        
        this.isSaving = true;
        this.showSaveIndicator('saving');
        
        const items = this.elements.map(el => {
            const w = document.getElementById(el.id);
            if (w) {
                const x = parseFloat(w.style.left);
                const y = parseFloat(w.style.top);
                const ww = parseFloat(w.style.width);
                const hh = parseFloat(w.style.height);
                if (!isNaN(x) && x >= 0) el.x = x;
                if (!isNaN(y) && y >= 0) el.y = y;
                if (!isNaN(ww) && ww > 0) el.width = ww;
                if (!isNaN(hh) && hh > 0) el.height = hh;
            }
            
            // Get the serialized data from the element's toJSON method
            const json = el.toJSON();
            
            // Also include visibility from the wrapper if it exists
            if (w) {
                json.visibility = w.dataset.visibility || el.visibility;
                json.visible_to_roles = w.dataset.visibleRoles ? JSON.parse(w.dataset.visibleRoles) : el.visibleRoles;
            }
            
            return json;
        });
        
        try { 
            const res = await fetch(`/api/nodes/${workspaceState.ring}/${workspaceState.hexId}/${workspaceState.point}/items`, { 
                method: 'POST', 
                headers: { 'Content-Type': 'application/json' }, 
                body: JSON.stringify({ items }) 
            });
            if (!res.ok) throw new Error('Save failed');
            this.showSaveIndicator('saved');
        }
        catch (e) { 
            console.error('Save error:', e); 
            this.showSaveIndicator('error');
        }
        finally {
            this.isSaving = false;
        }
    }

    /**
     * Load elements from saved data.
     * Handles the customData field which contains all element-specific properties.
     * This ensures backward compatibility and future extensibility.
     */
    load(items) {
        items.forEach(i => {
            // Build customData from all possible sources
            let customData = {};
            
            // 1. If customData exists (from database), use it as the base
            if (i.customData) {
                if (typeof i.customData === 'string') {
                    // Parse if it's a JSON string
                    try {
                        customData = JSON.parse(i.customData);
                    } catch (e) {
                        console.warn('Failed to parse customData:', e);
                        customData = {};
                    }
                } else if (typeof i.customData === 'object') {
                    // Already an object
                    customData = { ...i.customData };
                }
            }
            
            // 2. Merge in title and content (backward compatibility with database columns)
            if (i.title !== undefined && i.title !== null && i.title !== '') {
                customData.title = i.title;
            }
            if (i.content !== undefined && i.content !== null && i.content !== '') {
                customData.content = i.content;
            }
            
            // 3. Create the element with all the data
            this.addElement(i.item_type || i.type, { 
                x: i.x, 
                y: i.y, 
                width: i.width, 
                height: i.height, 
                visibility: i.visibility, 
                visibleRoles: i.visible_to_roles, 
                itemId: i.item_id, 
                customData: customData
            });
        });
    }

    getSelectedElements() { return this.elements.filter(e => document.getElementById(e.id)?.classList.contains('selected')); }
    clearSelection() { document.querySelectorAll('.element-wrapper.selected').forEach(e => e.classList.remove('selected')); }
    selectElement(id, add = false) { if (!add) this.clearSelection(); document.getElementById(id)?.classList.add('selected'); }
    deleteSelected() { this.getSelectedElements().forEach(e => this.removeElement(e.id)); }
}

// Selection Box Manager
class SelectionBoxManager {
    constructor(canvasId) {
        this.canvas = document.getElementById(canvasId);
        this.box = null; this.isSelecting = false; this.startX = 0; this.startY = 0;
        this.canvas.addEventListener('mousedown', e => this.onDown(e));
        document.addEventListener('mousemove', e => this.onMove(e));
        document.addEventListener('mouseup', e => this.onUp(e));
        document.addEventListener('keydown', e => this.onKey(e));
    }

    getPos(e) { const r = this.canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }

    onDown(e) {
        if (e.target !== this.canvas && !e.target.classList.contains('lines')) return;
        if (!workspaceState?.canEdit) return;
        if (!e.shiftKey) pageManager.clearSelection();
        this.isSelecting = true;
        const p = this.getPos(e); this.startX = p.x; this.startY = p.y;
        this.box = document.createElement('div');
        this.box.className = 'selection-box';
        Object.assign(this.box.style, { left: p.x + 'px', top: p.y + 'px', width: '0', height: '0' });
        this.canvas.appendChild(this.box);
        e.preventDefault();
    }

    onMove(e) {
        if (!this.isSelecting || !this.box) return;
        const p = this.getPos(e);
        const l = Math.min(this.startX, p.x), t = Math.min(this.startY, p.y);
        const w = Math.abs(p.x - this.startX), h = Math.abs(p.y - this.startY);
        Object.assign(this.box.style, { left: l + 'px', top: t + 'px', width: w + 'px', height: h + 'px' });
        this.preview(l, t, w, h);
    }

    onUp() {
        if (!this.isSelecting) return;
        if (this.box) {
            const l = parseFloat(this.box.style.left), t = parseFloat(this.box.style.top);
            const w = parseFloat(this.box.style.width), h = parseFloat(this.box.style.height);
            if (w > 5 && h > 5) this.select(l, t, w, h);
            this.box.remove(); this.box = null;
        }
        this.isSelecting = false;
    }

    intersects(el, l, t, w, h) {
        const x = parseFloat(el.style.left), y = parseFloat(el.style.top);
        return !(x + el.offsetWidth < l || x > l + w || y + el.offsetHeight < t || y > t + h);
    }

    preview(l, t, w, h) {
        document.querySelectorAll('.element-wrapper').forEach(el => {
            el.style.outline = this.intersects(el, l, t, w, h) ? '2px dashed #2196F3' : (el.classList.contains('selected') ? '' : '');
        });
    }

    select(l, t, w, h) {
        document.querySelectorAll('.element-wrapper').forEach(el => {
            el.style.outline = '';
            if (this.intersects(el, l, t, w, h)) el.classList.add('selected');
        });
    }

    onKey(e) {
        if (!workspaceState?.canEdit) return;
        
        // Check if we're typing in any input-like element
        const activeEl = document.activeElement;
        if (activeEl) {
            const tagName = activeEl.tagName;
            // Check for standard form elements
            if (tagName === 'INPUT' || tagName === 'TEXTAREA' || tagName === 'SELECT') return;
            // Check for contenteditable
            if (activeEl.isContentEditable) return;
        }
        
        // Check if any element is being edited
        const editingElement = document.querySelector('.element-wrapper[data-editing="true"]');
        if (editingElement) return;
        
        // Handle keyboard shortcuts only when not editing
        if ((e.key === 'Delete' || e.key === 'Backspace') && pageManager.getSelectedElements().length) {
            e.preventDefault();
            if (confirm(`Delete ${pageManager.getSelectedElements().length} selected element(s)?`)) {
                pageManager.deleteSelected();
            }
        }
        if (e.key === 'a' && (e.ctrlKey || e.metaKey)) {
            e.preventDefault();
            document.querySelectorAll('.element-wrapper').forEach(w => w.classList.add('selected'));
        }
        if (e.key === 'Escape') {
            // Escape clears selection when not editing
            pageManager.clearSelection();
        }
    }
}

// State & Init
const params = new URLSearchParams(location.search);
const workspaceState = {
    ring: +params.get('ring') || 0, hexId: +params.get('hex_id') || 0, point: +params.get('point') || 0,
    currentNode: null, permissions: null, userRole: 'viewer', canEdit: false, orgRoles: []
};
window.workspaceState = workspaceState;
const pageManager = window.pageManager = new PageManager('canvas');
const selectionManager = window.selectionManager = new SelectionBoxManager('canvas');
let currentEditingItem = null;
let isTitleUpdating = false;

function updateNodeTitleUI(title) {
    const sidebarTitle = document.getElementById('nodeTitle');
    const headerTitle = document.getElementById('headerTitle');
    if (sidebarTitle) sidebarTitle.textContent = title;
    if (headerTitle) headerTitle.textContent = title;
}

function configureTitleButton() {
    const btn = document.getElementById('editTitleBtn');
    if (!btn) return;
    const editingSystemNode = workspaceState.currentNode?.owner_type === 'system';
    const canRename = workspaceState.canEdit && (!editingSystemNode || workspaceState.userRole === 'admin');
    btn.hidden = !canRename;
    if (canRename) btn.disabled = false;
}

function setTitleButtonBusy(state) {
    const btn = document.getElementById('editTitleBtn');
    if (!btn) return;
    btn.disabled = state;
}

async function handleTitleRename() {
    if (!workspaceState.currentNode || isTitleUpdating) return;
    const currentTitle = workspaceState.currentNode.title || '';
    const nextTitle = prompt('Enter a new title for this workspace', currentTitle);
    if (nextTitle === null) return;
    const trimmed = nextTitle.trim();
    if (!trimmed || trimmed === currentTitle) return;
    isTitleUpdating = true;
    setTitleButtonBusy(true);
    try {
        const res = await fetch(`/api/nodes/${workspaceState.currentNode.node_id}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ title: trimmed })
        });
        if (!res.ok) throw new Error('Failed to update title');
        workspaceState.currentNode.title = trimmed;
        updateNodeTitleUI(trimmed);
    } catch (e) {
        alert('Failed to update title');
        console.error('Title update error:', e);
    } finally {
        isTitleUpdating = false;
        setTitleButtonBusy(false);
    }
}

if (typeof registerAllElements === 'function') registerAllElements(registry);

async function init() {
    try {
        const res = await fetch(`/api/nodes/${workspaceState.ring}/${workspaceState.hexId}/${workspaceState.point}`);
        if (!res.ok) { document.querySelector('.loading').textContent = 'Node not found'; return; }
        
        const data = await res.json();
        Object.assign(workspaceState, { currentNode: data.node, permissions: data.permissions, userRole: data.userRole, canEdit: data.permissions?.can_edit || data.userRole === 'owner' });

        const node = data.node;
        updateNodeTitleUI(node.title);
        document.getElementById('nodeLocation').textContent = `Ring ${workspaceState.ring}, Hex ${workspaceState.hexId}, Point ${workspaceState.point}`;
        document.getElementById('ownerInfo').textContent = `Owner: ${node.owner_type} (${node.owner_name || node.org_name || 'N/A'})`;
        document.getElementById('roleInfo').textContent = `Your Role: ${workspaceState.userRole}`;

        const permNames = { can_view: 'View', can_edit: 'Edit', can_create_nodes: 'Create', can_delete_nodes: 'Delete', can_manage_members: 'Members', can_manage_roles: 'Roles' };
        const permsList = document.getElementById('permsList');
        if (workspaceState.permissions) {
            Object.entries(workspaceState.permissions).filter(([k]) => k.startsWith('can_')).forEach(([k, v]) => {
                const b = document.createElement('span');
                b.className = `perm-badge ${v ? '' : 'disabled'}`;
                b.textContent = permNames[k] || k;
                permsList.appendChild(b);
            });
        }

        if (node.owner_type === 'org') {
            const rolesRes = await fetch(`/api/organizations/${node.owner_id}/roles`);
            workspaceState.orgRoles = (await rolesRes.json()).roles || [];
        }

        if (workspaceState.canEdit) document.getElementById('addBtn').disabled = false;
        configureTitleButton();

        const itemsRes = await fetch(`/api/nodes/${workspaceState.ring}/${workspaceState.hexId}/${workspaceState.point}/items`);
        document.querySelector('.loading')?.remove();
        pageManager.load((await itemsRes.json()).items || []);
    } catch (e) { console.error('Init error:', e); document.querySelector('.loading').textContent = 'Error loading workspace'; }
}

// Visibility Modal
function openVisibilityModal(id) {
    currentEditingItem = document.getElementById(id);
    if (!currentEditingItem) return;
    document.getElementById('visibilityType').value = currentEditingItem.dataset.visibility || 'public';
    const rolesDiv = document.getElementById('rolesCheckboxes');
    rolesDiv.innerHTML = '';
    const current = JSON.parse(currentEditingItem.dataset.visibleRoles || '[]');
    workspaceState.orgRoles.forEach(r => {
        const l = document.createElement('label');
        l.innerHTML = `<input type="checkbox" value="${r.role_name}" ${current.includes(r.role_name) ? 'checked' : ''}> ${r.role_name}`;
        rolesDiv.appendChild(l);
    });
    toggleRolesList();
    document.getElementById('visibilityModal').classList.add('active');
}

function closeVisibilityModal() { 
    document.getElementById('visibilityModal').classList.remove('active'); 
    currentEditingItem = null; 
}

function toggleRolesList() { 
    document.getElementById('rolesGroup').style.display = document.getElementById('visibilityType').value === 'role-based' ? 'block' : 'none'; 
}

// Event Listeners - Navigation
document.addEventListener('DOMContentLoaded', function() {
    const editTitleBtn = document.getElementById('editTitleBtn');
    if (editTitleBtn) editTitleBtn.addEventListener('click', handleTitleRename);
    // Sidebar navigation
    document.querySelectorAll('.sidebar-item[data-nav]').forEach(item => {
        item.addEventListener('click', function() {
            location.href = this.dataset.nav;
        });
    });

    // Visibility type change
    document.getElementById('visibilityType').addEventListener('change', toggleRolesList);

    // Cancel button
    document.getElementById('cancelVisibilityBtn').addEventListener('click', closeVisibilityModal);

    // Visibility form submit
    document.getElementById('visibilityForm').addEventListener('submit', function(e) {
        e.preventDefault();
        if (!currentEditingItem) return;
        const vis = document.getElementById('visibilityType').value;
        const roles = [...document.querySelectorAll('#rolesCheckboxes input:checked')].map(c => c.value);
        currentEditingItem.dataset.visibility = vis;
        currentEditingItem.dataset.visibleRoles = JSON.stringify(roles);
        const badge = currentEditingItem.querySelector('.visibility-badge');
        if (badge) {
            badge.className = `visibility-badge ${vis}`;
            badge.textContent = vis;
        }
        closeVisibilityModal();
        pageManager.save();
    });

    // Close modal on backdrop click
    document.getElementById('visibilityModal').addEventListener('click', function(e) { 
        if (e.target.id === 'visibilityModal') closeVisibilityModal(); 
    });

    // Close modal on Escape key
    document.addEventListener('keydown', function(e) {
        if (e.key === 'Escape' && document.getElementById('visibilityModal').classList.contains('active')) {
            closeVisibilityModal();
        }
    });

    // Menu
    const addBtn = document.getElementById('addBtn');
    const menu = document.getElementById('menu');
    const menuItems = document.getElementById('menuItems');

    function renderMenu() {
        menuItems.innerHTML = registry.getTypes().map(t => {
            const m = registry.getMetadata(t);
            return `<div class="menu-item" data-type="${t}"><span>${m.icon}</span><span>${m.label}</span></div>`;
        }).join('');
        menuItems.querySelectorAll('.menu-item').forEach(i => {
            i.addEventListener('click', function() {
                pageManager.addElement(this.dataset.type, { x: Math.random() * 500 + 100, y: Math.random() * 300 + 100 });
                menu.classList.remove('show');
            });
        });
    }

    addBtn.addEventListener('click', function(e) {
        e.stopPropagation();
        menu.classList.toggle('show');
        renderMenu();
    });

    document.addEventListener('click', function(e) {
        if (!menu.contains(e.target) && e.target !== addBtn) {
            menu.classList.remove('show');
        }
    });

    // Initialize
    init();
});