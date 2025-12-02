const socket = io();

const usernameInput = document.getElementById("username");
const passwordInput = document.getElementById("password");
const messageDiv = document.getElementById("message");

document.getElementById("loginBtn").addEventListener("click", () => {
  socket.emit("login_user", {
    username: usernameInput.value,
    password: passwordInput.value
  });
});

document.getElementById("registerBtn").addEventListener("click", () => {
  socket.emit("register_user", {
    username: usernameInput.value,
    password: passwordInput.value
  });
});

// Login response
socket.on("login_response", (data) => {
  messageDiv.textContent = data.message;
  if (data.success) {
    localStorage.setItem("USER_ID", data.user_id);
    window.location.href = data.redirect;
  }
});

// Register response
socket.on("register_response", (data) => {
  messageDiv.textContent = data.message;
});