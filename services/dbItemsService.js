const sqlite3 = require("sqlite3").verbose();
const path = require("path");

// Use the database in the Server folder (one level up from services/)
const dbPath = path.join(__dirname, "..", "database.sqlite");
const db = new sqlite3.Database(dbPath, (err) => {
  if (err) console.error("DB error:", err);
  else console.log("Database connected at", dbPath);
});

// Ensure the table exists
db.serialize(() => {
  db.run(`
    CREATE TABLE IF NOT EXISTS machines (
      id TEXT PRIMARY KEY,
      name TEXT,
      type TEXT,
      location TEXT,
      is_running INTEGER,
      stream_active INTEGER,
      viewers INTEGER,
      viewerID TEXT
    )
  `, (err) => {
    if (err) console.error("Table creation error:", err);
    else console.log("Table 'machines' ready");
  });
});

// Export a function to attach Socket.io events
module.exports = (socket, io) => {

  // Send all machines to client
  socket.on("db_get_items", () => {
    db.all("SELECT * FROM machines", (err, rows) => {
      if (err) {
        console.error(err);
        socket.emit("db_items", []);
      } else {
        socket.emit("db_items", rows);
      }
    });
  });

  // Add or update machine
  socket.on("db_update_item", ({ id, ...fields }) => {
    if (!id) return;

    db.get("SELECT * FROM machines WHERE id = ?", [id], (err, row) => {
      if (err) return console.error(err);

      let updated;
      if (row) {
        // Merge old row with new fields
        updated = { ...row, ...fields };
      } else {
        // No row exists, create new machine with defaults
        updated = {
          id,
          name: fields.name || "",
          type: fields.type || "",
          location: fields.location || "",
          is_running: fields.is_running ? 1 : 0,
          stream_active: fields.stream_active ? 1 : 0,
          viewers: fields.viewers || 0,
          viewerID: fields.viewerID || ""
        };
      }

      db.run(
        `INSERT OR REPLACE INTO machines
         (id, name, type, location, is_running, stream_active, viewers, viewerID)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          updated.id,
          updated.name,
          updated.type,
          updated.location,
          updated.is_running,
          updated.stream_active,
          updated.viewers,
          updated.viewerID
        ],
        function (err) {
          if (err) return console.error(err);
          // Broadcast updated list to all clients
          db.all("SELECT * FROM machines", (err, rows) => {
            if (!err) io.emit("db_items", rows);
          });
        }
      );
    });
  });

  // Remove machine by ID
  socket.on("db_remove_item", (id) => {
    if (!id) return;

    db.run("DELETE FROM machines WHERE id = ?", [id], function (err) {
      if (err) console.error(err);
      // Broadcast updated list
      db.all("SELECT * FROM machines", (err, rows) => {
        if (!err) io.emit("db_items", rows);
      });
    });
  });
};
