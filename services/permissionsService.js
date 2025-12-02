const PERMISSION_CATEGORIES = {
    NODES: {
        VIEW: 'nodes:view',
        CREATE: 'nodes:create',
        EDIT: 'nodes:edit',
        DELETE: 'nodes:delete',
        MANAGE: 'nodes:manage'
    },
    WORKSPACE: {
        VIEW: 'workspace:view',
        EDIT: 'workspace:edit',
        MANAGE: 'workspace:manage'
    },
    CALENDAR: {
        VIEW: 'calendar:view',
        CREATE: 'calendar:create',
        EDIT: 'calendar:edit',
        DELETE: 'calendar:delete',
        MANAGE: 'calendar:manage'
    },
    RESOURCES: {
        VIEW: 'resources:view',
        CREATE: 'resources:create',
        EDIT: 'resources:edit',
        DELETE: 'resources:delete',
        DISTRIBUTE: 'resources:distribute',
        COLLECT: 'resources:collect',
        MANAGE: 'resources:manage'
    },
    MEMBERS: {
        VIEW: 'members:view',
        INVITE: 'members:invite',
        REMOVE: 'members:remove',
        MANAGE: 'members:manage'
    },
    ROLES: {
        VIEW: 'roles:view',
        CREATE: 'roles:create',
        EDIT: 'roles:edit',
        DELETE: 'roles:delete',
        MANAGE: 'roles:manage'
    },
    ORGANIZATION: {
        VIEW: 'organization:view',
        EDIT: 'organization:edit',
        MANAGE: 'organization:manage'
    }
};

const DEFAULT_ROLE_PERMISSIONS = {
    owner: {
        description: 'Full access to organization',
        permissions: Object.values(PERMISSION_CATEGORIES)
            .flatMap(cat => Object.values(cat))
            .reduce((acc, perm) => {
                acc[perm] = true;
                return acc;
            }, {})
    },
    admin: {
        description: 'Administrative access',
        permissions: {
            'nodes:view': true,
            'nodes:create': true,
            'nodes:edit': true,
            'nodes:delete': true,
            'workspace:view': true,
            'workspace:edit': true,
            'calendar:view': true,
            'calendar:create': true,
            'calendar:edit': true,
            'calendar:delete': true,
            'resources:view': true,
            'resources:create': true,
            'resources:edit': true,
            'resources:delete': true,
            'resources:distribute': true,
            'resources:collect': true,
            'members:view': true,
            'members:invite': true,
            'members:manage': true,
            'roles:view': true,
            'organization:view': true,
            'organization:edit': true
        }
    },
    moderator: {
        description: 'Moderation and content management',
        permissions: {
            'nodes:view': true,
            'nodes:create': true,
            'nodes:edit': true,
            'workspace:view': true,
            'calendar:view': true,
            'calendar:create': true,
            'calendar:edit': true,
            'resources:view': true,
            'resources:distribute': true,
            'resources:collect': true,
            'members:view': true,
            'organization:view': true
        }
    },
    member: {
        description: 'Standard member access',
        permissions: {
            'nodes:view': true,
            'workspace:view': true,
            'calendar:view': true,
            'resources:view': true,
            'resources:collect': true,
            'members:view': true,
            'organization:view': true
        }
    }
};

class PermissionsService {
    static getAllPermissions() {
        return PERMISSION_CATEGORIES;
    }

    static getDefaultPermissions(roleName) {
        return DEFAULT_ROLE_PERMISSIONS[roleName]?.permissions || {};
    }

    static hasPermission(userPermissions, requiredPermission) {
        if (!userPermissions) return false;
        return userPermissions[requiredPermission] === true;
    }

    static hasAnyPermission(userPermissions, permissions) {
        if (!userPermissions) return false;
        return permissions.some(perm => userPermissions[perm] === true);
    }

    static hasAllPermissions(userPermissions, permissions) {
        if (!userPermissions) return false;
        return permissions.every(perm => userPermissions[perm] === true);
    }

    static mergePermissions(...permissionSets) {
        return permissionSets.reduce((merged, perms) => {
            if (perms) {
                return { ...merged, ...perms };
            }
            return merged;
        }, {});
    }

    static getPermissionsByCategory(permissions, category) {
        const categoryPerms = PERMISSION_CATEGORIES[category];
        if (!categoryPerms) return {};
        
        const result = {};
        Object.values(categoryPerms).forEach(perm => {
            result[perm] = permissions[perm] || false;
        });
        return result;
    }

    static filterPermissionsByCategory(permissions, category) {
        const categoryPerms = PERMISSION_CATEGORIES[category];
        if (!categoryPerms) return {};
        
        const result = {};
        Object.values(categoryPerms).forEach(perm => {
            if (permissions[perm]) {
                result[perm] = true;
            }
        });
        return result;
    }

    static validatePermissions(permissions) {
        const allValidPerms = Object.values(PERMISSION_CATEGORIES)
            .reduce((acc, cat) => [...acc, ...Object.values(cat)], []);
        
        for (const [perm, value] of Object.entries(permissions)) {
            if (typeof value !== 'boolean') {
                throw new Error(`Permission ${perm} must be boolean`);
            }
            if (!allValidPerms.includes(perm)) {
                throw new Error(`Unknown permission: ${perm}`);
            }
        }
        return true;
    }

    static describePermission(permission) {
        const descriptions = {
            'nodes:view': 'View nodes on the hex map',
            'nodes:create': 'Create new nodes',
            'nodes:edit': 'Edit node information',
            'nodes:delete': 'Delete nodes',
            'nodes:manage': 'Manage all node-related features',
            'workspace:view': 'View workspace content',
            'workspace:edit': 'Edit workspace content',
            'workspace:manage': 'Manage workspace settings',
            'calendar:view': 'View calendar events',
            'calendar:create': 'Create calendar events',
            'calendar:edit': 'Edit calendar events',
            'calendar:delete': 'Delete calendar events',
            'calendar:manage': 'Manage all calendar features',
            'resources:view': 'View resources',
            'resources:create': 'Create resources',
            'resources:edit': 'Edit resources',
            'resources:delete': 'Delete resources',
            'resources:distribute': 'Distribute resources to members',
            'resources:collect': 'Collect resources',
            'resources:manage': 'Manage all resource features',
            'members:view': 'View members',
            'members:invite': 'Invite members to organization',
            'members:remove': 'Remove members',
            'members:manage': 'Manage member roles and permissions',
            'roles:view': 'View organization roles',
            'roles:create': 'Create new roles',
            'roles:edit': 'Edit existing roles',
            'roles:delete': 'Delete roles',
            'roles:manage': 'Manage all role features',
            'organization:view': 'View organization information',
            'organization:edit': 'Edit organization settings',
            'organization:manage': 'Manage all organization features'
        };
        return descriptions[permission] || permission;
    }
}

module.exports = {
    PermissionsService,
    PERMISSION_CATEGORIES,
    DEFAULT_ROLE_PERMISSIONS
};