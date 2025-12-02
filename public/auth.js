// Tab switching functionality
function switchTab(tab) {
  document.querySelectorAll('.auth-tab').forEach(t => t.classList.remove('active'));
  document.querySelectorAll('.auth-form').forEach(f => f.classList.remove('active'));
  
  // Find and activate the correct tab
  const tabButton = document.querySelector(`[data-tab="${tab}"]`);
  if (tabButton) {
    tabButton.classList.add('active');
  }
  
  const form = document.getElementById(tab + 'Form');
  if (form) {
    form.classList.add('active');
  }

  // Clear error messages
  document.getElementById('loginError').classList.remove('show');
  document.getElementById('registerError').classList.remove('show');
  document.getElementById('registerSuccess').classList.remove('show');
}

// Add event listeners to tab buttons
document.addEventListener('DOMContentLoaded', () => {
  document.querySelectorAll('.auth-tab').forEach(tab => {
    tab.addEventListener('click', (e) => {
      const tabName = e.target.getAttribute('data-tab');
      switchTab(tabName);
    });
  });

  // Login Form Handler
  document.getElementById('loginForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    
    const username = document.getElementById('loginUsername').value;
    const password = document.getElementById('loginPassword').value;
    const errorDiv = document.getElementById('loginError');

    try {
      const response = await fetch('/login', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ username, password })
      });

      const data = await response.json();

      if (response.ok && data.success) {
        // Login successful, redirect to dashboard
        window.location.href = '/dashboard';
      } else {
        // Show error message
        errorDiv.textContent = data.error || 'Login failed';
        errorDiv.classList.add('show');
      }
    } catch (error) {
      errorDiv.textContent = 'Network error. Please try again.';
      errorDiv.classList.add('show');
    }
  });

  // Register Form Handler
  document.getElementById('registerForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    
    const username = document.getElementById('registerUsername').value;
    const password = document.getElementById('registerPassword').value;
    const confirmPassword = document.getElementById('registerConfirm').value;
    const errorDiv = document.getElementById('registerError');
    const successDiv = document.getElementById('registerSuccess');

    // Clear previous messages
    errorDiv.classList.remove('show');
    successDiv.classList.remove('show');

    // Client-side validation
    if (password !== confirmPassword) {
      errorDiv.textContent = 'Passwords do not match';
      errorDiv.classList.add('show');
      return;
    }

    if (password.length < 6) {
      errorDiv.textContent = 'Password must be at least 6 characters';
      errorDiv.classList.add('show');
      return;
    }

    if (username.length < 3) {
      errorDiv.textContent = 'Username must be at least 3 characters';
      errorDiv.classList.add('show');
      return;
    }

    try {
      const response = await fetch('/register', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ username, password, confirmPassword })
      });

      const data = await response.json();

      if (response.ok && data.success) {
        // Registration successful
        successDiv.textContent = data.message || 'Account created successfully! Please log in.';
        successDiv.classList.add('show');
        
        // Clear form
        document.getElementById('registerForm').reset();
        
        // Switch to login tab after 2 seconds
        setTimeout(() => {
          switchTab('login');
        }, 2000);
      } else {
        // Show error message
        errorDiv.textContent = data.error || 'Registration failed';
        errorDiv.classList.add('show');
      }
    } catch (error) {
      errorDiv.textContent = 'Network error. Please try again.';
      errorDiv.classList.add('show');
    }
  });
});

