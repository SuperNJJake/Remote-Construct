const socket = io();
const remoteVideo = document.getElementById('remoteVideo');
const statusText = document.getElementById('statusText');
const statusDot = document.getElementById('statusDot');
const statusDisplay = document.getElementById('statusDisplay');

let peerConnection;

console.log('🔌 Viewer script loaded');

// Socket.io connection events
socket.on('connect', () => {
  console.log('✓ Socket connected:', socket.id);
});

socket.on('disconnect', () => {
  console.log('✗ Socket disconnected');
});

socket.on('connect_error', (error) => {
  console.error('❌ Socket connection error:', error);
});

// WebRTC Configuration
const config = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' }
  ]
};

// Update status display
function updateStatus(text, connected = false) {
  statusText.textContent = text;
  if (connected) {
    statusDot.classList.add('connected');
    statusDisplay.classList.add('connected');
  } else {
    statusDot.classList.remove('connected');
    statusDisplay.classList.remove('connected');
  }
}

// Setup WebRTC handlers BEFORE joining
function setupPeerConnection() {
  peerConnection = new RTCPeerConnection(config);
  
  peerConnection.ontrack = (event) => {
    console.log('Received remote track');
    if (!remoteVideo.srcObject) {
      remoteVideo.srcObject = event.streams[0];
      updateStatus('Connected', true);
    }
  };
  
  peerConnection.onicecandidate = (event) => {
    if (event.candidate) {
      console.log('Sending ICE candidate to host');
      socket.emit('ice-candidate', {
        to: currentHostSocketId,
        candidate: event.candidate
      });
    }
  };
  
  peerConnection.onconnectionstatechange = () => {
    console.log('Connection state:', peerConnection.connectionState);
    
    switch (peerConnection.connectionState) {
      case 'connected':
        updateStatus('Connected', true);
        break;
      case 'disconnected':
        updateStatus('Disconnected');
        break;
      case 'failed':
        updateStatus('Connection failed');
        break;
      case 'closed':
        updateStatus('Connection closed');
        break;
    }
  };
  
  peerConnection.oniceconnectionstatechange = () => {
    console.log('ICE connection state:', peerConnection.iceConnectionState);
  };
}

// Store the host socket ID for later use
let currentHostSocketId = null;

// Get the host ID from sessionStorage
const selectedHostId = sessionStorage.getItem('selectedHostId');

console.log('Selected host ID:', selectedHostId);

// Setup WebRTC event handlers
socket.on('offer', async (data) => {
  console.log('Received offer from host:', data.from);
  currentHostSocketId = data.from;
  updateStatus('Connecting to host...');
  
  // Create peer connection if it doesn't exist
  if (!peerConnection) {
    setupPeerConnection();
  }
  
  try {
    await peerConnection.setRemoteDescription(new RTCSessionDescription(data.offer));
    const answer = await peerConnection.createAnswer();
    await peerConnection.setLocalDescription(answer);
    
    console.log('Sending answer to host');
    socket.emit('answer', {
      to: data.from,
      answer: answer
    });
  } catch (err) {
    console.error('Error handling offer:', err);
    updateStatus('Error connecting');
  }
});

socket.on('ice-candidate', async (data) => {
  if (peerConnection && data.candidate) {
    try {
      await peerConnection.addIceCandidate(new RTCIceCandidate(data.candidate));
      console.log('Added ICE candidate from host');
    } catch (err) {
      console.error('Error adding ICE candidate:', err);
    }
  }
});

socket.on('host-disconnected', () => {
  console.log('Host disconnected');
  updateStatus('Host disconnected');
  if (peerConnection) {
    peerConnection.close();
    peerConnection = null;
  }
  remoteVideo.srcObject = null;
});

// Join as viewer after setting up handlers
if (selectedHostId) {
  console.log('📋 Selected host ID from sessionStorage:', selectedHostId);
  console.log('📤 Emitting join-as-viewer with hostId:', selectedHostId);
  updateStatus('Connecting...');
  socket.emit('join-as-viewer', { hostId: selectedHostId });
  sessionStorage.removeItem('selectedHostId');
} else {
  console.log('⚠️ No host ID found in sessionStorage');
  console.log('📤 Emitting join-as-viewer (no specific host)');
  updateStatus('Connecting...');
  socket.emit('join-as-viewer');
}

// ========== Robot Controls ==========
function sendCommand(action) {
  socket.emit('pi-command', { action });
}

// Button controls
const buttons = document.querySelectorAll('.control-btn');
buttons.forEach(btn => {
  const action = btn.dataset.action;
  
  btn.addEventListener('mousedown', () => sendCommand(action));
  btn.addEventListener('mouseup', () => {
    if (['forward', 'backward', 'left', 'right'].includes(action)) {
      sendCommand('stop');
    }
  });
  
  btn.addEventListener('touchstart', (e) => {
    e.preventDefault();
    sendCommand(action);
  });
  btn.addEventListener('touchend', (e) => {
    e.preventDefault();
    if (['forward', 'backward', 'left', 'right'].includes(action)) {
      sendCommand('stop');
    }
  });
  
  btn.addEventListener('contextmenu', e => e.preventDefault());
});

// Keyboard controls
const keyMap = {
  w: 'forward', s: 'backward', a: 'left', d: 'right',
  W: 'forward', S: 'backward', A: 'left', D: 'right',
  q: 'stop', Q: 'stop',
  i: 'tilt_up', I: 'tilt_up',
  k: 'tilt_down', K: 'tilt_down',
  j: 'pan_left', J: 'pan_left',
  l: 'pan_right', L: 'pan_right'
};

let keysPressed = {};

document.addEventListener('keydown', (e) => {
  if (['INPUT', 'TEXTAREA'].includes(e.target.tagName)) return;
  
  const key = e.key;
  if (keyMap[key] && !keysPressed[key]) {
    e.preventDefault();
    keysPressed[key] = true;
    sendCommand(keyMap[key]);
  }
});

document.addEventListener('keyup', (e) => {
  const key = e.key;
  if (keyMap[key]) {
    e.preventDefault();
    keysPressed[key] = false;
    if (['forward', 'backward', 'left', 'right'].includes(keyMap[key])) {
      sendCommand('stop');
    }
  }
});

// Prevent arrow keys scrolling
window.addEventListener('keydown', e => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) {
    e.preventDefault();
  }
});

// Mobile Wake Lock
let wakeLock = null;
if ('wakeLock' in navigator) {
  navigator.wakeLock.request('screen')
    .then(wl => wakeLock = wl)
    .catch(() => {});
}

document.addEventListener('visibilitychange', () => {
  if (wakeLock && document.visibilityState === 'visible') {
    navigator.wakeLock.request('screen')
      .then(wl => wakeLock = wl)
      .catch(() => {});
  }
});