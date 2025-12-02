// WebRTC Signaling Handler with Pi Control
const streamState = require('../state/streamState');

// ==== PI CONTROL CONFIGURATION ====
// Set this to your Raspberry Pi's IP address and port
const PI_CONTROL_URL = process.env.PI_URL || 'http://192.168.1.191:5000';

// Simple fetch for Node.js (use node-fetch@2 or built-in fetch in Node 18+)
let fetch;
try {
  fetch = globalThis.fetch || require('node-fetch');
} catch (e) {
  console.warn('⚠️ node-fetch not installed. Run: npm install node-fetch@2');
}

/**
 * Send command to Pi control server
 * @param {string} action - Command action (forward, backward, left, right, stop, etc.)
 * @returns {Promise<boolean>} - Success status
 */
async function sendPiCommand(action) {
  if (!fetch) {
    console.error('❌ fetch not available - cannot send Pi commands');
    return false;
  }
  
  try {
    const response = await fetch(`${PI_CONTROL_URL}/command`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action })
    });
    
    if (response.status === 429) {
      // Throttled - this is expected during rapid commands
      return true;
    }
    
    return response.ok;
  } catch (err) {
    console.error(`❌ Pi command error: ${err.message}`);
    return false;
  }
}

/**
 * Handle WebRTC signaling events
 * @param {Socket} socket - Socket.io socket instance
 * @param {Server} io - Socket.io server instance
 */
module.exports = function signalingHandler(socket, io) {
  
  // Host joins with stream info
  socket.on('join-as-host', (streamInfo = {}) => {
    const machineId = streamInfo.machineId || streamInfo.name || `Stream ${socket.id.substring(0, 6)}`;
    
    const info = {
      machineId: machineId,
      name: streamInfo.name || machineId,
      description: streamInfo.description || 'Live video stream with remote control'
    };
    
    const stream = streamState.addStream(socket.id, info);
    
    console.log('✓ Host joined:', socket.id);
    console.log('  Machine ID:', machineId);
    console.log('  Name:', stream.name);
    
    // Store machineId -> socketId mapping
    streamState.setMachineMapping(machineId, socket.id);
    
    // Notify all clients that a new stream is available
    const streamData = {
      hostId: socket.id,
      machineId: machineId,
      name: stream.name,
      description: stream.description,
      startTime: stream.startTime
    };
    
    console.log('Broadcasting stream-added event:', streamData);
    io.emit('stream-added', streamData);
  });

  // Viewer joins - now with machine ID support
  socket.on('join-as-viewer', (data = {}) => {
    console.log('🔵 Viewer attempting to join:', socket.id);
    console.log('   Data received:', JSON.stringify(data));
    
    let targetHostId = data.hostId;
    console.log('   Target host ID:', targetHostId);
    
    // Debug: Show all active streams
    const allStreams = streamState.getAllStreams();
    console.log('   Active streams:', allStreams.length);
    allStreams.forEach(s => {
      console.log(`     - Host: ${s.hostId}, Machine: ${s.machineId}, Name: ${s.name}`);
    });
    
    // Debug: Show all machine mappings
    console.log('   Attempting machine ID resolution...');
    
    // If hostId looks like a machine ID (not a socket ID), resolve it
    if (targetHostId && !targetHostId.startsWith('socket_')) {
      const resolvedSocketId = streamState.getMachineMapping(targetHostId);
      console.log(`   Machine ID "${targetHostId}" resolves to: ${resolvedSocketId || 'NOT FOUND'}`);
      if (resolvedSocketId) {
        targetHostId = resolvedSocketId;
        console.log(`   ✓ Resolved machine ID "${data.hostId}" to socket ID "${resolvedSocketId}"`);
      } else {
        console.log(`   ✗ Machine ID "${targetHostId}" not found in mappings`);
      }
    }
    
    if (targetHostId) {
      // Join specific host
      const stream = streamState.getStream(targetHostId);
      console.log('   Looking for stream with ID:', targetHostId);
      console.log('   Stream found:', stream ? 'YES' : 'NO');
      
      if (stream) {
        console.log('✓ Viewer', socket.id, 'joining stream:', stream.name);
        streamState.addViewer(targetHostId, socket.id);
        
        // Store which host this viewer is connected to (for Pi commands)
        socket.connectedHostId = targetHostId;
        
        console.log('   Emitting viewer-joined to host:', targetHostId);
        io.to(targetHostId).emit('viewer-joined', socket.id);
      } else {
        console.log('✗ Viewer tried to join non-existent stream:', targetHostId);
        socket.emit('host-disconnected');
      }
    } else {
      // Legacy: Join any available host (backwards compatibility)
      const streams = streamState.getAllStreams();
      console.log('   No specific host, joining first available. Streams:', streams.length);
      
      if (streams.length > 0) {
        const firstStream = streams[0];
        console.log('✓ Viewer', socket.id, 'joining first available stream:', firstStream.name);
        streamState.addViewer(firstStream.hostId, socket.id);
        
        // Store which host this viewer is connected to (for Pi commands)
        socket.connectedHostId = firstStream.hostId;
        
        io.to(firstStream.hostId).emit('viewer-joined', socket.id);
      } else {
        console.log('✗ No streams available for viewer:', socket.id);
        socket.emit('host-disconnected');
      }
    }
  });

  // ==== PI CONTROL COMMANDS ====
  socket.on('pi-command', async (data) => {
    const action = data?.action;
    if (!action) {
      console.log('⚠️ pi-command received with no action');
      return;
    }
    
    console.log(`🎮 Pi command from ${socket.id}: ${action}`);
    
    const success = await sendPiCommand(action);
    
    if (!success) {
      // Optionally notify the viewer of connection issues
      socket.emit('pi-status', { connected: false, error: 'Pi not responding' });
    }
  });

  // Optional: Pi status check
  socket.on('pi-status-check', async () => {
    if (!fetch) {
      socket.emit('pi-status', { connected: false, error: 'Server not configured' });
      return;
    }
    
    try {
      const response = await fetch(`${PI_CONTROL_URL}/status`);
      const data = await response.json();
      socket.emit('pi-status', { connected: true, ...data });
    } catch (err) {
      socket.emit('pi-status', { connected: false, error: err.message });
    }
  });

  // Get list of active streams
  socket.on('get-streams', () => {
    const streams = streamState.getAllStreams();
    console.log('📋 Client', socket.id, 'requested streams. Sending', streams.length, 'stream(s)');
    socket.emit('stream-list', streams);
  });

  // WebRTC Offer (Host -> Viewer)
  socket.on('offer', (data) => {
    console.log('→ Offer from', socket.id, 'to', data.to);
    io.to(data.to).emit('offer', {
      from: socket.id,
      offer: data.offer
    });
  });

  // WebRTC Answer (Viewer -> Host)
  socket.on('answer', (data) => {
    console.log('← Answer from', socket.id, 'to', data.to);
    io.to(data.to).emit('answer', {
      from: socket.id,
      answer: data.answer
    });
  });

  // ICE Candidate exchange
  socket.on('ice-candidate', (data) => {
    if (data.candidate) {
      io.to(data.to).emit('ice-candidate', {
        from: socket.id,
        candidate: data.candidate
      });
    }
  });

  // Stop host
  socket.on('stop-host', () => {
    const stream = streamState.getStream(socket.id);
    if (stream) {
      console.log('✗ Host stopped:', socket.id, stream.name);
      
      // Remove machine ID mapping
      if (stream.machineId) {
        streamState.removeMachineMapping(stream.machineId);
      }
      
      // Notify all viewers of this stream
      stream.viewers.forEach(viewerId => {
        io.to(viewerId).emit('host-disconnected');
      });
      
      streamState.removeStream(socket.id);
      
      // Notify all clients that stream is gone
      io.emit('stream-removed', socket.id);
    }
  });

  // Handle disconnect
  socket.on('disconnect', () => {
    // Check if this was a host
    const stream = streamState.getStream(socket.id);
    if (stream) {
      console.log('✗ Host disconnected:', socket.id, stream.name);
      
      // Remove machine ID mapping
      if (stream.machineId) {
        streamState.removeMachineMapping(stream.machineId);
      }
      
      // Notify viewers
      stream.viewers.forEach(viewerId => {
        io.to(viewerId).emit('host-disconnected');
      });
      
      streamState.removeStream(socket.id);
      
      // Notify all clients
      console.log('Broadcasting stream-removed event:', socket.id);
      io.emit('stream-removed', socket.id);
    } else {
      // Check if this was a viewer
      const hostId = streamState.findViewerStream(socket.id);
      if (hostId) {
        console.log('✗ Viewer disconnected:', socket.id);
        streamState.removeViewer(hostId, socket.id);
        io.to(hostId).emit('viewer-left', socket.id);
      }
    }
  });
};