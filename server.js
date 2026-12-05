const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

const BOT_TOKEN = process.env.BOT_TOKEN || '';
const APP_URL = 'https://rus-ruletkasi.onrender.com';

// cron-job.org uchun ping nuqtasi
app.get('/ping', (req, res) => {
  res.status(200).send('OK');
});

// Telegram Bot API ga xabar yuborish
async function sendTelegramMessage(chatId, text, replyMarkup = null) {
  if (!BOT_TOKEN) return;
  try {
    const body = {
      chat_id: chatId,
      text,
      parse_mode: 'HTML'
    };
    if (replyMarkup) body.reply_markup = replyMarkup;

    await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
  } catch (err) {
    console.error('Telegram xabar xatosi:', err.message);
  }
}

// Telegram Webhook (/start va /help javoblari)
app.post('/webhook', async (req, res) => {
  res.sendStatus(200);
  const msg = req.body?.message;
  if (!msg || !msg.text) return;

  const chatId = msg.chat.id;
  const firstName = msg.from?.first_name || "Do'stim";
  const text = msg.text.trim();

  if (text.startsWith('/start') || text.startsWith('/help')) {
    const welcomeText =
      `🔫 <b>Assalomu alaykum, ${firstName}!</b>\n\n` +
      `<b>Taktik Rus Ruletkasi 3D</b> oʻyiniga xush kelibsan!\n\n` +
      `🎯 <b>Qisqacha qoidalar:</b>\n` +
      `• Barabanga <b>🔴 Haqiqiy</b> va <b>🔵 Boʻsh</b> oʻqlar aralashtiriladi.\n` +
      `• <b>Oʻzingga otib</b> boʻsh oʻq chiqsa — joning ketmaydi va <b>yana sen yurasan!</b>\n` +
      `• <b>🔍 Lupa</b>, <b>⚡ Energetik</b> va <b>⛓️ Kishan</b> buyumlaridan aqlli foydalan.\n\n` +
      `👇 Boshlash uchun quyidagi tugmani bos:`;

    const keyboard = {
      inline_keyboard: [
        [{ text: '🎮 Oʻyinni boshlash (3D)', web_app: { url: APP_URL } }],
        [{ text: '📤 Doʻstni 1v1 ga chaqirish', switch_inline_query: "Rus ruletkasi 3D da 1v1 o'ynaymizmi? 🔫" }]
      ]
    };

    await sendTelegramMessage(chatId, welcomeText, keyboard);
  }
});

// ================= O'YIN XONALARI VA LOGIKASI =================
const rooms = {};
let waitingRandom = null;

function generateRoomId() {
  let id;
  do {
    id = Math.floor(1000 + Math.random() * 9000).toString();
  } while (rooms[id]);
  return id;
}

function loadMagazin(room) {
  const total = Math.floor(Math.random() * 3) + 4; // 4..6 ta o'q
  const live = Math.floor(total / 2);
  const shells = [...Array(live).fill(1), ...Array(total - live).fill(0)];
  for (let i = shells.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [shells[i], shells[j]] = [shells[j], shells[i]];
  }
  room.magazin = shells;

  room.players.forEach((p) => {
    if (p.items.length < 3) {
      p.items.push(Math.floor(Math.random() * 3) + 1);
    }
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

io.on('connection', (socket) => {
  socket.emit('lobbies_list', getPublicLobbies());

  socket.on('get_lobbies', () => {
    socket.emit('lobbies_list', getPublicLobbies());
  });

  socket.on('create_room', ({ name, isPublic }) => {
    const roomId = generateRoomId();
    rooms[roomId] = {
      id: roomId,
      isPublic: Boolean(isPublic),
      started: false,
      turn: 0,
      magazin: [],
      players: [{ id: socket.id, name: name || "O'yinchi 1", hp: 3, items: [], cuffed: false }]
    };
    socket.join(roomId);
    socket.emit('room_created', { roomId, isPublic: Boolean(isPublic) });
    if (isPublic) io.emit('lobbies_list', getPublicLobbies());
  });

  socket.on('join_room', ({ roomId, name }) => {
    const room = rooms[roomId];
    if (!room) return socket.emit('error_msg', 'Bunday xona topilmadi!');
    if (room.players.length >= 2 || room.started) return socket.emit('error_msg', "Xona to'lib bo'lgan!");

    room.players.push({ id: socket.id, name: name || "O'yinchi 2", hp: 3, items: [], cuffed: false });
    room.started = true;
    room.turn = Math.floor(Math.random() * 2);
    socket.join(roomId);
    io.emit('lobbies_list', getPublicLobbies());

    loadMagazin(room);
    broadcastState(room, `O'yin boshlandi! Birinchi yurish: ${room.players[room.turn].name}`);
  });

  socket.on('find_random', ({ name }) => {
    const cleanName = name || "O'yinchi";
    if (waitingRandom && waitingRandom.id !== socket.id && io.sockets.sockets.get(waitingRandom.id)) {
      const p1 = waitingRandom;
      waitingRandom = null;

      const roomId = generateRoomId();
      rooms[roomId] = {
        id: roomId,
        isPublic: false,
        started: true,
        turn: Math.floor(Math.random() * 2),
        magazin: [],
        players: [
          { id: p1.id, name: p1.name, hp: 3, items: [], cuffed: false },
          { id: socket.id, name: cleanName, hp: 3, items: [], cuffed: false }
        ]
      };
      p1.socket.join(roomId);
      socket.join(roomId);

      loadMagazin(rooms[roomId]);
      broadcastState(rooms[roomId], `Raqib topildi! Birinchi yurish: ${rooms[roomId].players[rooms[roomId].turn].name}`);
    } else {
      waitingRandom = { id: socket.id, name: cleanName, socket };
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
      const isLive = room.magazin[room.magazin.length - 1] === 1;
      socket.emit('lupa_result', { isLive });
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

    // Noyob socket.id yuboriladi — shunda har bir telefon qurolni to'g'ri tomonga qaratadi
    io.to(roomId).emit('shot_animation', {
      isLive,
      target,
      shooterId: socket.id,
      shooterName: shooter.name
    });

    let keepTurn = false;
    let log = '';

    if (target === 'opponent') {
      if (isLive) {
        opp.hp--;
        log = `💥 BOOM! ${shooter.name} raqibga haqiqiy o'q uzdi (-1 jon)!`;
      } else {
        log = `💨 Chiq! ${shooter.name} raqibga bo'sh o'q otdi.`;
      }
    } else {
      if (isLive) {
        shooter.hp--;
        log = `💥 BOOM! ${shooter.name} o'zini otib qo'ydi (-1 jon)!`;
      } else {
        keepTurn = true;
        log = `😎 Chiq! ${shooter.name} o'ziga bo'sh o'q otdi — yana yuradi!`;
      }
    }

    if (shooter.hp <= 0 || opp.hp <= 0) {
      const winner = shooter.hp > 0 ? shooter.name : opp.name;
      broadcastState(room, log);
      io.to(roomId).emit('game_over', { winnerName: winner });
      delete rooms[roomId];
      return;
    }

    if (!keepTurn) {
      if (opp.cuffed) {
        opp.cuffed = false;
        log += ` (${opp.name} kishanda, yana ${shooter.name} yuradi!)`;
      } else {
        room.turn = 1 - pIdx;
      }
    }

    if (room.magazin.length === 0) {
      loadMagazin(room);
      log += ' | 🔄 Yangi baraban oʻqlandi!';
    }

    broadcastState(room, log);
  });

  socket.on('disconnect', () => {
    if (waitingRandom && waitingRandom.id === socket.id) waitingRandom = null;
    for (const [id, room] of Object.entries(rooms)) {
      const idx = room.players.findIndex((p) => p.id === socket.id);
      if (idx !== -1) {
        const other = room.players[1 - idx];
        if (other) io.to(other.id).emit('opponent_left', "Raqib o'yindan chiqib ketdi.");
        delete rooms[id];
        io.emit('lobbies_list', getPublicLobbies());
      }
    }
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, async () => {
  console.log(`Server ${PORT}-portda ishga tushdi`);
  if (BOT_TOKEN) {
    try {
      const res = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/setWebhook?url=${APP_URL}/webhook`);
      const data = await res.json();
      console.log('Webhook holati:', data.description);
    } catch (e) {
      console.error('Webhook ulashda xato:', e.message);
    }
  }
});
