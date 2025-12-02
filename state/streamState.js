// In-memory storage for active streams
const streams = new Map();
const machineIdToSocketId = new Map(); // Maps machine IDs to socket IDs

/**
 * Add a new stream
 * @param {string} hostId - Socket ID of the host
 * @param {object} streamInfo - Stream metadata
 * @returns {object} The created stream object
 */
function addStream(hostId, streamInfo) {
  const stream = {
    hostId,
    machineId: streamInfo.machineId || null,
    name: streamInfo.name || `Stream ${hostId.substring(0, 6)}`,
    description: streamInfo.description || 'Live stream',
    startTime: Date.now(),
    viewers: []
  };
  
  streams.set(hostId, stream);
  return stream;
}

/**
 * Get a stream by host ID
 * @param {string} hostId - Socket ID of the host
 * @returns {object|null} The stream object or null
 */
function getStream(hostId) {
  return streams.get(hostId) || null;
}

/**
 * Get all active streams
 * @returns {array} Array of stream objects
 */
function getAllStreams() {
  return Array.from(streams.values());
}

/**
 * Remove a stream
 * @param {string} hostId - Socket ID of the host
 */
function removeStream(hostId) {
  streams.delete(hostId);
}

/**
 * Add a viewer to a stream
 * @param {string} hostId - Socket ID of the host
 * @param {string} viewerId - Socket ID of the viewer
 */
function addViewer(hostId, viewerId) {
  const stream = streams.get(hostId);
  if (stream && !stream.viewers.includes(viewerId)) {
    stream.viewers.push(viewerId);
  }
}

/**
 * Remove a viewer from a stream
 * @param {string} hostId - Socket ID of the host
 * @param {string} viewerId - Socket ID of the viewer
 */
function removeViewer(hostId, viewerId) {
  const stream = streams.get(hostId);
  if (stream) {
    stream.viewers = stream.viewers.filter(id => id !== viewerId);
  }
}

/**
 * Find which stream a viewer is watching
 * @param {string} viewerId - Socket ID of the viewer
 * @returns {string|null} Host ID or null
 */
function findViewerStream(viewerId) {
  for (const [hostId, stream] of streams.entries()) {
    if (stream.viewers.includes(viewerId)) {
      return hostId;
    }
  }
  return null;
}

/**
 * Map a machine ID to a socket ID
 * @param {string} machineId - The machine ID
 * @param {string} socketId - The socket ID
 */
function setMachineMapping(machineId, socketId) {
  machineIdToSocketId.set(machineId, socketId);
}

/**
 * Get socket ID from machine ID
 * @param {string} machineId - The machine ID
 * @returns {string|null} Socket ID or null
 */
function getMachineMapping(machineId) {
  return machineIdToSocketId.get(machineId) || null;
}

/**
 * Remove machine ID mapping
 * @param {string} machineId - The machine ID
 */
function removeMachineMapping(machineId) {
  machineIdToSocketId.delete(machineId);
}

/**
 * Check if there are any active streams
 * @returns {boolean} True if there are active streams
 */
function hasActiveStreams() {
  return streams.size > 0;
}

module.exports = {
  addStream,
  getStream,
  getAllStreams,
  removeStream,
  addViewer,
  removeViewer,
  findViewerStream,
  setMachineMapping,
  getMachineMapping,
  removeMachineMapping,
  hasActiveStreams
};