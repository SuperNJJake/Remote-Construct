const sqlite3 = require("sqlite3").verbose();
const path = require("path");

const dbPath = path.join(__dirname, "..", "database.sqlite");
const db = new sqlite3.Database(dbPath);

// ============================================
// DATABASE INITIALIZATION
// ============================================

function initializeHexTables() {
    // Nodes table - each node is owned by user OR org
    db.run(`
        CREATE TABLE IF NOT EXISTS nodes (
            node_id INTEGER PRIMARY KEY AUTOINCREMENT,
            ring INTEGER NOT NULL,
            hex_id INTEGER NOT NULL,
            point INTEGER NOT NULL,
            owner_type TEXT NOT NULL CHECK(owner_type IN ('system', 'user', 'org')),
            owner_id INTEGER,
            title TEXT DEFAULT 'Untitled',
            data TEXT DEFAULT '{"blocks":[]}',
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            UNIQUE(ring, hex_id, point)
        )
    `, (err) => {
        if (err) console.error("Nodes table error:", err);
        else {
            console.log("✅ Nodes table ready");
            initializeSystemNodes();
        }
    });

    // Node items - individual objects on a node with visibility settings
    db.run(`
        CREATE TABLE IF NOT EXISTS node_items (
            item_id INTEGER PRIMARY KEY AUTOINCREMENT,
            node_id INTEGER NOT NULL,
            item_type TEXT NOT NULL,
            x INTEGER DEFAULT 100,
            y INTEGER DEFAULT 100,
            width INTEGER DEFAULT 250,
            height TEXT DEFAULT 'auto',
            title TEXT DEFAULT '',
            content TEXT DEFAULT '',
            visibility TEXT DEFAULT 'public',
            visible_to_roles TEXT DEFAULT '[]',
            customData TEXT DEFAULT '{}',
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (node_id) REFERENCES nodes(node_id) ON DELETE CASCADE
        )
    `, (err) => {
        if (err) console.error("Node items table error:", err);
        else {
            console.log("✅ Node items table ready");
            ensureNodeItemsCustomDataColumn();
        }
    });
}

function ensureNodeItemsCustomDataColumn() {
    db.all(`PRAGMA table_info(node_items)`, (err, columns) => {
        if (err) {
            console.error('Node items schema inspection error:', err);
            return;
        }
        const hasColumn = columns.some(col => col.name === 'customData');
        if (!hasColumn) {
            db.run(`ALTER TABLE node_items ADD COLUMN customData TEXT DEFAULT '{}'`, alterErr => {
                if (alterErr) console.error('Node items customData column error:', alterErr);
            });
        }
    });
}

// Create system nodes (0,0,0 through 0,0,5)
function initializeSystemNodes() {
    const systemNodes = [
        { ring: 0, hex_id: 0, point: 0, title: 'Welcome Center' },
        { ring: 0, hex_id: 0, point: 1, title: 'Announcements' },
        { ring: 0, hex_id: 0, point: 2, title: 'Rules' },
        { ring: 0, hex_id: 0, point: 3, title: 'Help' },
        { ring: 0, hex_id: 0, point: 4, title: 'System Info' },
        { ring: 0, hex_id: 0, point: 5, title: 'Reserved' }
    ];

    systemNodes.forEach(node => {
        db.run(
            `INSERT OR IGNORE INTO nodes (ring, hex_id, point, owner_type, owner_id, title) VALUES (?, ?, ?, 'system', NULL, ?)`,
            [node.ring, node.hex_id, node.point, node.title]
        );
    });
}

initializeHexTables();``

// ============================================
// HEX COORDINATE UTILITIES
// ============================================

function getAxialCoords(ring, hex_id) {
    if (ring === 0) return { q: 0, r: 0 };
    
    const hexesPerSide = ring;
    let q = 0, r = 0;
    
    if (hex_id < hexesPerSide) {
        q = hex_id; r = -ring;
    } else if (hex_id < hexesPerSide * 2) {
        q = ring; r = -ring + (hex_id - hexesPerSide);
    } else if (hex_id < hexesPerSide * 3) {
        q = ring - (hex_id - hexesPerSide * 2); r = hex_id - hexesPerSide * 2;
    } else if (hex_id < hexesPerSide * 4) {
        q = -(hex_id - hexesPerSide * 3); r = ring;
    } else if (hex_id < hexesPerSide * 5) {
        q = -ring; r = ring - (hex_id - hexesPerSide * 4);
    } else {
        q = -ring + (hex_id - hexesPerSide * 5); r = -(hex_id - hexesPerSide * 5);
    }
    
    return { q, r };
}

function areAdjacent(ring1, hex_id1, ring2, hex_id2) {
    const coord1 = getAxialCoords(ring1, hex_id1);
    const coord2 = getAxialCoords(ring2, hex_id2);
    
    const dq = Math.abs(coord1.q - coord2.q);
    const dr = Math.abs(coord1.r - coord2.r);
    const ds = Math.abs((coord1.q + coord1.r) - (coord2.q + coord2.r));
    
    return (dq === 1 && dr === 0 && ds === 1) ||
           (dq === 0 && dr === 1 && ds === 1) ||
           (dq === 1 && dr === 1 && ds === 0);
}

// ============================================
// NODE CRUD OPERATIONS
// ============================================

const nodeService = {
    // Get all nodes (for map display)
    getAll(callback) {
        db.all(
            `SELECT n.*, u.username as owner_name, o.org_name
             FROM nodes n
             LEFT JOIN users u ON n.owner_type = 'user' AND n.owner_id = u.user_id
             LEFT JOIN organizations o ON n.owner_type = 'org' AND n.owner_id = o.org_id`,
            callback
        );
    },

    // Get node by coordinates
    getByCoords(ring, hex_id, point, callback) {
        db.get(
            `SELECT n.*, u.username as owner_name, o.org_name
             FROM nodes n
             LEFT JOIN users u ON n.owner_type = 'user' AND n.owner_id = u.user_id
             LEFT JOIN organizations o ON n.owner_type = 'org' AND n.owner_id = o.org_id
             WHERE n.ring = ? AND n.hex_id = ? AND n.point = ?`,
            [ring, hex_id, point],
            callback
        );
    },

    // Get nodes owned by user
    getByUser(userId, callback) {
        db.all(
            `SELECT * FROM nodes WHERE owner_type = 'user' AND owner_id = ?`,
            [userId],
            callback
        );
    },

    // Get nodes owned by org
    getByOrg(orgId, callback) {
        db.all(
            `SELECT * FROM nodes WHERE owner_type = 'org' AND owner_id = ?`,
            [orgId],
            callback
        );
    },

    // Create new node
    create(ring, hex_id, point, ownerType, ownerId, title, callback) {
        // Validate point range
        if (point < 0 || point > 5) {
            return callback(new Error("Point must be between 0 and 5"));
        }

        // Check adjacency (unless it's system node area)
        if (!(ring === 0 && hex_id === 0)) {
            this.getAll((err, nodes) => {
                if (err) return callback(err);
                
                const uniqueHexes = new Map();
                nodes.forEach(n => {
                    const key = `${n.ring}-${n.hex_id}`;
                    if (!uniqueHexes.has(key)) uniqueHexes.set(key, { ring: n.ring, hex_id: n.hex_id });
                });
                
                let isAdj = false;
                for (const [, hex] of uniqueHexes) {
                    if (areAdjacent(ring, hex_id, hex.ring, hex.hex_id)) {
                        isAdj = true;
                        break;
                    }
                }
                
                if (!isAdj && uniqueHexes.size > 0) {
                    return callback(new Error("Node must be adjacent to existing hexagon"));
                }
                
                this._insertNode(ring, hex_id, point, ownerType, ownerId, title, callback);
            });
        } else {
            this._insertNode(ring, hex_id, point, ownerType, ownerId, title, callback);
        }
    },

    _insertNode(ring, hex_id, point, ownerType, ownerId, title, callback) {
        db.run(
            `INSERT INTO nodes (ring, hex_id, point, owner_type, owner_id, title) VALUES (?, ?, ?, ?, ?, ?)`,
            [ring, hex_id, point, ownerType, ownerId, title || 'Untitled'],
            function(err) {
                if (err) return callback(err);
                callback(null, { node_id: this.lastID, ring, hex_id, point });
            }
        );
    },

    // Update node data
    updateData(nodeId, data, callback) {
        db.run(
            `UPDATE nodes SET data = ? WHERE node_id = ?`,
            [JSON.stringify(data), nodeId],
            callback
        );
    },

    // Update node title
    updateTitle(nodeId, title, callback) {
        db.run(
            `UPDATE nodes SET title = ? WHERE node_id = ?`,
            [title, nodeId],
            callback
        );
    },

    // Delete node
    delete(nodeId, callback) {
        db.get(`SELECT owner_type FROM nodes WHERE node_id = ?`, [nodeId], (err, node) => {
            if (err) return callback(err);
            if (!node) return callback(new Error("Node not found"));
            if (node.owner_type === 'system') return callback(new Error("Cannot delete system nodes"));
            
            db.run(`DELETE FROM nodes WHERE node_id = ?`, [nodeId], callback);
        });
    },

    // Check ownership
    checkOwnership(nodeId, userId, callback) {
        db.get(
            `SELECT n.*, m.org_role
             FROM nodes n
             LEFT JOIN org_members m ON n.owner_type = 'org' AND n.owner_id = m.org_id AND m.user_id = ?
             WHERE n.node_id = ?`,
            [userId, nodeId],
            (err, node) => {
                if (err) return callback(err, null);
                if (!node) return callback(null, { owns: false });
                
                const owns = (node.owner_type === 'user' && node.owner_id === userId) ||
                             (node.owner_type === 'org' && node.org_role);
                
                callback(null, { 
                    owns, 
                    ownerType: node.owner_type,
                    orgRole: node.org_role
                });
            }
        );
    }
};

// ============================================
// ITEM CRUD OPERATIONS
// ============================================

function parseCustomData(value) {
    if (!value) return {};
    if (typeof value === 'string') {
        try {
            return JSON.parse(value);
        } catch (err) {
            console.error('Node item customData parse error:', err);
            return {};
        }
    }
    if (typeof value === 'object') return { ...value };
    return {};
}

function serializeCustomData(value) {
    if (!value) return '{}';
    if (typeof value === 'string') return value;
    try {
        return JSON.stringify(value);
    } catch (err) {
        console.error('Node item customData stringify error:', err);
        return '{}';
    }
}

const itemService = {
    // Get all items for a node
    getByNode(nodeId, callback) {
        db.all(
            `SELECT * FROM node_items WHERE node_id = ? ORDER BY created_at`,
            [nodeId],
            (err, rows) => {
                if (err) return callback(err);
                const normalized = (rows || []).map(item => ({
                    ...item,
                    customData: parseCustomData(item.customData)
                }));
                callback(null, normalized);
            }
        );
    },

    // Get items visible to user based on their role
    getVisibleItems(nodeId, userRole, callback) {
        db.all(
            `SELECT * FROM node_items WHERE node_id = ? ORDER BY created_at`,
            [nodeId],
            (err, items) => {
                if (err) return callback(err);
                const normalized = (items || []).map(item => ({
                    ...item,
                    customData: parseCustomData(item.customData)
                }));
                const filtered = normalized.map(item => {
                    if (item.visibility === 'public') return item;
                    if (item.visibility === 'private') {
                        return {
                            ...item,
                            title: '[Redacted]',
                            content: '[This content is private]',
                            customData: {},
                            redacted: true
                        };
                    }
                    if (item.visibility === 'role-based') {
                        const allowedRoles = JSON.parse(item.visible_to_roles || '[]');
                        if (allowedRoles.includes(userRole)) return item;
                        return {
                            ...item,
                            title: '[Restricted]',
                            content: '[You do not have permission to view this]',
                            customData: {},
                            redacted: true
                        };
                    }
                    return item;
                });
                
                callback(null, filtered);
            }
        );
    },

    // Create item
    create(nodeId, itemData, callback) {
        const { item_type, x, y, width, height, title, content, visibility, visible_to_roles, customData } = itemData;
        const serializedCustomData = serializeCustomData(customData);
        db.run(
            `INSERT INTO node_items (node_id, item_type, x, y, width, height, title, content, visibility, visible_to_roles, customData) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [nodeId, item_type, x || 100, y || 100, width || 250, height || 'auto', title || '', content || '', visibility || 'public', JSON.stringify(visible_to_roles || []), serializedCustomData],
            function(err) {
                if (err) return callback(err);
                callback(null, { item_id: this.lastID });
            }
        );
    },

    // Update item
    update(itemId, itemData, callback) {
        const fields = [];
        const values = [];
        
        const allowed = ['item_type', 'x', 'y', 'width', 'height', 'title', 'content', 'visibility', 'visible_to_roles', 'customData'];
        for (const [key, value] of Object.entries(itemData)) {
            if (allowed.includes(key)) {
                fields.push(`${key} = ?`);
                if (key === 'visible_to_roles') {
                    values.push(JSON.stringify(value || []));
                } else if (key === 'customData') {
                    values.push(serializeCustomData(value));
                } else {
                    values.push(value);
                }
            }
        }
        
        if (fields.length === 0) return callback(new Error('No valid fields'));
        
        values.push(itemId);
        db.run(
            `UPDATE node_items SET ${fields.join(', ')} WHERE item_id = ?`,
            values,
            callback
        );
    },

    // Delete item
    delete(itemId, callback) {
        db.run(`DELETE FROM node_items WHERE item_id = ?`, [itemId], callback);
    },

    // Bulk save items (replaces all items for a node)
    bulkSave(nodeId, items, callback) {
        db.serialize(() => {
            db.run(`DELETE FROM node_items WHERE node_id = ?`, [nodeId]);
            
            const stmt = db.prepare(`INSERT INTO node_items (node_id, item_type, x, y, width, height, title, content, visibility, visible_to_roles, customData) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
            
            items.forEach(item => {
                stmt.run(
                    nodeId,
                    item.type || item.item_type || 'note',
                    item.x || 100,
                    item.y || 100,
                    item.width || 250,
                    item.height || 'auto',
                    item.title || '',
                    item.content || '',
                    item.visibility || 'public',
                    JSON.stringify(item.visible_to_roles || []),
                    serializeCustomData(item.customData)
                );
            });
            
            stmt.finalize(callback);
        });
    }
};

module.exports = {
    db,
    node: nodeService,
    item: itemService,
    getAxialCoords,
    areAdjacent
};
