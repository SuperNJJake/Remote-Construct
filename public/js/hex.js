const $ = id => document.getElementById(id);
const container = $("hexContainer"), nodeInfo = $("nodeInfo"), searchInput = $("nodeSearchInput"), searchForm = $("nodeSearchForm"), placementGhost = $("placementGhost"), placementModeCancelBtn = $("placementModeCancelBtn"), placementPreviewCancelBtn = $("placementPreviewCancelBtn"), confirmPlacementBtn = $("confirmPlacementBtn");

// Config
const HEX_SIZE = 80, HEX_R = 38, SQRT3 = Math.sqrt(3), NODE_R = 11;
const DIRS = [[1,-1,0],[1,0,-1],[0,1,-1],[-1,1,0],[-1,0,1],[0,-1,1]];

// Pre-compute hex geometry (vertices and node positions)
const HEX_PTS = [], NODE_POS = [];
for (let i = 0; i < 6; i++) {
    const a1 = Math.PI/3 * i + Math.PI/6, a2 = Math.PI/3 * i;
    HEX_PTS.push([40 + HEX_R * Math.cos(a1), 40 + HEX_R * Math.sin(a1)]);
    NODE_POS.push([40 + (HEX_R - NODE_R) * Math.cos(a2), 40 + (HEX_R - NODE_R) * Math.sin(a2)]);
}
const HEX_POINTS_STR = HEX_PTS.map(p => p.join(',')).join(' ');

// Create inset hex points for clipping (accounting for stroke and node size)
const HEX_PTS_INSET = [];
const CLIP_INSET = 3; // Inset by 3px to account for stroke width and give some padding
for (let i = 0; i < 6; i++) {
    const a1 = Math.PI/3 * i + Math.PI/6;
    HEX_PTS_INSET.push([40 + (HEX_R - CLIP_INSET) * Math.cos(a1), 40 + (HEX_R - CLIP_INSET) * Math.sin(a1)]);
}
const HEX_POINTS_INSET_STR = HEX_PTS_INSET.map(p => p.join(',')).join(' ');

// State
let offsetX = 0, offsetY = 0, zoom = 1.3, drag = null, rafPending = false;
let placement = null; // {ownerType, ownerId, title, ring, hexId, point}
let nodesData = [];
let isDragging = false, dragJustEnded = false;

placementModeCancelBtn?.addEventListener("click", e => {
    e.preventDefault();
    cancelNodePlacement();
});

placementPreviewCancelBtn?.addEventListener("click", e => {
    e.preventDefault();
    cancelNodePlacement();
});

confirmPlacementBtn?.addEventListener("click", e => {
    e.preventDefault();
    confirmNodePlacement();
});

// SVG helper
const svgEl = (tag, attrs) => {
    const el = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
    return el;
};

// Coordinate conversions
const ringToAxial = (ring, id) => {
    if (!ring) return {q: 0, r: 0};
    let [x, y, z] = [-ring, 0, ring], rem = id;
    for (let d = 0; d < 6 && rem > 0; d++) {
        const s = Math.min(rem, ring);
        x += DIRS[d][0] * s; y += DIRS[d][1] * s; z += DIRS[d][2] * s;
        rem -= s;
    }
    return {q: x, r: z};
};

const axialToRing = (q, r) => {
    const [x, z, y] = [q, r, -q - r];
    const ring = (Math.abs(x) + Math.abs(y) + Math.abs(z)) / 2;
    if (!Number.isInteger(ring)) return null;
    if (!ring) return {ring: 0, hex_id: 0};
    let [cx, cy, cz] = [-ring, 0, ring], id = 0;
    for (let d = 0; d < 6; d++) {
        for (let s = 0; s < ring; s++) {
            if (cx === x && cy === y && cz === z) return {ring, hex_id: id};
            cx += DIRS[d][0]; cy += DIRS[d][1]; cz += DIRS[d][2]; id++;
        }
    }
    return {ring, hex_id: 0};
};

const hexPos = (ring, id) => {
    const {q, r} = ringToAxial(ring, id);
    return {x: HEX_R * SQRT3 * (q + r/2), y: HEX_R * 1.5 * r};
};

const getNeighbors = (ring, id) => {
    const {q, r} = ringToAxial(ring, id);
    return [[1,0],[1,-1],[0,-1],[-1,0],[-1,1],[0,1]]
        .map(([dq, dr]) => axialToRing(q + dq, r + dr)).filter(Boolean);
};

// Colors
const userColor = id => `hsl(${[160,140,120,180,200][id%5]}, ${60+(id%3)*10}%, ${45+(id%2)*5}%)`;
const orgColor = id => `hsl(${[30,15,45,60,0][id%5]}, ${70+(id%3)*10}%, ${50+(id%2)*5}%)`;
const nodeColor = n => n.owner_type === 'system' ? '#6366f1' : 
    n.owner_type === 'user' ? userColor(n.owner_id) : orgColor(n.owner_id);

// UI Updates
const updateZoomLabel = () => $("zoomLabel") && ($("zoomLabel").textContent = Math.round(zoom * 100) + "%");

const updateMap = () => {
    if (rafPending) return;
    rafPending = true;
    requestAnimationFrame(() => {
        const cx = container.clientWidth / 2, cy = container.clientHeight / 2;
        container.querySelectorAll(".hex").forEach(h => {
            const x = cx + (parseFloat(h.dataset.x) + offsetX) * zoom;
            const y = cy + (parseFloat(h.dataset.y) + offsetY) * zoom;
            const sz = HEX_SIZE * zoom;
            Object.assign(h.style, {left: x - sz/2 + "px", top: y - sz/2 + "px", width: sz + "px", height: sz + "px"});
        });
        rafPending = false;
    });
};

const highlightNode = (ring, hexId, point) => {
    const el = document.querySelector(`[data-node-id="${ring}-${hexId}-${point}"]`);
    if (!el) return;
    el.setAttribute("r", "19");
    el.style.filter = "drop-shadow(0 0 6px rgba(0,0,0,0.8))";
    setTimeout(() => {
        el.setAttribute("r", NODE_R);
        el.style.filter = "";
    }, 1500);
};

// Updated focusNode with smooth zoom animation
const focusNode = node => {
    if (!node) return;
    
    // Add transition class
    container.classList.add('transitioning');
    
    // Set target zoom
    zoom = 2.5;
    updateZoomLabel();
    
    // Center on node
    const pos = hexPos(node.ring, node.hex_id);
    offsetX = -pos.x;
    offsetY = -pos.y;
    
    updateMap();
    
    // Remove transition class after animation
    setTimeout(() => {
        container.classList.remove('transitioning');
        // Highlight the specific node point
        highlightNode(node.ring, node.hex_id, node.point);
    }, 850);
};

function setPlacementSelection(ring, hexId, point) {
    if (!placement) return;
    const changed = placement.ring !== ring || placement.hexId !== hexId || placement.point !== point;
    placement.ring = ring;
    placement.hexId = hexId;
    placement.point = point;
    if (changed) updatePreview();
}

function hidePlacementGhost() {
    placementGhost?.classList.remove('show');
}

function projectNodeToCursor(hex, clientX, clientY) {
    if (!placement || !placementGhost || !hex) return;
    const rect = hex.getBoundingClientRect();
    const scale = rect.width / HEX_SIZE;
    if (!scale) return;
    let nearest = 0, minDist = Infinity, gx = rect.left, gy = rect.top;
    for (let i = 0; i < NODE_POS.length; i++) {
        const [px, py] = NODE_POS[i];
        const sx = rect.left + px * scale;
        const sy = rect.top + py * scale;
        const dist = Math.hypot(clientX - sx, clientY - sy);
        if (dist < minDist) { minDist = dist; nearest = i; gx = sx; gy = sy; }
    }
    const size = NODE_R * 2 * scale;
    placementGhost.style.width = `${size}px`;
    placementGhost.style.height = `${size}px`;
    placementGhost.style.left = `${gx}px`;
    placementGhost.style.top = `${gy}px`;
    placementGhost.style.borderWidth = `${Math.max(1, scale * 0.6)}px`;
    placementGhost.classList.add('show');
    setPlacementSelection(+hex.dataset.ring, +hex.dataset.hexId, nearest);
}

function handlePlacementHover(e) {
    if (!placement || isDragging) {
        hidePlacementGhost();
        return;
    }
    const hex = e.target.closest('.hex');
    if (!hex) {
        hidePlacementGhost();
        return;
    }
    projectNodeToCursor(hex, e.clientX, e.clientY);
}

const findNode = query => {
    const trimmed = query.trim();
    if (!trimmed) return null;
    const triple = trimmed.match(/^(\d+)[\s,-]+(\d+)[\s,-]+(\d+)$/);
    if (triple) {
        const ring = Number(triple[1]), hexId = Number(triple[2]), point = Number(triple[3]);
        return nodesData.find(n => n.ring === ring && n.hex_id === hexId && n.point === point) || null;
    }
    const lower = trimmed.toLowerCase();
    return nodesData.find(n => (n.title || "").toLowerCase().includes(lower)) || null;
};

const handleNodeSearch = () => {
    if (!searchInput) return;
    if (!nodesData.length) {
        alert("Nodes are still loading");
        return;
    }
    const node = findNode(searchInput.value);
    if (node) {
        focusNode(node);
        searchInput.blur();
    } else {
        alert("Node not found");
    }
};

if (searchForm) {
    searchForm.addEventListener("submit", e => {
        e.preventDefault();
        handleNodeSearch();
    });
}

const showInfo = n => {
    if (!placement) {  // Only show info when not in placement mode
        nodeInfo.style.display = "block";
        $("infoTitle").textContent = `Title: ${n.title || 'Untitled'}`;
        $("infoRing").textContent = `Ring: ${n.ring}`;
        $("infoHexId").textContent = `Hex ID: ${n.hex_id}`;
        $("infoPoint").textContent = `Point: ${n.point}`;
        $("infoOwner").textContent = `Owner: ${n.owner_name || n.org_name || (n.owner_type || 'Unknown')}`;
    }
};

// Hex creation - FIXED to prevent overlap with proper inset clipping
const createHex = (ring, id, nodes) => {
    const svg = svgEl("svg", {
        width: HEX_SIZE, 
        height: HEX_SIZE, 
        viewBox: `0 0 ${HEX_SIZE} ${HEX_SIZE}`, 
        class: "hex"
    });
    
    // Create a clipPath with inset hexagon to avoid overlapping the stroke
    const defs = svgEl("defs", {});
    const clipPath = svgEl("clipPath", {id: `clip-${ring}-${id}`});
    clipPath.appendChild(svgEl("polygon", {points: HEX_POINTS_INSET_STR}));
    defs.appendChild(clipPath);
    svg.appendChild(defs);
    
    // Add hexagon background
    svg.appendChild(svgEl("polygon", {
        points: HEX_POINTS_STR, 
        fill: "#f5f5f5", 
        stroke: "#333", 
        "stroke-width": "2"
    }));
    
    svg.dataset.ring = ring; 
    svg.dataset.hexId = id;
    
    // Container for all nodes with clipping applied
    const nodesGroup = svgEl("g", {"clip-path": `url(#clip-${ring}-${id})`});
    
    // Add nodes
    nodes.forEach(n => {
        const [cx, cy] = NODE_POS[n.point % 6];
        const g = svgEl("g", {class: "node-group"});
        
        // Invisible hit area (larger clickable area)
        const hitArea = svgEl("circle", {
            cx, cy, r: 20, 
            fill: "#000", 
            "fill-opacity": "0.01", 
            style: "cursor:pointer"
        });
        g.appendChild(hitArea);
        
        // Visible node circle
        const circ = svgEl("circle", {
            cx, cy, r: NODE_R, 
            fill: nodeColor(n), 
            stroke: "#fff", 
            "stroke-width": "2",
            class: `point ${n.owner_type}`, 
            "data-node-id": `${n.ring}-${n.hex_id}-${n.point}`, 
            style: "cursor:pointer"
        });
        g.appendChild(circ);
        
        // Event handlers - only active when NOT in placement mode
        g.onmouseenter = () => {
            if (!placement) {
                showInfo(n);
                circ.setAttribute("r", "15");
                circ.style.filter = "drop-shadow(0 0 3px rgba(0,0,0,0.5))";
            }
        };
        g.onmouseleave = () => {
            if (!placement) {
                nodeInfo.style.display = "none";
                circ.setAttribute("r", NODE_R);
                circ.style.filter = "";
            }
        };
        g.onclick = e => {
            if (!placement) {
                e.stopPropagation();
                location.href = `/node?ring=${n.ring}&hex_id=${n.hex_id}&point=${n.point}`;
            }
        };
        
        nodesGroup.appendChild(g);
    });
    
    svg.appendChild(nodesGroup);
    
    return svg;
};

// Load hexagons
async function loadHexagons() {
    container.innerHTML = "";
    const {nodes = []} = await (await fetch("/api/nodes")).json();
    nodesData = nodes;
    
    const hexMap = new Map(), toRender = new Set();
    nodes.forEach(n => {
        const k = `${n.ring}-${n.hex_id}`;
        (hexMap.get(k) || hexMap.set(k, []).get(k)).push(n);
        toRender.add(k);
        getNeighbors(n.ring, n.hex_id).forEach(nb => toRender.add(`${nb.ring}-${nb.hex_id}`));
    });
    
    toRender.forEach(k => {
        const [ring, id] = k.split('-').map(Number);
        const pos = hexPos(ring, id);
        const svg = createHex(ring, id, hexMap.get(k) || []);
        svg.dataset.x = pos.x; svg.dataset.y = pos.y;
        container.appendChild(svg);
    });
    updateMap();
}

// Event handlers
container.onmousedown = e => {
    if (e.button !== 0) return;
    drag = {sx: e.clientX, sy: e.clientY, ox: offsetX, oy: offsetY};
    isDragging = false;
};
document.onmousemove = e => {
    if (!drag) return;
    const dx = e.clientX - drag.sx;
    const dy = e.clientY - drag.sy;
    if (!isDragging && Math.abs(dx) + Math.abs(dy) > 3) isDragging = true;
    offsetX = drag.ox + dx / zoom;
    offsetY = drag.oy + dy / zoom;
    updateMap();
};
document.onmouseup = () => {
    if (!drag) return;
    if (isDragging) {
        dragJustEnded = true;
        setTimeout(() => dragJustEnded = false, 30);
    }
    drag = null;
    isDragging = false;
};
container.addEventListener('mousemove', handlePlacementHover);
container.addEventListener('mouseleave', () => placement && hidePlacementGhost());
container.onwheel = e => { e.preventDefault(); zoom = Math.max(0.5, Math.min(3, zoom + (e.deltaY > 0 ? -0.1 : 0.1))); updateZoomLabel(); updateMap(); };
window.onresize = updateMap;

// Placement mode
function updatePreview() {
    const {ring, hexId, point} = placement || {};
    const previewHex = $("previewHex");
    const previewPoints = $("previewPoints");
    const confirmBtn = $("confirmPlacementBtn");
    
    if (!previewHex) return;  // Preview UI hidden
    
    previewHex.textContent = ring != null ? `Ring ${ring}, Hex ${hexId}` : 'No hex selected';
    if (previewPoints) {
        previewPoints.innerHTML = ring != null ? [0,1,2,3,4,5].map(i => 
            `<button class="point-option${point === i ? ' selected' : ''}" onclick="placement.point=${i};updatePreview()">${i}</button>`
        ).join('') : '';
    }
    if (confirmBtn) {
        confirmBtn.disabled = point == null;
    }
}

function startNodePlacement(ownerType = 'user', ownerId = null, title = 'Untitled') {
    placement = {ownerType, ownerId, title, ring: null, hexId: null, point: null};
    const placementMode = $('placementMode');
    const placementPreview = $('placementPreview');
    if (placementMode) placementMode.style.display = 'block';
    if (placementPreview) placementPreview.classList.add('show');
    container.style.cursor = 'pointer';
    updatePreview();
}

function cancelNodePlacement() {
    placement = null;
    const placementMode = $('placementMode');
    const placementPreview = $('placementPreview');
    if (placementMode) placementMode.style.display = 'none';
    if (placementPreview) placementPreview.classList.remove('show');
    container.style.cursor = 'grab';
    hidePlacementGhost();
}

async function confirmNodePlacement() {
    if (!placement || placement.ring == null || placement.point == null) return alert('Please select a hex and point');
    const {ring, hexId, point, title, ownerType, ownerId} = placement;
    const body = JSON.stringify({ring, hex_id: hexId, point, title, ownerType, ownerId});
    const {success, node, error} = await (await fetch('/api/nodes', {method: 'POST', headers: {'Content-Type': 'application/json'}, body})).json();
    if (success || node) { cancelNodePlacement(); loadHexagons(); location.href = `/node?ring=${ring}&hex_id=${hexId}&point=${point}`; }
    else alert(error || 'Failed to create node');
}

container.onclick = async e => {
    if (dragJustEnded) return;
    if (!placement) return;
    const hex = e.target.closest('.hex');
    if (!hex) return;
    projectNodeToCursor(hex, e.clientX, e.clientY);
    if (placement?.ring != null && placement?.point != null) await confirmNodePlacement();
};

// Navigation helpers
window.panMap = (dx, dy) => { offsetX += dx; offsetY += dy; updateMap(); };
window.zoomMap = dz => { zoom = Math.max(0.5, Math.min(3, zoom + dz)); updateZoomLabel(); updateMap(); };
window.centerMap = () => { offsetX = offsetY = 0; updateMap(); };
window.centerOnNode = (ring, id, smooth = true) => {
    const pos = hexPos(ring, id);
    if (smooth) container.classList.add('transitioning');
    offsetX = -pos.x; offsetY = -pos.y; updateMap();
    if (smooth) setTimeout(() => container.classList.remove('transitioning'), 800);
};

// Expose for HTML
window.startNodePlacement = startNodePlacement;
window.cancelNodePlacement = cancelNodePlacement;
window.confirmNodePlacement = confirmNodePlacement;
window.updatePreview = updatePreview;

// URL params handling
const params = new URLSearchParams(location.search);
if (params.get('mode') === 'place') {
    document.addEventListener('DOMContentLoaded', () => setTimeout(() => 
        startNodePlacement(params.get('ownerType') || 'user', params.get('ownerId') ? +params.get('ownerId') : null, params.get('title') || 'Untitled'), 500));
} else if (params.get('ring') != null) {
    setTimeout(() => {
        const targetNode = nodesData.find(n => 
            n.ring === +params.get('ring') && 
            n.hex_id === +params.get('hex_id') && 
            n.point === +params.get('point')
        );
        
        if (targetNode) {
            focusNode(targetNode);
        } else {
            // Fallback to old behavior if node not found
            zoom = 1.8; updateZoomLabel(); updateMap();
            setTimeout(() => {
                container.classList.add('transitioning');
                centerOnNode(+params.get('ring'), +params.get('hex_id'), false);
                setTimeout(() => container.classList.remove('transitioning'), 850);
            }, 50);
        }
    }, 600);
}

updateZoomLabel();
loadHexagons();