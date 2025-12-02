// --- Socket.io ---
const socket = io();

// --- Admin ID from login ---
const ADMIN_ID = localStorage.getItem("USER_ID");
if (!ADMIN_ID) {
  alert("No admin ID found! Please log in again.");
  window.location.href = "/login.html";
}

// --- Section Selector ---
const sectionSelect = document.getElementById("sectionSelect");
const machinesSection = document.getElementById("machines-section");
const usersSection = document.getElementById("users-section");

sectionSelect.onchange = () => {
  if(sectionSelect.value === "machines"){
    machinesSection.style.display = "block";
    usersSection.style.display = "none";
  } else {
    machinesSection.style.display = "none";
    usersSection.style.display = "block";
  }
};

// --- Machines Elements ---
const machineIDInput = document.getElementById("machineIDInput");
const machineNameInput = document.getElementById("machineNameInput");
const machineTypeInput = document.getElementById("machineTypeInput");
const machineLocationInput = document.getElementById("machineLocationInput");
const machineRunningInput = document.getElementById("machineRunningInput");
const machineStreamInput = document.getElementById("machineStreamInput");
const machineViewersInput = document.getElementById("machineViewersInput");
const addMachineBtn = document.getElementById("addMachineBtn");
const machinesList = document.getElementById("machinesList");

// --- Users Elements ---
const usersList = document.getElementById("usersList");
const removeUserID = document.getElementById("removeUserID");
const removeUserBtn = document.getElementById("removeUserBtn");

// --- Machines Rendering ---
function renderMachines(machines){
  machinesList.innerHTML = "";
  machines.forEach(machine => {
    const div = document.createElement("div");
    div.className = "machine-card";
    div.innerHTML = `
      <strong>ID:</strong> ${machine.id} <br>
      <strong>Name:</strong> ${machine.name} <br>
      <strong>Type:</strong> ${machine.type || "N/A"} <br>
      <strong>Location:</strong> ${machine.location} <br>
      <strong>Running:</strong> ${machine.is_running ? "Yes" : "No"} <br>
      <strong>Stream Active:</strong> ${machine.stream_active ? "Yes" : "No"} <br>
      <strong>Viewers:</strong> ${machine.viewers} <br>
      <button class="removeBtn" data-id="${machine.id}">Remove</button>
      <button class="toggleStreamBtn" data-id="${machine.id}">
        ${machine.stream_active ? "Stop Stream" : "Start Stream"}
      </button>
    `;
    machinesList.appendChild(div);
  });

  // Remove
  document.querySelectorAll(".removeBtn").forEach(btn => {
    btn.onclick = () => socket.emit("db_remove_item", btn.dataset.id);
  });

  // Toggle Stream
  document.querySelectorAll(".toggleStreamBtn").forEach(btn => {
    btn.onclick = () => {
      const id = btn.dataset.id;
      const machine = Array.from(machinesList.children).find(div => div.querySelector(".toggleStreamBtn").dataset.id === id);
      const currentStatus = machine.querySelector("strong:nth-child(6)").textContent.includes("Yes");
      socket.emit("db_update_item", { id, stream_active: currentStatus ? 0 : 1 });
    };
  });
}

// Add / Update Machine
addMachineBtn.onclick = () => {
  const id = machineIDInput.value.trim();
  const name = machineNameInput.value.trim();
  const type = machineTypeInput.value.trim();
  const location = machineLocationInput.value.trim();
  const is_running = machineRunningInput.checked ? 1 : 0;
  const stream_active = machineStreamInput.checked ? 1 : 0;
  const viewers = parseInt(machineViewersInput.value);

  if(!id) return alert("ID is required");

  const updateData = { id, is_running, stream_active };
  if(name) updateData.name = name;
  if(type) updateData.type = type;
  if(location) updateData.location = location;
  if(!isNaN(viewers)) updateData.viewers = viewers;

  socket.emit("db_update_item", updateData);

  // Reset form
  machineIDInput.value = "";
  machineNameInput.value = "";
  machineTypeInput.value = "";
  machineLocationInput.value = "";
  machineRunningInput.checked = false;
  machineStreamInput.checked = false;
  machineViewersInput.value = "";
};

// --- Users Rendering ---
function renderUsers(users){
  usersList.innerHTML = "";
  users.forEach(user => {
    const div = document.createElement("div");
    div.className = "user-card";
    div.innerHTML = `
      <strong>Username:</strong> ${user.username} <br>
      <strong>Role:</strong> 
      <select data-id="${user.user_id}" class="role-select">
        <option value="user" ${user.role==="user"?"selected":""}>User</option>
        <option value="machine" ${user.role==="machine"?"selected":""}>Machine</option>
        <option value="admin" ${user.role==="admin"?"selected":""}>Admin</option>
      </select>
    `;
    usersList.appendChild(div);
  });

  document.querySelectorAll(".role-select").forEach(select => {
    select.onchange = () => {
      const target_user_id = select.dataset.id;
      const new_role = select.value;
      socket.emit("change_user_role", { admin_id: ADMIN_ID, target_user_id, new_role });
    };
  });
}

// Remove User by ID
removeUserBtn.onclick = () => {
  const id = removeUserID.value.trim();
  if(id) socket.emit("db_remove_user", id);
  removeUserID.value = "";
};

// --- Socket Events ---
socket.on("db_items", renderMachines);
socket.on("users_list", renderUsers);
socket.on("change_role_response", data => alert(data.message));

// --- Requests ---
socket.emit("db_get_items");
socket.emit("get_users");
