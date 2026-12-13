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
      `🎭 <b>Mafiya (4–10 kishi)</b> — Tun/Tong grafik sahna va titullar.\n` +
      `🃏 <b>UNO Kartalar</b> — Doʻstlar bilan xona yoki 1–3 botga qarshi.\n\n` +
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

// ================= 5. MAFIYA (4-10 KISHI) =================
const mafiaRooms = {};
function getMafiaLobbies() {
  return Object.values(mafiaRooms)
    .filter((r) => r.isPublic && !r.started && r.players.length < 10)
    .map((r) => ({ roomId: r.id, hostName: r.players[0]?.name || 'Host', count: r.players.length }));
}

function publicMafiaPlayers(room, revealAll = false) {
  return room.players.map((p) => ({
    id: p.id,
    name: p.name,
    alive: p.alive,
    role: (!p.alive || revealAll) ? p.role : null
  }));
}

function beginMafiaNightOne(roomId) {
  const room = mafiaRooms[roomId];
  if (!room) return;
  room.phase = 'night';
  room.round = 1;
  room.nightActions = { mafiaVotes: {}, doctorTarget: null, detectiveDone: false, doctorDone: false };

  const mafiaIds = room.players.filter((p) => p.role === 'mafia').map((p) => p.id);
  const pubPlayers = publicMafiaPlayers(room, false);

  room.players.forEach((p) => {
    io.to(p.id).emit('mafia_game_started', {
      myRole: p.role,
      allies: p.role === 'mafia' ? mafiaIds : [],
      players: pubPlayers,
      round: 1,
      duration: 30
    });
  });
  room.timer = setTimeout(() => resolveMafiaNight(roomId), 30000);
}

function buildMafiaAwards(room, winner) {
  return room.players.map((p) => {
    let title = '🛡️ Omon Qolgan Qahramon';
    let badge = '🏅';
    let desc = 'Shahar sinovlaridan mardona oʻtdi';

    if (p.role === 'doctor' && p.saves > 0) {
      title = '👑 Afsonaviy Xaloskor';
      badge = '💉';
      desc = `Tunda ${p.saves} marta odam hayotini saqlab qoldi`;
    } else if (p.role === 'detective' && p.checksFound > 0) {
      title = '🦅 Sherlok Xolms';
      badge = '🔍';
      desc = `Tunda ${p.checksFound} ta Mafiyani fosh qildi`;
    } else if (p.role === 'mafia' && p.votesReceived === 0 && winner === 'mafia') {
      title = '🎭 Soya Ustasi';
      badge = '🕶️';
      desc = 'Birorta shubha va ovoz olmasdan gʻalaba qozondi';
    } else if (p.role === 'mafia' && p.kills > 0) {
      title = '🎯 Snayper Oʻqchi';
      badge = '🔪';
      desc = `Tunda ${p.kills} ta nishonni aniq yoʻq qildi`;
    } else if (p.correctVotes > 0) {
      title = '🧠 Temir Mantiq';
      badge = '⚖️';
      desc = `Mafiyaga qarshi ${p.correctVotes} marta aniq ovoz berdi`;
    } else if (!p.alive) {
      title = '🕯️ Fidoyi Shaharlik';
      badge = '🪦';
      desc = 'Jamoasi uchun maydonda kurashdi';
    }
    return { name: p.name, role: p.role, title, badge, desc };
  });
}

function checkMafiaWin(room) {
  const aliveMafia = room.players.filter((p) => p.alive && p.role === 'mafia').length;
  const aliveTown = room.players.filter((p) => p.alive && p.role !== 'mafia').length;
  if (aliveMafia === 0) return 'town';
  if (aliveMafia >= aliveTown) return 'mafia';
  return null;
}

function resolveMafiaNight(roomId) {
  const room = mafiaRooms[roomId];
  if (!room || room.phase !== 'night') return;
  clearTimeout(room.timer);

  const tally = {};
  Object.values(room.nightActions.mafiaVotes).forEach((tid) => {
    tally[tid] = (tally[tid] || 0) + 1;
  });
  let victimId = null;
  let maxV = 0;
  for (const [tid, cnt] of Object.entries(tally)) {
    if (cnt > maxV) { maxV = cnt; victimId = tid; }
  }

  let event = null;
  if (victimId) {
    const victim = room.players.find((p) => p.id === victimId);
    if (victim && victim.alive) {
      if (room.nightActions.doctorTarget === victimId) {
        const doc = room.players.find((p) => p.role === 'doctor' && p.alive);
        if (doc) doc.saves++;
        event = { type: 'saved', targetId: victim.id, targetName: victim.name };
      } else {
        victim.alive = false;
        room.players.filter((p) => p.role === 'mafia' && p.alive).forEach((m) => m.kills++);
        event = { type: 'killed', targetId: victim.id, targetName: victim.name, targetRole: victim.role };
      }
    }
  }

  const winner = checkMafiaWin(room);
  if (winner) {
    io.to('mafia_' + roomId).emit('mafia_game_ended', {
      winner,
      players: publicMafiaPlayers(room, true),
      awards: buildMafiaAwards(room, winner)
    });
    delete mafiaRooms[roomId];
    return;
  }

  room.phase = 'day';
  room.dayVotes = {};
  io.to('mafia_' + roomId).emit('mafia_phase_update', {
    phase: 'day',
    round: room.round,
    duration: 50,
    players: publicMafiaPlayers(room, false),
    event
  });
  room.timer = setTimeout(() => resolveMafiaDay(roomId), 50000);
}

function resolveMafiaDay(roomId) {
  const room = mafiaRooms[roomId];
  if (!room || room.phase !== 'day') return;
  clearTimeout(room.timer);

  const tally = {};
  Object.entries(room.dayVotes).forEach(([voterId, tid]) => {
    if (tid !== 'skip') {
      tally[tid] = (tally[tid] || 0) + 1;
      const target = room.players.find((p) => p.id === tid);
      const voter = room.players.find((p) => p.id === voterId);
      if (target) target.votesReceived++;
      if (target && voter && target.role === 'mafia') voter.correctVotes++;
    }
  });

  let exiledId = null;
  let maxV = 0;
  let isTie = false;
  for (const [tid, cnt] of Object.entries(tally)) {
    if (cnt > maxV) { maxV = cnt; exiledId = tid; isTie = false; }
    else if (cnt === maxV && cnt > 0) { isTie = true; }
  }

  let event = { type: 'tie' };
  if (exiledId && !isTie) {
    const exiled = room.players.find((p) => p.id === exiledId);
    if (exiled && exiled.alive) {
      exiled.alive = false;
      event = { type: 'exiled', targetId: exiled.id, targetName: exiled.name, targetRole: exiled.role };
    }
  }

  const winner = checkMafiaWin(room);
  if (winner) {
    io.to('mafia_' + roomId).emit('mafia_game_ended', {
      winner,
      players: publicMafiaPlayers(room, true),
      awards: buildMafiaAwards(room, winner)
    });
    delete mafiaRooms[roomId];
    return;
  }

  room.round++;
  room.phase = 'night';
  room.nightActions = { mafiaVotes: {}, doctorTarget: null, detectiveDone: false, doctorDone: false };
  io.to('mafia_' + roomId).emit('mafia_phase_update', {
    phase: 'night',
    round: room.round,
    duration: 30,
    players: publicMafiaPlayers(room, false),
    event
  });
  room.timer = setTimeout(() => resolveMafiaNight(roomId), 30000);
}

// ================= 6. UNO KARTALAR (2-4 KISHI + BOT) =================
const unoRooms = {};
const UNO_COL = ['red', 'yellow', 'green', 'blue'];
const UNO_CN = { red: 'Qizil', yellow: 'Sariq', green: 'Yashil', blue: "Ko'k" };

function unoShuffle(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.random() * (i + 1) | 0;
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function unoMkDeck() {
  let id = 0;
  const d = [], add = (c, v) => d.push({ id: id++, c, v });
  UNO_COL.forEach(c => {
    add(c, '0');
    for (let i = 1; i <= 9; i++) { add(c, '' + i); add(c, '' + i); }
    ['skip', 'rev', 'd2'].forEach(v => { add(c, v); add(c, v); });
  });
  for (let i = 0; i < 4; i++) { add('w', 'wild'); add('w', 'w4'); }
  return unoShuffle(d);
}

class UnoGame {
  constructor(seats) {
    this.P = seats.map(s => ({ name: s.name, bot: !!s.bot, hand: [] }));
    this.deck = unoMkDeck(); this.discard = []; this.cur = 0; this.dir = 1;
    this.drawn = false; this.drawnId = -1; this.over = false; this.winner = -1;
    this.P.forEach(p => { for (let i = 0; i < 7; i++) p.hand.push(this.deck.pop()); });
    let t;
    for (;;) { t = this.deck.pop(); if (t.c === 'w' || isNaN(t.v)) this.deck.unshift(t); else break; }
    this.discard.push(t); this.top = t; this.color = t.c; this.msg = this.P[0].name + ' boshlaydi';
  }
  nxt(f, s = 1) { const n = this.P.length; return ((f + this.dir * s) % n + n) % n; }
  can(c) { return c.c === 'w' || c.c === this.color || c.v === this.top.v; }
  take(pi, k) {
    for (let i = 0; i < k; i++) {
      if (!this.deck.length) { const t = this.discard.pop(); this.deck = unoShuffle(this.discard); this.discard = [t]; }
      if (!this.deck.length) break;
      this.P[pi].hand.push(this.deck.pop());
    }
  }
  play(pi, id, col) {
    if (this.over || pi !== this.cur) return "Hozir sizning navbatingiz emas";
    const p = this.P[pi], c = p.hand.find(x => x.id === id);
    if (!c) return "Bunday karta yo'q";
    if (this.drawn && id !== this.drawnId) return "Faqat olingan kartani tashlash mumkin";
    if (!this.can(c)) return "Rang yoki raqam mos kelmaydi";
    if (c.c === 'w' && !UNO_COL.includes(col)) return "Rang tanlang";
    p.hand.splice(p.hand.indexOf(c), 1); this.discard.push(c); this.top = c;
    this.color = c.c === 'w' ? col : c.c; this.drawn = false;
    let skip = 0, m = p.name + ': ';
    if (c.v === 'skip') { skip = 1; m += "keyingisi yurishni o'tkazadi"; }
    else if (c.v === 'rev') { this.dir *= -1; if (this.P.length === 2) skip = 1; m += "yo'nalish o'zgardi"; }
    else if (c.v === 'd2') { const v = this.nxt(pi); this.take(v, 2); skip = 1; m += this.P[v].name + ' 2 ta karta oladi'; }
    else if (c.v === 'w4') { const v = this.nxt(pi); this.take(v, 4); skip = 1; m += this.P[v].name + ' 4 ta karta oladi, rang: ' + UNO_CN[this.color]; }
    else if (c.v === 'wild') m += 'rang: ' + UNO_CN[this.color];
    else m += UNO_CN[this.color] + ' ' + c.v;
    if (!p.hand.length) { this.over = true; this.winner = pi; this.msg = p.name + ' yutdi!'; return true; }
    if (p.hand.length === 1) m = p.name + ': UNO! 🔥 ' + m.split(': ')[1];
    this.msg = m; this.cur = this.nxt(pi, 1 + skip); return true;
  }
  draw(pi) {
    if (this.over || pi !== this.cur) return "Hozir sizning navbatingiz emas";
    if (this.drawn) return "Karta olgansiz: uni tashlang yoki o'tkazing";
    if (this.P[pi].hand.some(c => this.can(c))) return "Sizda tashlash mumkin bo'lgan karta bor";
    this.take(pi, 1); const h = this.P[pi].hand, c = h[h.length - 1];
    if (c && this.can(c)) { this.drawn = true; this.drawnId = c.id; this.msg = "Karta oldingiz, uni tashlashingiz mumkin"; }
    else { this.msg = this.P[pi].name + " karta oldi, yurish o'tdi"; this.cur = this.nxt(pi); }
    return true;
  }
  pass(pi) {
    if (this.over || pi !== this.cur || !this.drawn) return "O'tkazib bo'lmaydi";
    this.drawn = false; this.msg = this.P[pi].name + " yurishni o'tkazdi"; this.cur = this.nxt(pi); return true;
  }
  bot() {
    const pi = this.cur, p = this.P[pi]; if (this.over || !p.bot) return;
    let opts = p.hand.filter(c => this.can(c));
    if (!opts.length) {
      this.take(pi, 1); const c = p.hand[p.hand.length - 1];
      if (c && this.can(c)) opts = [c];
      else { this.msg = p.name + " karta oldi, yurish o'tdi"; this.cur = this.nxt(pi); return; }
    }
    const plain = opts.filter(c => c.c !== 'w'), act = plain.filter(c => isNaN(c.v)), wl = opts.filter(c => c.v === 'wild');
    const pool = plain.length ? (act.length && Math.random() < 0.6 ? act : plain) : (wl.length ? wl : opts);
    const c = pool[Math.random() * pool.length | 0]; let col;
    if (c.c === 'w') {
      const k = { red: 0, yellow: 0, green: 0, blue: 0 };
      p.hand.forEach(x => { if (x.c !== 'w') k[x.c]++; });
      col = UNO_COL.slice().sort((a, b) => k[b] - k[a])[0];
    }
    this.play(pi, c.id, col);
  }
  view(pi) {
    return {
      me: pi, players: this.P.map(p => ({ name: p.name, bot: p.bot, n: p.hand.length })),
      hand: this.P[pi].hand, top: this.top, color: this.color, dir: this.dir, cur: this.cur,
      drawn: this.drawn, drawnId: this.drawnId, deck: this.deck.length, msg: this.msg, over: this.over, winner: this.winner
    };
  }
}

function pushUnoLobby(room) {
  room.seats.forEach(s => {
    if (s.socketId) {
      io.to(s.socketId).emit('uno_room', {
        code: room.code,
        players: room.seats.map(x => x.name),
        host: s.socketId === room.hostId
      });
    }
  });
}

function pushUnoState(room) {
  if (!room.game) return;
  room.seats.forEach((s, i) => {
    if (s.socketId) io.to(s.socketId).emit('uno_state', room.game.view(i));
  });
}

function runUnoBots(code) {
  const room = unoRooms[code];
  if (!room || !room.game || room.game.over) return;
  if (!room.game.P[room.game.cur].bot) return;
  clearTimeout(room.botTimer);
  room.botTimer = setTimeout(() => {
    const r = unoRooms[code];
    if (!r || !r.game || r.game.over) return;
    r.game.bot();
    pushUnoState(r);
    runUnoBots(code);
  }, 1100);
}

function leaveUnoRoom(socket) {
  const code = socket.unoCode;
  if (!code) return;
  socket.unoCode = null;
  const room = unoRooms[code];
  if (!room) return;
  const idx = room.seats.findIndex(s => s.socketId === socket.id);
  if (idx === -1) return;
  if (!room.game) {
    room.seats.splice(idx, 1);
    if (!room.seats.length) {
      delete unoRooms[code];
      return;
    }
    if (room.hostId === socket.id) room.hostId = room.seats[0].socketId;
    pushUnoLobby(room);
  } else {
    room.seats[idx].bot = true;
    room.seats[idx].socketId = null;
    room.game.P[idx].bot = true;
    if (!room.seats.some(s => s.socketId)) {
      clearTimeout(room.botTimer);
      delete unoRooms[code];
      return;
    }
    pushUnoState(room);
    runUnoBots(code);
  }
}

io.on('connection', (socket) => {
  socket.emit('lobbies_list', getPublicLobbies());
  socket.emit('chess_lobbies_list', getChessLobbies());
  socket.emit('checkers_lobbies_list', getCheckersLobbies());
  socket.emit('bs_lobbies_list', getBsLobbies());
  socket.emit('mafia_lobbies_list', getMafiaLobbies());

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
    chessRooms[roomId] = { id: roomId, isPublic: Boolean(isPublic), started: false, players: [{ id: socket.id, userId: userId || null, name: name || "O'yinchi 1" }] };
    socket.join('chess_' + roomId);
    socket.emit('chess_room_created', { roomId, isPublic: Boolean(isPublic) });
    if (isPublic) io.emit('chess_lobbies_list', getChessLobbies());
  });
  socket.on('chess_join_room', ({ roomId, name, userId }) => {
    const room = chessRooms[roomId];
    if (!room) return socket.emit('chess_error', 'Bunday shaxmat xonasi topilmadi!');
    if (userId && room.players.some((p) => p.userId === userId)) return socket.emit('chess_error', "Oʻz xonangga oʻzing kira olmaysan! 😂");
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
      if (userId && waitingChessRandom.userId === userId) { waitingChessRandom = { id: socket.id, userId: userId || null, name: cleanName, socket }; return socket.emit('chess_searching'); }
      const p1 = waitingChessRandom; waitingChessRandom = null;
      const roomId = generateId(chessRooms);
      chessRooms[roomId] = { id: roomId, isPublic: false, started: true, players: [{ id: p1.id, userId: p1.userId, name: p1.name }, { id: socket.id, userId: userId || null, name: cleanName }] };
      p1.socket.join('chess_' + roomId); socket.join('chess_' + roomId);
      const p0White = Math.random() < 0.5;
      io.to(p1.id).emit('chess_start', { roomId, color: p0White ? 'w' : 'b', oppName: cleanName });
      io.to(socket.id).emit('chess_start', { roomId, color: p0White ? 'b' : 'w', oppName: p1.name });
    } else { waitingChessRandom = { id: socket.id, userId: userId || null, name: cleanName, socket }; socket.emit('chess_searching'); }
  });
  socket.on('chess_cancel_search', () => { if (waitingChessRandom && waitingChessRandom.id === socket.id) waitingChessRandom = null; });
  socket.on('chess_move', ({ roomId, fen, lastMove, gameOver, winnerName }) => {
    if (!chessRooms[roomId]) return;
    io.to('chess_' + roomId).emit('chess_state', { fen, lastMove, gameOver, winnerName });
    if (gameOver) delete chessRooms[roomId];
  });
  socket.on('chess_resign', ({ roomId }) => {
    const room = chessRooms[roomId]; if (!room) return;
    const idx = room.players.findIndex((p) => p.id === socket.id);
    if (idx !== -1) {
      io.to('chess_' + roomId).emit('chess_game_over', { message: `🏳️ ${room.players[idx].name} taslim boʻldi! Gʻolib: ${room.players[1 - idx]?.name || 'Raqib'}` });
      delete chessRooms[roomId];
    }
  });

  // --- SHASHKA ---
  socket.on('checkers_get_lobbies', () => socket.emit('checkers_lobbies_list', getCheckersLobbies()));
  socket.on('checkers_create_room', ({ name, isPublic, userId }) => {
    const roomId = generateId(checkersRooms);
    checkersRooms[roomId] = { id: roomId, isPublic: Boolean(isPublic), started: false, players: [{ id: socket.id, userId: userId || null, name: name || "O'yinchi 1" }] };
    socket.join('checkers_' + roomId);
    socket.emit('checkers_room_created', { roomId, isPublic: Boolean(isPublic) });
    if (isPublic) io.emit('checkers_lobbies_list', getCheckersLobbies());
  });
  socket.on('checkers_join_room', ({ roomId, name, userId }) => {
    const room = checkersRooms[roomId];
    if (!room) return socket.emit('checkers_error', 'Bunday shashka xonasi topilmadi!');
    if (userId && room.players.some((p) => p.userId === userId)) return socket.emit('checkers_error', "Oʻz xonangga oʻzing kira olmaysan! 😂");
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
      if (userId && waitingCheckersRandom.userId === userId) { waitingCheckersRandom = { id: socket.id, userId: userId || null, name: cleanName, socket }; return socket.emit('checkers_searching'); }
      const p1 = waitingCheckersRandom; waitingCheckersRandom = null;
      const roomId = generateId(checkersRooms);
      checkersRooms[roomId] = { id: roomId, isPublic: false, started: true, players: [{ id: p1.id, userId: p1.userId, name: p1.name }, { id: socket.id, userId: userId || null, name: cleanName }] };
      p1.socket.join('checkers_' + roomId); socket.join('checkers_' + roomId);
      const p0White = Math.random() < 0.5;
      io.to(p1.id).emit('checkers_start', { roomId, color: p0White ? 'w' : 'b', oppName: cleanName });
      io.to(socket.id).emit('checkers_start', { roomId, color: p0White ? 'b' : 'w', oppName: p1.name });
    } else { waitingCheckersRandom = { id: socket.id, userId: userId || null, name: cleanName, socket }; socket.emit('checkers_searching'); }
  });
  socket.on('checkers_cancel_search', () => { if (waitingCheckersRandom && waitingCheckersRandom.id === socket.id) waitingCheckersRandom = null; });
  socket.on('checkers_move', ({ roomId, board, turn, lastMove, gameOver, winnerName }) => {
    if (!checkersRooms[roomId]) return;
    io.to('checkers_' + roomId).emit('checkers_state', { board, turn, lastMove, gameOver, winnerName });
    if (gameOver) delete checkersRooms[roomId];
  });
  socket.on('checkers_resign', ({ roomId }) => {
    const room = checkersRooms[roomId]; if (!room) return;
    const idx = room.players.findIndex((p) => p.id === socket.id);
    if (idx !== -1) {
      io.to('checkers_' + roomId).emit('checkers_game_over', { message: `🏳️ ${room.players[idx].name} taslim boʻldi! Gʻolib: ${room.players[1 - idx]?.name || 'Raqib'}` });
      delete checkersRooms[roomId];
    }
  });

  // --- DENGIZ JANGI ---
  socket.on('bs_get_lobbies', () => socket.emit('bs_lobbies_list', getBsLobbies()));
  socket.on('bs_create_room', ({ name, isPublic, userId }) => {
    const roomId = generateId(bsRooms);
    bsRooms[roomId] = { id: roomId, isPublic: Boolean(isPublic), started: false, turn: 0, players: [{ id: socket.id, userId: userId || null, name: name || 'Kapitan 1', ships: null, shots: new Set(), alive: 10 }] };
    socket.join('bs_' + roomId);
    socket.emit('bs_room_created', { roomId, isPublic: Boolean(isPublic) });
    if (isPublic) io.emit('bs_lobbies_list', getBsLobbies());
  });
  socket.on('bs_join_room', ({ roomId, name, userId }) => {
    const room = bsRooms[roomId];
    if (!room) return socket.emit('bs_error', 'Bunday xona topilmadi!');
    if (userId && room.players.some((p) => p.userId === userId)) return socket.emit('bs_error', "Oʻz xonangga oʻzing kira olmaysan! 😂");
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
      if (userId && waitingBsRandom.userId === userId) { waitingBsRandom = { id: socket.id, userId: userId || null, name: cleanName, socket }; return socket.emit('bs_searching'); }
      const p1 = waitingBsRandom; waitingBsRandom = null;
      const roomId = generateId(bsRooms);
      bsRooms[roomId] = { id: roomId, isPublic: false, started: true, turn: 0, players: [{ id: p1.id, userId: p1.userId, name: p1.name, ships: null, shots: new Set(), alive: 10 }, { id: socket.id, userId: userId || null, name: cleanName, ships: null, shots: new Set(), alive: 10 }] };
      p1.socket.join('bs_' + roomId); socket.join('bs_' + roomId);
      io.to(p1.id).emit('bs_setup_phase', { roomId, oppName: cleanName });
      io.to(socket.id).emit('bs_setup_phase', { roomId, oppName: p1.name });
    } else { waitingBsRandom = { id: socket.id, userId: userId || null, name: cleanName, socket }; socket.emit('bs_searching'); }
  });
  socket.on('bs_cancel_search', () => { if (waitingBsRandom && waitingBsRandom.id === socket.id) waitingBsRandom = null; });
  socket.on('bs_ready', ({ roomId, ships }) => {
    const room = bsRooms[roomId]; if (!room) return;
    const player = room.players.find((p) => p.id === socket.id); if (!player) return;
    player.ships = ships.map((s) => ({ size: s.size, cells: s.cells, hits: 0, sunk: false }));
    player.alive = player.ships.length;
    if (room.players.length === 2 && room.players[0].ships && room.players[1].ships) {
      room.turn = Math.floor(Math.random() * 2);
      io.to(room.players[0].id).emit('bs_battle_start', { yourTurn: room.turn === 0 });
      io.to(room.players[1].id).emit('bs_battle_start', { yourTurn: room.turn === 1 });
    }
  });
  socket.on('bs_fire', ({ roomId, r, c }) => {
    const room = bsRooms[roomId]; if (!room) return;
    const pIdx = room.players.findIndex((p) => p.id === socket.id);
    if (pIdx === -1 || room.turn !== pIdx) return;
    const shooter = room.players[pIdx];
    const targetPlayer = room.players[1 - pIdx];
    const key = `${r},${c}`;
    if (shooter.shots.has(key)) return;
    shooter.shots.add(key);

    const hitShip = targetPlayer.ships.find((s) => s.cells.some((sc) => sc.r === r && sc.c === c));
    let result = 'miss', sunkCells = null, gameOver = false, winnerName = null;
    if (hitShip) {
      hitShip.hits++;
      if (hitShip.hits >= hitShip.size) {
        hitShip.sunk = true; targetPlayer.alive--; result = 'sunk'; sunkCells = hitShip.cells;
        if (targetPlayer.alive <= 0) { gameOver = true; winnerName = shooter.name; }
      } else result = 'hit';
    } else room.turn = 1 - pIdx;

    io.to(shooter.id).emit('bs_shot_result', { shooterIsYou: true, r, c, result, sunkCells, gameOver, winnerName });
    io.to(targetPlayer.id).emit('bs_shot_result', { shooterIsYou: false, r, c, result, sunkCells, gameOver, winnerName });
    if (gameOver) delete bsRooms[roomId];
  });
  socket.on('bs_resign', ({ roomId }) => {
    const room = bsRooms[roomId]; if (!room) return;
    const idx = room.players.findIndex((p) => p.id === socket.id);
    if (idx !== -1) {
      io.to('bs_' + roomId).emit('bs_game_over', { message: `🏳️ ${room.players[idx].name} taslim boʻldi! Gʻolib: ${room.players[1 - idx]?.name || 'Raqib'}` });
      delete bsRooms[roomId];
    }
  });

  // --- MAFIYA (4-10 KISHI + BRIEFING) ---
  socket.on('mafia_get_lobbies', () => socket.emit('mafia_lobbies_list', getMafiaLobbies()));

  socket.on('mafia_create_room', ({ name, isPublic, userId }) => {
    const roomId = generateId(mafiaRooms);
    mafiaRooms[roomId] = {
      id: roomId, isPublic: Boolean(isPublic), started: false, hostId: socket.id,
      phase: 'lobby', round: 1, timer: null, readyPlayers: new Set(),
      nightActions: { mafiaVotes: {}, doctorTarget: null, detectiveDone: false, doctorDone: false },
      dayVotes: {},
      players: [{ id: socket.id, userId: userId || null, name: name || 'Host', role: 'citizen', alive: true, saves: 0, checksFound: 0, kills: 0, correctVotes: 0, votesReceived: 0 }]
    };
    socket.join('mafia_' + roomId);
    io.to('mafia_' + roomId).emit('mafia_lobby_update', { roomId, hostId: socket.id, players: mafiaRooms[roomId].players });
    if (isPublic) io.emit('mafia_lobbies_list', getMafiaLobbies());
  });

  socket.on('mafia_join_room', ({ roomId, name, userId }) => {
    const room = mafiaRooms[roomId];
    if (!room) return socket.emit('mafia_error', 'Bunday Mafiya xonasi topilmadi!');
    if (userId && room.players.some((p) => p.userId === userId)) return socket.emit('mafia_error', "Bu xonaga allaqachon kirgansan! 😂");
    if (room.started) return socket.emit('mafia_error', "Oʻyin allaqachon boshlangan!");
    if (room.players.length >= 10) return socket.emit('mafia_error', "Xona toʻlgan (maksimum 10 kishi)!");

    room.players.push({ id: socket.id, userId: userId || null, name: name || 'Oʻyinchi', role: 'citizen', alive: true, saves: 0, checksFound: 0, kills: 0, correctVotes: 0, votesReceived: 0 });
    socket.join('mafia_' + roomId);
    io.emit('mafia_lobbies_list', getMafiaLobbies());
    io.to('mafia_' + roomId).emit('mafia_lobby_update', { roomId, hostId: room.hostId, players: room.players });
  });

  socket.on('mafia_start_game', ({ roomId }) => {
    const room = mafiaRooms[roomId];
    if (!room || room.hostId !== socket.id || room.players.length < 4) return;

    const n = room.players.length;
    const mCount = n >= 9 ? 3 : (n >= 6 ? 2 : 1);
    const rolesDeck = [
      ...Array(mCount).fill('mafia'),
      'detective',
      'doctor',
      ...Array(n - mCount - 2).fill('citizen')
    ].sort(() => Math.random() - 0.5);

    room.players.forEach((p, idx) => {
      p.role = rolesDeck[idx];
      p.alive = true;
    });
    room.started = true;
    room.phase = 'briefing';
    room.readyPlayers = new Set();

    io.emit('mafia_lobbies_list', getMafiaLobbies());
    const mafiaIds = room.players.filter((p) => p.role === 'mafia').map((p) => p.id);
    const pubPlayers = publicMafiaPlayers(room, false);

    room.players.forEach((p) => {
      io.to(p.id).emit('mafia_briefing', {
        myRole: p.role,
        allies: p.role === 'mafia' ? mafiaIds : [],
        players: pubPlayers,
        readyIds: []
      });
    });
  });

  socket.on('mafia_player_ready', ({ roomId }) => {
    const room = mafiaRooms[roomId];
    if (!room || room.phase !== 'briefing') return;
    if (!room.players.some((p) => p.id === socket.id)) return;

    room.readyPlayers.add(socket.id);
    const readyArr = Array.from(room.readyPlayers);
    io.to('mafia_' + roomId).emit('mafia_ready_update', { readyIds: readyArr });

    const allReady = room.players.every((p) => room.readyPlayers.has(p.id));
    if (allReady) {
      setTimeout(() => beginMafiaNightOne(roomId), 600);
    }
  });

  socket.on('mafia_night_action', ({ roomId, targetId }) => {
    const room = mafiaRooms[roomId];
    if (!room || room.phase !== 'night') return;
    const actor = room.players.find((p) => p.id === socket.id && p.alive);
    const target = room.players.find((p) => p.id === targetId && p.alive);
    if (!actor || !target) return;

    if (actor.role === 'mafia') {
      room.nightActions.mafiaVotes[actor.id] = targetId;
    } else if (actor.role === 'doctor') {
      room.nightActions.doctorTarget = targetId;
      room.nightActions.doctorDone = true;
    } else if (actor.role === 'detective' && !room.nightActions.detectiveDone) {
      room.nightActions.detectiveDone = true;
      const isMafia = target.role === 'mafia';
      if (isMafia) actor.checksFound++;
      socket.emit('mafia_detective_result', { targetId: target.id, targetName: target.name, isMafia });
    }

    const aliveMafias = room.players.filter((p) => p.alive && p.role === 'mafia');
    const allMafiasDone = aliveMafias.every((m) => room.nightActions.mafiaVotes[m.id]);
    const docNeeded = room.players.some((p) => p.alive && p.role === 'doctor');
    const detNeeded = room.players.some((p) => p.alive && p.role === 'detective');

    if (allMafiasDone && (!docNeeded || room.nightActions.doctorDone) && (!detNeeded || room.nightActions.detectiveDone)) {
      setTimeout(() => resolveMafiaNight(roomId), 1800);
    }
  });

  socket.on('mafia_day_vote', ({ roomId, targetId }) => {
    const room = mafiaRooms[roomId];
    if (!room || room.phase !== 'day') return;
    const voter = room.players.find((p) => p.id === socket.id && p.alive);
    if (!voter) return;

    room.dayVotes[voter.id] = targetId;
    io.to('mafia_' + roomId).emit('mafia_vote_update', { votes: room.dayVotes });

    const aliveCount = room.players.filter((p) => p.alive).length;
    if (Object.keys(room.dayVotes).length >= aliveCount) {
      setTimeout(() => resolveMafiaDay(roomId), 1000);
    }
  });

  // --- UNO KARTALAR ---
  socket.on('uno_create', ({ name }) => {
    leaveUnoRoom(socket);
    let code;
    do { code = Math.random().toString(36).slice(2, 6).toUpperCase(); } while (unoRooms[code]);
    unoRooms[code] = {
      code,
      hostId: socket.id,
      seats: [{ socketId: socket.id, name: String(name || "O'yinchi").slice(0, 20), bot: false }],
      game: null,
      botTimer: null
    };
    socket.unoCode = code;
    pushUnoLobby(unoRooms[code]);
  });

  socket.on('uno_join', ({ code, name }) => {
    leaveUnoRoom(socket);
    const c = String(code || '').trim().toUpperCase();
    const room = unoRooms[c];
    if (!room) return socket.emit('uno_error', 'Xona topilmadi');
    if (room.game) return socket.emit('uno_error', "O'yin allaqachon boshlangan");
    if (room.seats.length >= 4) return socket.emit('uno_error', "Xona to'lgan (maksimum 4 kishi)");
    room.seats.push({ socketId: socket.id, name: String(name || "O'yinchi").slice(0, 20), bot: false });
    socket.unoCode = c;
    pushUnoLobby(room);
  });

  socket.on('uno_start', () => {
    const room = unoRooms[socket.unoCode];
    if (!room || room.hostId !== socket.id || room.game) return;
    if (room.seats.length < 2) {
      room.seats.push({ socketId: null, name: 'Ali', bot: true });
    }
    room.game = new UnoGame(room.seats);
    pushUnoState(room);
    runUnoBots(room.code);
  });

  socket.on('uno_play', ({ id, color }) => {
    const room = unoRooms[socket.unoCode];
    if (!room || !room.game) return;
    const pi = room.seats.findIndex(s => s.socketId === socket.id);
    const res = room.game.play(pi, id, color);
    if (typeof res === 'string') return socket.emit('uno_error', res);
    pushUnoState(room);
    runUnoBots(room.code);
  });

  socket.on('uno_draw', () => {
    const room = unoRooms[socket.unoCode];
    if (!room || !room.game) return;
    const pi = room.seats.findIndex(s => s.socketId === socket.id);
    const res = room.game.draw(pi);
    if (typeof res === 'string') return socket.emit('uno_error', res);
    pushUnoState(room);
    runUnoBots(room.code);
  });

  socket.on('uno_pass', () => {
    const room = unoRooms[socket.unoCode];
    if (!room || !room.game) return;
    const pi = room.seats.findIndex(s => s.socketId === socket.id);
    const res = room.game.pass(pi);
    if (typeof res === 'string') return socket.emit('uno_error', res);
    pushUnoState(room);
    runUnoBots(room.code);
  });

  socket.on('uno_leave', () => {
    leaveUnoRoom(socket);
  });

  socket.on('disconnect', () => {
    if (waitingRandom && waitingRandom.id === socket.id) waitingRandom = null;
    if (waitingChessRandom && waitingChessRandom.id === socket.id) waitingChessRandom = null;
    if (waitingCheckersRandom && waitingCheckersRandom.id === socket.id) waitingCheckersRandom = null;
    if (waitingBsRandom && waitingBsRandom.id === socket.id) waitingBsRandom = null;

    leaveUnoRoom(socket);

    for (const [id, room] of Object.entries(rooms)) {
      const idx = room.players.findIndex((p) => p.id === socket.id);
      if (idx !== -1) {
        const other = room.players[1 - idx];
        if (other) io.to(other.id).emit('opponent_left', "Raqib o'yindan chiqib ketdi.");
        delete rooms[id]; io.emit('lobbies_list', getPublicLobbies());
      }
    }
    for (const [id, room] of Object.entries(chessRooms)) {
      const idx = room.players.findIndex((p) => p.id === socket.id);
      if (idx !== -1) {
        const other = room.players[1 - idx];
        if (other) io.to(other.id).emit('chess_game_over', { message: "Raqib o'yindan chiqib ketdi — sen gʻolibsan!" });
        delete chessRooms[id]; io.emit('chess_lobbies_list', getChessLobbies());
      }
    }
    for (const [id, room] of Object.entries(checkersRooms)) {
      const idx = room.players.findIndex((p) => p.id === socket.id);
      if (idx !== -1) {
        const other = room.players[1 - idx];
        if (other) io.to(other.id).emit('checkers_game_over', { message: "Raqib o'yindan chiqib ketdi — sen gʻolibsan!" });
        delete checkersRooms[id]; io.emit('checkers_lobbies_list', getCheckersLobbies());
      }
    }
    for (const [id, room] of Object.entries(bsRooms)) {
      const idx = room.players.findIndex((p) => p.id === socket.id);
      if (idx !== -1) {
        const other = room.players[1 - idx];
        if (other) io.to(other.id).emit('bs_game_over', { message: "Raqib o'yindan chiqib ketdi — sen gʻolibsan!" });
        delete bsRooms[id]; io.emit('bs_lobbies_list', getBsLobbies());
      }
    }
    for (const [id, room] of Object.entries(mafiaRooms)) {
      const idx = room.players.findIndex((p) => p.id === socket.id);
      if (idx !== -1) {
        if (!room.started || room.phase === 'briefing') {
          room.players.splice(idx, 1);
          room.readyPlayers.delete(socket.id);
          if (room.players.length === 0) delete mafiaRooms[id];
          else if (room.phase === 'briefing' && room.players.length < 3) {
            io.to('mafia_' + id).emit('mafia_error', "Oʻyinchi chiqib ketgani uchun oʻyin toʻxtatildi.");
            delete mafiaRooms[id];
          } else if (room.phase === 'briefing') {
            io.to('mafia_' + id).emit('mafia_ready_update', { readyIds: Array.from(room.readyPlayers) });
            if (room.players.every((p) => room.readyPlayers.has(p.id))) beginMafiaNightOne(id);
          } else {
            if (room.hostId === socket.id) room.hostId = room.players[0].id;
            io.to('mafia_' + id).emit('mafia_lobby_update', { roomId: id, hostId: room.hostId, players: room.players });
          }
          io.emit('mafia_lobbies_list', getMafiaLobbies());
        } else {
          room.players[idx].alive = false;
        }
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
