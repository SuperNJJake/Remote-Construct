// Check authentication
if (!sessionStorage.getItem('authenticated')) {
  window.location.href = '/login.html';
}

