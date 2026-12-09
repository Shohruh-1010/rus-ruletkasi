const dns = require('dns');
dns.setDefaultResultOrder('ipv4first');

const express = require('express');
const http = require('http');
const https = require('https');
const { Server } = require('socket.io');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

const rawToken = (process.env.BOT_TOKEN || '').trim();
const tokenMatch = rawToken.match(/\d+:[A-Za-z0-9_-]+/);
const BOT_TOKEN = tokenMatch ? tokenMatch[0] : rawToken;
const APP_URL = 'https://rus-ruletkasi.onrender.com';

app.get('/ping', (req, res) => {
  res.status(200).send('OK');
});

function telegramApi(method, payload = {}) {
  return new Promise((resolve, reject) => {
    if (!BOT_TOKEN) return resolve({ ok: false, description: 'BOT_TOKEN topilmadi' });
    const data = JSON.stringify(payload);

    const req = https.request(
      {
        hostname: 'api.telegram.org',
        path: `/bot${BOT_TOKEN}/${method}`,
        method: 'POST',
        family: 4,
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(data)
        }
      },
      (res) => {
        let raw = '';
        res.on('data', (chunk) => (raw += chunk));
        res.on('end', () => {
          try { resolve(JSON.parse(raw)); }
          catch (e) { resolve({ ok: false, description: raw }); }
        });
      }
    );
    req.on('error', reject);
    req.write(data);
    req.end();
  });
}

// Telegram /start javobi
app.post('/webhook', async (req, res) => {
  res.sendStatus(200);
  const msg = req.body?.message;
  if (!msg || !msg.text) return;

  const chatId = msg.chat.id;
  const firstName = msg.from?.first_name || "Do'stim";
  const text = msg.text.trim();

  if (text.startsWith('/start') || text.startsWith('/help')) {
    const welcomeText =
      `🎮 <b>Assalomu alaykum, ${firstName}!</b>\n\n` +
      `<b>GameHub 🕹️</b> oʻyinlar markaziga xush kelibsan!\n\n` +
      `🔫 <b>Rus Ruletkasi 3D</b> — AI Diler yoki 1v1 duel.\n` +
      `♟️ <b>Taktik Shaxmat</b> — AI Grossmeyster va 1v1 PvP.\n` +
      `⚪ <b>Oʻzbek Shashkasi</b> — Uchar Damka va 1v1 duel.\n` +
      `🚢 <b>Dengiz Jangi</b> — 10x10 kemalar jangi (1v1 & AI).\n` +
      `🕵️ <b>Josus (Spy)</b> — 3–8 kishilik davra oʻyini.\n\n` +
      `👇 Oʻyinni tanlash uchun pastdagi tugmani bos:`;

    const keyboard = {
      inline_keyboard: [
        [{ text: '🎮 Oʻyinlar Markazini ochish', web_app: { url: APP_URL } }],
        [{ text: '📤 Doʻstlarni chaqirish', switch_inline_query: "Keling GameHub'da o'ynaymiz! 🎮🔥" }]
      ]
    };

    try {
      await telegramApi('sendMessage', {
        chat_id: chatId,
        text: welcomeText,
        parse_mode: 'HTML',
        reply_markup: keyboard
      });
    } catch (err) {
      console.error('Telegram xabar xatosi:', err.message);
    }
  }
});

function generateId(mapObj) {
  let id;
  do { id = Math.floor(1000 + Math.random() * 9000).toString(); }
  while (mapObj[id]);
  return id;
}

// ================= 1. RUS RULETKASI =================
const rooms = {};
let waitingRandom = null;

function loadMagazin(room) {
  const total = Math.floor(Math.random() * 3) + 4;
  const live = Math.floor(total / 2);
  const shells = [...Array(live).fill(1), ...Array(total - live).fill(0)];
  for (let i = shells.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [shells[i], shells[j]] = [shells[j], shells[i]];
  }
  room.magazin = shells;
  room.players.forEach((p) => {
    if (p.items.length < 3) p.items.push(Math.floor(Math.random() * 3) + 1);
  });
}

function getPublicLobbies() {
  return Object.values(rooms)
    .filter((r) => r.isPublic && r.players.length === 1 && !r.started)
    .map((r) => ({ roomId: r.id, hostName: r.players[0].name }));
}

function broadcastState(room, log = '') {
  const liveLeft = room.magazin.filter((x) => x === 1).length;
  const blankLeft = room.magazin.length - liveLeft;
  room.players.forEach((p, idx) => {
    const opp = room.players[1 - idx];
    if (!opp) return;
    io.to(p.id).emit('game_state', {
      roomId: room.id,
      you: { name: p.name, hp: p.hp, items: p.items, cuffed: p.cuffed },
      opponent: { name: opp.name, hp: opp.hp, itemCount: opp.items.length, cuffed: opp.cuffed },
      isYourTurn: room.turn === idx,
      shellsLeft: room.magazin.length,
      liveLeft,
      blankLeft,
      log
    });
  });
}

// ================= 2. SHAXMAT =================
const chessRooms = {};
let waitingChessRandom = null;

function getChessLobbies() {
  return Object.values(chessRooms)
    .filter((r) => r.isPublic && r.players.length === 1 && !r.started)
    .map((r) => ({ roomId: r.id, hostName: r.players[0].name }));
}

// ================= 3. SHASHKA =================
const checkersRooms = {};
let waitingCheckersRandom = null;

function getCheckersLobbies() {
  return Object.values(checkersRooms)
    .filter((r) => r.isPublic && r.players.length === 1 && !r.started)
    .map((r) => ({ roomId: r.id, hostName: r.players[0].name }));
}

// ================= 4. DENGIZ JANGI =================
const bsRooms = {};
let waitingBsRandom = null;

function getBsLobbies() {
  return Object.values(bsRooms)
    .filter((r) => r.isPublic && r.players.length === 1 && !r.started)
    .map((r) => ({ roomId: r.id, hostName: r.players[0].name }));
}

// ================= 5. JOSUS (SPY) =================
const spyRooms = {};

function getSpyLobbies() {
  return Object.values(spyRooms)
    .filter((r) => r.isPublic && !r.started && r.players.length < 8)
    .map((r) => ({ roomId: r.id, hostName: r.players[0]?.name || 'Host', count: r.players.length }));
}

io.on('connection', (socket) => {
  socket.emit('lobbies_list', getPublicLobbies());
  socket.emit('chess_lobbies_list', getChessLobbies());
  socket.emit('checkers_lobbies_list', getCheckersLobbies());
  socket.emit('bs_lobbies_list', getBsLobbies());
  socket.emit('spy_lobbies_list', getSpyLobbies());

  // --- RUS RULETKASI ---
  socket.on('get_lobbies', () => socket.emit('lobbies_list', getPublicLobbies()));

  socket.on('create_room', ({ name, isPublic, userId }) => {
    const roomId = generateId(rooms);
    rooms[roomId] = {
      id: roomId, isPublic: Boolean(isPublic), started: false, turn: 0, magazin: [],
      players: [{ id: socket.id, userId: userId || null, name: name || "O'yinchi 1", hp: 3, items: [], cuffed: false }]
    };
    socket.join(roomId);
    socket.emit('room_created', { roomId, isPublic: Boolean(isPublic) });
    if (isPublic) io.emit('lobbies_list', getPublicLobbies());
  });

  socket.on('join_room', ({ roomId, name, userId }) => {
    const room = rooms[roomId];
    if (!room) return socket.emit('error_msg', 'Bunday xona topilmadi!');
    if (userId && room.players.some((p) => p.userId === userId)) {
      return socket.emit('error_msg', "Oʻz xonangga oʻzing kira olmaysan! Havolani doʻstingga yubor 😂");
    }
    if (room.players.length >= 2 || room.started) return socket.emit('error_msg', "Xona to'lib bo'lgan!");

    room.players.push({ id: socket.id, userId: userId || null, name: name || "O'yinchi 2", hp: 3, items: [], cuffed: false });
    room.started = true;
    room.turn = Math.floor(Math.random() * 2);
    socket.join(roomId);
    io.emit('lobbies_list', getPublicLobbies());
    loadMagazin(room);
    broadcastState(room, `O'yin boshlandi! Birinchi yurish: ${room.players[room.turn].name}`);
  });

  socket.on('find_random', ({ name, userId }) => {
    const cleanName = name || "O'yinchi";
    if (waitingRandom && waitingRandom.id !== socket.id && io.sockets.sockets.get(waitingRandom.id)) {
      if (userId && waitingRandom.userId === userId) {
        waitingRandom = { id: socket.id, userId: userId || null, name: cleanName, socket };
        return socket.emit('searching_random');
      }
      const p1 = waitingRandom;
      waitingRandom = null;
      const roomId = generateId(rooms);
      rooms[roomId] = {
        id: roomId, isPublic: false, started: true, turn: Math.floor(Math.random() * 2), magazin: [],
        players: [
          { id: p1.id, userId: p1.userId, name: p1.name, hp: 3, items: [], cuffed: false },
          { id: socket.id, userId: userId || null, name: cleanName, hp: 3, items: [], cuffed: false }
        ]
      };
      p1.socket.join(roomId);
      socket.join(roomId);
      loadMagazin(rooms[roomId]);
      broadcastState(rooms[roomId], `Raqib topildi! Birinchi yurish: ${rooms[roomId].players[rooms[roomId].turn].name}`);
    } else {
      waitingRandom = { id: socket.id, userId: userId || null, name: cleanName, socket };
      socket.emit('searching_random');
    }
  });

  socket.on('cancel_search', () => {
    if (waitingRandom && waitingRandom.id === socket.id) waitingRandom = null;
  });

  socket.on('use_item', ({ roomId, itemIndex }) => {
    const room = rooms[roomId];
    if (!room || !room.started) return;
    const pIdx = room.players.findIndex((p) => p.id === socket.id);
    if (pIdx === -1 || room.turn !== pIdx) return;

    const player = room.players[pIdx];
    const opp = room.players[1 - pIdx];
    const item = player.items.splice(itemIndex, 1)[0];
    if (!item) return;

    if (item === 1) {
      socket.emit('lupa_result', { isLive: room.magazin[room.magazin.length - 1] === 1 });
      broadcastState(room, `🔍 ${player.name} Lupa bilan keyingi o'qni tekshirdi.`);
    } else if (item === 2) {
      if (player.hp < 3) player.hp++;
      broadcastState(room, `⚡ ${player.name} Energetik ichdi (+1 jon)!`);
    } else if (item === 3) {
      opp.cuffed = true;
      broadcastState(room, `⛓️ ${player.name} raqibga kishan soldi!`);
    }
  });

  socket.on('shoot', ({ roomId, target }) => {
    const room = rooms[roomId];
    if (!room || !room.started) return;
    const pIdx = room.players.findIndex((p) => p.id === socket.id);
    if (pIdx === -1 || room.turn !== pIdx) return;

    const shooter = room.players[pIdx];
    const opp = room.players[1 - pIdx];
    const isLive = room.magazin.pop() === 1;

    io.to(roomId).emit('shot_animation', { isLive, target, shooterId: socket.id, shooterName: shooter.name });

    let keepTurn = false;
    let log = '';
    if (target === 'opponent') {
      if (isLive) { opp.hp--; log = `💥 BOOM! ${shooter.name} raqibga haqiqiy o'q uzdi (-1 jon)!`; }
      else { log = `💨 Chiq! ${shooter.name} raqibga bo'sh o'q otdi.`; }
    } else {
      if (isLive) { shooter.hp--; log = `💥 BOOM! ${shooter.name} o'zini otib qo'ydi (-1 jon)!`; }
      else { keepTurn = true; log = `😎 Chiq! ${shooter.name} o'ziga bo'sh o'q otdi — yana yuradi!`; }
    }

    if (shooter.hp <= 0 || opp.hp <= 0) {
      const winner = shooter.hp > 0 ? shooter.name : opp.name;
      broadcastState(room, log);
      io.to(roomId).emit('game_over', { winnerName: winner });
      delete rooms[roomId];
      return;
    }

    if (!keepTurn) {
      if (opp.cuffed) { opp.cuffed = false; log += ` (${opp.name} kishanda, yana ${shooter.name} yuradi!)`; }
      else { room.turn = 1 - pIdx; }
    }
    if (room.magazin.length === 0) { loadMagazin(room); log += ' | 🔄 Yangi baraban oʻqlandi!'; }
    broadcastState(room, log);
  });

  // --- SHAXMAT ---
  socket.on('chess_get_lobbies', () => socket.emit('chess_lobbies_list', getChessLobbies()));

  socket.on('chess_create_room', ({ name, isPublic, userId }) => {
    const roomId = generateId(chessRooms);
    chessRooms[roomId] = {
      id: roomId, isPublic: Boolean(isPublic), started: false,
      players: [{ id: socket.id, userId: userId || null, name: name || "O'yinchi 1" }]
    };
    socket.join('chess_' + roomId);
    socket.emit('chess_room_created', { roomId, isPublic: Boolean(isPublic) });
    if (isPublic) io.emit('chess_lobbies_list', getChessLobbies());
  });

  socket.on('chess_join_room', ({ roomId, name, userId }) => {
    const room = chessRooms[roomId];
    if (!room) return socket.emit('chess_error', 'Bunday shaxmat xonasi topilmadi!');
    if (userId && room.players.some((p) => p.userId === userId)) {
      return socket.emit('chess_error', "Oʻz xonangga oʻzing kira olmaysan! Havolani doʻstingga yubor 😂");
    }
    if (room.players.length >= 2 || room.started) return socket.emit('chess_error', "Xona to'lib bo'lgan!");

    room.players.push({ id: socket.id, userId: userId || null, name: name || "O'yinchi 2" });
    room.started = true;
    socket.join('chess_' + roomId);
    io.emit('chess_lobbies_list', getChessLobbies());

    const p0White = Math.random() < 0.5;
    io.to(room.players[0].id).emit('chess_start', { roomId, color: p0White ? 'w' : 'b', oppName: room.players[1].name });
    io.to(room.players[1].id).emit('chess_start', { roomId, color: p0White ? 'b' : 'w', oppName: room.players[0].name });
  });

  socket.on('chess_find_random', ({ name, userId }) => {
    const cleanName = name || "O'yinchi";
    if (waitingChessRandom && waitingChessRandom.id !== socket.id && io.sockets.sockets.get(waitingChessRandom.id)) {
      if (userId && waitingChessRandom.userId === userId) {
        waitingChessRandom = { id: socket.id, userId: userId || null, name: cleanName, socket };
        return socket.emit('chess_searching');
      }
      const p1 = waitingChessRandom;
      waitingChessRandom = null;
      const roomId = generateId(chessRooms);
      chessRooms[roomId] = {
        id: roomId, isPublic: false, started: true,
        players: [
          { id: p1.id, userId: p1.userId, name: p1.name },
          { id: socket.id, userId: userId || null, name: cleanName }
        ]
      };
      p1.socket.join('chess_' + roomId);
      socket.join('chess_' + roomId);

      const p0White = Math.random() < 0.5;
      io.to(p1.id).emit('chess_start', { roomId, color: p0White ? 'w' : 'b', oppName: cleanName });
      io.to(socket.id).emit('chess_start', { roomId, color: p0White ? 'b' : 'w', oppName: p1.name });
    } else {
      waitingChessRandom = { id: socket.id, userId: userId || null, name: cleanName, socket };
      socket.emit('chess_searching');
    }
  });

  socket.on('chess_cancel_search', () => {
    if (waitingChessRandom && waitingChessRandom.id === socket.id) waitingChessRandom = null;
  });

  socket.on('chess_move', ({ roomId, fen, lastMove, gameOver, winnerName }) => {
    const room = chessRooms[roomId];
    if (!room) return;
    io.to('chess_' + roomId).emit('chess_state', { fen, lastMove, gameOver, winnerName });
    if (gameOver) delete chessRooms[roomId];
  });

  socket.on('chess_resign', ({ roomId }) => {
    const room = chessRooms[roomId];
    if (!room) return;
    const idx = room.players.findIndex((p) => p.id === socket.id);
    if (idx !== -1) {
      const loser = room.players[idx].name;
      const winner = room.players[1 - idx]?.name || 'Raqib';
      io.to('chess_' + roomId).emit('chess_game_over', { message: `🏳️ ${loser} taslim boʻldi! Gʻolib: ${winner}` });
      delete chessRooms[roomId];
    }
  });

  // --- SHASHKA ---
  socket.on('checkers_get_lobbies', () => socket.emit('checkers_lobbies_list', getCheckersLobbies()));

  socket.on('checkers_create_room', ({ name, isPublic, userId }) => {
    const roomId = generateId(checkersRooms);
    checkersRooms[roomId] = {
      id: roomId, isPublic: Boolean(isPublic), started: false,
      players: [{ id: socket.id, userId: userId || null, name: name || "O'yinchi 1" }]
    };
    socket.join('checkers_' + roomId);
    socket.emit('checkers_room_created', { roomId, isPublic: Boolean(isPublic) });
    if (isPublic) io.emit('checkers_lobbies_list', getCheckersLobbies());
  });

  socket.on('checkers_join_room', ({ roomId, name, userId }) => {
    const room = checkersRooms[roomId];
    if (!room) return socket.emit('checkers_error', 'Bunday shashka xonasi topilmadi!');
    if (userId && room.players.some((p) => p.userId === userId)) {
      return socket.emit('checkers_error', "Oʻz xonangga oʻzing kira olmaysan! Havolani doʻstingga yubor 😂");
    }
    if (room.players.length >= 2 || room.started) return socket.emit('checkers_error', "Xona to'lib bo'lgan!");

    room.players.push({ id: socket.id, userId: userId || null, name: name || "O'yinchi 2" });
    room.started = true;
    socket.join('checkers_' + roomId);
    io.emit('checkers_lobbies_list', getCheckersLobbies());

    const p0White = Math.random() < 0.5;
    io.to(room.players[0].id).emit('checkers_start', { roomId, color: p0White ? 'w' : 'b', oppName: room.players[1].name });
    io.to(room.players[1].id).emit('checkers_start', { roomId, color: p0White ? 'b' : 'w', oppName: room.players[0].name });
  });

  socket.on('checkers_find_random', ({ name, userId }) => {
    const cleanName = name || "O'yinchi";
    if (waitingCheckersRandom && waitingCheckersRandom.id !== socket.id && io.sockets.sockets.get(waitingCheckersRandom.id)) {
      if (userId && waitingCheckersRandom.userId === userId) {
        waitingCheckersRandom = { id: socket.id, userId: userId || null, name: cleanName, socket };
        return socket.emit('checkers_searching');
      }
      const p1 = waitingCheckersRandom;
      waitingCheckersRandom = null;
      const roomId = generateId(checkersRooms);
      checkersRooms[roomId] = {
        id: roomId, isPublic: false, started: true,
        players: [
          { id: p1.id, userId: p1.userId, name: p1.name },
          { id: socket.id, userId: userId || null, name: cleanName }
        ]
      };
      p1.socket.join('checkers_' + roomId);
      socket.join('checkers_' + roomId);

      const p0White = Math.random() < 0.5;
      io.to(p1.id).emit('checkers_start', { roomId, color: p0White ? 'w' : 'b', oppName: cleanName });
      io.to(socket.id).emit('checkers_start', { roomId, color: p0White ? 'b' : 'w', oppName: p1.name });
    } else {
      waitingCheckersRandom = { id: socket.id, userId: userId || null, name: cleanName, socket };
      socket.emit('checkers_searching');
    }
  });

  socket.on('checkers_cancel_search', () => {
    if (waitingCheckersRandom && waitingCheckersRandom.id === socket.id) waitingCheckersRandom = null;
  });

  socket.on('checkers_move', ({ roomId, board, turn, lastMove, gameOver, winnerName }) => {
    const room = checkersRooms[roomId];
    if (!room) return;
    io.to('checkers_' + roomId).emit('checkers_state', { board, turn, lastMove, gameOver, winnerName });
    if (gameOver) delete checkersRooms[roomId];
  });

  socket.on('checkers_resign', ({ roomId }) => {
    const room = checkersRooms[roomId];
    if (!room) return;
    const idx = room.players.findIndex((p) => p.id === socket.id);
    if (idx !== -1) {
      const loser = room.players[idx].name;
      const winner = room.players[1 - idx]?.name || 'Raqib';
      io.to('checkers_' + roomId).emit('checkers_game_over', { message: `🏳️ ${loser} taslim boʻldi! Gʻolib: ${winner}` });
      delete checkersRooms[roomId];
    }
  });
        // --- DENGIZ JANGI (BATTLESHIP) ---
  socket.on('bs_get_lobbies', () => socket.emit('bs_lobbies_list', getBsLobbies()));

  socket.on('bs_create_room', ({ name, isPublic, userId }) => {
    const roomId = generateId(bsRooms);
    bsRooms[roomId] = {
      id: roomId, isPublic: Boolean(isPublic), started: false, turn: 0,
      players: [{ id: socket.id, userId: userId || null, name: name || 'Kapitan 1', ships: null, shots: new Set(), alive: 10 }]
    };
    socket.join('bs_' + roomId);
    socket.emit('bs_room_created', { roomId, isPublic: Boolean(isPublic) });
    if (isPublic) io.emit('bs_lobbies_list', getBsLobbies());
  });

  socket.on('bs_join_room', ({ roomId, name, userId }) => {
    const room = bsRooms[roomId];
    if (!room) return socket.emit('bs_error', 'Bunday xona topilmadi!');
    if (userId && room.players.some((p) => p.userId === userId)) {
      return socket.emit('bs_error', "Oʻz xonangga oʻzing kira olmaysan! Havolani doʻstingga yubor 😂");
    }
    if (room.players.length >= 2 || room.started) return socket.emit('bs_error', "Xona to'lib bo'lgan!");

    room.players.push({ id: socket.id, userId: userId || null, name: name || 'Kapitan 2', ships: null, shots: new Set(), alive: 10 });
    room.started = true;
    socket.join('bs_' + roomId);
    io.emit('bs_lobbies_list', getBsLobbies());

    io.to(room.players[0].id).emit('bs_setup_phase', { roomId, oppName: room.players[1].name });
    io.to(room.players[1].id).emit('bs_setup_phase', { roomId, oppName: room.players[0].name });
  });

  socket.on('bs_find_random', ({ name, userId }) => {
    const cleanName = name || 'Kapitan';
    if (waitingBsRandom && waitingBsRandom.id !== socket.id && io.sockets.sockets.get(waitingBsRandom.id)) {
      if (userId && waitingBsRandom.userId === userId) {
        waitingBsRandom = { id: socket.id, userId: userId || null, name: cleanName, socket };
        return socket.emit('bs_searching');
      }
      const p1 = waitingBsRandom;
      waitingBsRandom = null;
      const roomId = generateId(bsRooms);
      bsRooms[roomId] = {
        id: roomId, isPublic: false, started: true, turn: 0,
        players: [
          { id: p1.id, userId: p1.userId, name: p1.name, ships: null, shots: new Set(), alive: 10 },
          { id: socket.id, userId: userId || null, name: cleanName, ships: null, shots: new Set(), alive: 10 }
        ]
      };
      p1.socket.join('bs_' + roomId);
      socket.join('bs_' + roomId);

      io.to(p1.id).emit('bs_setup_phase', { roomId, oppName: cleanName });
      io.to(socket.id).emit('bs_setup_phase', { roomId, oppName: p1.name });
    } else {
      waitingBsRandom = { id: socket.id, userId: userId || null, name: cleanName, socket };
      socket.emit('bs_searching');
    }
  });

  socket.on('bs_cancel_search', () => {
    if (waitingBsRandom && waitingBsRandom.id === socket.id) waitingBsRandom = null;
  });

  socket.on('bs_ready', ({ roomId, ships }) => {
    const room = bsRooms[roomId];
    if (!room) return;
    const player = room.players.find((p) => p.id === socket.id);
    if (!player) return;

    player.ships = ships.map((s) => ({ size: s.size, cells: s.cells, hits: 0, sunk: false }));
    player.alive = player.ships.length;

    if (room.players.length === 2 && room.players[0].ships && room.players[1].ships) {
      room.turn = Math.floor(Math.random() * 2);
      io.to(room.players[0].id).emit('bs_battle_start', { yourTurn: room.turn === 0 });
      io.to(room.players[1].id).emit('bs_battle_start', { yourTurn: room.turn === 1 });
    }
  });

  socket.on('bs_fire', ({ roomId, r, c }) => {
    const room = bsRooms[roomId];
    if (!room) return;
    const pIdx = room.players.findIndex((p) => p.id === socket.id);
    if (pIdx === -1 || room.turn !== pIdx) return;

    const shooter = room.players[pIdx];
    const targetPlayer = room.players[1 - pIdx];
    const key = `${r},${c}`;
    if (shooter.shots.has(key)) return;
    shooter.shots.add(key);

    const hitShip = targetPlayer.ships.find((s) => s.cells.some((sc) => sc.r === r && sc.c === c));
    let result = 'miss';
    let sunkCells = null;
    let gameOver = false;
    let winnerName = null;

    if (hitShip) {
      hitShip.hits++;
      if (hitShip.hits >= hitShip.size) {
        hitShip.sunk = true;
        targetPlayer.alive--;
        result = 'sunk';
        sunkCells = hitShip.cells;
        if (targetPlayer.alive <= 0) {
          gameOver = true;
          winnerName = shooter.name;
        }
      } else {
        result = 'hit';
      }
    } else {
      room.turn = 1 - pIdx;
    }

    io.to(shooter.id).emit('bs_shot_result', { shooterIsYou: true, r, c, result, sunkCells, gameOver, winnerName });
    io.to(targetPlayer.id).emit('bs_shot_result', { shooterIsYou: false, r, c, result, sunkCells, gameOver, winnerName });

    if (gameOver) delete bsRooms[roomId];
  });

  socket.on('bs_resign', ({ roomId }) => {
    const room = bsRooms[roomId];
    if (!room) return;
    const idx = room.players.findIndex((p) => p.id === socket.id);
    if (idx !== -1) {
      const loser = room.players[idx].name;
      const winner = room.players[1 - idx]?.name || 'Raqib';
      io.to('bs_' + roomId).emit('bs_game_over', { message: `🏳️ ${loser} taslim boʻldi! Gʻolib: ${winner}` });
      delete bsRooms[roomId];
    }
  });

  // --- JOSUS (SPY) ---
  socket.on('spy_get_lobbies', () => socket.emit('spy_lobbies_list', getSpyLobbies()));

  socket.on('spy_create_room', ({ name, isPublic, userId }) => {
    const roomId = generateId(spyRooms);
    spyRooms[roomId] = {
      id: roomId, isPublic: Boolean(isPublic), started: false, hostId: socket.id,
      location: '', spyIds: [], votes: {},
      players: [{ id: socket.id, userId: userId || null, name: name || 'Host' }]
    };
    socket.join('spy_' + roomId);
    io.to('spy_' + roomId).emit('spy_lobby_update', {
      roomId, hostId: spyRooms[roomId].hostId, players: spyRooms[roomId].players
    });
    if (isPublic) io.emit('spy_lobbies_list', getSpyLobbies());
  });

  socket.on('spy_join_room', ({ roomId, name, userId }) => {
    const room = spyRooms[roomId];
    if (!room) return socket.emit('spy_error', 'Bunday Josus xonasi topilmadi!');
    if (userId && room.players.some((p) => p.userId === userId)) {
      return socket.emit('spy_error', "Bu xonaga allaqachon kirgansan! Havolani doʻstlaringga yubor 😂");
    }
    if (room.started) return socket.emit('spy_error', "Oʻyin allaqachon boshlanib boʻlgan!");
    if (room.players.length >= 8) return socket.emit('spy_error', "Xona toʻlgan (maksimum 8 kishi)!");

    room.players.push({ id: socket.id, userId: userId || null, name: name || 'Agent' });
    socket.join('spy_' + roomId);
    io.emit('spy_lobbies_list', getSpyLobbies());
    io.to('spy_' + roomId).emit('spy_lobby_update', {
      roomId, hostId: room.hostId, players: room.players
    });
  });

  socket.on('spy_start_game', ({ roomId, locations }) => {
    const room = spyRooms[roomId];
    if (!room || room.hostId !== socket.id || room.players.length < 3) return;

    room.started = true;
    room.votes = {};
    room.location = locations[Math.floor(Math.random() * locations.length)];
    const spyCount = room.players.length >= 7 ? 2 : 1;

    const shuffled = [...room.players].sort(() => Math.random() - 0.5);
    room.spyIds = shuffled.slice(0, spyCount).map((p) => p.id);

    io.emit('spy_lobbies_list', getSpyLobbies());
    room.players.forEach((p) => {
      const isSpy = room.spyIds.includes(p.id);
      io.to(p.id).emit('spy_game_started', {
        isSpy,
        location: isSpy ? null : room.location,
        players: room.players
      });
    });
  });

  socket.on('spy_vote', ({ roomId, targetId }) => {
    const room = spyRooms[roomId];
    if (!room || !room.started) return;
    room.votes[socket.id] = targetId;
    io.to('spy_' + roomId).emit('spy_votes_update', { players: room.players, votes: room.votes });
  });

  socket.on('spy_guess_location', ({ roomId, location }) => {
    const room = spyRooms[roomId];
    if (!room || !room.started || !room.spyIds.includes(socket.id)) return;
    const spyPlayer = room.players.find((p) => p.id === socket.id);
    const won = location === room.location;
    const msg = won
      ? `🕵️ JOSUS (${spyPlayer?.name}) joyni toʻgʻri topdi: ${room.location}! Josus gʻolib!`
      : `🎉 JOSUS (${spyPlayer?.name}) adashdi ("${location}" dedi)! Asl joy: ${room.location}. Tinch aholi gʻolib!`;
    io.to('spy_' + roomId).emit('spy_round_over', { message: msg });
    delete spyRooms[roomId];
  });

  socket.on('spy_reveal_all', ({ roomId }) => {
    const room = spyRooms[roomId];
    if (!room || room.hostId !== socket.id) return;
    const spyNames = room.players.filter((p) => room.spyIds.includes(p.id)).map((p) => p.name).join(', ');
    io.to('spy_' + roomId).emit('spy_round_over', {
      message: `🛑 Raund tugadi!\n🕵️ Josus: ${spyNames}\n📍 Yashirin joy: ${room.location}`
    });
    delete spyRooms[roomId];
  });

  // --- UZILISHNI TOZALASH ---
  socket.on('disconnect', () => {
    if (waitingRandom && waitingRandom.id === socket.id) waitingRandom = null;
    if (waitingChessRandom && waitingChessRandom.id === socket.id) waitingChessRandom = null;
    if (waitingCheckersRandom && waitingCheckersRandom.id === socket.id) waitingCheckersRandom = null;
    if (waitingBsRandom && waitingBsRandom.id === socket.id) waitingBsRandom = null;

    for (const [id, room] of Object.entries(rooms)) {
      const idx = room.players.findIndex((p) => p.id === socket.id);
      if (idx !== -1) {
        const other = room.players[1 - idx];
        if (other) io.to(other.id).emit('opponent_left', "Raqib o'yindan chiqib ketdi.");
        delete rooms[id];
        io.emit('lobbies_list', getPublicLobbies());
      }
    }

    for (const [id, room] of Object.entries(chessRooms)) {
      const idx = room.players.findIndex((p) => p.id === socket.id);
      if (idx !== -1) {
        const other = room.players[1 - idx];
        if (other) io.to(other.id).emit('chess_game_over', { message: "Raqib o'yindan chiqib ketdi — sen gʻolibsan!" });
        delete chessRooms[id];
        io.emit('chess_lobbies_list', getChessLobbies());
      }
    }

    for (const [id, room] of Object.entries(checkersRooms)) {
      const idx = room.players.findIndex((p) => p.id === socket.id);
      if (idx !== -1) {
        const other = room.players[1 - idx];
        if (other) io.to(other.id).emit('checkers_game_over', { message: "Raqib o'yindan chiqib ketdi — sen gʻolibsan!" });
        delete checkersRooms[id];
        io.emit('checkers_lobbies_list', getCheckersLobbies());
      }
    }

    for (const [id, room] of Object.entries(bsRooms)) {
      const idx = room.players.findIndex((p) => p.id === socket.id);
      if (idx !== -1) {
        const other = room.players[1 - idx];
        if (other) io.to(other.id).emit('bs_game_over', { message: "Raqib o'yindan chiqib ketdi — sen gʻolibsan!" });
        delete bsRooms[id];
        io.emit('bs_lobbies_list', getBsLobbies());
      }
    }

    for (const [id, room] of Object.entries(spyRooms)) {
      const idx = room.players.findIndex((p) => p.id === socket.id);
      if (idx !== -1) {
        room.players.splice(idx, 1);
        if (room.players.length === 0) {
          delete spyRooms[id];
        } else {
          if (room.hostId === socket.id) room.hostId = room.players[0].id;
          io.to('spy_' + id).emit('spy_lobby_update', {
            roomId: id, hostId: room.hostId, players: room.players
          });
        }
        io.emit('spy_lobbies_list', getSpyLobbies());
      }
    }
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, async () => {
  console.log(`Server ${PORT}-portda ishga tushdi`);
  if (BOT_TOKEN) {
    try {
      const data = await telegramApi('setWebhook', { url: `${APP_URL}/webhook` });
      console.log('Webhook holati:', data.ok ? 'Ulandi (OK)' : data.description);
    } catch (e) {
      console.error('Webhook ulashda xato:', e.message);
    }
  }
});
                       
