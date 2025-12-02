const { org, member, role, db, PermissionsService } = require('./services/dbOrganizationsService');
const { node } = require('./services/dbHexService');
const { checkAuth } = require('./auth-router');
const { db: userDb } = require('./services/dbUsersService');

// ============================================
// MIDDLEWARE
// ============================================

function checkOrgRole(...allowedRoles) {
    return (req, res, next) => {
        const orgId = req.params.orgId || req.body.orgId;
        const userId = req.session.user?.id;

        member.isMember(orgId, userId, (err, isMember, userRole) => {
            if (err) return res.status(500).json({ error: 'Database error' });
            if (!isMember || !allowedRoles.includes(userRole)) {
                return res.status(403).json({ error: 'Insufficient permissions', required: allowedRoles, current: userRole });
            }
            req.orgRole = userRole;
            next();
        });
    };
}

// ============================================
// ROUTES
// ============================================

function setupOrgRoutes(app) {
    
    // Create organization (also creates first node)
    app.post('/api/organizations', checkAuth, (req, res) => {
        const { orgName } = req.body;
        const userId = req.session.user.id;

        if (!orgName) return res.status(400).json({ error: 'Organization name required' });

        org.create(orgName, userId, (err, result) => {
            if (err) {
                if (err.code === 'SQLITE_CONSTRAINT') {
                    return res.status(409).json({ error: 'Name already exists' });
                }
                return res.status(500).json({ error: 'Failed to create organization' });
            }
            res.json({ success: true, organization: result });
        });
    });

    // Get user's organizations
    app.get('/api/organizations', checkAuth, (req, res) => {
        org.getUserOrgs(req.session.user.id, (err, orgs) => {
            if (err) return res.status(500).json({ error: 'Failed to fetch organizations' });
            res.json({ organizations: orgs });
        });
    });

    // Get specific organization
    app.get('/api/organizations/:orgId', checkAuth, (req, res) => {
        const { orgId } = req.params;
        const userId = req.session.user.id;

        member.isMember(orgId, userId, (err, isMember, userRole) => {
            if (err) return res.status(500).json({ error: 'Database error' });
            if (!isMember) return res.status(403).json({ error: 'Not a member' });

            org.getById(orgId, (err, organization) => {
                if (err) return res.status(500).json({ error: 'Failed to fetch organization' });
                if (!organization) return res.status(404).json({ error: 'Not found' });
                
                organization.userRole = userRole;
                res.json({ organization });
            });
        });
    });

    // Delete organization
    app.delete('/api/organizations/:orgId', checkAuth, (req, res) => {
        org.delete(req.params.orgId, req.session.user.id, (err) => {
            if (err) return res.status(403).json({ error: err.message });
            res.json({ success: true });
        });
    });

    // Get organization nodes
    app.get('/api/organizations/:orgId/nodes', checkAuth, (req, res) => {
        const { orgId } = req.params;
        const userId = req.session.user.id;

        member.isMember(orgId, userId, (err, isMember) => {
            if (err) return res.status(500).json({ error: 'Database error' });
            if (!isMember) return res.status(403).json({ error: 'Not a member' });

            node.getByOrg(orgId, (err, nodes) => {
                if (err) return res.status(500).json({ error: 'Failed to fetch nodes' });
                res.json({ nodes });
            });
        });
    });

    // ============================================
    // MEMBER ROUTES
    // ============================================

    app.get('/api/organizations/:orgId/members', checkAuth, (req, res) => {
        const { orgId } = req.params;
        const userId = req.session.user.id;

        member.isMember(orgId, userId, (err, isMember) => {
            if (err) return res.status(500).json({ error: 'Database error' });
            if (!isMember) return res.status(403).json({ error: 'Not a member' });

            member.getByOrg(orgId, (err, members) => {
                if (err) return res.status(500).json({ error: 'Failed to fetch members' });
                res.json({ members });
            });
        });
    });

    app.post('/api/organizations/:orgId/members', checkAuth, checkOrgRole('owner', 'admin'), (req, res) => {
        const { orgId } = req.params;
        const { username, orgRole = 'member' } = req.body;

        if (!username) return res.status(400).json({ error: 'Username required' });

        userDb.get('SELECT user_id FROM users WHERE username = ?', [username], (err, user) => {
            if (err) return res.status(500).json({ error: 'Database error' });
            if (!user) return res.status(404).json({ error: 'User not found' });

            member.add(orgId, user.user_id, orgRole, (err) => {
                if (err) {
                    if (err.code === 'SQLITE_CONSTRAINT') {
                        return res.status(409).json({ error: 'Already a member' });
                    }
                    return res.status(500).json({ error: 'Failed to add member' });
                }
                res.json({ success: true, userId: user.user_id });
            });
        });
    });

    app.delete('/api/organizations/:orgId/members/:userId', checkAuth, checkOrgRole('owner', 'admin'), (req, res) => {
        member.remove(req.params.orgId, req.params.userId, (err) => {
            if (err) return res.status(500).json({ error: 'Failed to remove member' });
            res.json({ success: true });
        });
    });

    app.patch('/api/organizations/:orgId/members/:userId', checkAuth, checkOrgRole('owner', 'admin'), (req, res) => {
        const { orgRole } = req.body;
        if (!orgRole) return res.status(400).json({ error: 'Role required' });

        member.updateRole(req.params.orgId, req.params.userId, orgRole, (err) => {
            if (err) return res.status(500).json({ error: 'Failed to update role' });
            res.json({ success: true });
        });
    });

    // ============================================
    // ROLE ROUTES
    // ============================================

    app.get('/api/organizations/:orgId/roles', checkAuth, (req, res) => {
        const { orgId } = req.params;
        const userId = req.session.user.id;

        member.isMember(orgId, userId, (err, isMember) => {
            if (err) return res.status(500).json({ error: 'Database error' });
            if (!isMember) return res.status(403).json({ error: 'Not a member' });

            role.getOrgRoles(orgId, (err, roles) => {
                if (err) return res.status(500).json({ error: 'Failed to fetch roles' });
                res.json({ roles });
            });
        });
    });

    app.post('/api/organizations/:orgId/roles', checkAuth, checkOrgRole('owner'), (req, res) => {
        const { orgId } = req.params;
        const { roleName, permissions } = req.body;

        if (!roleName) return res.status(400).json({ error: 'Role name required' });
        if (!permissions) return res.status(400).json({ error: 'Permissions required' });

        role.createRole(orgId, roleName, permissions, (err) => {
            if (err) {
                if (err.code === 'SQLITE_CONSTRAINT') {
                    return res.status(409).json({ error: 'Role already exists' });
                }
                return res.status(500).json({ error: err.message || 'Failed to create role' });
            }
            res.json({ success: true });
        });
    });

    app.patch('/api/organizations/:orgId/roles/:roleName', checkAuth, checkOrgRole('owner'), (req, res) => {
        const { orgId, roleName } = req.params;

        role.updateRole(orgId, roleName, req.body, (err) => {
            if (err) return res.status(500).json({ error: 'Failed to update role' });
            res.json({ success: true });
        });
    });

    app.delete('/api/organizations/:orgId/roles/:roleName', checkAuth, checkOrgRole('owner'), (req, res) => {
        role.deleteRole(req.params.orgId, req.params.roleName, (err) => {
            if (err) return res.status(400).json({ error: err.message });
            res.json({ success: true });
        });
    });

    // Get user's permissions in org
    app.get('/api/organizations/:orgId/my-permissions', checkAuth, (req, res) => {
        role.getUserPermissions(req.params.orgId, req.session.user.id, (err, roleData) => {
            if (err) return res.status(500).json({ error: 'Database error' });
            if (!roleData) return res.status(403).json({ error: 'Not a member' });
            res.json({ 
                permissions: roleData.permissions,
                role: roleData.role_name 
            });
        });
    });

    // Check specific permission
    app.post('/api/organizations/:orgId/check-permission', checkAuth, (req, res) => {
        const { permission } = req.body;
        if (!permission) return res.status(400).json({ error: 'Permission required' });

        role.getUserPermissions(req.params.orgId, req.session.user.id, (err, roleData) => {
            if (err) return res.status(500).json({ error: 'Database error' });
            if (!roleData) return res.status(403).json({ error: 'Not a member' });
            
            const hasPermission = PermissionsService.hasPermission(roleData.permissions, permission);
            res.json({ 
                has_permission: hasPermission,
                permission: permission,
                role: roleData.role_name
            });
        });
    });

    // Get all available permissions
    app.get('/api/permissions/categories', checkAuth, (req, res) => {
        res.json({ 
            categories: PermissionsService.getAllPermissions()
        });
    });

    // Get permission descriptions
    app.get('/api/permissions/descriptions', checkAuth, (req, res) => {
        const categories = PermissionsService.getAllPermissions();
        const descriptions = {};
        
        for (const [category, perms] of Object.entries(categories)) {
            descriptions[category] = {};
            for (const [key, perm] of Object.entries(perms)) {
                descriptions[category][perm] = PermissionsService.describePermission(perm);
            }
        }
        
        res.json({ descriptions });
    });

    console.log('✅ Organization routes configured');
}

module.exports = { setupOrgRoutes, checkOrgRole };