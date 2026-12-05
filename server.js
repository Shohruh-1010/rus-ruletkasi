const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: '*' }
});

app.use(express.static(path.join(__dirname, 'public')));

// cron-job.org serverni uyg'oq ushlab turishi uchun manzil
app.get('/ping', (req, res) => {
  res.status(200).json({ status: 'ok', time: new Date().toISOString() });
});

const rooms = new Map();
let waitingPlayer = null;

function generateRoomCode() {
  let code;
  do {
    code = Math.floor(1000 + Math.random() * 9000).toString();
  } while (rooms.has(code));
  return code;
}

function shuffle(array) {
  for (let i = array.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [array[i], array[j]] = [array[j], array[i]];
  }
  return array;
}

function loadMagazin(room) {
  const total = Math.floor(Math.random() * 3) + 4; // 4, 5 yoki 6 ta o'q
  const live = Math.floor(total / 2);
  const blank = total - live;
  const shells = [...Array(live).fill(1), ...Array(blank).fill(0)];
  room.magazin = shuffle(shells);

  // Har yangi barabanda o'yinchilarga 1 tadan buyum beriladi (maksimal 3 ta)
  room.players.forEach((p) => {
    if (p.items.length < 3) {
      p.items.push(Math.floor(Math.random() * 3) + 1);
    }
  });
}

function getPublicLobbies() {
  const list = [];
  for (const [id, room] of rooms.entries()) {
    if (room.status === 'waiting' && room.isPublic) {
      list.push({
        roomId: id,
        hostName: room.players[0].name
      });
    }
  }
  return list;
}

function broadcastLobbies() {
  io.emit('lobbies_list', getPublicLobbies());
}

function sendGameState(room, logText = '') {
  const liveLeft = room.magazin.filter((s) => s === 1).length;
  const blankLeft = room.magazin.length - liveLeft;

  room.players.forEach((player, idx) => {
    const opp = room.players[1 - idx];
    io.to(player.id).emit('game_state', {
      roomId: room.id,
      you: {
        name: player.name,
        hp: player.hp,
        items: player.items,
        cuffed: player.cuffed
      },
      opponent: {
        name: opp.name,
        hp: opp.hp,
        itemCount: opp.items.length,
        cuffed: opp.cuffed
      },
      isYourTurn: room.turn === idx,
      shellsLeft: room.magazin.length,
      liveLeft,
      blankLeft,
      log: logText
    });
  });
}

io.on('connection', (socket) => {
  socket.emit('lobbies_list', getPublicLobbies());

  socket.on('get_lobbies', () => {
    socket.emit('lobbies_list', getPublicLobbies());
  });

  // 1. Yangi xona yaratish (Ochiq lobbi yoki Do'st bilan 1v1)
  socket.on('create_room', ({ name, isPublic }) => {
    const roomId = generateRoomCode();
    const room = {
      id: roomId,
      isPublic: Boolean(isPublic),
      status: 'waiting',
      turn: 0,
      magazin: [],
      players: [
        { id: socket.id, name: name || "O'yinchi 1", hp: 3, items: [], cuffed: false }
      ]
    };
    rooms.set(roomId, room);
    socket.join(roomId);
    socket.data.roomId = roomId;

    socket.emit('room_created', { roomId, isPublic: room.isPublic });
    if (room.isPublic) broadcastLobbies();
  });

  // 2. Xonaga kod yoki havola orqali qo'shilish
  socket.on('join_room', ({ roomId, name }) => {
    const cleanId = String(roomId || '').trim();
    const room = rooms.get(cleanId);

    if (!room) {
      return socket.emit('error_msg', 'Bunday xona topilmadi yoki oʻyin tugagan!');
    }
    if (room.status !== 'waiting' || room.players.length >= 2) {
      return socket.emit('error_msg', 'Bu xona allaqachon toʻlgan!');
    }

    room.players.push({
      id: socket.id,
      name: name || "O'yinchi 2",
      hp: 3,
      items: [],
      cuffed: false
    });
    room.status = 'playing';
    room.turn = Math.floor(Math.random() * 2);
    socket.join(cleanId);
    socket.data.roomId = cleanId;

    loadMagazin(room);
    broadcastLobbies();
    sendGameState(room, `O'yin boshlandi! Birinchi yurish: ${room.players[room.turn].name}`);
  });

  // 3. Random raqib qidirish
  socket.on('find_random', ({ name }) => {
    const cleanName = name || "O'yinchi";
    if (waitingPlayer && waitingPlayer.id !== socket.id && io.sockets.sockets.get(waitingPlayer.id)) {
      const p1 = waitingPlayer;
      waitingPlayer = null;

      const roomId = generateRoomCode();
      const room = {
        id: roomId,
        isPublic: false,
        status: 'playing',
        turn: Math.floor(Math.random() * 2),
        magazin: [],
        players: [
          { id: p1.id, name: p1.name, hp: 3, items: [], cuffed: false },
          { id: socket.id, name: cleanName, hp: 3, items: [], cuffed: false }
        ]
      };
      rooms.set(roomId, room);

      const s1 = io.sockets.sockets.get(p1.id);
      if (s1) {
        s1.join(roomId);
        s1.data.roomId = roomId;
      }
      socket.join(roomId);
      socket.data.roomId = roomId;

      loadMagazin(room);
      sendGameState(room, `Random raqib topildi! Birinchi yurish: ${room.players[room.turn].name}`);
    } else {
      waitingPlayer = { id: socket.id, name: cleanName };
      socket.emit('searching_random');
    }
  });

  socket.on('cancel_search', () => {
    if (waitingPlayer && waitingPlayer.id === socket.id) {
      waitingPlayer = null;
    }
  });

  // 4. Buyum ishlatish
  socket.on('use_item', ({ roomId, itemIndex }) => {
    const room = rooms.get(roomId);
    if (!room || room.status !== 'playing') return;

    const pIdx = room.turn;
    const player = room.players[pIdx];
    const opp = room.players[1 - pIdx];
    if (player.id !== socket.id) return;

    if (itemIndex < 0 || itemIndex >= player.items.length) return;
    const item = player.items.splice(itemIndex, 1)[0];

    if (item === 1) {
      // Lupa: faqat ishlatgan o'yinchiga ko'rinadi
      const topShell = room.magazin[room.magazin.length - 1];
      socket.emit('lupa_result', { isLive: topShell === 1 });
      sendGameState(room, `${player.name} Lupa ishlatib joriy o'qni tekshirdi 🔍`);
    } else if (item === 2) {
      // Energetik: +1 jon
      if (player.hp < 3) player.hp += 1;
      sendGameState(room, `${player.name} Energetik ichdi (+1 jon) ⚡`);
    } else if (item === 3) {
      // Kishan: raqib navbatini bloklash
      opp.cuffed = true;
      sendGameState(room, `${player.name} raqibga Kishan soldi ⛓️`);
    }
  });

  // 5. Otish (Raqibga yoki O'ziga)
  socket.on('shoot', ({ roomId, target }) => {
    const room = rooms.get(roomId);
    if (!room || room.status !== 'playing') return;

    const pIdx = room.turn;
    const player = room.players[pIdx];
    const opp = room.players[1 - pIdx];
    if (player.id !== socket.id) return;

    const shell = room.magazin.pop();
    const isLive = shell === 1;
    let keepTurn = false;
    let logText = '';

    if (target === 'opponent') {
      if (isLive) {
        opp.hp -= 1;
        logText = `💥 BOOM! ${player.name} raqibga haqiqiy o'q uzdi (-1 jon)!`;
      } else {
        logText = `💨 Chiq! ${player.name} raqibga bo'sh o'q otdi.`;
      }
    } else {
      if (isLive) {
        player.hp -= 1;
        logText = `💥 BOOM! ${player.name} o'zini otib qo'ydi (-1 jon)!`;
      } else {
        keepTurn = true;
        logText = `😎 Chiq! Bo'sh o'q! ${player.name} yana yuradi.`;
      }
    }

    io.to(roomId).emit('shot_animation', { isLive, target, shooterName: player.name });

    // G'olibni tekshirish
    if (player.hp <= 0 || opp.hp <= 0) {
      room.status = 'finished';
      const winner = player.hp > 0 ? player : opp;
      sendGameState(room, logText);
      io.to(roomId).emit('game_over', { winnerName: winner.name });
      rooms.delete(roomId);
      return;
    }

    // Navbatni almashtirish va kishanni tekshirish
    if (!keepTurn) {
      const nextIdx = 1 - pIdx;
      if (room.players[nextIdx].cuffed) {
        room.players[nextIdx].cuffed = false;
        logText += ` (${room.players[nextIdx].name} kishanda, navbat yana ${player.name}da!)`;
      } else {
        room.turn = nextIdx;
      }
    }

    // Agar baraban bo'shagan bo'lsa, yangi o'qlar solish
    if (room.magazin.length === 0) {
      loadMagazin(room);
      logText += ' | 🔄 Yangi baraban toʻldirildi!';
    }

    sendGameState(room, logText);
  });

  // 6. Uzilib qolganda tozalash
  socket.on('disconnect', () => {
    if (waitingPlayer && waitingPlayer.id === socket.id) {
      waitingPlayer = null;
    }
    const roomId = socket.data.roomId;
    if (roomId && rooms.has(roomId)) {
      const room = rooms.get(roomId);
      socket.to(roomId).emit('opponent_left', "Raqib o'yindan chiqib ketdi!");
      rooms.delete(roomId);
      if (room.isPublic) broadcastLobbies();
    }
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`Server ${PORT}-portda ishga tushdi`);
});
