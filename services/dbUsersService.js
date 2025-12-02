const sqlite3 = require("sqlite3").verbose();
const bcrypt = require("bcryptjs");
const path = require("path");

// Create database in the root project folder (where server.js is)
const dbPath = path.join(__dirname, "..", "database.sqlite");
const db = new sqlite3.Database(dbPath, (err) => {
  if (err) console.error("DB error:", err);
  else console.log("Database connected at", dbPath);
});

db.run(`
  CREATE TABLE IF NOT EXISTS users (
    user_id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'user',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )
`, (err) => {
  if (err) console.error("Users table error:", err);
  else {
    console.log("✅ Users table ready");
    createSampleUsers();
  }
});

function createSampleUsers() {
  const users = [
    { username: 'admin', password: 'admin123', role: 'admin' },
    { username: 'manager', password: 'manager123', role: 'manager' },
    { username: 'user', password: 'user123', role: 'user' }
  ];

  users.forEach(user => {
    bcrypt.hash(user.password, 10, (err, hash) => {
      if (err) return;
      db.run(`INSERT OR IGNORE INTO users (username, password_hash, role) VALUES (?, ?, ?)`,
        [user.username, hash, user.role],
        function(err) {
          if (!err && this.changes > 0) {
            console.log(`Created sample user: ${user.username} with role: ${user.role}`);
          }
        }
      );
    });
  });
}

// Socket.io event handlers
module.exports = (socket, io) => {
  socket.on("register_user", ({ username, password }) => {
    if (!username || !password) return socket.emit("register_response", { success: false, message: "Missing username or password" });

    bcrypt.hash(password, 10, (err, hash) => {
      if (err) return socket.emit("register_response", { success: false, message: "Server error" });

      db.run(`INSERT INTO users (username, password_hash) VALUES (?, ?)`, [username, hash], function(err) {
        if (err) {
          if (err.code === "SQLITE_CONSTRAINT") return socket.emit("register_response", { success: false, message: "Username already exists" });
          return socket.emit("register_response", { success: false, message: "Database error" });
        }
        socket.emit("register_response", { success: true, message: "Account created successfully" });
      });
    });
  });

  socket.on("login_user", ({ username, password }) => {
    if (!username || !password) return socket.emit("login_response", { success: false, message: "Missing username or password" });

    db.get("SELECT * FROM users WHERE username = ?", [username], (err, row) => {
      if (err) return socket.emit("login_response", { success: false, message: "Database error" });
      if (!row) return socket.emit("login_response", { success: false, message: "User not found" });

      bcrypt.compare(password, row.password_hash, (err, result) => {
        if (err) return socket.emit("login_response", { success: false, message: "Server error" });
        if (!result) return socket.emit("login_response", { success: false, message: "Incorrect password" });

        let redirectPage = "stream-selection.html";
        if (row.role === "admin") redirectPage = "admin.html";
        if (row.role === "machine") redirectPage = "host.html";

        socket.emit("login_response", {
          success: true,
          message: "Login successful",
          redirect: redirectPage,
          user_id: row.user_id
        });
      });
    });
  });

  socket.on("get_users", () => {
    db.all("SELECT user_id, username, role FROM users", (err, rows) => {
      if (err) return console.error(err);
      socket.emit("users_list", rows);
    });
  });

  socket.on("change_user_role", ({ admin_id, target_user_id, new_role }) => {
    if (!admin_id || !target_user_id || !new_role) return;

    db.get("SELECT role FROM users WHERE user_id = ?", [admin_id], (err, adminRow) => {
      if (err || !adminRow || adminRow.role !== "admin") {
        return socket.emit("change_role_response", { success: false, message: "Unauthorized" });
      }

      db.run("UPDATE users SET role = ? WHERE user_id = ?", [new_role, target_user_id], (err) => {
        if (err) return socket.emit("change_role_response", { success: false, message: "Database error" });
        socket.emit("change_role_response", { success: true, message: "User role updated successfully" });
        io.emit("get_users");
      });
    });
  });
};

// Export db for direct database access
module.exports.db = db;