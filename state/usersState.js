let users = [];

function getUserById(userId) {
  return users.find(u => u.user_id == userId);
}

function getUserByUsername(username) {
  return users.find(u => u.username === username);
}

function addUser(user) {
  users.push(user);
  return true;
}

function getAllUsers() {
  return users;
}

function loadUsers(userList) {
  users = userList;
}

module.exports = {
  getUserById,
  getUserByUsername,
  addUser,
  getAllUsers,
  loadUsers
};