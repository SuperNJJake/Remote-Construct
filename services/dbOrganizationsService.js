const sqlite3 = require("sqlite3").verbose();
const path = require("path");
const { PermissionsService, DEFAULT_ROLE_PERMISSIONS } = require('./permissionsService');

const dbPath = path.join(__dirname, "..", "database.sqlite");
const db = new sqlite3.Database(dbPath);

// ============================================
// DATABASE INITIALIZATION
// ============================================

function initializeOrgTables() {
    db.run(`
        CREATE TABLE IF NOT EXISTS organizations (
            org_id INTEGER PRIMARY KEY AUTOINCREMENT,
            org_name TEXT UNIQUE NOT NULL,
            owner_id INTEGER NOT NULL,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (owner_id) REFERENCES users(user_id) ON DELETE CASCADE
        )
    `, (err) => {
        if (err) console.error("Organizations table error:", err);
        else console.log("✅ Organizations table ready");
    });

    db.run(`
        CREATE TABLE IF NOT EXISTS org_members (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            org_id INTEGER NOT NULL,
            user_id INTEGER NOT NULL,
            org_role TEXT NOT NULL DEFAULT 'member',
            joined_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            UNIQUE(org_id, user_id),
            FOREIGN KEY (org_id) REFERENCES organizations(org_id) ON DELETE CASCADE,
            FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE
        )
    `, (err) => {
        if (err) console.error("Org members table error:", err);
        else console.log("✅ Org members table ready");
    });

    // Custom roles per organization (like Discord)
    db.run(`
        CREATE TABLE IF NOT EXISTS org_roles (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            org_id INTEGER NOT NULL,
            role_name TEXT NOT NULL,
            permissions_json TEXT,
            role_order INTEGER DEFAULT 0,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            UNIQUE(org_id, role_name),
            FOREIGN KEY (org_id) REFERENCES organizations(org_id) ON DELETE CASCADE
        )
    `, (err) => {
        if (err) console.error("Org roles table error:", err);
        else console.log("✅ Org roles table ready");
    });
}

initializeOrgTables();

// ============================================
// ORGANIZATION CRUD
// ============================================

const orgService = {
    create(orgName, ownerId, callback) {
        db.run(
            `INSERT INTO organizations (org_name, owner_id) VALUES (?, ?)`,
            [orgName, ownerId],
            function(err) {
                if (err) return callback(err, null);
                
                const orgId = this.lastID;
                
                // Add owner as member with owner role
                db.run(
                    `INSERT INTO org_members (org_id, user_id, org_role) VALUES (?, ?, 'owner')`,
                    [orgId, ownerId],
                    (err) => {
                        if (err) return callback(err, null);
                        
                        // Create default roles with new permission system
                        const defaultRoles = [
                            ['owner', DEFAULT_ROLE_PERMISSIONS.owner.permissions, 100],
                            ['admin', DEFAULT_ROLE_PERMISSIONS.admin.permissions, 90],
                            ['moderator', DEFAULT_ROLE_PERMISSIONS.moderator.permissions, 50],
                            ['member', DEFAULT_ROLE_PERMISSIONS.member.permissions, 10]
                        ];
                        
                        const stmt = db.prepare(`INSERT INTO org_roles (org_id, role_name, permissions_json, role_order) VALUES (?, ?, ?, ?)`);
                        defaultRoles.forEach(([name, perms, order]) => stmt.run(orgId, name, JSON.stringify(perms), order));
                        stmt.finalize();
                        
                        callback(null, { org_id: orgId, org_name: orgName });
                    }
                );
            }
        );
    },

    getById(orgId, callback) {
        db.get(
            `SELECT o.*, u.username as owner_name 
             FROM organizations o 
             JOIN users u ON o.owner_id = u.user_id 
             WHERE o.org_id = ?`,
            [orgId],
            callback
        );
    },

    getUserOrgs(userId, callback) {
        db.all(
            `SELECT o.*, om.org_role, u.username as owner_name
             FROM organizations o
             JOIN org_members om ON o.org_id = om.org_id
             JOIN users u ON o.owner_id = u.user_id
             WHERE om.user_id = ?
             ORDER BY o.created_at DESC`,
            [userId],
            callback
        );
    },

    delete(orgId, userId, callback) {
        db.get(
            `SELECT owner_id FROM organizations WHERE org_id = ?`,
            [orgId],
            (err, org) => {
                if (err) return callback(err);
                if (!org) return callback(new Error("Organization not found"));
                if (org.owner_id !== userId) return callback(new Error("Only owner can delete"));

                db.run(`DELETE FROM organizations WHERE org_id = ?`, [orgId], callback);
            }
        );
    }
};

// ============================================
// MEMBER MANAGEMENT
// ============================================

const memberService = {
    add(orgId, userId, orgRole = 'member', callback) {
        db.run(
            `INSERT INTO org_members (org_id, user_id, org_role) VALUES (?, ?, ?)`,
            [orgId, userId, orgRole],
            callback
        );
    },

    remove(orgId, userId, callback) {
        db.run(
            `DELETE FROM org_members WHERE org_id = ? AND user_id = ?`,
            [orgId, userId],
            callback
        );
    },

    updateRole(orgId, userId, newRole, callback) {
        db.run(
            `UPDATE org_members SET org_role = ? WHERE org_id = ? AND user_id = ?`,
            [newRole, orgId, userId],
            callback
        );
    },

    getByOrg(orgId, callback) {
        db.all(
            `SELECT om.*, u.username, u.role as system_role
             FROM org_members om
             JOIN users u ON om.user_id = u.user_id
             WHERE om.org_id = ?
             ORDER BY 
               CASE om.org_role
                 WHEN 'owner' THEN 1
                 WHEN 'admin' THEN 2
                 WHEN 'moderator' THEN 3
                 WHEN 'member' THEN 4
                 ELSE 5
               END,
               om.joined_at`,
            [orgId],
            callback
        );
    },

    isMember(orgId, userId, callback) {
        db.get(
            `SELECT org_role FROM org_members WHERE org_id = ? AND user_id = ?`,
            [orgId, userId],
            (err, row) => {
                if (err) return callback(err, false);
                callback(null, !!row, row?.org_role);
            }
        );
    }
};

// ============================================
// ROLE MANAGEMENT
// ============================================

const roleService = {
    getOrgRoles(orgId, callback) {
        db.all(
            `SELECT id, org_id, role_name, permissions_json, role_order, created_at FROM org_roles WHERE org_id = ? ORDER BY role_order DESC`,
            [orgId],
            (err, rows) => {
                if (err) return callback(err);
                const processedRows = rows.map(r => ({
                    ...r,
                    permissions: r.permissions_json ? JSON.parse(r.permissions_json) : {}
                }));
                callback(null, processedRows);
            }
        );
    },

    getRolePermissions(orgId, roleName, callback) {
        db.get(
            `SELECT id, org_id, role_name, permissions_json, role_order FROM org_roles WHERE org_id = ? AND role_name = ?`,
            [orgId, roleName],
            (err, row) => {
                if (err) return callback(err);
                if (!row) return callback(null, null);
                callback(null, {
                    ...row,
                    permissions: row.permissions_json ? JSON.parse(row.permissions_json) : {}
                });
            }
        );
    },

    getUserPermissions(orgId, userId, callback) {
        db.get(
            `SELECT r.id, r.org_id, r.role_name, r.permissions_json, r.role_order FROM org_roles r
             JOIN org_members m ON r.org_id = m.org_id AND r.role_name = m.org_role
             WHERE r.org_id = ? AND m.user_id = ?`,
            [orgId, userId],
            (err, row) => {
                if (err) return callback(err);
                if (!row) return callback(null, null);
                callback(null, {
                    ...row,
                    permissions: row.permissions_json ? JSON.parse(row.permissions_json) : {}
                });
            }
        );
    },

    createRole(orgId, roleName, permissions, callback) {
        try {
            PermissionsService.validatePermissions(permissions);
            const permissionsJson = JSON.stringify(permissions);
            db.run(
                `INSERT INTO org_roles (org_id, role_name, permissions_json, role_order) VALUES (?, ?, ?, 0)`,
                [orgId, roleName, permissionsJson],
                callback
            );
        } catch (err) {
            callback(err);
        }
    },

    updateRole(orgId, roleName, permissions, callback) {
        try {
            PermissionsService.validatePermissions(permissions);
            const permissionsJson = JSON.stringify(permissions);
            db.run(
                `UPDATE org_roles SET permissions_json = ? WHERE org_id = ? AND role_name = ?`,
                [permissionsJson, orgId, roleName],
                callback
            );
        } catch (err) {
            callback(err);
        }
    },

    deleteRole(orgId, roleName, callback) {
        if (['owner', 'member'].includes(roleName)) {
            return callback(new Error('Cannot delete default roles'));
        }
        db.run(
            `DELETE FROM org_roles WHERE org_id = ? AND role_name = ?`,
            [orgId, roleName],
            callback
        );
    }
};

module.exports = {
    db,
    org: orgService,
    member: memberService,
    role: roleService,
    PermissionsService
};
