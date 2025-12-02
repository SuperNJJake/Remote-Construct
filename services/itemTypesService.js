// ============================================
// EXTENSIBLE ITEM TYPES SERVICE
// ============================================
// Add new item types easily by defining them in ITEM_TYPES

const ITEM_TYPES = {
    // Redacted Box - content hidden based on role permissions
    redacted: {
        type: 'redacted',
        icon: '🔒',
        label: 'Redacted Box',
        color: '#e74c3c',
        defaultContent: 'Classified content...',
        properties: {
            allowedRoles: {
                type: 'array',
                default: ['owner', 'admin'],
                label: 'Roles that can view',
                description: 'Select which roles can see the content'
            },
            revealOnHover: {
                type: 'boolean',
                default: false,
                label: 'Reveal on hover',
                description: 'Allow revealing content on hover (for allowed roles only)'
            },
            redactionStyle: {
                type: 'select',
                default: 'blur',
                options: ['blur', 'blackout', 'pixelate', 'bars'],
                label: 'Redaction style',
                description: 'How the content appears when redacted'
            },
            redactionMessage: {
                type: 'string',
                default: '[REDACTED]',
                label: 'Redaction message',
                description: 'Message shown to users without access'
            }
        }
    },

    // Sensitive Data Box - similar but with audit logging
    sensitive: {
        type: 'sensitive',
        icon: '⚠️',
        label: 'Sensitive Data',
        color: '#f39c12',
        defaultContent: 'Sensitive information...',
        properties: {
            allowedRoles: {
                type: 'array',
                default: ['owner', 'admin', 'moderator'],
                label: 'Roles that can view'
            },
            requireConfirmation: {
                type: 'boolean',
                default: true,
                label: 'Require confirmation',
                description: 'User must confirm before viewing'
            },
            logAccess: {
                type: 'boolean',
                default: true,
                label: 'Log access',
                description: 'Record when users view this content'
            },
            expiresAt: {
                type: 'datetime',
                default: null,
                label: 'Expiration date',
                description: 'Content becomes inaccessible after this date'
            }
        }
    },

    // Tiered Access Box - different content per role
    tiered: {
        type: 'tiered',
        icon: '📊',
        label: 'Tiered Content',
        color: '#9b59b6',
        defaultContent: {},
        properties: {
            tiers: {
                type: 'object',
                default: {
                    owner: 'Full details visible to owners...',
                    admin: 'Admin-level details...',
                    moderator: 'Moderator summary...',
                    member: 'Basic info only...',
                    default: 'Public preview...'
                },
                label: 'Content per role',
                description: 'Define different content for each role level'
            }
        }
    },

    // Time-locked Box
    timelocked: {
        type: 'timelocked',
        icon: '⏰',
        label: 'Time-Locked',
        color: '#3498db',
        defaultContent: 'Content unlocks soon...',
        properties: {
            unlocksAt: {
                type: 'datetime',
                default: null,
                label: 'Unlock time',
                description: 'When the content becomes visible'
            },
            locksAt: {
                type: 'datetime',
                default: null,
                label: 'Lock time',
                description: 'When the content becomes hidden again'
            },
            allowedRoles: {
                type: 'array',
                default: ['owner'],
                label: 'Bypass roles',
                description: 'Roles that can view regardless of time'
            },
            countdownVisible: {
                type: 'boolean',
                default: true,
                label: 'Show countdown'
            }
        }
    },

    // Approval Required Box
    approval: {
        type: 'approval',
        icon: '✅',
        label: 'Approval Required',
        color: '#2ecc71',
        defaultContent: 'Pending approval...',
        properties: {
            approverRoles: {
                type: 'array',
                default: ['owner', 'admin'],
                label: 'Approver roles'
            },
            viewerRoles: {
                type: 'array',
                default: ['owner', 'admin', 'moderator', 'member'],
                label: 'Viewer roles (after approval)'
            },
            status: {
                type: 'select',
                default: 'pending',
                options: ['pending', 'approved', 'rejected'],
                label: 'Approval status'
            },
            approvedBy: {
                type: 'number',
                default: null,
                label: 'Approved by (user ID)'
            },
            approvedAt: {
                type: 'datetime',
                default: null,
                label: 'Approval date'
            }
        }
    }
};

// ============================================
// ITEM TYPE SERVICE
// ============================================

const ItemTypeService = {
    // Get all item types
    getAll() {
        return ITEM_TYPES;
    },

    // Get specific item type
    get(type) {
        return ITEM_TYPES[type] || null;
    },

    // Get item types for config.json format
    getForConfig() {
        return Object.values(ITEM_TYPES).map(item => ({
            type: item.type,
            icon: item.icon,
            label: item.label,
            color: item.color,
            defaultContent: typeof item.defaultContent === 'object' 
                ? JSON.stringify(item.defaultContent) 
                : item.defaultContent,
            hasProperties: Object.keys(item.properties || {}).length > 0
        }));
    },

    // Validate item properties against schema
    validateProperties(type, properties) {
        const itemType = ITEM_TYPES[type];
        if (!itemType) return { valid: false, error: 'Unknown item type' };

        const errors = [];
        const schema = itemType.properties || {};

        for (const [key, def] of Object.entries(schema)) {
            const value = properties[key];
            
            if (value === undefined || value === null) continue;

            switch (def.type) {
                case 'array':
                    if (!Array.isArray(value)) {
                        errors.push(`${key} must be an array`);
                    }
                    break;
                case 'boolean':
                    if (typeof value !== 'boolean') {
                        errors.push(`${key} must be a boolean`);
                    }
                    break;
                case 'select':
                    if (!def.options.includes(value)) {
                        errors.push(`${key} must be one of: ${def.options.join(', ')}`);
                    }
                    break;
                case 'number':
                    if (value !== null && typeof value !== 'number') {
                        errors.push(`${key} must be a number`);
                    }
                    break;
                case 'datetime':
                    if (value !== null && isNaN(Date.parse(value))) {
                        errors.push(`${key} must be a valid date`);
                    }
                    break;
            }
        }

        return errors.length > 0 
            ? { valid: false, errors } 
            : { valid: true };
    },

    // Get default properties for an item type
    getDefaults(type) {
        const itemType = ITEM_TYPES[type];
        if (!itemType) return {};

        const defaults = {};
        for (const [key, def] of Object.entries(itemType.properties || {})) {
            defaults[key] = def.default;
        }
        return defaults;
    },

    // Check if user role can access content
    canAccess(type, properties, userRole) {
        const itemType = ITEM_TYPES[type];
        if (!itemType) return true;

        // Check role-based access
        if (properties.allowedRoles) {
            if (!properties.allowedRoles.includes(userRole)) {
                return false;
            }
        }

        // Check time-based access
        if (type === 'timelocked') {
            const now = new Date();
            if (properties.unlocksAt && new Date(properties.unlocksAt) > now) {
                return properties.allowedRoles?.includes(userRole) || false;
            }
            if (properties.locksAt && new Date(properties.locksAt) < now) {
                return properties.allowedRoles?.includes(userRole) || false;
            }
        }

        // Check approval status
        if (type === 'approval') {
            if (properties.status !== 'approved') {
                return properties.approverRoles?.includes(userRole) || false;
            }
        }

        return true;
    },

    // Get content based on user role (for tiered content)
    getContentForRole(type, properties, content, userRole) {
        if (type === 'tiered' && properties.tiers) {
            return properties.tiers[userRole] || properties.tiers.default || content;
        }
        return content;
    },

    // Register a new item type dynamically
    register(typeConfig) {
        if (!typeConfig.type) {
            throw new Error('Item type must have a type identifier');
        }
        ITEM_TYPES[typeConfig.type] = {
            icon: '📦',
            label: typeConfig.type,
            color: '#95a5a6',
            defaultContent: '',
            properties: {},
            ...typeConfig
        };
        return ITEM_TYPES[typeConfig.type];
    }
};

module.exports = { ITEM_TYPES, ItemTypeService };