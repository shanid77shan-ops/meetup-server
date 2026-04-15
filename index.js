const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const cors = require("cors");

const app = express();
app.use(cors());

const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: process.env.CLIENT_URL || "https://meetup-client-frontend.vercel.app",
    methods: ["GET", "POST"],
  },
});

// rooms: { roomCode: { users: [{ id, name }] } }
const rooms = {};

io.on("connection", (socket) => {
  console.log("Client connected:", socket.id);

  // Join a room
  socket.on("join-room", ({ roomCode, userName }) => {
    if (!rooms[roomCode]) {
      rooms[roomCode] = { users: [] };
    }

    const room = rooms[roomCode];

    // Limit to 10 participants
    if (room.users.length >= 10) {
      socket.emit("room-full");
      return;
    }

    room.users.push({ id: socket.id, name: userName });
    socket.join(roomCode);
    socket.data.roomCode = roomCode;
    socket.data.userName = userName;

    // Tell the new user about existing users
    const existingUsers = room.users.filter((u) => u.id !== socket.id);
    socket.emit("existing-users", existingUsers);

    // Tell existing users about the new user
    socket.to(roomCode).emit("user-joined", { id: socket.id, name: userName });

    console.log(`${userName} joined room ${roomCode}`);
  });

  // WebRTC signaling: offer
  socket.on("offer", ({ to, offer }) => {
    io.to(to).emit("offer", { from: socket.id, offer });
  });

  // WebRTC signaling: answer
  socket.on("answer", ({ to, answer }) => {
    io.to(to).emit("answer", { from: socket.id, answer });
  });

  // WebRTC signaling: ICE candidate
  socket.on("ice-candidate", ({ to, candidate }) => {
    io.to(to).emit("ice-candidate", { from: socket.id, candidate });
  });

  // Chat message
  socket.on("chat-message", ({ roomCode, message }) => {
    const userName = socket.data.userName || "Guest";
    io.to(roomCode).emit("chat-message", {
      id: socket.id,
      name: userName,
      message,
      timestamp: new Date().toISOString(),
    });
  });

  // Mute/unmute / video toggle notification
  socket.on("media-state", ({ roomCode, audio, video }) => {
    socket.to(roomCode).emit("media-state", {
      id: socket.id,
      audio,
      video,
    });
  });

  // Disconnect
  socket.on("disconnect", () => {
    const { roomCode, userName } = socket.data;
    if (roomCode && rooms[roomCode]) {
      rooms[roomCode].users = rooms[roomCode].users.filter(
        (u) => u.id !== socket.id
      );
      if (rooms[roomCode].users.length === 0) {
        delete rooms[roomCode];
      }
      io.to(roomCode).emit("user-left", { id: socket.id, name: userName });
    }
    console.log("Client disconnected:", socket.id);
  });
});

const PORT = process.env.PORT || 4000;
server.listen(PORT, () => {
  console.log(`Signaling server running on http://localhost:${PORT}`);
});
