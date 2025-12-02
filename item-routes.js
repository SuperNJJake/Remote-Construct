const { ITEM_TYPES, ItemTypeService } = require('./services/itemTypesService');
const { member, role } = require('./services/dbOrganizationsService');
const { checkAuth } = require('./auth-router');
const sqlite3 = require('sqlite3').verbose();
const path = require('path');

const dbPath = path.join(__dirname, 'database.sqlite');
const db = new sqlite3.Database(dbPath);

// ============================================
// DATABASE INITIALIZATION
// ============================================

function initializeItemTables() {
    // Items table with properties JSON support
    db.run(`
        CREATE TABLE IF NOT EXISTS items (
            item_id INTEGER PRIMARY KEY AUTOINCREMENT,
            org_id INTEGER,
            node_id INTEGER,
            item_type TEXT NOT NULL DEFAULT 'note',
            title TEXT,
            content TEXT,
            properties_json TEXT,
            created_by INTEGER NOT NULL,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (org_id) REFERENCES organizations(org_id) ON DELETE CASCADE,
            FOREIGN KEY (created_by) REFERENCES users(user_id)
        )
    `, (err) => {
        if (err) console.error("Items table error:", err);
        else console.log("✅ Items table ready");
    });

    // Node items table for workspace elements (NEW - optimized structure)
    db.run(`
        CREATE TABLE IF NOT EXISTS node_items (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            ring INTEGER NOT NULL,
            hex_id INTEGER NOT NULL,
            point INTEGER NOT NULL,
            item_id TEXT NOT NULL,
            item_type TEXT NOT NULL,
            x REAL DEFAULT 0,
            y REAL DEFAULT 0,
            width REAL DEFAULT 300,
            height REAL DEFAULT 200,
            title TEXT,
            content TEXT,
            visibility TEXT DEFAULT 'public',
            visible_to_roles TEXT,
            customData TEXT,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            UNIQUE(ring, hex_id, point, item_id)
        )
    `, (err) => {
        if (err) console.error("Node items table error:", err);
        else console.log("✅ Node items table ready");
    });

    // Access log for sensitive items
    db.run(`
        CREATE TABLE IF NOT EXISTS item_access_log (
            log_id INTEGER PRIMARY KEY AUTOINCREMENT,
            item_id INTEGER NOT NULL,
            user_id INTEGER NOT NULL,
            action TEXT NOT NULL,
            accessed_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (item_id) REFERENCES items(item_id) ON DELETE CASCADE,
            FOREIGN KEY (user_id) REFERENCES users(user_id)
        )
    `, (err) => {
        if (err) console.error("Access log table error:", err);
        else console.log("✅ Item access log table ready");
    });
}

initializeItemTables();

// ============================================
// ITEM SERVICE
// ============================================

const itemService = {
    create(data, callback) {
        const { orgId, nodeId, itemType, title, content, properties, createdBy } = data;
        
        // Validate properties if provided
        if (properties) {
            const validation = ItemTypeService.validateProperties(itemType, properties);
            if (!validation.valid) {
                return callback(new Error(validation.errors?.join(', ') || validation.error));
            }
        }

        const propertiesJson = properties ? JSON.stringify(properties) : null;

        db.run(
            `INSERT INTO items (org_id, node_id, item_type, title, content, properties_json, created_by)
             VALUES (?, ?, ?, ?, ?, ?, ?)`,
            [orgId, nodeId, itemType, title, content, propertiesJson, createdBy],
            function(err) {
                if (err) return callback(err);
                callback(null, { item_id: this.lastID });
            }
        );
    },

    getById(itemId, callback) {
        db.get(
            `SELECT * FROM items WHERE item_id = ?`,
            [itemId],
            (err, row) => {
                if (err) return callback(err);
                if (!row) return callback(null, null);
                
                row.properties = row.properties_json ? JSON.parse(row.properties_json) : {};
                callback(null, row);
            }
        );
    },

    getByOrg(orgId, callback) {
        db.all(
            `SELECT * FROM items WHERE org_id = ? ORDER BY created_at DESC`,
            [orgId],
            (err, rows) => {
                if (err) return callback(err);
                rows = rows.map(r => ({
                    ...r,
                    properties: r.properties_json ? JSON.parse(r.properties_json) : {}
                }));
                callback(null, rows);
            }
        );
    },

    getByNode(nodeId, callback) {
        db.all(
            `SELECT * FROM items WHERE node_id = ? ORDER BY created_at DESC`,
            [nodeId],
            (err, rows) => {
                if (err) return callback(err);
                rows = rows.map(r => ({
                    ...r,
                    properties: r.properties_json ? JSON.parse(r.properties_json) : {}
                }));
                callback(null, rows);
            }
        );
    },

    update(itemId, data, callback) {
        const { title, content, properties } = data;
        
        if (properties) {
            // Get current item to know its type
            this.getById(itemId, (err, item) => {
                if (err) return callback(err);
                if (!item) return callback(new Error('Item not found'));

                const validation = ItemTypeService.validateProperties(item.item_type, properties);
                if (!validation.valid) {
                    return callback(new Error(validation.errors?.join(', ') || validation.error));
                }

                const propertiesJson = JSON.stringify(properties);
                db.run(
                    `UPDATE items SET title = COALESCE(?, title), content = COALESCE(?, content), 
                     properties_json = ?, updated_at = CURRENT_TIMESTAMP WHERE item_id = ?`,
                    [title, content, propertiesJson, itemId],
                    callback
                );
            });
        } else {
            db.run(
                `UPDATE items SET title = COALESCE(?, title), content = COALESCE(?, content), 
                 updated_at = CURRENT_TIMESTAMP WHERE item_id = ?`,
                [title, content, itemId],
                callback
            );
        }
    },

    updateApproval(itemId, status, approvedBy, callback) {
        this.getById(itemId, (err, item) => {
            if (err) return callback(err);
            if (!item) return callback(new Error('Item not found'));

            const properties = item.properties || {};
            properties.status = status;
            properties.approvedBy = approvedBy;
            properties.approvedAt = new Date().toISOString();

            db.run(
                `UPDATE items SET properties_json = ?, updated_at = CURRENT_TIMESTAMP WHERE item_id = ?`,
                [JSON.stringify(properties), itemId],
                callback
            );
        });
    },

    delete(itemId, callback) {
        db.run(`DELETE FROM items WHERE item_id = ?`, [itemId], callback);
    },

    logAccess(itemId, userId, action, callback) {
        db.run(
            `INSERT INTO item_access_log (item_id, user_id, action) VALUES (?, ?, ?)`,
            [itemId, userId, action],
            callback
        );
    },

    getAccessLog(itemId, callback) {
        db.all(
            `SELECT l.*, u.username FROM item_access_log l
             JOIN users u ON l.user_id = u.user_id
             WHERE l.item_id = ?
             ORDER BY l.accessed_at DESC`,
            [itemId],
            callback
        );
    }
};

// ============================================
// NODE ITEMS SERVICE (for workspace)
// ============================================

const nodeItemService = {
    getByNode(ring, hexId, point, callback) {
        db.all(
            `SELECT * FROM node_items 
             WHERE ring = ? AND hex_id = ? AND point = ?
             ORDER BY created_at`,
            [ring, hexId, point],
            (err, rows) => {
                if (err) return callback(err);
                rows = rows.map(r => {
                    const item = { ...r };
                    
                    // Parse visible_to_roles
                    if (item.visible_to_roles) {
                        try {
                            item.visible_to_roles = JSON.parse(item.visible_to_roles);
                        } catch (e) {
                            item.visible_to_roles = [];
                        }
                    } else {
                        item.visible_to_roles = [];
                    }
                    
                    // Parse customData - THIS IS THE KEY FIX
                    if (item.customData) {
                        try {
                            item.customData = JSON.parse(item.customData);
                        } catch (e) {
                            console.warn('Failed to parse customData for item', item.item_id, e);
                            item.customData = {};
                        }
                    } else {
                        item.customData = {};
                    }
                    
                    return item;
                });
                callback(null, rows);
            }
        );
    },

    // OPTIMIZED: Upsert for partial updates
    upsertItems(ring, hexId, point, items, callback) {
        const stmt = db.prepare(`
            INSERT INTO node_items (
                ring, hex_id, point, item_id, item_type,
                x, y, width, height,
                title, content, visibility, visible_to_roles, customData
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(ring, hex_id, point, item_id) DO UPDATE SET
                item_type = excluded.item_type,
                x = excluded.x,
                y = excluded.y,
                width = excluded.width,
                height = excluded.height,
                title = excluded.title,
                content = excluded.content,
                visibility = excluded.visibility,
                visible_to_roles = excluded.visible_to_roles,
                customData = excluded.customData,
                updated_at = CURRENT_TIMESTAMP
        `);

        db.serialize(() => {
            db.run('BEGIN TRANSACTION');
            
            let errorOccurred = false;
            let count = 0;

            items.forEach(item => {
                if (errorOccurred) return;
                
                // Serialize customData to JSON string - THIS IS THE KEY FIX
                let customDataStr = '{}';
                if (item.customData) {
                    if (typeof item.customData === 'string') {
                        customDataStr = item.customData;
                    } else {
                        customDataStr = JSON.stringify(item.customData);
                    }
                }
                
                stmt.run(
                    ring, hexId, point,
                    item.item_id || item.id,
                    item.item_type || item.type,
                    item.x || 0,
                    item.y || 0,
                    item.width || 300,
                    item.height || 200,
                    item.title || '',
                    item.content || '',
                    item.visibility || 'public',
                    JSON.stringify(item.visible_to_roles || []),
                    customDataStr,
                    (err) => {
                        if (err && !errorOccurred) {
                            errorOccurred = true;
                            db.run('ROLLBACK');
                            return callback(err);
                        }
                        count++;
                    }
                );
            });

            stmt.finalize((err) => {
                if (err || errorOccurred) {
                    db.run('ROLLBACK');
                    return callback(err);
                }
                
                db.run('COMMIT', (err) => {
                    if (err) return callback(err);
                    callback(null, count);
                });
            });
        });
    },

    // Full replace (delete all and insert new)
    replaceAll(ring, hexId, point, items, callback) {
        db.serialize(() => {
            db.run('BEGIN TRANSACTION');
            
            db.run(
                'DELETE FROM node_items WHERE ring = ? AND hex_id = ? AND point = ?',
                [ring, hexId, point],
                (err) => {
                    if (err) {
                        db.run('ROLLBACK');
                        return callback(err);
                    }

                    if (items.length === 0) {
                        db.run('COMMIT');
                        return callback(null, 0);
                    }

                    const stmt = db.prepare(`
                        INSERT INTO node_items (
                            ring, hex_id, point, item_id, item_type,
                            x, y, width, height,
                            title, content, visibility, visible_to_roles, customData
                        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    `);

                    let errorOccurred = false;
                    let count = 0;

                    items.forEach(item => {
                        if (errorOccurred) return;
                        
                        // Serialize customData to JSON string - THIS IS THE KEY FIX
                        let customDataStr = '{}';
                        if (item.customData) {
                            if (typeof item.customData === 'string') {
                                customDataStr = item.customData;
                            } else {
                                customDataStr = JSON.stringify(item.customData);
                            }
                        }
                        
                        stmt.run(
                            ring, hexId, point,
                            item.item_id || item.id,
                            item.item_type || item.type,
                            item.x || 0,
                            item.y || 0,
                            item.width || 300,
                            item.height || 200,
                            item.title || '',
                            item.content || '',
                            item.visibility || 'public',
                            JSON.stringify(item.visible_to_roles || []),
                            customDataStr,
                            (err) => {
                                if (err && !errorOccurred) {
                                    errorOccurred = true;
                                    db.run('ROLLBACK');
                                    return callback(err);
                                }
                                count++;
                            }
                        );
                    });

                    stmt.finalize((err) => {
                        if (err || errorOccurred) {
                            db.run('ROLLBACK');
                            return callback(err);
                        }
                        
                        db.run('COMMIT', (err) => {
                            if (err) return callback(err);
                            callback(null, count);
                        });
                    });
                }
            );
        });
    },

    deleteItem(ring, hexId, point, itemId, callback) {
        db.run(
            `DELETE FROM node_items 
             WHERE ring = ? AND hex_id = ? AND point = ? AND item_id = ?`,
            [ring, hexId, point, itemId],
            callback
        );
    }
};

// ============================================
// MIDDLEWARE - Check item access
// ============================================

function checkItemAccess(req, res, next) {
    const itemId = req.params.itemId;
    const userId = req.session.user?.id;

    itemService.getById(itemId, (err, item) => {
        if (err) return res.status(500).json({ error: 'Database error' });
        if (!item) return res.status(404).json({ error: 'Item not found' });

        // Get user's role in the organization
        member.isMember(item.org_id, userId, (err, isMember, userRole) => {
            if (err) return res.status(500).json({ error: 'Database error' });
            if (!isMember) return res.status(403).json({ error: 'Not a member' });

            req.item = item;
            req.userRole = userRole;
            req.hasAccess = ItemTypeService.canAccess(item.item_type, item.properties, userRole);
            next();
        });
    });
}

// ============================================
// ROUTES
// ============================================

function setupItemRoutes(app) {
    
    // ========================================
    // NODE WORKSPACE ROUTES (OPTIMIZED)
    // ========================================

    // Get items for a node workspace
    app.get('/api/nodes/:ring/:hex_id/:point/items', checkAuth, (req, res) => {
        const { ring, hex_id, point } = req.params;
        
        nodeItemService.getByNode(ring, hex_id, point, (err, items) => {
            if (err) {
                console.error('Get node items error:', err);
                return res.status(500).json({ error: 'Failed to get items' });
            }
            res.json({ items });
        });
    });

    // Save/Update items for a node workspace (OPTIMIZED)
    app.post('/api/nodes/:ring/:hex_id/:point/items', checkAuth, (req, res) => {
        const { ring, hex_id, point } = req.params;
        const { items, mode } = req.body;
        
        if (!Array.isArray(items)) {
            return res.status(400).json({ error: 'Items must be an array' });
        }

        // TODO: Add permission checking here
        // For now, we'll allow any authenticated user to save
        // You should check if user has edit permissions on this node

        const saveMode = mode || 'full'; // 'partial' or 'full'

        if (saveMode === 'partial') {
            // OPTIMIZED: Only update changed items using UPSERT
            console.log(`📝 Partial save: ${items.length} items to ring ${ring}, hex ${hex_id}, point ${point}`);
            
            nodeItemService.upsertItems(ring, hex_id, point, items, (err, count) => {
                if (err) {
                    console.error('Upsert items error:', err);
                    return res.status(500).json({ error: 'Failed to save items', details: err.message });
                }
                
                console.log(`✅ Successfully updated ${count} items`);
                res.json({ success: true, updated: count, mode: 'partial' });
            });
        } else {
            // Full save: Delete all and replace
            console.log(`📝 Full save: ${items.length} items to ring ${ring}, hex ${hex_id}, point ${point}`);
            
            nodeItemService.replaceAll(ring, hex_id, point, items, (err, count) => {
                if (err) {
                    console.error('Replace items error:', err);
                    return res.status(500).json({ error: 'Failed to save items', details: err.message });
                }
                
                console.log(`✅ Successfully saved ${count} items`);
                res.json({ success: true, saved: count, mode: 'full' });
            });
        }
    });

    // Delete a specific workspace item
    app.delete('/api/nodes/:ring/:hex_id/:point/items/:item_id', checkAuth, (req, res) => {
        const { ring, hex_id, point, item_id } = req.params;
        
        nodeItemService.deleteItem(ring, hex_id, point, item_id, (err) => {
            if (err) {
                console.error('Delete item error:', err);
                return res.status(500).json({ error: 'Failed to delete item' });
            }
            res.json({ success: true });
        });
    });

    // ========================================
    // ORIGINAL ITEM ROUTES (unchanged)
    // ========================================
    
    // Get all item types
    app.get('/api/item-types', checkAuth, (req, res) => {
        res.json({ 
            types: ItemTypeService.getAll(),
            forConfig: ItemTypeService.getForConfig()
        });
    });

    // Get specific item type schema
    app.get('/api/item-types/:type', checkAuth, (req, res) => {
        const type = ItemTypeService.get(req.params.type);
        if (!type) return res.status(404).json({ error: 'Item type not found' });
        res.json({ type });
    });

    // Create item
    app.post('/api/items', checkAuth, (req, res) => {
        const { orgId, nodeId, itemType, title, content, properties } = req.body;
        const userId = req.session.user.id;

        if (!orgId) return res.status(400).json({ error: 'Organization ID required' });
        if (!itemType) return res.status(400).json({ error: 'Item type required' });

        // Verify membership
        member.isMember(orgId, userId, (err, isMember, userRole) => {
            if (err) return res.status(500).json({ error: 'Database error' });
            if (!isMember) return res.status(403).json({ error: 'Not a member' });

            // Check if user can create restricted items
            const restrictedTypes = ['redacted', 'sensitive', 'tiered', 'approval'];
            if (restrictedTypes.includes(itemType) && !['owner', 'admin'].includes(userRole)) {
                return res.status(403).json({ error: 'Insufficient permissions to create restricted items' });
            }

            // Merge with defaults
            const defaults = ItemTypeService.getDefaults(itemType);
            const mergedProperties = { ...defaults, ...properties };

            itemService.create({
                orgId,
                nodeId,
                itemType,
                title,
                content,
                properties: mergedProperties,
                createdBy: userId
            }, (err, result) => {
                if (err) return res.status(500).json({ error: err.message });
                res.json({ success: true, item: result });
            });
        });
    });

    // Get item (with access control)
    app.get('/api/items/:itemId', checkAuth, checkItemAccess, (req, res) => {
        const item = req.item;
        
        // If user doesn't have access, redact content
        if (!req.hasAccess) {
            const redactedItem = {
                ...item,
                content: null,
                redacted: true,
                redactionMessage: item.properties?.redactionMessage || '[REDACTED]'
            };
            
            // For tiered content, show appropriate tier
            if (item.item_type === 'tiered') {
                redactedItem.content = ItemTypeService.getContentForRole(
                    item.item_type, 
                    item.properties, 
                    item.content, 
                    req.userRole
                );
                redactedItem.redacted = false;
            }
            
            return res.json({ item: redactedItem, hasAccess: false });
        }

        res.json({ item, hasAccess: true });
    });

    // Get organization items
    app.get('/api/organizations/:orgId/items', checkAuth, (req, res) => {
        const { orgId } = req.params;
        const userId = req.session.user.id;

        member.isMember(orgId, userId, (err, isMember, userRole) => {
            if (err) return res.status(500).json({ error: 'Database error' });
            if (!isMember) return res.status(403).json({ error: 'Not a member' });

            itemService.getByOrg(orgId, (err, items) => {
                if (err) return res.status(500).json({ error: 'Failed to fetch items' });

                // Process items based on access
                const processedItems = items.map(item => {
                    const hasAccess = ItemTypeService.canAccess(item.item_type, item.properties, userRole);
                    
                    if (!hasAccess) {
                        return {
                            ...item,
                            content: item.item_type === 'tiered' 
                                ? ItemTypeService.getContentForRole(item.item_type, item.properties, item.content, userRole)
                                : null,
                            redacted: item.item_type !== 'tiered',
                            redactionMessage: item.properties?.redactionMessage || '[REDACTED]'
                        };
                    }
                    
                    return { ...item, redacted: false };
                });

                res.json({ items: processedItems, userRole });
            });
        });
    });

    // Update item
    app.patch('/api/items/:itemId', checkAuth, checkItemAccess, (req, res) => {
        if (!['owner', 'admin'].includes(req.userRole)) {
            return res.status(403).json({ error: 'Insufficient permissions' });
        }

        const { title, content, properties } = req.body;
        
        itemService.update(req.params.itemId, { title, content, properties }, (err) => {
            if (err) return res.status(500).json({ error: err.message });
            res.json({ success: true });
        });
    });

    // Delete item
    app.delete('/api/items/:itemId', checkAuth, checkItemAccess, (req, res) => {
        if (!['owner', 'admin'].includes(req.userRole)) {
            return res.status(403).json({ error: 'Insufficient permissions' });
        }

        itemService.delete(req.params.itemId, (err) => {
            if (err) return res.status(500).json({ error: 'Failed to delete item' });
            res.json({ success: true });
        });
    });

    // Log access (for sensitive items)
    app.post('/api/items/:itemId/log-access', checkAuth, checkItemAccess, (req, res) => {
        if (!req.hasAccess) {
            return res.status(403).json({ error: 'Access denied' });
        }

        itemService.logAccess(req.params.itemId, req.session.user.id, 'view', (err) => {
            if (err) return res.status(500).json({ error: 'Failed to log access' });
            res.json({ success: true });
        });
    });

    // Get access log (for admins)
    app.get('/api/items/:itemId/access-log', checkAuth, checkItemAccess, (req, res) => {
        if (!['owner', 'admin'].includes(req.userRole)) {
            return res.status(403).json({ error: 'Insufficient permissions' });
        }

        itemService.getAccessLog(req.params.itemId, (err, logs) => {
            if (err) return res.status(500).json({ error: 'Failed to fetch logs' });
            res.json({ logs });
        });
    });

    // Approve/reject item
    app.post('/api/items/:itemId/approve', checkAuth, checkItemAccess, (req, res) => {
        const { status } = req.body;
        const item = req.item;

        if (item.item_type !== 'approval') {
            return res.status(400).json({ error: 'Item is not an approval type' });
        }

        const approverRoles = item.properties?.approverRoles || ['owner', 'admin'];
        if (!approverRoles.includes(req.userRole)) {
            return res.status(403).json({ error: 'Not authorized to approve' });
        }

        if (!['approved', 'rejected'].includes(status)) {
            return res.status(400).json({ error: 'Invalid status' });
        }

        itemService.updateApproval(req.params.itemId, status, req.session.user.id, (err) => {
            if (err) return res.status(500).json({ error: 'Failed to update approval' });
            
            // Log the action
            itemService.logAccess(req.params.itemId, req.session.user.id, status, () => {});
            
            res.json({ success: true, status });
        });
    });

    // Register custom item type (for extensibility)
    app.post('/api/item-types', checkAuth, (req, res) => {
        // Only system admins can register new types
        if (req.session.user.role !== 'admin') {
            return res.status(403).json({ error: 'Admin access required' });
        }

        try {
            const newType = ItemTypeService.register(req.body);
            res.json({ success: true, type: newType });
        } catch (err) {
            res.status(400).json({ error: err.message });
        }
    });

    console.log('✅ Item routes configured (with optimized node workspace support)');
}

module.exports = { setupItemRoutes, itemService, nodeItemService };