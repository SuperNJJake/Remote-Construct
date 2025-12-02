// Dashboard Client-Side JavaScript
console.log('Dashboard script loaded');

let currentUser = null;
let userNodes = [];
let userOrgs = [];
let machines = [];
let socket = null;
const displayedMachines = new Map();

// ============================================
// INITIALIZATION
// ============================================

document.addEventListener('DOMContentLoaded', async function() {
    console.log('DOM loaded, initializing dashboard');
    
    // Setup all event listeners first
    setupEventListeners();
    
    // Initialize Socket.IO
    initializeSocket();
    
    await loadUserInfo();
    await loadNodes();
    await loadOrganizations();
    updateQuickAccessCards();
});

// ============================================
// EVENT LISTENERS SETUP (CSP Compliant)
// ============================================

function setupEventListeners() {
    // Tab buttons
    document.querySelectorAll('.tab').forEach(function(tab) {
        tab.addEventListener('click', function() {
            showTab(this.getAttribute('data-tab'));
        });
    });

    // Create Node buttons
    var createNodeBtn = document.getElementById('createNodeBtn');
    if (createNodeBtn) {
        createNodeBtn.addEventListener('click', createNode);
    }
    
    var createNodeBtn2 = document.getElementById('createNodeBtn2');
    if (createNodeBtn2) {
        createNodeBtn2.addEventListener('click', createNode);
    }

    // View Organizations button
    var viewOrgsBtn = document.getElementById('viewOrgsBtn');
    if (viewOrgsBtn) {
        viewOrgsBtn.addEventListener('click', function() {
            showTab('orgs');
        });
    }

    // Create Organization button
    var createOrgBtn = document.getElementById('createOrgBtn');
    if (createOrgBtn) {
        createOrgBtn.addEventListener('click', openCreateOrgModal);
    }

    // Modal close buttons
    var closeOrgModalBtn = document.getElementById('closeOrgModalBtn');
    if (closeOrgModalBtn) {
        closeOrgModalBtn.addEventListener('click', function() {
            closeModal('createOrgModal');
        });
    }

    var cancelOrgBtn = document.getElementById('cancelOrgBtn');
    if (cancelOrgBtn) {
        cancelOrgBtn.addEventListener('click', function() {
            closeModal('createOrgModal');
        });
    }

    // Close modal when clicking outside
    var createOrgModal = document.getElementById('createOrgModal');
    if (createOrgModal) {
        createOrgModal.addEventListener('click', function(e) {
            if (e.target.id === 'createOrgModal') {
                closeModal('createOrgModal');
            }
        });
    }

    // Organization form submit
    var createOrgForm = document.getElementById('createOrgForm');
    if (createOrgForm) {
        createOrgForm.addEventListener('submit', handleCreateOrgSubmit);
    }

    // Use event delegation for dynamically created elements
    var nodesList = document.getElementById('nodesList');
    if (nodesList) {
        nodesList.addEventListener('click', handleNodesListClick);
    }

    var orgsList = document.getElementById('orgsList');
    if (orgsList) {
        orgsList.addEventListener('click', handleOrgsListClick);
    }

    var machinesList = document.getElementById('machinesList');
    if (machinesList) {
        machinesList.addEventListener('click', handleMachinesListClick);
    }
}

// ============================================
// EVENT DELEGATION HANDLERS
// ============================================

function handleNodesListClick(e) {
    var target = e.target;
    
    // Check for view button or node title click
    if (target.classList.contains('node-view-btn') || target.classList.contains('node-title')) {
        var ring = target.getAttribute('data-ring');
        var hexId = target.getAttribute('data-hex-id');
        var point = target.getAttribute('data-point');
        if (ring && hexId && point) {
            viewNode(parseInt(ring), parseInt(hexId), parseInt(point));
        }
    }
    
    // Check for delete button click
    if (target.classList.contains('node-delete-btn')) {
        var nodeId = target.getAttribute('data-node-id');
        var title = target.getAttribute('data-title');
        if (nodeId) {
            deleteNode(parseInt(nodeId), title);
        }
    }
}

function handleOrgsListClick(e) {
    var target = e.target;
    
    // Check for manage button click
    if (target.classList.contains('org-manage-btn')) {
        var orgId = target.getAttribute('data-org-id');
        if (orgId) {
            viewOrg(parseInt(orgId));
        }
    }
}

function handleMachinesListClick(e) {
    var target = e.target;
    
    // Check for connect button click
    if (target.classList.contains('machine-btn')) {
        var machineId = target.getAttribute('data-machine-id');
        if (machineId) {
            connectToMachine(machineId);
        }
    }
}

// ============================================
// SOCKET.IO INITIALIZATION
// ============================================

function initializeSocket() {
    if (typeof io !== 'undefined') {
        socket = io();
        console.log('Socket.IO initialized');
        
        // Listen for machine updates
        socket.on('db_items', function(items) {
            console.log('Received machines:', items);
            machines = items || [];
            renderMachines();
        });
        
        // Handle connection events
        socket.on('connect', function() {
            console.log('Socket connected, requesting machine data');
            socket.emit('db_get_items');
        });
        
        socket.on('disconnect', function() {
            console.log('Socket disconnected');
        });
        
        socket.on('connect_error', function(error) {
            console.error('Socket connection error:', error);
        });
        
        // Request initial machine data
        socket.emit('db_get_items');
    } else {
        console.warn('Socket.IO not available - machine streaming disabled');
        var machinesList = document.getElementById('machinesList');
        if (machinesList) {
            machinesList.innerHTML = '<div class="no-machines">Socket.IO not available - unable to load machines</div>';
        }
    }
}

// ============================================
// USER INFO
// ============================================

async function loadUserInfo() {
    console.log('Loading user info...');
    try {
        var response = await fetch('/api/user');
        if (!response.ok) {
            console.error('Not authenticated, redirecting to login');
            window.location.href = '/login.html';
            return;
        }
        currentUser = await response.json();
        console.log('User loaded:', currentUser);
        var usernameEl = document.getElementById('username');
        if (usernameEl) {
            usernameEl.textContent = currentUser.username;
        }
    } catch (error) {
        console.error('Error loading user info:', error);
        window.location.href = '/login.html';
    }
}

// ============================================
// NODES
// ============================================

async function loadNodes() {
    console.log('Loading nodes...');
    try {
        var response = await fetch('/api/nodes/mine');
        if (response.ok) {
            var data = await response.json();
            userNodes = data.nodes || [];
            console.log('Loaded nodes:', userNodes.length);
            renderNodes();
        } else {
            console.error('Failed to load nodes:', response.status);
        }
    } catch (error) {
        console.error('Error loading nodes:', error);
    }
}

function renderNodes() {
    var nodesList = document.getElementById('nodesList');
    if (!nodesList) return;
    
    if (userNodes.length === 0) {
        nodesList.innerHTML = '<div class="card"><p class="color-muted">You haven\'t created any nodes yet. Click "Create Node" to get started!</p></div>';
        return;
    }

    var html = userNodes.map(function(node) {
        var title = escapeHtml(node.title || 'Untitled');
        var color = getNodeColor(node);
        return '<div class="node-list-item ' + node.owner_type + '" data-node-id="' + node.node_id + '">' +
            '<div class="node-dot" style="background: ' + color + '"></div>' +
            '<div class="node-info">' +
                '<div class="node-title" data-ring="' + node.ring + '" data-hex-id="' + node.hex_id + '" data-point="' + node.point + '">' +
                    title +
                '</div>' +
                '<div class="node-location">' +
                    'Ring ' + node.ring + ', Hex ' + node.hex_id + ', Point ' + node.point +
                '</div>' +
            '</div>' +
            '<div class="node-actions">' +
                '<button class="btn-sm btn-primary node-view-btn" data-ring="' + node.ring + '" data-hex-id="' + node.hex_id + '" data-point="' + node.point + '">' +
                    'View' +
                '</button>' +
                '<button class="btn-sm btn-danger node-delete-btn" data-node-id="' + node.node_id + '" data-title="' + title + '">' +
                    'Delete' +
                '</button>' +
            '</div>' +
        '</div>';
    }).join('');
    
    nodesList.innerHTML = html;
}

function getNodeColor(node) {
    if (node.owner_type === 'system') return '#6366f1';
    if (node.owner_type === 'user') {
        var hues = [160, 140, 120, 180, 200];
        var hue = hues[(node.owner_id || 0) % 5];
        return 'hsl(' + hue + ', 65%, 50%)';
    }
    if (node.owner_type === 'org') {
        var hues = [30, 15, 45, 60, 0];
        var hue = hues[(node.owner_id || 0) % 5];
        return 'hsl(' + hue + ', 75%, 55%)';
    }
    return '#999';
}

function viewNode(ring, hexId, point) {
    window.location.href = '/hex?ring=' + ring + '&hex_id=' + hexId + '&point=' + point;
}

async function deleteNode(nodeId, title) {
    if (!confirm('Are you sure you want to delete "' + title + '"?')) {
        return;
    }

    try {
        var response = await fetch('/api/nodes/' + nodeId, {
            method: 'DELETE'
        });

        if (response.ok) {
            await loadNodes();
            updateQuickAccessCards();
        } else {
            var data = await response.json();
            alert(data.error || 'Failed to delete node');
        }
    } catch (error) {
        console.error('Error deleting node:', error);
        alert('Failed to delete node');
    }
}

function createNode() {
    // Redirect to hex map in placement mode
    window.location.href = '/hex?mode=place&ownerType=user&title=New Node';
}

// ============================================
// ORGANIZATIONS
// ============================================

async function loadOrganizations() {
    console.log('Loading organizations...');
    try {
        var response = await fetch('/api/organizations');
        if (response.ok) {
            var data = await response.json();
            userOrgs = data.organizations || [];
            console.log('Loaded organizations:', userOrgs.length);
            renderOrganizations();
        } else {
            console.error('Failed to load organizations:', response.status);
        }
    } catch (error) {
        console.error('Error loading organizations:', error);
    }
}

function renderOrganizations() {
    var orgsList = document.getElementById('orgsList');
    if (!orgsList) return;
    
    if (userOrgs.length === 0) {
        orgsList.innerHTML = '<div class="card"><p class="color-muted">You are not part of any organizations. Create one to collaborate with others!</p></div>';
        return;
    }

    var html = userOrgs.map(function(org) {
        return '<div class="org-card">' +
            '<div class="org-header">' +
                '<div>' +
                    '<div class="org-name">' +
                        escapeHtml(org.org_name) +
                        '<span class="badge ' + org.org_role + '">' + escapeHtml(org.org_role) + '</span>' +
                    '</div>' +
                    '<div class="org-owner">' +
                        'Owner: ' + escapeHtml(org.owner_name || 'Unknown') +
                    '</div>' +
                '</div>' +
                '<div>' +
                    '<button class="btn-sm btn-primary org-manage-btn" data-org-id="' + org.org_id + '">' +
                        'Manage' +
                    '</button>' +
                '</div>' +
            '</div>' +
        '</div>';
    }).join('');
    
    orgsList.innerHTML = html;
}

function viewOrg(orgId) {
    window.location.href = '/org?id=' + orgId;
}

// ============================================
// ORGANIZATION MODAL
// ============================================

function openCreateOrgModal() {
    var modal = document.getElementById('createOrgModal');
    if (modal) {
        modal.classList.add('active');
        var input = document.getElementById('orgName');
        if (input) {
            input.value = '';
            input.focus();
        }
    }
}

function closeModal(modalId) {
    var modal = document.getElementById(modalId);
    if (modal) {
        modal.classList.remove('active');
    }
}

async function handleCreateOrgSubmit(e) {
    e.preventDefault();
    
    var orgNameInput = document.getElementById('orgName');
    var orgName = orgNameInput ? orgNameInput.value.trim() : '';
    
    if (!orgName) {
        alert('Please enter an organization name');
        return;
    }

    try {
        var response = await fetch('/api/organizations', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({ orgName: orgName })
        });

        if (response.ok) {
            var data = await response.json();
            closeModal('createOrgModal');
            var form = document.getElementById('createOrgForm');
            if (form) form.reset();
            await loadOrganizations();
            updateQuickAccessCards();
            
            // Redirect to the new organization
            if (data.organization && data.organization.org_id) {
                window.location.href = '/org?id=' + data.organization.org_id;
            }
        } else {
            var data = await response.json();
            alert(data.error || 'Failed to create organization');
        }
    } catch (error) {
        console.error('Error creating organization:', error);
        alert('Failed to create organization');
    }
}

// ============================================
// TABS
// ============================================

function showTab(tabName) {
    console.log('Switching to tab:', tabName);
    
    // Update tab buttons
    document.querySelectorAll('.tab').forEach(function(tab) {
        tab.classList.remove('active');
    });
    var activeTab = document.querySelector('.tab[data-tab="' + tabName + '"]');
    if (activeTab) {
        activeTab.classList.add('active');
    }

    // Update tab content
    document.querySelectorAll('.tab-content').forEach(function(content) {
        content.classList.remove('active');
    });
    var activeContent = document.getElementById(tabName + 'Tab');
    if (activeContent) {
        activeContent.classList.add('active');
    }
}

// ============================================
// QUICK ACCESS CARDS
// ============================================

function updateQuickAccessCards() {
    // Update node count
    var nodeCountText = document.getElementById('nodeCountText');
    if (nodeCountText) {
        nodeCountText.textContent = 'You have ' + userNodes.length + ' node' + (userNodes.length !== 1 ? 's' : '') + ' on the map.';
    }

    // Update org count
    var orgCountText = document.getElementById('orgCountText');
    if (orgCountText) {
        orgCountText.textContent = 'You are part of ' + userOrgs.length + ' organization' + (userOrgs.length !== 1 ? 's' : '') + '.';
    }
}

// ============================================
// MACHINES
// ============================================

function renderMachines() {
    var machinesList = document.getElementById('machinesList');
    if (!machinesList) return;
    
    // Filter for active streaming machines
    var activeMachines = machines.filter(function(m) {
        return m.stream_active === 1;
    });
    
    if (activeMachines.length === 0) {
        machinesList.innerHTML = '<div class="no-machines">No machines currently streaming</div>';
        displayedMachines.clear();
        return;
    }

    // Clear existing content
    machinesList.innerHTML = '';

    // Remove machines that are no longer active
    displayedMachines.forEach(function(card, id) {
        if (!activeMachines.find(function(machine) { return machine.id === id; })) {
            displayedMachines.delete(id);
        }
    });

    // Render active machines
    activeMachines.forEach(function(machine) {
        renderMachineCard(machine, machinesList);
    });
}

function renderMachineCard(machine, container) {
    var card = document.createElement('div');
    card.className = 'machine-card';
    card.id = 'machine-' + machine.id;
    
    var viewersHtml = machine.viewers !== undefined 
        ? '<p><strong>Viewers:</strong> ' + machine.viewers + '</p>' 
        : '';
    
    card.innerHTML = 
        '<div class="machine-header">' +
            '<div class="machine-name">' + escapeHtml(machine.name || machine.id) + '</div>' +
            '<span class="machine-status active">Streaming</span>' +
        '</div>' +
        '<div class="machine-info">' +
            '<p><strong>ID:</strong> ' + escapeHtml(machine.id) + '</p>' +
            '<p><strong>Type:</strong> ' + escapeHtml(machine.type || 'N/A') + '</p>' +
            '<p><strong>Location:</strong> ' + escapeHtml(machine.location || 'Unknown') + '</p>' +
            viewersHtml +
        '</div>' +
        '<button class="machine-btn" data-machine-id="' + escapeHtml(machine.id) + '">' +
            'Connect to Stream' +
        '</button>';
    
    container.appendChild(card);
    displayedMachines.set(machine.id, card);
}

function connectToMachine(machineId) {
    sessionStorage.setItem('selectedHostId', machineId);
    window.location.href = '/viewer.html';
}

// ============================================
// UTILITY FUNCTIONS
// ============================================

function escapeHtml(text) {
    if (text === null || text === undefined) return '';
    var div = document.createElement('div');
    div.textContent = String(text);
    return div.innerHTML;
}

console.log('Dashboard script fully loaded and ready');