const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');
const os = require('os');
const path = require('path');

function getLanIPs() {
  const nets = os.networkInterfaces();
  const list = [];
  for (const name of Object.keys(nets)) {
    const low = name.toLowerCase();
    // Skip virtual Hyper-V / WSL / VirtualBox / VMware adapters when real Wi-Fi exists
    const isVirtual = /vethernet|wsl|virtual|vmware|vbox|docker|loopback/.test(low);
    for (const net of nets[name]) {
      if (net.family === 'IPv4' && !net.internal) {
        const score = (low.includes('wi-fi') || low.includes('wifi') || low.includes('wlan') ? 100 : 0)
          + (net.address.startsWith('192.168.') ? 50 : 0)
          + (net.address.startsWith('10.') ? 20 : 0)
          - (isVirtual ? 80 : 0);
        list.push({ name, address: net.address, score });
      }
    }
  }
  list.sort((a, b) => b.score - a.score);
  return list;
}
function getLanIP() {
  const list = getLanIPs();
  return list.length ? list[0].address : 'localhost';
}

function startServer(port = process.env.PORT || 3000) {
  const app = express();
  const server = http.createServer(app);
  const io = new Server(server, { cors: { origin: '*' } });

  app.use(cors());
  app.use(express.static(path.join(__dirname, 'public')));

  app.get('/api/lan-info', (req, res) => {
    const ip = getLanIP();
    res.json({ ip, port, url: `http://${ip}:${port}` });
  });

  // Direct Room-Code Multiplayer (No Sign Up / Sign In!)
  const rooms = new Map(); // code -> { code, hostId, levelIdx, started, players: Map(socketId -> player) }

  function generateRoomCode() {
    let code;
    do {
      code = String(Math.floor(100000 + Math.random() * 900000));
    } while (rooms.has(code));
    return code;
  }

  function emitRoomUpdate(room) {
    io.to(room.code).emit('room:update', {
      code: room.code,
      hostId: room.hostId,
      levelIdx: room.levelIdx,
      started: room.started,
      players: Array.from(room.players.values())
    });
  }

  io.on('connection', (socket) => {
    let myRoomCode = null;

    socket.on('room:create', ({ nickname, levelIdx, vehicleId }) => {
      if (myRoomCode && rooms.has(myRoomCode)) {
        socket.leave(myRoomCode);
        rooms.get(myRoomCode).players.delete(socket.id);
      }
      const code = generateRoomCode();
      const name = String(nickname || 'Racer').trim().slice(0, 16) || 'Racer';
      const room = {
        code,
        hostId: socket.id,
        levelIdx: Number(levelIdx) || 0,
        started: false,
        players: new Map()
      };
      room.players.set(socket.id, { id: socket.id, name, vehicleId: vehicleId || 'bmw', slot: 0 });
      rooms.set(code, room);
      myRoomCode = code;
      socket.join(code);
      emitRoomUpdate(room);
    });

    socket.on('room:join', ({ code, nickname, vehicleId }) => {
      const cleanCode = String(code || '').trim();
      const room = rooms.get(cleanCode);
      if (!room) {
        socket.emit('room:error', { error: `Room #${cleanCode} not found!` });
        return;
      }
      if (room.players.size >= 8) {
        socket.emit('room:error', { error: 'Room is full (max 8 players).' });
        return;
      }
      if (myRoomCode && myRoomCode !== cleanCode) socket.leave(myRoomCode);
      myRoomCode = cleanCode;
      socket.join(cleanCode);
      const name = String(nickname || 'Racer').trim().slice(0, 16) || 'Racer';
      room.players.set(socket.id, { id: socket.id, name, vehicleId: vehicleId || 'bmw', slot: room.players.size });
      emitRoomUpdate(room);
    });

    socket.on('room:start', () => {
      if (!myRoomCode || !rooms.has(myRoomCode)) return;
      const room = rooms.get(myRoomCode);
      if (room.hostId !== socket.id) return;
      room.started = true;
      emitRoomUpdate(room);
      io.to(room.code).emit('race:start', {
        levelIdx: room.levelIdx,
        players: Array.from(room.players.values())
      });
    });

    socket.on('race:state', (state) => {
      if (!myRoomCode) return;
      const room = rooms.get(myRoomCode);
      const p = room && room.players.get(socket.id);
      socket.to(myRoomCode).emit('race:peer_state', {
        id: socket.id,
        name: p ? p.name : 'Racer',
        ...state
      });
    });

    socket.on('race:takedown', ({ targetId }) => {
      if (!myRoomCode) return;
      const room = rooms.get(myRoomCode);
      const p = room && room.players.get(socket.id);
      io.to(myRoomCode).emit('race:takedown_event', {
        attackerName: p ? p.name : 'Racer',
        targetId
      });
    });

    socket.on('disconnect', () => {
      if (myRoomCode && rooms.has(myRoomCode)) {
        const room = rooms.get(myRoomCode);
        room.players.delete(socket.id);
        if (room.players.size === 0) {
          rooms.delete(myRoomCode);
        } else {
          if (room.hostId === socket.id) {
            room.hostId = Array.from(room.players.keys())[0];
          }
          emitRoomUpdate(room);
        }
      }
    });
  });

  server.listen(port, '0.0.0.0', () => {
    const ip = getLanIP();
    console.log(`Asphalt Velocity Ultra running at http://localhost:${port}`);
    const allIps = getLanIPs();
    console.log('Phone / Friend Wi-Fi URLs (try the 192.168.x.x one):');
    allIps.forEach(item => console.log(`  -> http://${item.address}:${port}  (${item.name})`));
  });

  return server;
}

if (require.main === module) {
  startServer();
}

module.exports = { startServer };
