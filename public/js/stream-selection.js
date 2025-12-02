// Connect to Socket.io
const socket = io();
const dbItemsList = document.getElementById("dbItemsList");
const displayedMachines = new Map();

// Render machine cards
function renderMachineCard(machine) {
  const div = document.createElement("div");
  div.className = "machine-card";
  div.id = `machine-${machine.id}`;

  div.innerHTML = `
    <div class="machine-info">
      <div class="machine-title">${machine.name}</div>
      <div class="machine-title">${machine.type}</div>
      <div class="machine-title">ID: ${machine.id}</div>
      <div class="machine-desc">Location: ${machine.location}</div>
      <button class="machine-btn start-stream-btn" data-id="${machine.id}">Join Stream</button>
    </div>
  `;

  dbItemsList.appendChild(div);

  // Redirect to viewer page on button click
  div.querySelector(".start-stream-btn").onclick = () => {
    sessionStorage.setItem("selectedHostId", machine.id);
    window.location.href = "/viewer.html";
  };

  displayedMachines.set(machine.id, div);
}

// Render "No active machines" message
function renderNoActiveMachines() {
  dbItemsList.innerHTML = `<div class="no-machines">No active machines</div>`;
  displayedMachines.clear();
}

// Update machine cards on db_items
socket.on("db_items", (items) => {
  const activeMachines = items.filter(machine => machine.stream_active === 1);

  if (activeMachines.length === 0) {
    renderNoActiveMachines();
    return;
  }

  // Remove "No active machines" message if present
  const noMachinesDiv = dbItemsList.querySelector(".no-machines");
  if (noMachinesDiv) noMachinesDiv.remove();

  // Remove inactive machines
  for (const [id, card] of displayedMachines.entries()) {
    if (!activeMachines.find(machine => machine.id === id)) {
      card.remove();
      displayedMachines.delete(id);
    }
  }

  // Add new active machines
  activeMachines.forEach(machine => {
    if (!displayedMachines.has(machine.id)) {
      renderMachineCard(machine);
    }
  });
});

// Request initial database items
socket.emit("db_get_items");
