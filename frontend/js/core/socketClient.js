import { API_ORIGIN, getAccessToken } from "./api.js";

let socket = null;
const listeners = new Map();

export function connectSocket() {
  if (socket && socket.connected) return socket;
  const token = getAccessToken();
  if (!token || typeof window.io !== "function") return null;

  socket = window.io(API_ORIGIN, {
    auth: { token },
    transports: ["websocket", "polling"]
  });

  socket.on("connect_error", (err) => {
    console.warn("Socket connection issue:", err.message);
  });

  for (const [event, handlers] of listeners.entries()) {
    handlers.forEach((fn) => socket.on(event, fn));
  }

  return socket;
}

export function onSocketEvent(event, handler) {
  if (!listeners.has(event)) listeners.set(event, new Set());
  listeners.get(event).add(handler);
  if (socket) socket.on(event, handler);
}

export function joinConversationRoom(conversationId) {
  if (socket && socket.connected && conversationId) {
    socket.emit("join_conversation", { conversationId });
  }
}
