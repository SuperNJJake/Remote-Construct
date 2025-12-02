// ============================================
// ELEMENTS.JS - Optimized Element Definitions
// ============================================

const ELEMENT_DEFINITIONS = new Map();

if (typeof window !== 'undefined' && typeof document !== 'undefined' && !window.__inlineEditClickOffHandler) {
    window.__inlineEditClickOffHandler = true;
    const handleInlineEditBlur = e => {
        const active = document.activeElement;
        if (!active) return;
        if (active === e.target) return;
        const tag = active.tagName;
        if (tag !== 'INPUT' && tag !== 'TEXTAREA') return;
        if (typeof active.closest !== 'function') return;
        const wrapper = active.closest('.element-wrapper');
        if (!wrapper || wrapper.dataset.editing !== 'true') return;
        if (typeof active.contains === 'function' && active.contains(e.target)) return;
        active.blur();
    };
    ['mousedown', 'touchstart'].forEach(evt => document.addEventListener(evt, handleInlineEditBlur, true));
}

class BaseElement {
    static metadata = { label: 'Element', icon: '📄', color: '#000' };

    constructor(data = {}) {
        const baseType = data.type || 'base';
        const generatedId = data.id || `${baseType}-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
        Object.assign(this, {
            id: generatedId,
            type: baseType,
            x: data.x ?? 100,
            y: data.y ?? 100,
            width: data.width ?? 250,
            height: data.height ?? 120,
            customData: data.customData || {},
            visibility: data.visibility || 'public',
            visibleRoles: data.visibleRoles || [],
            itemId: data.itemId || generatedId
        });
    }

    static register(type, cls) {
        if (!type || !cls) return;
        ELEMENT_DEFINITIONS.set(type, cls);
    }

    static getRegistered() {
        return ELEMENT_DEFINITIONS;
    }

    render() { return '<div style="padding:10px">Base Element</div>'; }
    onMount() {}
    onDestroy() {}

    /**
     * Serialize element for saving.
     * All custom properties are stored in customData, which gets serialized.
     * This ensures future elements with new properties will automatically work.
     */
    toJSON() {
        return {
            id: this.itemId,
            type: this.type,
            x: this.x,
            y: this.y,
            width: this.width,
            height: this.height,
            title: this.customData.title || '',
            content: this.customData.content || '',
            visibility: this.visibility,
            visible_to_roles: this.visibleRoles,
            // Store ALL customData - this is the key for saving custom element properties
            customData: this.customData
        };
    }

    getWrapperStyles() { return null; }

    // Shared helpers for editable elements
    get canEdit() { return window.workspaceState?.canEdit || false; }
    
    delBtn() {
        return this.canEdit ? '<button class="del-btn" style="position:absolute;top:8px;right:8px;background:none;border:none;color:#999;cursor:pointer;font-size:18px">×</button>' : '';
    }

    bindDelete(container) {
        container.querySelector('.del-btn')?.addEventListener('click', e => {
            e.stopPropagation();
            e.preventDefault();
            window.pageManager.removeElement(this.id);
        });
    }

    bindEditableTitle(container, fallback = 'Untitled') {
        const el = container.querySelector('.editable-title');
        if (!el) return;
        
        el.ondblclick = e => {
            e.stopPropagation();
            e.preventDefault();
            
            // Mark the wrapper as being edited
            const wrapper = container.closest('.element-wrapper');
            if (wrapper) wrapper.dataset.editing = 'true';
            
            const input = document.createElement('input');
            input.type = 'text';
            Object.assign(input.style, { 
                width: '100%', 
                border: '1px solid #2196F3', 
                padding: '4px',
                borderRadius: '3px',
                fontSize: 'inherit',
                fontWeight: 'inherit',
                fontFamily: 'inherit',
                outline: 'none'
            });
            input.value = this.customData.title;
            const originalValue = this.customData.title;
            el.replaceWith(input);
            
            // Use setTimeout to ensure focus works
            setTimeout(() => {
                input.focus();
                input.select();
            }, 0);
            
            let finished = false;
            const finish = (save = true) => {
                if (finished) return;
                finished = true;
                
                // Remove editing flag
                if (wrapper) delete wrapper.dataset.editing;
                
                if (save) {
                    this.customData.title = input.value.trim() || fallback;
                }
                window.pageManager.refreshElement(this.id);
                if (save) window.pageManager.save();
            };
            
            // Prevent drag and other interactions while editing
            input.addEventListener('mousedown', e => e.stopPropagation());
            input.addEventListener('click', e => e.stopPropagation());
            input.addEventListener('dblclick', e => e.stopPropagation());
            
            input.onblur = () => finish(true);
            
            input.onkeydown = e => {
                e.stopPropagation(); // Always stop propagation to prevent shortcuts
                if (e.key === 'Enter') {
                    e.preventDefault();
                    input.blur();
                } else if (e.key === 'Escape') {
                    e.preventDefault();
                    input.value = originalValue;
                    finish(false);
                }
                // Allow all other keys to work normally for typing
            };
        };
    }

    bindEditableContent(container, fallback = 'Empty', minH = '80px') {
        const el = container.querySelector('.editable-content');
        if (!el) return;
        
        el.ondblclick = e => {
            e.stopPropagation();
            e.preventDefault();
            
            // Mark the wrapper as being edited
            const wrapper = container.closest('.element-wrapper');
            if (wrapper) wrapper.dataset.editing = 'true';
            
            const ta = document.createElement('textarea');
            Object.assign(ta.style, { 
                width: '100%', 
                minHeight: minH, 
                border: '1px solid #2196F3', 
                padding: '6px', 
                fontFamily: 'inherit',
                fontSize: 'inherit',
                lineHeight: 'inherit',
                borderRadius: '3px',
                outline: 'none',
                resize: 'vertical'
            });
            ta.value = this.customData.content;
            const originalValue = this.customData.content;
            el.replaceWith(ta);
            
            // Use setTimeout to ensure focus works
            setTimeout(() => {
                ta.focus();
                // Move cursor to end
                ta.setSelectionRange(ta.value.length, ta.value.length);
            }, 0);
            
            let finished = false;
            const finish = (save = true) => {
                if (finished) return;
                finished = true;
                
                // Remove editing flag
                if (wrapper) delete wrapper.dataset.editing;
                
                if (save) {
                    this.customData.content = ta.value.trim() || fallback;
                }
                window.pageManager.refreshElement(this.id);
                if (save) window.pageManager.save();
            };
            
            // Prevent drag and other interactions while editing
            ta.addEventListener('mousedown', e => e.stopPropagation());
            ta.addEventListener('click', e => e.stopPropagation());
            ta.addEventListener('dblclick', e => e.stopPropagation());
            
            ta.onblur = () => finish(true);
            
            ta.onkeydown = e => {
                e.stopPropagation(); // Always stop propagation to prevent shortcuts
                
                if (e.key === 'Escape') {
                    e.preventDefault();
                    ta.value = originalValue;
                    finish(false);
                } else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                    e.preventDefault();
                    ta.blur();
                }
                // Tab - allow default behavior or blur
                else if (e.key === 'Tab') {
                    e.preventDefault();
                    ta.blur();
                }
                // Allow all other keys to work normally for typing
            };
        };
    }
}

// Note Element
class NoteElement extends BaseElement {
    static metadata = { label: 'Note', icon: '📝', color: '#000' };
    constructor(data) {
        super(data);
        this.type = 'note';
        this.customData.title ??= 'Note';
        this.customData.content ??= 'Double-click to edit...';
    }
    render() {
        const t = this.customData.title, c = this.customData.content;
        return `<div style="padding:12px;border-top:3px solid ${NoteElement.metadata.color}">
            <div style="font-weight:500;margin-bottom:8px;font-size:14px">${this.canEdit ? `<span class="editable-title" style="cursor:text">${t}</span>` : t}</div>
            <div style="font-size:13px;color:#555;line-height:1.4;min-height:50px">${this.canEdit ? `<span class="editable-content" style="cursor:text;display:block">${c}</span>` : c}</div>
            ${this.delBtn()}</div>`;
    }
    onMount(container) {
        if (!this.canEdit) return;
        this.bindDelete(container);
        this.bindEditableTitle(container, 'Note');
        this.bindEditableContent(container, 'Double-click to edit...');
    }
}
BaseElement.register('note', NoteElement);

// Task Element
class TaskElement extends BaseElement {
    static metadata = { label: 'Task', icon: '✓', color: '#3498db' };
    constructor(data) {
        super(data);
        this.type = 'task';
        this.customData.title ??= 'Task';
        this.customData.content ??= 'Task description...';
        this.customData.completed ??= false;
    }
    render() {
        const done = this.customData.completed, t = this.customData.title, c = this.customData.content;
        const strike = done ? 'text-decoration:line-through;opacity:0.6' : '';
        return `<div style="padding:12px;border-top:3px solid ${TaskElement.metadata.color}">
            <div style="display:flex;align-items:center;gap:8px;margin-bottom:8px">
                ${this.canEdit ? `<input type="checkbox" class="task-checkbox" ${done ? 'checked' : ''} style="cursor:pointer;width:16px;height:16px">` : ''}
                <div style="font-weight:500;font-size:14px;flex:1;${strike}">${this.canEdit ? `<span class="editable-title" style="cursor:text">${t}</span>` : t}</div>
                ${this.canEdit ? '<button class="del-btn" style="background:none;border:none;color:#999;cursor:pointer;font-size:18px">×</button>' : ''}
            </div>
            <div style="font-size:13px;color:#555;line-height:1.4">${this.canEdit ? `<span class="editable-content" style="cursor:text;display:block">${c}</span>` : c}</div>
        </div>`;
    }
    onMount(container) {
        if (!this.canEdit) return;
        const checkbox = container.querySelector('.task-checkbox');
        if (checkbox) {
            // Prevent drag when clicking checkbox
            checkbox.addEventListener('mousedown', e => e.stopPropagation());
            checkbox.addEventListener('change', e => {
                e.stopPropagation();
                this.customData.completed = e.target.checked;
                window.pageManager.refreshElement(this.id);
                window.pageManager.save();
            });
        }
        this.bindDelete(container);
        this.bindEditableTitle(container, 'Task');
        this.bindEditableContent(container, 'Task description...', '60px');
    }
}
BaseElement.register('task', TaskElement);

// Link Element
class LinkElement extends BaseElement {
    static metadata = { label: 'Link', icon: '🔗', color: '#e74c3c' };
    constructor(data) {
        super(data);
        this.type = 'link';
        this.height = 80;
        this.customData.title ??= 'Link';
        this.customData.url ??= 'https://';
    }
    render() {
        return `<div style="padding:12px;border-top:3px solid ${LinkElement.metadata.color}">
            <div style="font-weight:500;margin-bottom:8px;font-size:14px">
                ${this.canEdit ? `<span class="editable-title" style="cursor:pointer">${this.customData.title}</span>` : this.customData.title}
                ${this.canEdit ? '<button class="del-btn" style="background:none;border:none;color:#999;cursor:pointer;font-size:18px;float:right">×</button>' : ''}
            </div>
            <a href="${this.customData.url}" target="_blank" rel="noopener noreferrer" style="color:#3498db;text-decoration:none;font-size:12px;word-break:break-all" class="link-url">${this.customData.url}</a>
        </div>`;
    }
    onMount(container) {
        if (!this.canEdit) return;
        this.bindDelete(container);
        
        // Prevent drag when clicking on link
        const link = container.querySelector('.link-url');
        if (link) {
            link.addEventListener('mousedown', e => e.stopPropagation());
        }
        
        const titleEl = container.querySelector('.editable-title');
        if (titleEl) {
            titleEl.addEventListener('dblclick', e => {
                e.stopPropagation();
                e.preventDefault();
                
                const title = prompt('Link title:', this.customData.title);
                if (title !== null) {
                    this.customData.title = title.trim() || 'Link';
                    const url = prompt('URL:', this.customData.url);
                    if (url !== null) this.customData.url = url.trim() || 'https://';
                    window.pageManager.refreshElement(this.id);
                    window.pageManager.save();
                }
            });
        }
    }
}
BaseElement.register('link', LinkElement);

class NavigatorElement extends BaseElement {
    static metadata = { label: 'Navigator', icon: '🧭', color: '#1abc9c' };
    constructor(data) {
        super(data);
        this.type = 'navigator';
        this.height = data.height || 140;
        this.customData.title ??= 'Destination';
        this.customData.description ??= 'Jump to another page or node';
        this.customData.mode ??= 'node';
        this.customData.nodeRing ??= 0;
        this.customData.nodeHex ??= 0;
        this.customData.nodePoint ??= 0;
        this.customData.pagePath ??= '/hex';
        this.customData.buttonText ??= 'Go';
    }
    render() {
        const title = this.customData.title || 'Destination';
        const description = this.customData.description || '';
        const buttonText = this.customData.buttonText || 'Go';
        const mode = (this.customData.mode || 'node') === 'page' ? 'page' : 'node';
        const nodeRing = this.customData.nodeRing ?? '-';
        const nodeHex = this.customData.nodeHex ?? '-';
        const nodePoint = this.customData.nodePoint ?? '-';
        const pagePath = this.customData.pagePath || '/';
        const targetText = mode === 'node'
            ? `Node · Ring ${nodeRing} · Hex ${nodeHex} · Point ${nodePoint}`
            : `Page · ${pagePath}`;
        return `<div style="padding:12px;border-top:3px solid ${NavigatorElement.metadata.color}">
            <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:6px">
                <div style="font-weight:600;font-size:14px">${title}</div>
                ${this.canEdit ? '<button class="navigator-config" style="background:none;border:none;color:#999;cursor:pointer;font-size:16px;padding:4px;margin-left:8px">⚙</button>' : ''}
            </div>
            <div style="font-size:12px;color:#555;margin-bottom:10px">${description}</div>
            <div class="navigator-target" style="font-size:12px;color:#0f766e;background:rgba(26,188,156,0.12);padding:6px 8px;border-radius:4px;margin-bottom:12px">${targetText}</div>
            <button class="navigator-go" style="width:100%;padding:10px;background:${NavigatorElement.metadata.color};color:#fff;border:none;border-radius:4px;font-weight:600;cursor:pointer">${buttonText}</button>
            ${this.delBtn()}
        </div>`;
    }
    onMount(container) {
        const goBtn = container.querySelector('.navigator-go');
        if (goBtn) {
            goBtn.addEventListener('mousedown', e => e.stopPropagation());
            goBtn.addEventListener('click', e => {
                e.stopPropagation();
                e.preventDefault();
                this.navigate();
            });
        }
        if (!this.canEdit) return;
        this.bindDelete(container);
        const configBtn = container.querySelector('.navigator-config');
        if (configBtn) {
            configBtn.addEventListener('mousedown', e => e.stopPropagation());
            configBtn.addEventListener('click', e => {
                e.stopPropagation();
                e.preventDefault();
                this.configure();
            });
        }
    }
    configure() {
        const title = prompt('Display title:', this.customData.title);
        if (title !== null) this.customData.title = title.trim() || 'Destination';
        const description = prompt('Description:', this.customData.description);
        if (description !== null) this.customData.description = description.trim();
        const buttonText = prompt('Button text:', this.customData.buttonText);
        if (buttonText !== null) this.customData.buttonText = buttonText.trim() || 'Go';
        const modePrompt = prompt('Destination type ("node" or "page"):', this.customData.mode);
        if (modePrompt !== null) {
            this.customData.mode = modePrompt.trim().toLowerCase() === 'page' ? 'page' : 'node';
        }
        if (this.customData.mode === 'page') {
            const pagePath = prompt('Page path or URL:', this.customData.pagePath);
            if (pagePath !== null) this.customData.pagePath = pagePath.trim() || '/';
        } else {
            const setNumber = (key, label) => {
                const value = prompt(label, this.customData[key]);
                if (value !== null && value !== '') {
                    const parsed = parseInt(value, 10);
                    if (!Number.isNaN(parsed)) this.customData[key] = parsed;
                }
            };
            setNumber('nodeRing', 'Node ring:');
            setNumber('nodeHex', 'Node hex:');
            setNumber('nodePoint', 'Node point:');
        }
        window.pageManager.refreshElement(this.id);
        window.pageManager.save();
    }
    navigate() {
        if ((this.customData.mode || 'node') === 'page') {
            const raw = (this.customData.pagePath || '').trim();
            if (!raw) {
                alert('No page destination configured');
                return;
            }
            const target = raw.startsWith('http://') || raw.startsWith('https://')
                ? raw
                : (raw.startsWith('/') ? raw : `/${raw}`);
            location.href = target;
            return;
        }
        const ring = Number(this.customData.nodeRing);
        const hex = Number(this.customData.nodeHex);
        const point = Number(this.customData.nodePoint);
        if ([ring, hex, point].some(n => Number.isNaN(n))) {
            alert('Invalid node destination');
            return;
        }
        const url = `/hex?ring=${ring}&hex_id=${hex}&point=${point}`;
        location.href = url;
    }
}
BaseElement.register('navigator', NavigatorElement);

// Image Element
class ImageElement extends BaseElement {
    static metadata = { label: 'Image', icon: '🖼️', color: '#e74c3c' };
    constructor(data) {
        super(data);
        this.type = 'image';
        this.height = 200;
        this.customData.url ??= '';
        this.customData.caption ??= '';
    }
    render() {
        const { url, caption } = this.customData;
        const escapedUrl = url.replace(/"/g, '&quot;');
        const escapedCaption = caption.replace(/"/g, '&quot;');
        const img = url ? `<img src="${escapedUrl}" style="width:100%;border-radius:4px;display:block" onerror="this.style.display='none';this.nextElementSibling.style.display='block'"><div style="display:none;background:#f5f5f5;padding:20px;text-align:center;color:#999;border-radius:4px">Image failed to load</div>${caption ? `<p style="font-size:12px;color:#666;margin-top:8px;text-align:center">${caption}</p>` : ''}`
            : '<div style="background:#f5f5f5;padding:40px;text-align:center;color:#999;border-radius:4px">No image - enter URL below</div>';
        const inputs = this.canEdit ? `<div style="margin-top:8px;display:flex;flex-direction:column;gap:5px">
            <input type="text" class="url-input" placeholder="Image URL" value="${escapedUrl}" style="width:100%;padding:6px;border:1px solid #ddd;border-radius:3px;font-size:12px">
            <input type="text" class="caption-input" placeholder="Caption (optional)" value="${escapedCaption}" style="width:100%;padding:6px;border:1px solid #ddd;border-radius:3px;font-size:12px">
        </div>` : '';
        return `<div style="padding:12px;border-top:3px solid ${ImageElement.metadata.color}">${img}${inputs}
            ${this.canEdit ? '<button class="del-btn" style="position:absolute;top:8px;right:8px;background:rgba(255,255,255,0.9);border:none;color:#999;cursor:pointer;font-size:18px;width:24px;height:24px;border-radius:3px">×</button>' : ''}</div>`;
    }
    onMount(container) {
        if (!this.canEdit) return;
        this.bindDelete(container);
        
        ['url-input', 'caption-input'].forEach(cls => {
            const input = container.querySelector('.' + cls);
            if (!input) return;
            
            // Prevent drag when interacting with inputs
            input.addEventListener('mousedown', e => e.stopPropagation());
            input.addEventListener('click', e => e.stopPropagation());
            
            // Stop propagation on all key events to allow normal typing
            input.addEventListener('keydown', e => {
                e.stopPropagation();
                if (e.key === 'Enter') {
                    e.preventDefault();
                    input.blur();
                }
            });
            input.addEventListener('keyup', e => e.stopPropagation());
            input.addEventListener('keypress', e => e.stopPropagation());
            
            input.onchange = () => {
                this.customData[cls === 'url-input' ? 'url' : 'caption'] = input.value;
                window.pageManager.refreshElement(this.id);
                window.pageManager.save();
            };
            
            // Also save on blur for immediate updates
            input.onblur = () => {
                const key = cls === 'url-input' ? 'url' : 'caption';
                if (this.customData[key] !== input.value) {
                    this.customData[key] = input.value;
                    window.pageManager.refreshElement(this.id);
                    window.pageManager.save();
                }
            };
        });
    }
}
BaseElement.register('image', ImageElement);

// Checklist Element
class ChecklistElement extends BaseElement {
    static metadata = { label: 'Checklist', icon: '☑️', color: '#27ae60' };
    constructor(data) {
        super(data);
        this.type = 'checklist';
        this.customData.title ??= 'Checklist';
        this.customData.items ??= [{ text: 'Item 1', checked: false }, { text: 'Item 2', checked: false }];
    }
    render() {
        const items = this.customData.items, done = items.filter(i => i.checked).length;
        const itemsHtml = items.map((item, i) => `<div style="display:flex;align-items:center;gap:8px" class="checklist-item" data-index="${i}">
            ${this.canEdit ? `<input type="checkbox" class="item-check" data-index="${i}" ${item.checked ? 'checked' : ''} style="cursor:pointer;width:16px;height:16px;flex-shrink:0">` : ''}
            <span class="item-text" data-index="${i}" style="flex:1;font-size:13px;${item.checked ? 'text-decoration:line-through;opacity:0.6' : ''}${this.canEdit ? ';cursor:text' : ''}">${item.text}</span>
            ${this.canEdit ? `<button class="del-item" data-index="${i}" style="background:none;border:none;color:#ccc;cursor:pointer;font-size:14px;padding:2px 6px;flex-shrink:0">×</button>` : ''}
        </div>`).join('');
        return `<div style="padding:12px;border-top:3px solid ${ChecklistElement.metadata.color}">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px">
                <div style="font-weight:500;font-size:14px">${this.canEdit ? `<span class="editable-title" style="cursor:text">${this.customData.title}</span>` : this.customData.title}</div>
                <div style="font-size:11px;color:#999">${done}/${items.length}</div>
                ${this.canEdit ? '<button class="del-btn" style="background:none;border:none;color:#999;cursor:pointer;font-size:18px">×</button>' : ''}
            </div>
            <div class="checklist-items" style="display:flex;flex-direction:column;gap:8px">${itemsHtml}</div>
            ${this.canEdit ? `<div style="margin-top:10px;display:flex;gap:5px" class="new-item-row">
                <input type="text" class="new-item-input" placeholder="New item..." style="flex:1;padding:6px;border:1px solid #ddd;border-radius:3px;font-size:12px">
                <button class="add-item-btn" style="padding:6px 12px;background:#27ae60;color:white;border:none;border-radius:3px;cursor:pointer;font-size:12px">+</button>
            </div>` : ''}
        </div>`;
    }
    onMount(container) {
        if (!this.canEdit) return;
        this.bindDelete(container);
        this.bindEditableTitle(container, 'Checklist');
        
        // Mark wrapper as editing when interacting with inputs
        const wrapper = container.closest('.element-wrapper');
        
        // Checkbox handling
        container.querySelectorAll('.item-check').forEach(cb => {
            cb.addEventListener('mousedown', e => e.stopPropagation());
            cb.onchange = e => {
                e.stopPropagation();
                this.customData.items[+cb.dataset.index].checked = cb.checked;
                window.pageManager.refreshElement(this.id);
                window.pageManager.save();
            };
        });
        
        // Delete item buttons
        container.querySelectorAll('.del-item').forEach(btn => {
            btn.addEventListener('mousedown', e => e.stopPropagation());
            btn.onclick = e => {
                e.stopPropagation();
                e.preventDefault();
                this.customData.items.splice(+btn.dataset.index, 1);
                window.pageManager.refreshElement(this.id);
                window.pageManager.save();
            };
        });
        
        // Item text editing (double-click to edit)
        container.querySelectorAll('.item-text').forEach(span => {
            span.ondblclick = e => {
                e.stopPropagation();
                e.preventDefault();
                
                const index = +span.dataset.index;
                const item = this.customData.items[index];
                if (!item) return;
                
                if (wrapper) wrapper.dataset.editing = 'true';
                
                const input = document.createElement('input');
                input.type = 'text';
                Object.assign(input.style, {
                    flex: '1',
                    padding: '4px',
                    border: '1px solid #2196F3',
                    borderRadius: '3px',
                    fontSize: '13px',
                    outline: 'none'
                });
                input.value = item.text;
                const originalValue = item.text;
                span.replaceWith(input);
                
                setTimeout(() => {
                    input.focus();
                    input.select();
                }, 0);
                
                let finished = false;
                const finish = (save = true) => {
                    if (finished) return;
                    finished = true;
                    if (wrapper) delete wrapper.dataset.editing;
                    if (save) {
                        this.customData.items[index].text = input.value.trim() || 'Item';
                    }
                    window.pageManager.refreshElement(this.id);
                    if (save) window.pageManager.save();
                };
                
                input.addEventListener('mousedown', e => e.stopPropagation());
                input.addEventListener('click', e => e.stopPropagation());
                input.onblur = () => finish(true);
                input.onkeydown = e => {
                    e.stopPropagation();
                    if (e.key === 'Enter') {
                        e.preventDefault();
                        input.blur();
                    } else if (e.key === 'Escape') {
                        e.preventDefault();
                        input.value = originalValue;
                        finish(false);
                    }
                };
            };
        });
        
        // New item input
        const input = container.querySelector('.new-item-input');
        const addBtn = container.querySelector('.add-item-btn');
        
        if (input && addBtn) {
            // Prevent drag on all interactions
            input.addEventListener('mousedown', e => e.stopPropagation());
            input.addEventListener('click', e => e.stopPropagation());
            
            // Stop propagation on ALL key events so typing works
            input.addEventListener('keydown', e => {
                e.stopPropagation();
                // Handle Enter key for adding item
                if (e.key === 'Enter') {
                    e.preventDefault();
                    addItem();
                } else if (e.key === 'Escape') {
                    e.preventDefault();
                    input.value = '';
                    input.blur();
                }
            });
            input.addEventListener('keyup', e => e.stopPropagation());
            input.addEventListener('keypress', e => e.stopPropagation());
            
            // Set editing flag when focused
            input.addEventListener('focus', () => {
                if (wrapper) wrapper.dataset.editing = 'true';
            });
            input.addEventListener('blur', () => {
                if (wrapper) delete wrapper.dataset.editing;
            });
            
            const addItem = () => {
                const text = input.value.trim();
                if (text) {
                    this.customData.items.push({ text: text, checked: false });
                    window.pageManager.refreshElement(this.id);
                    window.pageManager.save();
                    // Refocus the input after refresh
                    setTimeout(() => {
                        const newInput = document.querySelector(`#${this.id} .new-item-input`);
                        if (newInput) newInput.focus();
                    }, 50);
                }
            };
            
            addBtn.addEventListener('mousedown', e => e.stopPropagation());
            addBtn.onclick = e => {
                e.stopPropagation();
                e.preventDefault();
                addItem();
            };
        }
    }
}
BaseElement.register('checklist', ChecklistElement);

// Title Element
class TitleElement extends BaseElement {
    static metadata = { label: 'Title', icon: '📌', color: '#9b59b6' };
    constructor(data) {
        super(data);
        this.type = 'title';
        this.width = data.width || 400;
        this.height = data.height || 80;
        // Initialize all custom properties with defaults
        this.customData.text ??= 'Title Text';
        this.customData.fontSize ??= '32';
        this.customData.alignment ??= 'left';
        this.customData.background ??= '#ffffff';
        this.customData.transparent ??= false;
        this.customData.showTopBar ??= true;
        // Note: settingsPanelOpen is NOT stored in customData since it's UI state only
        this.settingsPanelOpen = false;
    }
    render() {
        const { text, fontSize, alignment, background, showTopBar } = this.customData;
        const bg = this.customData.transparent ? 'transparent' : (background || '#ffffff');
        const borderStyle = showTopBar === false ? '' : `border-top:3px solid ${TitleElement.metadata.color};`;
        
        const settingsPanel = this.canEdit && this.settingsPanelOpen ? `
            <div class="title-settings-panel" style="position:fixed;background:white;border:1px solid #ddd;border-radius:6px;padding:12px;box-shadow:0 4px 12px rgba(0,0,0,0.15);z-index:10000;min-width:220px;max-height:400px;overflow-y:auto">
                <div style="font-weight:600;margin-bottom:10px;font-size:13px;color:#333">Title Settings</div>
                
                <div style="margin-bottom:12px">
                    <label style="display:block;font-size:12px;color:#666;margin-bottom:4px">Font Size</label>
                    <input type="range" class="font-size-slider" min="16" max="72" value="${fontSize}" style="width:100%;cursor:pointer">
                    <div style="text-align:center;font-size:11px;color:#999;margin-top:2px"><span class="font-size-display">${fontSize}</span>px</div>
                </div>
                
                <div style="margin-bottom:12px">
                    <label style="display:block;font-size:12px;color:#666;margin-bottom:4px">Alignment</label>
                    <div style="display:flex;gap:4px">
                        <button class="align-btn" data-align="left" style="flex:1;padding:6px;border:1px solid ${alignment === 'left' ? '#2196F3' : '#ddd'};background:${alignment === 'left' ? '#e3f2fd' : 'white'};border-radius:3px;cursor:pointer;font-size:11px">Left</button>
                        <button class="align-btn" data-align="center" style="flex:1;padding:6px;border:1px solid ${alignment === 'center' ? '#2196F3' : '#ddd'};background:${alignment === 'center' ? '#e3f2fd' : 'white'};border-radius:3px;cursor:pointer;font-size:11px">Center</button>
                        <button class="align-btn" data-align="right" style="flex:1;padding:6px;border:1px solid ${alignment === 'right' ? '#2196F3' : '#ddd'};background:${alignment === 'right' ? '#e3f2fd' : 'white'};border-radius:3px;cursor:pointer;font-size:11px">Right</button>
                    </div>
                </div>
                
                <div style="margin-bottom:8px">
                    <label style="display:flex;align-items:center;gap:6px;cursor:pointer;font-size:12px;color:#666">
                        <input type="checkbox" class="transparent-check" ${this.customData.transparent ? 'checked' : ''} style="cursor:pointer">
                        Transparent Background
                    </label>
                </div>
                
                <div style="margin-bottom:8px">
                    <label style="display:flex;align-items:center;gap:6px;cursor:pointer;font-size:12px;color:#666">
                        <input type="checkbox" class="top-bar-check" ${showTopBar === false ? '' : 'checked'} style="cursor:pointer">
                        Show Top Color Bar
                    </label>
                </div>
                
                <div class="bg-color-section" style="display:${this.customData.transparent ? 'none' : 'block'}">
                    <label style="display:block;font-size:12px;color:#666;margin-bottom:4px">Background Color</label>
                    <div style="display:flex;gap:6px;align-items:center">
                        <input type="color" class="bg-color-picker" value="${background || '#ffffff'}" style="width:40px;height:32px;border:1px solid #ddd;border-radius:3px;cursor:pointer">
                        <input type="text" class="bg-color-input" value="${background || '#ffffff'}" style="flex:1;padding:6px;border:1px solid #ddd;border-radius:3px;font-size:11px;font-family:monospace">
                    </div>
                </div>
            </div>
        ` : '';
        
        return `<div style="padding:12px;${borderStyle}height:100%;display:flex;align-items:center;background:${bg};border-radius:4px;position:relative">
            <div style="font-size:${fontSize}px;font-weight:bold;width:100%;text-align:${alignment};line-height:1.2;color:#333;${this.canEdit ? 'cursor:text' : ''}" class="title-text">${text}</div>
            ${this.canEdit ? `<button class="title-settings-btn" style="position:absolute;top:8px;right:36px;background:rgba(255,255,255,0.9);border:1px solid #ddd;border-radius:3px;width:26px;height:26px;cursor:pointer;font-size:14px;color:#666;transition:background 0.2s">⚙</button>` : ''}
            ${this.delBtn()}
            ${settingsPanel}
        </div>`;
    }
    getWrapperStyles() {
        const bg = this.customData.transparent ? 'transparent' : (this.customData.background || '#ffffff');
        return { background: bg };
    }
    onMount(container) {
        if (!this.canEdit) return;
        this.bindDelete(container);
        
        const settingsBtn = container.querySelector('.title-settings-btn');
        if (settingsBtn) {
            settingsBtn.addEventListener('mousedown', e => e.stopPropagation());
            settingsBtn.addEventListener('click', e => {
                e.stopPropagation();
                e.preventDefault();
                this.settingsPanelOpen = !this.settingsPanelOpen;
                window.pageManager.refreshElement(this.id);
            });
        }
        
        // Settings panel controls
        const panel = container.querySelector('.title-settings-panel');
        if (panel) {
            // Position the panel near the settings button
            const btn = container.querySelector('.title-settings-btn');
            if (btn) {
                const rect = btn.getBoundingClientRect();
                panel.style.top = `${rect.bottom + 5}px`;
                panel.style.left = `${rect.right - 220}px`; // Align right edge with button
            }
            
            // Prevent drag on panel and all interactions
            panel.addEventListener('mousedown', e => e.stopPropagation());
            panel.addEventListener('click', e => e.stopPropagation());
            panel.addEventListener('dblclick', e => e.stopPropagation());
            
            // Font size slider
            const slider = panel.querySelector('.font-size-slider');
            const display = panel.querySelector('.font-size-display');
            if (slider) {
                slider.addEventListener('input', e => {
                    this.customData.fontSize = e.target.value;
                    if (display) display.textContent = e.target.value;
                    window.pageManager.refreshElement(this.id);
                });
                slider.addEventListener('change', () => window.pageManager.save());
            }
            
            // Alignment buttons
            panel.querySelectorAll('.align-btn').forEach(btn => {
                btn.addEventListener('click', e => {
                    e.stopPropagation();
                    this.customData.alignment = btn.dataset.align;
                    window.pageManager.refreshElement(this.id);
                    window.pageManager.save();
                });
            });
            
            // Transparent checkbox
            const transparentCheck = panel.querySelector('.transparent-check');
            const bgColorSection = panel.querySelector('.bg-color-section');
            if (transparentCheck) {
                transparentCheck.addEventListener('change', e => {
                    this.customData.transparent = e.target.checked;
                    // Toggle color section visibility
                    if (bgColorSection) {
                        bgColorSection.style.display = e.target.checked ? 'none' : 'block';
                    }
                    window.pageManager.refreshElement(this.id);
                    window.pageManager.save();
                });
            }
            
            const topBarCheck = panel.querySelector('.top-bar-check');
            if (topBarCheck) {
                topBarCheck.addEventListener('change', e => {
                    this.customData.showTopBar = e.target.checked;
                    window.pageManager.refreshElement(this.id);
                    window.pageManager.save();
                });
            }
            
            // Color picker
            const colorPicker = panel.querySelector('.bg-color-picker');
            const colorInput = panel.querySelector('.bg-color-input');
            
            if (colorPicker) {
                colorPicker.addEventListener('input', e => {
                    this.customData.background = e.target.value;
                    if (colorInput) colorInput.value = e.target.value;
                    window.pageManager.refreshElement(this.id);
                });
                colorPicker.addEventListener('change', () => window.pageManager.save());
            }
            
            if (colorInput) {
                colorInput.addEventListener('keydown', e => e.stopPropagation());
                colorInput.addEventListener('input', e => {
                    const value = e.target.value.trim();
                    if (/^#[0-9A-Fa-f]{6}$/.test(value)) {
                        this.customData.background = value;
                        if (colorPicker) colorPicker.value = value;
                        window.pageManager.refreshElement(this.id);
                    }
                });
                colorInput.addEventListener('blur', () => window.pageManager.save());
            }
        }
        
        const titleEl = container.querySelector('.title-text');
        if (!titleEl) return;
        
        titleEl.ondblclick = e => {
            e.stopPropagation();
            e.preventDefault();
            
            const wrapper = container.closest('.element-wrapper');
            if (wrapper) wrapper.dataset.editing = 'true';
            
            const input = document.createElement('input');
            input.type = 'text';
            Object.assign(input.style, { 
                width: '100%', 
                border: '1px solid #2196F3', 
                padding: '8px',
                borderRadius: '3px',
                fontSize: `${this.customData.fontSize}px`,
                fontWeight: 'bold',
                fontFamily: 'inherit',
                textAlign: this.customData.alignment,
                outline: 'none'
            });
            input.value = this.customData.text;
            const originalValue = this.customData.text;
            titleEl.replaceWith(input);
            
            setTimeout(() => {
                input.focus();
                input.select();
            }, 0);
            
            let finished = false;
            let outsideHandler = null;
            const cleanupOutside = () => {
                if (outsideHandler) {
                    document.removeEventListener('pointerdown', outsideHandler, true);
                    outsideHandler = null;
                }
            };
            const finish = (save = true) => {
                if (finished) return;
                finished = true;
                cleanupOutside();
                
                if (wrapper) delete wrapper.dataset.editing;
                
                if (save) {
                    this.customData.text = input.value.trim() || 'Title Text';
                }
                window.pageManager.refreshElement(this.id);
                if (save) window.pageManager.save();
            };
            
            outsideHandler = e => {
                if (!input.contains(e.target)) finish(true);
            };
            document.addEventListener('pointerdown', outsideHandler, true);
            
            input.addEventListener('mousedown', e => e.stopPropagation());
            input.addEventListener('click', e => e.stopPropagation());
            input.addEventListener('dblclick', e => e.stopPropagation());
            
            input.onblur = () => finish(true);
            
            input.onkeydown = e => {
                e.stopPropagation();
                if (e.key === 'Enter') {
                    e.preventDefault();
                    input.blur();
                } else if (e.key === 'Escape') {
                    e.preventDefault();
                    input.value = originalValue;
                    finish(false);
                }
            };
        };
    }
}
BaseElement.register('title', TitleElement);

// Redaction Zone Element
class RedactionZoneElement extends BaseElement {
    static metadata = { label: 'Redaction Zone', icon: '⬛', color: '#000000' };
    constructor(data) {
        super(data);
        this.type = 'redaction-zone';
        this.width = data.width || 400;
        this.height = data.height || 300;
        this.customData.level ??= 'full';
        this.customData.title ??= 'CLASSIFIED';
        this.customData.bgColor ??= '#000000';
    }

    shouldRedactForUser() {
        const role = window.workspaceState?.userRole || 'viewer';
        if (role === 'owner' || role === 'admin') return false;
        const wrapper = document.getElementById(this.id);
        if (!wrapper) return true;
        const vis = wrapper.dataset.visibility || 'public';
        if (vis === 'public') return false;
        if (vis === 'private') return true;
        return vis === 'role-based' && !JSON.parse(wrapper.dataset.visibleRoles || '[]').includes(role);
    }

    render() {
        if (this.shouldRedactForUser() && !this.canEdit) {
            return `<div class="redaction-zone-inner" style="width:100%;height:100%;background:#000;border-radius:4px;display:flex;align-items:center;justify-content:center">
                <div style="color:#fff;font-weight:bold;font-size:14px;letter-spacing:2px;text-transform:uppercase;user-select:none">[REDACTED]</div>
            </div>`;
        }
        return `<div class="redaction-zone-inner" style="width:100%;height:100%;background:${this.canEdit ? 'rgba(0,0,0,0.15)' : 'transparent'};border:2px dashed ${this.customData.bgColor};border-radius:4px;position:relative">
            <div style="position:absolute;top:10px;left:10px;background:rgba(0,0,0,0.9);color:white;padding:5px 10px;border-radius:3px;font-size:11px;font-weight:bold;z-index:5">${this.customData.title} [${this.customData.level.toUpperCase()}]</div>
            ${this.canEdit ? '<button class="del-btn" style="position:absolute;top:10px;right:10px;background:white;border:1px solid #ddd;color:#999;cursor:pointer;font-size:16px;width:24px;height:24px;border-radius:3px;line-height:1;z-index:5">×</button>' : ''}
            <div style="position:absolute;top:50%;left:50%;transform:translate(-50%,-50%);font-size:48px;opacity:0.2;pointer-events:none">⬛</div>
        </div>`;
    }

    onMount(container) {
        const wrapper = document.getElementById(this.id);
        if (wrapper && this.shouldRedactForUser() && !this.canEdit) {
            wrapper.classList.add('redacting');
            Object.assign(wrapper.style, { background: '#000', border: 'none', boxShadow: 'none' });
        }
        this.applyRedaction();
        if (!this.canEdit) {
            this.updateInterval = setInterval(() => this.applyRedaction(), 500);
            return;
        }
        this.bindDelete(container);
        this.updateInterval = setInterval(() => this.applyRedaction(), 500);
    }

    applyRedaction() {
        const wrapper = document.getElementById(this.id);
        if (!wrapper) return;
        const shouldRedact = this.shouldRedactForUser();
        const rect = wrapper.getBoundingClientRect();
        
        document.querySelectorAll('.element-wrapper').forEach(el => {
            if (el.id === this.id || el.id.startsWith('redaction-zone')) return;
            
            const r = el.getBoundingClientRect();
            const overlaps = !(r.right < rect.left || r.left > rect.right || r.bottom < rect.top || r.top > rect.bottom);
            
            if (overlaps && shouldRedact) {
                el.dataset.redactedBy = this.id;
                if (!el.querySelector('.redaction-overlay')) {
                    const overlay = document.createElement('div');
                    overlay.className = 'redaction-overlay';
                    overlay.style.cssText = 'position:absolute;inset:0;background:#000;z-index:100;border-radius:4px';
                    el.style.position = 'relative';
                    el.appendChild(overlay);
                }
            } else if (el.dataset.redactedBy === this.id) {
                el.querySelector('.redaction-overlay')?.remove();
                delete el.dataset.redactedBy;
            }
        });
    }

    onDestroy() {
        if (this.updateInterval) clearInterval(this.updateInterval);
        document.querySelectorAll('.element-wrapper').forEach(el => {
            if (el.dataset.redactedBy === this.id) {
                el.querySelector('.redaction-overlay')?.remove();
                delete el.dataset.redactedBy;
            }
        });
    }
}
BaseElement.register('redaction-zone', RedactionZoneElement);

// Register all elements
function registerAllElements(registry) {
    BaseElement.getRegistered().forEach((cls, type) => registry.register(type, cls));
}

if (typeof module !== 'undefined' && module.exports) {
    module.exports = { BaseElement, registerAllElements };
}