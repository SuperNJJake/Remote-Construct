const socket = io();

// DOM elements
const localVideo = document.getElementById("localVideo");
const statusText = document.getElementById("statusText");
const viewerCountDisplay = document.getElementById("viewerCount");
const startStreamBtn = document.getElementById("startStreamBtn");
const machineIDInput = document.getElementById("machineIDInput");

let localStream;
let peerConnections = new Map();
let machineId = null;
let isStreaming = false;

// Get media and start broadcast
async function startStream() {
  machineId = machineIDInput.value.trim();
  if (!machineId) return alert("Enter a Machine ID to start streaming");

  try {
    localStream = await navigator.mediaDevices.getUserMedia({
      video: true,
      audio: true
    });
    
    localVideo.srcObject = localStream;
    statusText.textContent = "Broadcasting...";
    isStreaming = true;

    // Notify server: this socket is hosting with the machine ID
    console.log("📡 Emitting join-as-host with machineId:", machineId);
    socket.emit("join-as-host", {
      machineId: machineId,
      name: machineId
    });

    // Update database to mark stream active
    console.log("💾 Updating database - stream_active: 1");
    socket.emit("db_update_item", {
      id: machineId,
      stream_active: 1
    });

  } catch (err) {
    console.error("Error accessing media devices:", err);
    alert("Could not access camera/microphone");
  }
}

// Handle viewers joining
socket.on("viewer-joined", (viewerId) => {
  console.log("🟢 Viewer joined:", viewerId);
  
  if (!localStream) {
    console.error("❌ No local stream available!");
    return;
  }
  
  const pc = new RTCPeerConnection({
    iceServers: [
      { urls: "stun:stun.l.google.com:19302" },
      { urls: "stun:stun1.l.google.com:19302" }
    ]
  });
  
  peerConnections.set(viewerId, pc);
  viewerCountDisplay.textContent = peerConnections.size;

  // Add local tracks
  const tracks = localStream.getTracks();
  console.log("📹 Adding tracks to peer connection:", tracks.length);
  tracks.forEach(track => {
    console.log("  Adding track:", track.kind, track.label);
    pc.addTrack(track, localStream);
  });

  // Send ICE candidates to viewer
  pc.onicecandidate = (event) => {
    if (event.candidate) {
      console.log("🧊 Sending ICE candidate to viewer:", viewerId);
      socket.emit("ice-candidate", {
        to: viewerId,
        candidate: event.candidate
      });
    }
  };

  // Monitor connection state
  pc.onconnectionstatechange = () => {
    console.log(`📡 Connection state with ${viewerId}:`, pc.connectionState);
  };

  pc.oniceconnectionstatechange = () => {
    console.log(`🧊 ICE connection state with ${viewerId}:`, pc.iceConnectionState);
  };

  // Create offer and send to viewer
  pc.createOffer()
    .then(offer => {
      console.log("📤 Created offer for viewer:", viewerId);
      return pc.setLocalDescription(offer);
    })
    .then(() => {
      console.log("📤 Sending offer to viewer:", viewerId);
      socket.emit("offer", {
        to: viewerId,
        offer: pc.localDescription
      });
    })
    .catch(err => console.error("❌ Error creating offer:", err));
});

// Handle answer from viewer
socket.on("answer", async (data) => {
  const pc = peerConnections.get(data.from);
  if (!pc) return;
  
  try {
    await pc.setRemoteDescription(data.answer);
  } catch (err) {
    console.error("Error setting remote description:", err);
  }
});

// Handle ICE candidates from viewers
socket.on("ice-candidate", async (data) => {
  const pc = peerConnections.get(data.from);
  if (!pc || !data.candidate) return;
  
  try {
    await pc.addIceCandidate(new RTCIceCandidate(data.candidate));
  } catch (err) {
    console.error("Error adding ICE candidate:", err);
  }
});

// Handle viewer leaving
socket.on("viewer-left", (viewerId) => {
  console.log("Viewer left:", viewerId);
  const pc = peerConnections.get(viewerId);
  if (pc) {
    pc.close();
    peerConnections.delete(viewerId);
    viewerCountDisplay.textContent = peerConnections.size;
  }
});

// Stop stream function
function stopStream() {
  if (localStream) {
    localStream.getTracks().forEach(track => track.stop());
    localVideo.srcObject = null;
  }

  // Close all peer connections
  peerConnections.forEach(pc => pc.close());
  peerConnections.clear();

  // Update database to mark stream inactive
  if (machineId) {
    socket.emit("db_update_item", {
      id: machineId,
      stream_active: 0
    });
  }

  // Notify server to stop host
  socket.emit("stop-host");

  statusText.textContent = "Not broadcasting";
  viewerCountDisplay.textContent = "0";
  isStreaming = false;
}

// Start button
startStreamBtn.onclick = () => {
  if (isStreaming) {
    stopStream();
    startStreamBtn.textContent = "Start Stream";
  } else {
    startStream();
    startStreamBtn.textContent = "Stop Stream";
  }
};

// Ensure stream is stopped when leaving page
window.addEventListener("beforeunload", () => {
  if (isStreaming) stopStream();
});