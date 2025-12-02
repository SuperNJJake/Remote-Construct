const { node, item, db } = require('./services/dbHexService');
const { member, role } = require('./services/dbOrganizationsService');
const { checkAuth } = require('./auth-router');
const config = require('./config.json');
const path = require('path');

// ============================================
// HELPER FUNCTIONS
// ============================================

// Get user's effective role for a node
function getUserNodeRole(nodeInfo, userId, sessionRole, callback) {
    if (nodeInfo.owner_type === 'system') {
        return callback(null, sessionRole === 'admin' ? 'admin' : 'viewer');
    }
    
    if (nodeInfo.owner_type === 'user') {
        if (nodeInfo.owner_id === userId) {
            return callback(null, 'owner');
        }
        return callback(null, 'viewer');
    }
    
    if (nodeInfo.owner_type === 'org') {
        member.isMember(nodeInfo.owner_id, userId, (err, isMember, orgRole) => {
            if (err) return callback(err);
            callback(null, isMember ? orgRole : 'viewer');
        });
    }
}

function buildNodePermissions(nodeInfo, userRole) {
    const permissions = { 'nodes:view': true };
    if (userRole === 'owner') {
        permissions['nodes:edit'] = true;
        permissions['nodes:create'] = true;
        if (nodeInfo.owner_type !== 'system') {
            permissions['nodes:delete'] = true;
        }
    } else if (userRole === 'admin' && nodeInfo.owner_type === 'system') {
        permissions['nodes:edit'] = true;
    }
    return permissions;
}

function attachWorkspaceFlags(permissions = {}) {
    const enhanced = { ...permissions };
    if (enhanced['nodes:view']) enhanced.can_view = true;
    if (enhanced['nodes:edit']) enhanced.can_edit = true;
    if (enhanced['nodes:create']) enhanced.can_create_nodes = true;
    if (enhanced['nodes:delete']) enhanced.can_delete_nodes = true;
    return enhanced;
}

// ============================================
// ROUTES
// ============================================

function setupHexRoutes(app) {

    // Serve hex map page
    app.get('/hex', checkAuth, (req, res) => {
        res.sendFile(path.join(__dirname, 'protected-pages', 'hex.html'));
    });

    // Serve node workspace page
    app.get('/node', checkAuth, (req, res) => {
        res.sendFile(path.join(__dirname, 'protected-pages', 'workspace.html'));
    });

    // Serve organization management page
    app.get('/org', checkAuth, (req, res) => {
        res.sendFile(path.join(__dirname, 'protected-pages', 'org.html'));
    });

    // Get config (object types)
    app.get('/api/config', checkAuth, (req, res) => {
        res.json({ objectTypes: config.objectTypes });
    });

    // Get all nodes for map
    app.get('/api/nodes', checkAuth, (req, res) => {
        node.getAll((err, nodes) => {
            if (err) return res.status(500).json({ error: 'Failed to fetch nodes' });
            res.json({ nodes });
        });
    });

    // Get user's own nodes
    app.get('/api/nodes/mine', checkAuth, (req, res) => {
        node.getByUser(req.session.user.id, (err, nodes) => {
            if (err) return res.status(500).json({ error: 'Failed to fetch nodes' });
            res.json({ nodes });
        });
    });

    // Get specific node by coordinates
    app.get('/api/nodes/:ring/:hex_id/:point', checkAuth, (req, res) => {
        const { ring, hex_id, point } = req.params;
        const userId = req.session.user.id;
        const sessionRole = req.session.user.role;

        node.getByCoords(parseInt(ring), parseInt(hex_id), parseInt(point), (err, nodeInfo) => {
            if (err) return res.status(500).json({ error: 'Database error' });
            if (!nodeInfo) return res.status(404).json({ error: 'Node not found' });

            getUserNodeRole(nodeInfo, userId, sessionRole, (err, userRole) => {
                if (err) return res.status(500).json({ error: 'Database error' });

                // Get org role permissions if org-owned
                if (nodeInfo.owner_type === 'org' && userRole !== 'viewer') {
                    role.getRolePermissions(nodeInfo.owner_id, userRole, (err, roleData) => {
                        const permissions = attachWorkspaceFlags(roleData?.permissions || { 'nodes:view': true });
                        res.json({ 
                            node: nodeInfo, 
                            userRole,
                            permissions
                        });
                    });
                } else {
                    const permissions = attachWorkspaceFlags(buildNodePermissions(nodeInfo, userRole));
                    res.json({ 
                        node: nodeInfo, 
                        userRole,
                        permissions
                    });
                }
            });
        });
    });

    // Get node items with visibility filtering
    app.get('/api/nodes/:ring/:hex_id/:point/items', checkAuth, (req, res) => {
        const { ring, hex_id, point } = req.params;
        const userId = req.session.user.id;
        const sessionRole = req.session.user.role;

        node.getByCoords(parseInt(ring), parseInt(hex_id), parseInt(point), (err, nodeInfo) => {
            if (err) return res.status(500).json({ error: 'Database error' });
            if (!nodeInfo) return res.status(404).json({ error: 'Node not found' });

            getUserNodeRole(nodeInfo, userId, sessionRole, (err, userRole) => {
                if (err) return res.status(500).json({ error: 'Database error' });

                // Owner/admin sees everything, others get filtered
                if (userRole === 'owner' || userRole === 'admin') {
                    item.getByNode(nodeInfo.node_id, (err, items) => {
                        if (err) return res.status(500).json({ error: 'Database error' });
                        res.json({ items, userRole });
                    });
                } else {
                    item.getVisibleItems(nodeInfo.node_id, userRole, (err, items) => {
                        if (err) return res.status(500).json({ error: 'Database error' });
                        res.json({ items, userRole });
                    });
                }
            });
        });
    });

    // Create new node
    app.post('/api/nodes', checkAuth, (req, res) => {
        const { ring, hex_id, point, ownerType, ownerId, title } = req.body;
        const userId = req.session.user.id;

        // Validate
        if (ring === undefined || hex_id === undefined || point === undefined) {
            return res.status(400).json({ error: 'Coordinates required' });
        }

        // Determine ownership
        let finalOwnerType = ownerType || 'user';
        let finalOwnerId = ownerId || userId;

        // If creating for org, check permission
        if (finalOwnerType === 'org') {
            member.isMember(finalOwnerId, userId, (err, isMember, orgRole) => {
                if (err) return res.status(500).json({ error: 'Database error' });
                if (!isMember) return res.status(403).json({ error: 'Not a member of this organization' });

                role.getRolePermissions(finalOwnerId, orgRole, (err, roleData) => {
                    if (err) return res.status(500).json({ error: 'Database error' });
                    if (!roleData || !roleData.permissions || !roleData.permissions['nodes:create']) {
                        return res.status(403).json({ error: 'No permission to create nodes' });
                    }

                    node.create(parseInt(ring), parseInt(hex_id), parseInt(point), finalOwnerType, finalOwnerId, title, (err, result) => {
                        if (err) {
                            if (err.message.includes('adjacent')) {
                                return res.status(400).json({ error: err.message });
                            }
                            if (err.code === 'SQLITE_CONSTRAINT') {
                                return res.status(409).json({ error: 'Node already exists at these coordinates' });
                            }
                            return res.status(500).json({ error: 'Failed to create node' });
                        }
                        res.json({ success: true, node: result });
                    });
                });
            });
        } else {
            // User-owned node
            node.create(parseInt(ring), parseInt(hex_id), parseInt(point), 'user', userId, title, (err, result) => {
                if (err) {
                    if (err.message.includes('adjacent')) {
                        return res.status(400).json({ error: err.message });
                    }
                    if (err.code === 'SQLITE_CONSTRAINT') {
                        return res.status(409).json({ error: 'Node already exists' });
                    }
                    return res.status(500).json({ error: 'Failed to create node' });
                }
                res.json({ success: true, node: result });
            });
        }
    });

    // Save node items (bulk save)
    app.post('/api/nodes/:ring/:hex_id/:point/items', checkAuth, (req, res) => {
        const { ring, hex_id, point } = req.params;
        const { items } = req.body;
        const userId = req.session.user.id;
        const sessionRole = req.session.user.role;

        node.getByCoords(parseInt(ring), parseInt(hex_id), parseInt(point), (err, nodeInfo) => {
            if (err) return res.status(500).json({ error: 'Database error' });
            if (!nodeInfo) return res.status(404).json({ error: 'Node not found' });

            getUserNodeRole(nodeInfo, userId, sessionRole, (err, userRole) => {
                if (err) return res.status(500).json({ error: 'Database error' });

                // Check edit permission
                if (nodeInfo.owner_type === 'system' && userRole === 'admin') {
                    saveItems();
                } else if (nodeInfo.owner_type === 'org' && userRole !== 'owner') {
                    role.getRolePermissions(nodeInfo.owner_id, userRole, (err, roleData) => {
                        if (err) return res.status(500).json({ error: 'Database error' });
                        if (!roleData || !roleData.permissions || !roleData.permissions['nodes:edit']) {
                            return res.status(403).json({ error: 'No edit permission' });
                        }
                        saveItems();
                    });
                } else if (userRole === 'owner' || (nodeInfo.owner_type === 'user' && nodeInfo.owner_id === userId)) {
                    saveItems();
                } else {
                    return res.status(403).json({ error: 'No edit permission' });
                }

                function saveItems() {
                    item.bulkSave(nodeInfo.node_id, items || [], (err) => {
                        if (err) return res.status(500).json({ error: 'Failed to save items' });
                        res.json({ success: true });
                    });
                }
            });
        });
    });

    // Update single item visibility
    app.patch('/api/items/:itemId', checkAuth, (req, res) => {
        const { itemId } = req.params;
        const userId = req.session.user.id;
        const sessionRole = req.session.user.role;

        // Get item's node to check ownership
        db.get(
            `SELECT n.* FROM nodes n JOIN node_items i ON n.node_id = i.node_id WHERE i.item_id = ?`,
            [itemId],
            (err, nodeInfo) => {
                if (err) return res.status(500).json({ error: 'Database error' });
                if (!nodeInfo) return res.status(404).json({ error: 'Item not found' });

                getUserNodeRole(nodeInfo, userId, sessionRole, (err, userRole) => {
                    if (err) return res.status(500).json({ error: 'Database error' });

                    if (userRole !== 'owner' && userRole !== 'admin') {
                        return res.status(403).json({ error: 'No permission to edit item' });
                    }

                    item.update(itemId, req.body, (err) => {
                        if (err) return res.status(500).json({ error: 'Failed to update item' });
                        res.json({ success: true });
                    });
                });
            }
        );
    });

    // Delete node
    app.delete('/api/nodes/:nodeId', checkAuth, (req, res) => {
        const { nodeId } = req.params;
        const userId = req.session.user.id;

        node.checkOwnership(nodeId, userId, (err, ownership) => {
            if (err) return res.status(500).json({ error: 'Database error' });
            
            if (!ownership.owns) {
                return res.status(403).json({ error: 'Not authorized to delete this node' });
            }

            // If org-owned, check delete permission
            if (ownership.ownerType === 'org') {
                // Get orgId from node
                db.get(`SELECT owner_id FROM nodes WHERE node_id = ?`, [nodeId], (err, n) => {
                    if (err) return res.status(500).json({ error: 'Database error' });
                    
                    role.getRolePermissions(n.owner_id, ownership.orgRole, (err, roleData) => {
                        if (err) return res.status(500).json({ error: 'Database error' });
                        if (!roleData || !roleData.permissions || !roleData.permissions['nodes:delete']) {
                            return res.status(403).json({ error: 'No permission to delete nodes' });
                        }
                        doDelete();
                    });
                });
            } else {
                doDelete();
            }

            function doDelete() {
                node.delete(nodeId, (err) => {
                    if (err) return res.status(400).json({ error: err.message });
                    res.json({ success: true });
                });
            }
        });
    });

    // Update node title
    app.patch('/api/nodes/:nodeId', checkAuth, (req, res) => {
        const { nodeId } = req.params;
        const { title } = req.body;
        const userId = req.session.user.id;
        const sessionRole = req.session.user.role;

        const performUpdate = () => {
            node.updateTitle(nodeId, title, (err) => {
                if (err) return res.status(500).json({ error: 'Failed to update' });
                res.json({ success: true });
            });
        };

        node.checkOwnership(nodeId, userId, (err, ownership) => {
            if (err) return res.status(500).json({ error: 'Database error' });
            if (ownership.owns) return performUpdate();

            if (sessionRole === 'admin') {
                db.get(`SELECT owner_type FROM nodes WHERE node_id = ?`, [nodeId], (dbErr, nodeData) => {
                    if (dbErr) return res.status(500).json({ error: 'Database error' });
                    if (!nodeData || nodeData.owner_type !== 'system') {
                        return res.status(403).json({ error: 'Not authorized' });
                    }
                    performUpdate();
                });
            } else {
                return res.status(403).json({ error: 'Not authorized' });
            }
        });
    });

    console.log('✅ Hex routes configured');
}

module.exports = { setupHexRoutes };