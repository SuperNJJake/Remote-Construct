(function() {
    'use strict';

    const params = new URLSearchParams(window.location.search);
    const orgId = params.get('id');
    
    let currentOrg = null;
    let currentUser = null;
    let myRole = null;
    let myPerms = null;
    let permissionCategories = null;
    let permissionDescriptions = null;

    // DOM Elements
    const elements = {
        orgTitle: document.getElementById('orgTitle'),
        orgOwner: document.getElementById('orgOwner'),
        yourRole: document.getElementById('yourRole'),
        addMemberBtn: document.getElementById('addMemberBtn'),
        addRoleBtn: document.getElementById('addRoleBtn'),
        createNodeBtn: document.getElementById('createNodeBtn'),
        membersList: document.getElementById('membersList'),
        rolesList: document.getElementById('rolesList'),
        nodesList: document.getElementById('nodesList'),
        permGrid: document.getElementById('permGrid'),
        memberUsername: document.getElementById('memberUsername'),
        memberRole: document.getElementById('memberRole'),
        roleName: document.getElementById('roleName'),
        nodeRing: document.getElementById('nodeRing'),
        nodeHexId: document.getElementById('nodeHexId'),
        nodePoint: document.getElementById('nodePoint'),
        nodeTitle: document.getElementById('nodeTitle'),
        addMemberForm: document.getElementById('addMemberForm'),
        addRoleForm: document.getElementById('addRoleForm'),
        addNodeForm: document.getElementById('addNodeForm')
    };

    // Utility functions
    function escapeHtml(text) {
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    }

    function openModal(id) {
        const modal = document.getElementById(id);
        if (modal) {
            if (id === 'addRoleModal') {
                elements.roleName.readOnly = false;
                elements.roleName.value = '';
                setupCreateRoleHandler();
            }
            modal.classList.add('active');
        }
    }

    function closeModal(id) {
        const modal = document.getElementById(id);
        if (modal) {
            modal.classList.remove('active');
        }
    }

    function switchTab(tabName) {
        document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
        document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));
        
        const clickedTab = document.querySelector(`.tab[data-tab="${tabName}"]`);
        if (clickedTab) {
            clickedTab.classList.add('active');
        }
        
        const tabContent = document.getElementById(tabName + 'Tab');
        if (tabContent) {
            tabContent.classList.add('active');
        }
    }

    function goToNodePlacement() {
        const urlParams = new URLSearchParams({
            mode: 'place',
            ownerType: 'org',
            ownerId: orgId,
            title: 'Untitled'
        });
        window.location.href = `/hex?${urlParams.toString()}`;
    }

    // API functions
    async function loadMembers() {
        const res = await fetch(`/api/organizations/${orgId}/members`);
        const data = await res.json();
        
        if (!data.members?.length) {
            elements.membersList.innerHTML = '<p class="empty-message">No members</p>';
            return;
        }

        elements.membersList.innerHTML = '';
        data.members.forEach(m => {
            const memberItem = document.createElement('div');
            memberItem.className = 'member-item';
            
            const infoDiv = document.createElement('div');
            infoDiv.innerHTML = `
                <strong>${escapeHtml(m.username)}</strong>
                <span class="role-badge ${m.org_role}">${m.org_role}</span>
            `;
            memberItem.appendChild(infoDiv);
            
            const actionsDiv = document.createElement('div');
            if ((myPerms?.can_manage_members || myRole === 'owner') && m.org_role !== 'owner') {
                const removeBtn = document.createElement('button');
                removeBtn.className = 'btn btn-danger';
                removeBtn.textContent = 'Remove';
                removeBtn.addEventListener('click', () => removeMember(m.user_id));
                actionsDiv.appendChild(removeBtn);
            }
            memberItem.appendChild(actionsDiv);
            
            elements.membersList.appendChild(memberItem);
        });
    }

    async function loadRoles() {
        const res = await fetch(`/api/organizations/${orgId}/roles`);
        const data = await res.json();
        
        // Populate member role select
        elements.memberRole.innerHTML = data.roles
            .filter(r => r.role_name !== 'owner')
            .map(r => `<option value="${r.role_name}">${r.role_name}</option>`)
            .join('');

        // Build roles list
        elements.rolesList.innerHTML = '';
        data.roles.forEach(r => {
            const perms = r.permissions || {};
            const permCount = Object.values(perms).filter(p => p === true).length;
            
            const roleItem = document.createElement('div');
            roleItem.className = 'role-item';
            
            const infoDiv = document.createElement('div');
            infoDiv.innerHTML = `
                <strong>${escapeHtml(r.role_name)}</strong>
                <div class="role-perms">
                    <span class="perm-toggle">${permCount} permissions enabled</span>
                </div>
            `;
            roleItem.appendChild(infoDiv);
            
            const actionsDiv = document.createElement('div');
            if (myRole === 'owner' && !['owner', 'member'].includes(r.role_name)) {
                const editBtn = document.createElement('button');
                editBtn.className = 'btn btn-secondary';
                editBtn.textContent = 'Edit';
                editBtn.addEventListener('click', () => editRole(r.role_name));
                actionsDiv.appendChild(editBtn);
                
                const deleteBtn = document.createElement('button');
                deleteBtn.className = 'btn btn-danger';
                deleteBtn.textContent = 'Delete';
                deleteBtn.addEventListener('click', () => deleteRole(r.role_name));
                actionsDiv.appendChild(deleteBtn);
            }
            roleItem.appendChild(actionsDiv);
            
            elements.rolesList.appendChild(roleItem);
        });
    }

    async function loadNodes() {
        const res = await fetch(`/api/organizations/${orgId}/nodes`);
        const data = await res.json();
        
        if (!data.nodes?.length) {
            elements.nodesList.innerHTML = '<p class="empty-message">No nodes yet</p>';
            return;
        }

        elements.nodesList.innerHTML = '';
        data.nodes.forEach(n => {
            const nodeItem = document.createElement('div');
            nodeItem.className = 'node-item';
            
            const infoDiv = document.createElement('div');
            infoDiv.innerHTML = `
                <strong>${escapeHtml(n.title)}</strong>
                <p class="node-coords">Ring ${n.ring}, Hex ${n.hex_id}, Point ${n.point}</p>
            `;
            nodeItem.appendChild(infoDiv);
            
            const actionsDiv = document.createElement('div');
            const openLink = document.createElement('a');
            openLink.href = `/node?ring=${n.ring}&hex_id=${n.hex_id}&point=${n.point}`;
            openLink.className = 'btn btn-primary';
            openLink.textContent = 'Open';
            actionsDiv.appendChild(openLink);
            nodeItem.appendChild(actionsDiv);
            
            elements.nodesList.appendChild(nodeItem);
        });
    }

    async function removeMember(userId) {
        if (!confirm('Remove this member?')) return;
        await fetch(`/api/organizations/${orgId}/members/${userId}`, { method: 'DELETE' });
        loadMembers();
    }

    async function editRole(roleName) {
        if (myRole !== 'owner') return;
        
        const res = await fetch(`/api/organizations/${orgId}/roles`);
        const data = await res.json();
        const roleData = data.roles.find(r => r.role_name === roleName);
        
        if (!roleData) {
            alert('Role not found');
            return;
        }
        
        // Populate form with existing permissions
        document.querySelectorAll('#addRoleForm input[type="checkbox"]').forEach(cb => {
            cb.checked = roleData.permissions[cb.name] === true;
        });
        
        elements.roleName.value = roleName;
        elements.roleName.readOnly = true;
        
        // Set up edit handler
        elements.addRoleForm.onsubmit = async (e) => {
            e.preventDefault();
            const perms = {};
            document.querySelectorAll('#addRoleForm input[type="checkbox"]').forEach(cb => {
                perms[cb.name] = cb.checked;
            });
            
            const res = await fetch(`/api/organizations/${orgId}/roles/${roleName}`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ permissions: perms })
            });
            const data = await res.json();
            if (data.success) {
                closeModal('addRoleModal');
                elements.roleName.readOnly = false;
                elements.roleName.value = '';
                loadRoles();
            } else {
                alert(data.error || 'Failed to update role');
            }
        };
        
        openModal('addRoleModal');
    }

    async function deleteRole(roleName) {
        if (!confirm(`Delete role "${roleName}"?`)) return;
        await fetch(`/api/organizations/${orgId}/roles/${roleName}`, { method: 'DELETE' });
        loadRoles();
    }

    function setupCreateRoleHandler() {
        elements.addRoleForm.onsubmit = async (e) => {
            e.preventDefault();
            const perms = {};
            document.querySelectorAll('#addRoleForm input[type="checkbox"]').forEach(cb => {
                perms[cb.name] = cb.checked;
            });
            
            const res = await fetch(`/api/organizations/${orgId}/roles`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    roleName: elements.roleName.value,
                    permissions: perms
                })
            });
            const data = await res.json();
            if (data.success) {
                closeModal('addRoleModal');
                elements.roleName.value = '';
                loadRoles();
            } else {
                alert(data.error || 'Failed to create role');
            }
        };
    }

    function populatePermissionGrid() {
        if (!permissionCategories || !permissionDescriptions) return;
        
        elements.permGrid.innerHTML = '';
        
        for (const [category, permissions] of Object.entries(permissionCategories)) {
            const categoryDiv = document.createElement('div');
            categoryDiv.className = 'perm-category';
            
            const categoryTitle = document.createElement('h4');
            categoryTitle.textContent = category;
            categoryDiv.appendChild(categoryTitle);
            
            for (const [key, perm] of Object.entries(permissions)) {
                const itemDiv = document.createElement('div');
                itemDiv.className = 'perm-item';
                
                const checkbox = document.createElement('input');
                checkbox.type = 'checkbox';
                checkbox.name = perm;
                checkbox.value = perm;
                checkbox.id = 'perm-' + perm;
                
                const label = document.createElement('label');
                label.htmlFor = 'perm-' + perm;
                const desc = permissionDescriptions[category]?.[perm] || perm;
                label.textContent = desc;
                
                itemDiv.appendChild(checkbox);
                itemDiv.appendChild(label);
                categoryDiv.appendChild(itemDiv);
            }
            
            elements.permGrid.appendChild(categoryDiv);
        }
    }

    // Event Listeners
    function setupEventListeners() {
        // Tab switching
        document.querySelectorAll('.tab[data-tab]').forEach(tab => {
            tab.addEventListener('click', () => {
                switchTab(tab.dataset.tab);
            });
        });

        // Modal open buttons
        document.querySelectorAll('[data-modal]').forEach(btn => {
            btn.addEventListener('click', () => {
                openModal(btn.dataset.modal);
            });
        });

        // Modal close buttons
        document.querySelectorAll('[data-close-modal]').forEach(btn => {
            btn.addEventListener('click', () => {
                closeModal(btn.dataset.closeModal);
            });
        });

        // Close modal on backdrop click
        document.querySelectorAll('.modal').forEach(modal => {
            modal.addEventListener('click', (e) => {
                if (e.target === modal) {
                    modal.classList.remove('active');
                }
            });
        });

        // Create node button
        elements.createNodeBtn.addEventListener('click', goToNodePlacement);

        // Add member form
        elements.addMemberForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            const res = await fetch(`/api/organizations/${orgId}/members`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    username: elements.memberUsername.value,
                    orgRole: elements.memberRole.value
                })
            });
            const data = await res.json();
            if (data.success) {
                closeModal('addMemberModal');
                loadMembers();
            } else {
                alert(data.error || 'Failed to add member');
            }
        });

        // Add node form
        elements.addNodeForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            const res = await fetch('/api/nodes', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    ring: parseInt(elements.nodeRing.value),
                    hex_id: parseInt(elements.nodeHexId.value),
                    point: parseInt(elements.nodePoint.value),
                    title: elements.nodeTitle.value || 'Untitled',
                    ownerType: 'org',
                    ownerId: parseInt(orgId)
                })
            });
            const data = await res.json();
            if (data.success) {
                closeModal('addNodeModal');
                loadNodes();
            } else {
                alert(data.error || 'Failed to create node');
            }
        });
    }

    // Init
    async function init() {
        const userRes = await fetch('/api/user');
        if (!userRes.ok) {
            window.location.href = '/login.html';
            return;
        }
        currentUser = await userRes.json();

        // Load permission categories and descriptions
        const catRes = await fetch('/api/permissions/categories');
        const descRes = await fetch('/api/permissions/descriptions');
        
        if (catRes.ok) permissionCategories = (await catRes.json()).categories;
        if (descRes.ok) permissionDescriptions = (await descRes.json()).descriptions;

        const orgRes = await fetch(`/api/organizations/${orgId}`);
        if (!orgRes.ok) {
            alert('Organization not found or access denied');
            window.location.href = '/dashboard';
            return;
        }
        
        const orgData = await orgRes.json();
        currentOrg = orgData.organization;
        myRole = currentOrg.userRole;

        elements.orgTitle.textContent = currentOrg.org_name;
        elements.orgOwner.textContent = currentOrg.owner_name;
        elements.yourRole.textContent = myRole;

        // Get permissions
        const permsRes = await fetch(`/api/organizations/${orgId}/my-permissions`);
        if (permsRes.ok) {
            const permsData = await permsRes.json();
            myPerms = permsData.permissions;
        }

        // Show/hide management buttons
        if (myPerms?.['members:manage'] || myRole === 'owner') {
            elements.addMemberBtn.style.display = 'inline-block';
        }
        if (myPerms?.['roles:manage'] || myRole === 'owner') {
            elements.addRoleBtn.style.display = 'inline-block';
        }

        // Set up event listeners
        setupEventListeners();

        // Populate permission grid
        populatePermissionGrid();

        // Load data
        loadMembers();
        loadRoles();
        loadNodes();
    }

    // Start the app when DOM is ready
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();