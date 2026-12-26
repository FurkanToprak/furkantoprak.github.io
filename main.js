(() => {
  'use strict';

  // Scene is drawn with vector paths at low resolution, then every pixel is
  // snapped to a fixed muted palette so edges come out as crisp pixel art.
  // Camera sits at the laptop's bottom hinge, looking up at Furkan.
  const W = 320, H = 180;
  const cv = document.getElementById('c');
  const ctx = cv.getContext('2d', { willReadFrequently: true });
  cv.width = W;
  cv.height = H;

  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const rnd = (a = 1, b) => (b === undefined ? Math.random() * a : a + Math.random() * (b - a));
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const TAU = Math.PI * 2;

  // ---------- palette (muted, near grayscale) ----------
  const P = {
    out: '#16171a', white: '#eceae6',
    bg0: '#2a2040', bg1: '#32264c', bg2: '#3b2d58', bg3: '#443464', bg4: '#4e3b70', bg5: '#58437c',
    desk: '#5b4f4a', deskEdge: '#7a6a62', deskDark: '#4a3f3b',
    line: '#9ea2a9',
    skin: '#c9b0a1', skinShade: '#a68f82', skinShade2: '#7f6c63', skinLit: '#d8c7bc',
    stubble: '#a8968b', stubbleDark: '#8f7e75',
    hair: '#2a2420', hairMid: '#3e3530', hairHi: '#5c524b',
    eye: '#e2dfdb', iris: '#6e6748', irisLight: '#8f8762',
    mouth: '#3a2a2a', teeth: '#dcd8d1', tongue: '#8f625f',
    jacket: '#232428', jacketMid: '#2f3035', jacketHi: '#45474e', jacketDark: '#1b1c1f', hood: '#121316',
    metal: '#9a9ca2',
    deck: '#8b8e94', deckHi: '#a9acb2', deckShade: '#6c6f75',
    key: '#2c2e33', keyHi: '#4a4d54', keyPress: '#c8cacf',
    cat: '#b07a4a', catDark: '#8a5a34', catLight: '#d2a77c', catNose: '#b07f78',
    red: '#a8504a', redDark: '#6e302c', sweat: '#a9b8c4',
  };
  const PAL = Object.values(P).map((h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]);
  const qCache = new Map();
  function quantize() {
    const img = ctx.getImageData(0, 0, W, H);
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      const key = (d[i] << 16) | (d[i + 1] << 8) | d[i + 2];
      let c = qCache.get(key);
      if (c === undefined) {
        let best = 0, bd = Infinity;
        for (let k = 0; k < PAL.length; k++) {
          const p = PAL[k];
          const dr = d[i] - p[0], dg = d[i + 1] - p[1], db = d[i + 2] - p[2];
          const dist = dr * dr * 0.3 + dg * dg * 0.59 + db * db * 0.11;
          if (dist < bd) { bd = dist; best = k; }
        }
        c = best;
        qCache.set(key, c);
      }
      const p = PAL[c];
      d[i] = p[0]; d[i + 1] = p[1]; d[i + 2] = p[2]; d[i + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
  }

  // ---------- drawing helpers ----------
  // ink(): outline pass then fill pass, so overlapping parts of one group merge cleanly.
  function ink(shapes, fill, lw = 2) {
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.strokeStyle = P.out;
    ctx.lineWidth = lw;
    for (const s of shapes) { ctx.beginPath(); s(); ctx.stroke(); }
    ctx.fillStyle = fill;
    for (const s of shapes) { ctx.beginPath(); s(); ctx.fill(); }
  }
  function fillPath(fill, s) { ctx.fillStyle = fill; ctx.beginPath(); s(); ctx.fill(); }
  function strokePath(color, lw, s) {
    ctx.strokeStyle = color; ctx.lineWidth = lw; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.beginPath(); s(); ctx.stroke();
  }
  function clipTo(s, fn) { ctx.save(); ctx.beginPath(); s(); ctx.clip(); fn(); ctx.restore(); }
  const rect = (x, y, w, h, c) => { ctx.fillStyle = c; ctx.fillRect(x, y, w, h); };
  const circ = (x, y, r) => () => ctx.arc(x, y, r, 0, TAU);
  const ell = (x, y, rx, ry) => () => ctx.ellipse(x, y, rx, ry, 0, 0, TAU);

  // ---------- state ----------
  let t = 0;
  let rage = 0.5, rageTarget = 0.6;
  let impact = 0;
  let mouth = 0;
  const particles = [];
  const CX = 160;
  const BODY_DY = 8;

  // laptop deck: far edge (palm rest, near his body) at y=150, hinge at the bottom of the frame
  const DECK = { y0: 150, y1: 182, hw0: 84, hw1: 142 };
  const deckHW = (y) => DECK.hw0 + ((y - DECK.y0) / (DECK.y1 - DECK.y0)) * (DECK.hw1 - DECK.hw0);

  // Real laptop layout (row widths are 15 key units). The camera looks from the hinge, so rows
  // run from the space bar (far, by his body) to the function keys (nearest the camera), and
  // left/right are mirrored: his left-hand keys show up on the right of the screen.
  const kbHW = (y) => 58 + ((y - 157) / 25) * 24;
  const ones = (s) => s.split('').map((c) => [c, 1]);
  const KB_LAYOUT = [
    [[157, 159.8], [['fn', 1], ['ctrl', 1], ['opt', 1], ['lcmd', 1.25], [' ', 5.5], ['rcmd', 1.25], ['ropt', 1], ['left', 1], ['updown', 1], ['right', 1]]],
    [[160.6, 163.8], [['lshift', 2.25], ...ones('zxcvbnm,./'), ['rshift', 2.75]]],
    [[164.6, 168.2], [['caps', 1.75], ...ones("asdfghjkl;'"), ['\n', 2.25]]],
    [[169, 173], [['\t', 1.5], ...ones('qwertyuiop[]'), ['\\', 1.5]]],
    [[173.8, 178.2], [...ones('`1234567890-='), ['\b', 2]]],
    [[179, 182], Array.from({ length: 15 }, (_, i) => ['f' + i, 1])],
  ];
  const KEYS = [];
  const KEY = {};
  KB_LAYOUT.forEach(([[y0, y1], row], r) => {
    const hw = kbHW((y0 + y1) / 2);
    let u = 0;
    for (const [id, w] of row) {
      const k = { id, r, x: CX + hw - ((u + w / 2) / 15) * hw * 2, w: (w / 15) * hw * 2, y0, y1, y: (y0 + y1) / 2, flash: 0 };
      KEYS.push(k);
      KEY[id] = k;
      u += w;
    }
  });
  const SHIFTED = { '~': '`', '!': '1', '@': '2', '#': '3', '$': '4', '%': '5', '^': '6', '&': '7', '*': '8', '(': '9', ')': '0', '_': '-', '+': '=', '{': '[', '}': ']', '|': '\\', ':': ';', '"': "'", '<': ',', '>': '.', '?': '/' };
  function keyForChar(c) {
    if (KEY[c]) return { key: KEY[c], shift: false };
    if (SHIFTED[c]) return { key: KEY[SHIFTED[c]], shift: true };
    const lc = c.toLowerCase();
    return KEY[lc] ? { key: KEY[lc], shift: lc !== c } : null;
  }
  // touch-typing finger per key: [his hand, finger 0=index 1=middle 2=ring 3=pinky 4=thumb]
  const FINGER_OF = {};
  const assign = (hand, finger, ids) => { for (const id of ids) FINGER_OF[id] = [hand, finger]; };
  assign('L', 3, ['`', '1', 'q', 'a', 'z', '\t', 'caps', 'lshift', 'fn', 'ctrl', 'f0', 'f1']);
  assign('L', 2, ['2', 'w', 's', 'x', 'opt', 'f2', 'f3']);
  assign('L', 1, ['3', 'e', 'd', 'c', 'f4', 'f5']);
  assign('L', 0, ['4', '5', 'r', 't', 'f', 'g', 'v', 'b', 'f6']);
  assign('L', 4, ['lcmd']);
  assign('R', 4, [' ', 'rcmd']);
  assign('R', 0, ['6', '7', 'y', 'u', 'h', 'j', 'n', 'm', 'f7', 'f8']);
  assign('R', 1, ['8', 'i', 'k', ',', 'f9', 'f10']);
  assign('R', 2, ['9', 'o', 'l', '.', 'ropt', 'f11']);
  assign('R', 3, ['0', '-', '=', 'p', '[', ']', '\\', ';', "'", '/', '\n', '\b', 'rshift', 'left', 'updown', 'right', 'f12', 'f13', 'f14']);
  const HOME = { L: ['f', 'd', 's', 'a'], R: ['j', 'k', 'l', ';'] };
  const handName = (h) => (h.side === 1 ? 'L' : 'R'); // his left hand is on the right of the screen

  // hands: four fingers + thumb each, fingertips point at the camera
  const hands = [-1, 1].map((s, i) => ({
    side: s, ph: i * 1.7, x: CX + s * 31, y: 0, lift: 0, prevLift: 0, mode: 'type', px: 0, py: 0,
    fingers: Array.from({ length: 5 }, () => ({ p: 0, reach: 0, hold: 0, rx: 0, ry: 0 })),
  }));

  // ---------- typing ----------
  // Types real text one key at a time with the right finger, shift with the other hand's pinky,
  // word gaps, line-end pauses, thinking pauses and the occasional typo fixed with backspace.
  const CODE = [
    'func swarm(ctx context.Context) error {',
    '\treturn ship(ctx, opts...)',
    '}',
    'git commit -m "swarm it"',
    'kubectl rollout status deploy/api',
    'const latency = p99(samples);',
    'if err != nil { return err }',
    'SELECT id FROM tickets WHERE done = false;',
    'npm test && npm run build',
    'def handler(event): return swarm(event)',
    'git push origin main',
  ];
  const typist = { line: 0, i: 0, next: 0.4, typo: null, lastHand: null };
  const handFree = (h) => h.lift <= 2 && h.mode === 'type' && !(h.side === -1 && cat.pet > 0.05) && !(h.side === 1 && coffee.active);
  function pressFinger(h, fi, k, hold = 0.05) {
    const st = h.fingers[fi];
    st.p = 1;
    st.reach = 1;
    st.hold = hold;
    if (fi < 4) {
      const f = FINGERS[fi];
      st.rx = clamp((k.x - (h.x + h.side * f.x * HS)) / HS, -10, 10);
      st.ry = clamp((k.y - KEY.f.y) / HS, -5, 8);
    } else {
      st.rx = 0;
      st.ry = 0;
    }
    k.flash = 1;
  }
  function strokeKey(k, shift) {
    const fo = FINGER_OF[k.id];
    if (!fo) return;
    const h = hands.find((q) => handName(q) === fo[0]);
    if (!handFree(h)) return;
    pressFinger(h, fo[1], k);
    if (shift) {
      const sk = fo[0] === 'L' ? KEY.rshift : KEY.lshift;
      const h2 = hands.find((q) => handName(q) === FINGER_OF[sk.id][0]);
      if (handFree(h2)) pressFinger(h2, 3, sk, 0.12);
    }
    clack(0.012);
    typist.lastHand = fo[0];
  }
  function tickTypist(dt) {
    if (active.mega) return; // both fists are busy pounding
    typist.next -= dt;
    if (typist.next > 0) return;
    const text = CODE[typist.line];
    let c;
    if (typist.typo) {
      c = typist.typo.shift();
      if (!typist.typo.length) typist.typo = null;
    } else if (typist.i >= text.length) {
      c = '\n';
      typist.line = (typist.line + 1 + Math.floor(rnd(CODE.length - 1))) % CODE.length;
      typist.i = 0;
    } else {
      c = text[typist.i++];
      if (Math.random() < 0.025 && /^[a-z]$/.test(c)) {
        // hit a neighbouring key, notice, backspace, retype
        const k = KEY[c];
        const row = KEYS.filter((q) => q.r === k.r && /^[a-z]$/.test(q.id));
        const j = clamp(row.indexOf(k) + (Math.random() < 0.5 ? -1 : 1), 0, row.length - 1);
        typist.typo = ['\b', c];
        c = row[j].id;
      }
    }
    const prevHand = typist.lastHand;
    const kc = keyForChar(c);
    if (kc) strokeKey(kc.key, kc.shift);
    const wpm = 65 + rage * 55;
    let gap = (60 / (wpm * 5)) * rnd(0.55, 1.45);
    const fo = kc && FINGER_OF[kc.key.id];
    if (fo && prevHand) gap *= fo[0] === prevHand ? 1.15 : 0.8; // alternating hands is quicker
    if (c === ' ') gap += rnd(0, 0.06);
    if (c === '\n') gap += rnd(0.3, 0.7);
    if (typist.typo && typist.typo[0] === '\b') gap += rnd(0.15, 0.3); // the "oops" beat
    if (Math.random() < 0.02 * (1.2 - rage)) gap += rnd(0.4, 0.9);    // thinking
    typist.next = gap;
  }

  // ---------- audio ----------
  let ac = null, muted = true, noiseBuf = null;
  const muteBtn = document.getElementById('mute');
  // pixel speaker icon; the muted version has an X, the unmuted one has sound waves
  const SPEAKER = '<rect x="1" y="5" width="3" height="6"/><polygon points="4,5 8,2 8,14 4,11"/>';
  const ICON_OFF = `<svg viewBox="0 0 16 16" fill="currentColor">${SPEAKER}<rect x="10" y="5" width="2" height="2"/><rect x="14" y="5" width="2" height="2"/><rect x="12" y="7" width="2" height="2"/><rect x="10" y="9" width="2" height="2"/><rect x="14" y="9" width="2" height="2"/></svg>`;
  const ICON_ON = `<svg viewBox="0 0 16 16" fill="currentColor">${SPEAKER}<rect x="10" y="6" width="2" height="4"/><rect x="13" y="3" width="2" height="10"/></svg>`;
  function setMuted(v) {
    muted = v;
    muteBtn.innerHTML = v ? ICON_OFF : ICON_ON;
    muteBtn.setAttribute('aria-label', v ? 'unmute' : 'mute');
    muteBtn.setAttribute('aria-pressed', String(v));
  }
  setMuted(true);
  function initAudio() {
    if (ac) { if (ac.state === 'suspended') ac.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ac = new AC();
    noiseBuf = ac.createBuffer(1, Math.floor(ac.sampleRate * 0.03), ac.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
  }
  function blip(mega) {
    if (!ac || muted) return;
    const now = ac.currentTime;
    const o = ac.createOscillator();
    const g = ac.createGain();
    o.type = 'square';
    o.frequency.value = (mega ? 120 : 190) + rnd(0, 50);
    g.gain.setValueAtTime(0.035, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.07);
    o.connect(g).connect(ac.destination);
    o.start(now);
    o.stop(now + 0.08);
  }
  function clack(vol = 0.02) {
    if (!ac || muted) return;
    const s = ac.createBufferSource();
    const g = ac.createGain();
    s.buffer = noiseBuf;
    s.playbackRate.value = rnd(0.8, 1.3);
    g.gain.value = vol;
    s.connect(g).connect(ac.destination);
    s.start();
  }

  // ---------- dialogue ----------
  const lineEl = document.getElementById('line');
  const boxEl = document.getElementById('box');
  const script = [
    { t: 'swarm it.', rage: 0.6 },
    { t: 'swarm it swarm it swarm it', rage: 0.8 },
    { t: 'MEGA-SWARM THAT SHIT', rage: 1, mega: true },
    { t: 'tests are green. swarm it.', rage: 0.65 },
    { t: 'merge it. MERGE IT.', rage: 0.85 },
    { t: 'third deploy before lunch. swarm it.', rage: 0.7 },
    { t: 'ship it. SHIP IT. SWARM IT.', rage: 0.95, mega: true },
    { t: 'p99 is 4ms. swarm.', rage: 0.55 },
    { t: 'ok. next ticket.', rage: 0.45 },
    { t: 'prod is up. swarm harder.', rage: 0.7 },
    { t: 'standup is in 2 minutes. swarm.', rage: 0.8 },
    { t: 'no meetings. only swarm.', rage: 0.65 },
    { t: 'one more migration. just one. swarm.', rage: 0.7 },
    { t: 'delete the feature flag. full swarm.', rage: 0.85 },
    { t: 'mega-swarm the backlog. all of it.', rage: 1, mega: true },
    { t: 'the roadmap said Q3. we swarm in Q1.', rage: 0.7 },
    { t: 'coffee. swarm. coffee. swarm.', rage: 0.7 },
    { t: 'ship small. ship fast. swarm always.', rage: 0.65 },
    { t: 'all green. zero regressions. swarm.', rage: 0.6 },
    { t: 'benchmarks up 40%. MEGA-SWARM.', rage: 1, mega: true },
    { t: 'shipped it. documented it. swarm.', rage: 0.6 },
    { t: 'clean diff. swarm it.', rage: 0.65 },
    { t: 'latency halved. swarm.', rage: 0.7 },
    { t: 'spec to prod in a day. swarm.', rage: 0.8 },
    { t: 'on-call is quiet. swarm the next one.', rage: 0.6 },
  ];
  let cur = 0, shown = 0, holdUntil = 0, typeAcc = 0, active = script[0];
  let order = [];
  function nextIndex() {
    if (!order.length) {
      order = script.map((_, i) => i).sort(() => Math.random() - 0.5);
      if (order[order.length - 1] === cur) order.reverse();
    }
    return order.pop();
  }
  function say(i) {
    cur = i;
    active = script[i];
    shown = 0;
    typeAcc = 0;
    holdUntil = 0;
    rageTarget = active.rage;
    boxEl.classList.toggle('shout', !!active.mega);
    lineEl.textContent = '';
    if (active.mega && !reduce) { impact = 0.25; burst(14); }
  }
  function tickDialogue(dt, now) {
    if (shown < active.t.length) {
      typeAcc += dt * (active.mega ? 55 : 34);
      while (typeAcc >= 1 && shown < active.t.length) {
        typeAcc -= 1;
        shown++;
        if (active.t[shown - 1] !== ' ') { blip(active.mega); mouth = 1; }
      }
      lineEl.textContent = active.t.slice(0, shown);
      if (shown >= active.t.length) holdUntil = now + (active.mega ? 1.6 : 1.3);
    } else if (now > holdUntil) {
      say(nextIndex());
    }
    mouth = Math.max(0, mouth - dt * 7);
  }

  // ---------- particles ----------
  function pound(h) {
    clack(0.05);
    for (const k of KEYS) if (Math.abs(k.x - h.x) < 16 && Math.random() < 0.4) k.flash = 1;
    if (reduce) return;
    for (let i = 0; i < 4; i++) {
      particles.push({ kind: 'cap', x: h.x + rnd(-10, 10), y: 168, vx: rnd(-60, 60), vy: rnd(-120, -60), life: rnd(0.4, 0.7) });
    }
    particles.push({ kind: 'star', x: h.x + rnd(-8, 8), y: 166, vx: 0, vy: -20, life: 0.2 });
    if (Math.random() < 0.45) {
      const words = ['GÜM!', 'ÇAT!', 'PAT!', 'OHA!'];
      particles.push({ kind: 'text', text: words[Math.floor(rnd(words.length))], x: h.x + h.side * 26 - 12, y: 150, vx: h.side * 25, vy: -30, life: 0.5 });
    }
  }
  function burst(n) {
    for (let i = 0; i < n; i++) {
      const a = rnd(TAU);
      particles.push({ kind: 'star', x: CX, y: 58, vx: Math.cos(a) * rnd(70, 150), vy: Math.sin(a) * rnd(70, 150), life: 0.5 });
    }
  }
  function tickParticles(dt) {
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life -= dt;
      if (p.life <= 0) { particles.splice(i, 1); continue; }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.kind === 'cap' || p.kind === 'sweat') p.vy += 300 * dt;
      if (p.kind === 'steam') p.r += dt * 6;
    }
    if (reduce) return;
    if (rage > 0.6 && Math.random() < dt * (rage * 5)) {
      const s = Math.random() < 0.5 ? -1 : 1;
      particles.push({ kind: 'sweat', x: CX + s * 19, y: 44 + rnd(0, 8), vx: s * rnd(15, 40), vy: rnd(-60, -25), life: 0.6 });
    }
    if (rage > 0.9 && Math.random() < dt * 8) {
      particles.push({ kind: 'steam', x: CX + rnd(-14, 14), y: 18, vx: rnd(-8, 8), vy: rnd(-40, -20), r: rnd(2.5, 4), life: 0.7 });
    }
  }
  function drawParticles() {
    for (const p of particles) {
      if (p.kind === 'cap') ink([() => ctx.rect(p.x, p.y, 3, 2.5)], P.key, 1.5);
      else if (p.kind === 'sweat') ink([() => { ctx.moveTo(p.x, p.y - 3); ctx.quadraticCurveTo(p.x + 2.5, p.y + 1, p.x, p.y + 2.5); ctx.quadraticCurveTo(p.x - 2.5, p.y + 1, p.x, p.y - 3); }], P.sweat, 1.5);
      else if (p.kind === 'steam') ink([circ(p.x, p.y, p.r)], P.white, 1.5);
      else if (p.kind === 'star') {
        ink([() => {
          for (let k = 0; k < 8; k++) {
            const a = (k / 8) * TAU, r = k % 2 ? 1.5 : 5;
            ctx.lineTo(p.x + Math.cos(a) * r, p.y + Math.sin(a) * r);
          }
          ctx.closePath();
        }], P.white, 1.5);
      } else if (p.kind === 'text') {
        shoutText(p.text, p.x, p.y, p.size || 11, P.white);
      }
    }
  }
  function shoutText(text, x, y, size, color) {
    ctx.font = `bold ${size}px "Helvetica Neue", Arial, sans-serif`;
    ctx.lineJoin = 'round';
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = P.out;
    ctx.strokeText(text, x, y);
    ctx.fillStyle = color;
    ctx.fillText(text, x, y);
  }

  // ---------- background ----------
  function drawBackground() {
    // stepped gradient: solid bands quantize cleanly (a smooth gradient dithers into dotted rows)
    const bands = [P.bg0, P.bg1, P.bg2, P.bg3, P.bg4, P.bg5];
    const bh = (H + 16) / bands.length;
    bands.forEach((c, i) => rect(-8, -8 + Math.floor(i * bh), W + 16, Math.ceil(bh) + 1, c));
  }

  function speedLines(color, n, minR) {
    const seed = Math.floor(t * 14);
    const cx = CX, cy = 56;
    ctx.fillStyle = color;
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const a = (((seed * 37 + i * 97) % 360) / 360) * TAU;
      const r0 = minR + ((seed * 13 + i * 29) % 30);
      const wdt = 0.01 + ((i * 7) % 5) * 0.005;
      ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
      ctx.lineTo(cx + Math.cos(a - wdt) * 400, cy + Math.sin(a - wdt) * 400);
      ctx.lineTo(cx + Math.cos(a + wdt) * 400, cy + Math.sin(a + wdt) * 400);
      ctx.closePath();
    }
    ctx.fill();
  }

  // ---------- body ----------
  function drawBody() {
    const X = (x) => CX + x;
    // hood collar wrapped around the neck
    ink([() => {
      ctx.moveTo(X(-34), 106); ctx.quadraticCurveTo(X(-30), 84, X(-12), 82);
      ctx.lineTo(X(12), 82); ctx.quadraticCurveTo(X(30), 84, X(34), 106); ctx.closePath();
    }], P.hood);
    // neck, with the underside of the jaw catching the laptop light
    ink([() => ctx.rect(X(-8.5), 72, 17, 28)], P.skinShade);
    fillPath(P.skinShade2, () => ctx.rect(X(-8.5), 90, 17, 10));
    strokePath(P.skinShade2, 1, () => { ctx.moveTo(X(0), 88); ctx.lineTo(X(0.5), 91); });
    fillPath(P.stubbleDark, () => {
      ctx.moveTo(X(-15), 72); ctx.quadraticCurveTo(X(-9), 80, X(-4), 82); ctx.lineTo(X(4), 82);
      ctx.quadraticCurveTo(X(9), 80, X(15), 72); ctx.lineTo(X(9), 87); ctx.quadraticCurveTo(X(0), 90, X(-9), 87); ctx.closePath();
    });
    // torso (closer to the camera at the bottom, so it widens a little)
    const torso = () => {
      ctx.moveTo(X(-50), 182); ctx.lineTo(X(-47), 114); ctx.quadraticCurveTo(X(-45), 99, X(-29), 96);
      ctx.lineTo(X(29), 96); ctx.quadraticCurveTo(X(45), 99, X(47), 114); ctx.lineTo(X(50), 182); ctx.closePath();
    };
    ink([torso], P.jacket);
    clipTo(torso, () => {
      fillPath(P.jacketDark, () => ctx.rect(X(-52), 96, 10, 90));
      fillPath(P.jacketDark, () => ctx.rect(X(40), 96, 14, 90));
      fillPath(P.jacketHi, () => { ctx.moveTo(X(-46), 112); ctx.quadraticCurveTo(X(-44), 100, X(-30), 98); ctx.quadraticCurveTo(X(-40), 104, X(-42), 116); ctx.closePath(); });
    });
    // hoodie under the collar
    fillPath(P.hood, () => { ctx.moveTo(X(-7), 90); ctx.lineTo(X(7), 90); ctx.lineTo(X(0), 112); ctx.closePath(); });
    // collar flaps
    ink([
      () => { ctx.moveTo(X(-24), 98); ctx.lineTo(X(-9), 86); ctx.lineTo(X(-2.5), 112); ctx.lineTo(X(-13), 114); ctx.closePath(); },
      () => { ctx.moveTo(X(24), 98); ctx.lineTo(X(9), 86); ctx.lineTo(X(2.5), 112); ctx.lineTo(X(13), 114); ctx.closePath(); },
    ], P.jacketMid, 1.5);
    // zipper
    rect(X(0), 112, 1, 70, P.metal);
    rect(X(-1), 112, 3, 4, P.metal);
    // grommets + drawstrings
    for (const s of [-1, 1]) {
      ink([circ(X(s * 10), 97, 1.1)], P.metal, 1);
      strokePath(P.jacketHi, 1, () => { ctx.moveTo(X(s * 10), 98); ctx.lineTo(X(s * 11), 110); });
      rect(X(s * 11) - 0.5, 110, 1.5, 3, P.metal);
    }
    // chest pocket flaps + logo
    strokePath(P.jacketDark, 1.5, () => { ctx.moveTo(X(-38), 130); ctx.lineTo(X(-8), 130); ctx.moveTo(X(8), 130); ctx.lineTo(X(38), 130); });
    rect(X(15), 123, 2, 2, P.metal);
    rect(X(18), 123, 9, 1.5, P.metal);
  }

  // ---------- head ----------
  function drawHead(bob, anger, mega) {
    const X = (x) => CX + x, Y = (y) => bob + y;
    const facePath = () => {
      ctx.moveTo(X(-18), Y(40)); ctx.lineTo(X(-18.5), Y(55));
      ctx.quadraticCurveTo(X(-18.5), Y(66), X(-15), Y(72));
      ctx.quadraticCurveTo(X(-10), Y(80), X(-5), Y(82.5));
      ctx.lineTo(X(5), Y(82.5));
      ctx.quadraticCurveTo(X(10), Y(80), X(15), Y(72));
      ctx.quadraticCurveTo(X(18.5), Y(66), X(18.5), Y(55));
      ctx.lineTo(X(18), Y(40));
      ctx.quadraticCurveTo(X(18), Y(27), X(0), Y(27));
      ctx.quadraticCurveTo(X(-18), Y(27), X(-18), Y(40));
      ctx.closePath();
    };
    const inner = ell(X(0), Y(56), 14.5, 26);
    const beard = () => {
      ctx.moveTo(X(-19), Y(58)); ctx.quadraticCurveTo(X(-14), Y(65), X(-8.5), Y(65.5));
      ctx.lineTo(X(-5.5), Y(64)); ctx.quadraticCurveTo(X(0), Y(63), X(5.5), Y(64)); ctx.lineTo(X(8.5), Y(65.5));
      ctx.quadraticCurveTo(X(14), Y(65), X(19), Y(58)); ctx.lineTo(X(19), Y(90)); ctx.lineTo(X(-19), Y(90)); ctx.closePath();
    };

    // ears sit a little below the eye line from this low angle
    ink([ell(X(-19.5), Y(57), 2.8, 6), ell(X(19.5), Y(57), 2.8, 6)], P.skinShade);
    fillPath(P.skinShade2, ell(X(-19.8), Y(57.5), 1, 3.5));
    fillPath(P.skinShade2, ell(X(19.8), Y(57.5), 1, 3.5));

    // face with rim shading, deep-set eye sockets and stubble
    ink([facePath], P.skinShade);
    clipTo(facePath, () => {
      fillPath(P.skin, inner);
      rect(X(-20), Y(33), 40, 4, P.skinShade); // shadow under the hairline
      fillPath(P.skinShade, ell(X(-8), Y(50), 6, 3.2));
      fillPath(P.skinShade, ell(X(8), Y(50), 6, 3.2));
      fillPath(P.stubbleDark, beard);
      clipTo(inner, () => fillPath(P.stubble, beard));
    });

    // eyes: level almond shape, lid crease, iris partly under the upper lid
    const lookX = reduce ? 0 : Math.round(Math.sin(t * 1.7) * 0.8) + (Math.sin(t * 40) > 0.7 ? 0.5 : 0) * anger;
    for (const dir of [-1, 1]) {
      const ex = X(dir * 8), ey = Y(50);
      const outer = ex + dir * 4.3, inn = ex - dir * 3.8;
      const eye = () => {
        ctx.moveTo(inn, ey + 0.2);
        ctx.bezierCurveTo(inn + dir * 1.5, ey - 2.9 + anger * 1.6, outer - dir * 2, ey - 2.9 + anger * 0.6, outer, ey + 0.7);
        ctx.bezierCurveTo(outer - dir * 1.5, ey + 2.3, inn + dir * 1.5, ey + 2.3, inn, ey + 0.2);
        ctx.closePath();
      };
      fillPath(P.eye, eye);
      clipTo(eye, () => {
        const ix = ex + lookX, iy = ey + 0.1;
        const r = mega ? 1.3 : 1.9;
        fillPath(P.iris, circ(ix, iy, r));
        fillPath(P.irisLight, ell(ix, iy + 0.9, r * 0.6, r * 0.45));
        fillPath(P.out, circ(ix, iy, r * 0.48));
        if (!mega) rect(ix - 1, iy - 1.2, 1, 1, P.white);
      });
      // upper lid line + crease
      strokePath(P.out, 1.3, () => {
        ctx.moveTo(inn, ey + 0.2);
        ctx.bezierCurveTo(inn + dir * 1.5, ey - 2.9 + anger * 1.6, outer - dir * 2, ey - 2.9 + anger * 0.6, outer, ey + 0.7);
      });
      strokePath(P.skinShade2, 1, () => {
        ctx.moveTo(inn + dir * 0.8, ey - 2.4 + anger * 1.4);
        ctx.quadraticCurveTo(ex + dir * 0.5, ey - 4.4 + anger * 1.2, outer + dir * 0.2, ey - 1.6 + anger * 0.6);
      });
      strokePath(P.skinShade, 1, () => { ctx.moveTo(inn + dir * 1, ey + 2); ctx.quadraticCurveTo(ex, ey + 2.9, outer - dir * 0.5, ey + 1.6); });
      // thick, low, straight brows; the inner ends drop when angry
      fillPath(P.hair, () => {
        ctx.moveTo(ex - dir * 5, Y(46.2) + anger * 1.8);
        ctx.lineTo(ex - dir * 5, Y(43.8) + anger * 1.8);
        ctx.quadraticCurveTo(ex + dir * 1, Y(43) - anger * 0.3, ex + dir * 6, Y(44.3) - anger * 0.4);
        ctx.lineTo(ex + dir * 5.8, Y(45.6) - anger * 0.4);
        ctx.quadraticCurveTo(ex + dir * 1, Y(45.2), ex - dir * 5, Y(46.2) + anger * 1.8);
        ctx.closePath();
      });
    }
    if (anger > 0.4) {
      strokePath(P.skinShade2, 1, () => { ctx.moveTo(X(-1.3), Y(43.5)); ctx.lineTo(X(-1), Y(47)); ctx.moveTo(X(1.3), Y(43.5)); ctx.lineTo(X(1), Y(47)); });
    }

    // nose seen from below: bridge shade, tip, nostrils
    strokePath(P.skinShade, 1, () => { ctx.moveTo(X(1.8), Y(50)); ctx.lineTo(X(2.6), Y(58)); });
    fillPath(P.skinLit, ell(X(0), Y(59.5), 2.4, 1.6));
    strokePath(P.skinShade2, 1, () => {
      ctx.moveTo(X(-3.8), Y(59.5)); ctx.quadraticCurveTo(X(-4.2), Y(62), X(-2), Y(62.3));
      ctx.moveTo(X(3.8), Y(59.5)); ctx.quadraticCurveTo(X(4.2), Y(62), X(2), Y(62.3));
    });
    fillPath(P.out, ell(X(-1.7), Y(61.8), 1, 0.6));
    fillPath(P.out, ell(X(1.7), Y(61.8), 1, 0.6));

    // mouth: arched from below, opens on each syllable
    const m = clamp(mouth * 0.65 + 0.15 + anger * 0.4, 0, 1);
    if (m < 0.2) {
      strokePath(P.skinShade2, 1.2, () => { ctx.moveTo(X(-5), Y(70)); ctx.quadraticCurveTo(X(0), Y(68.6), X(5), Y(70)); });
    } else {
      const mouthPath = () => {
        ctx.moveTo(X(-5.5), Y(69.5)); ctx.quadraticCurveTo(X(0), Y(67.6), X(5.5), Y(69.5));
        ctx.lineTo(X(5), Y(70 + m * 4.5)); ctx.quadraticCurveTo(X(0), Y(72 + m * 5.5), X(-5), Y(70 + m * 4.5));
        ctx.closePath();
      };
      ink([mouthPath], P.mouth, 1.2);
      clipTo(mouthPath, () => {
        rect(X(-6), Y(67), 12, 2.2, P.teeth);
        rect(X(-5), Y(69.6 + m * 4.6), 10, 1.5, P.teeth);
        if (m > 0.45) fillPath(P.tongue, ell(X(0), Y(70.5 + m * 4), 3.2, 1.5));
      });
      strokePath(P.skinShade2, 1, () => { ctx.moveTo(X(-3.5), Y(73 + m * 5.5)); ctx.quadraticCurveTo(X(0), Y(74 + m * 5.8), X(3.5), Y(73 + m * 5.5)); });
    }

    drawHair(bob, anger);

    // anger vein on the temple
    if (anger > 0.75 && (Math.floor(t * 6) % 2 === 0 || mega)) {
      const vx = X(-13), vy = Y(38);
      strokePath(P.out, 3, () => veinPath(vx, vy));
      strokePath(P.red, 1.6, () => veinPath(vx, vy));
    }
  }
  function veinPath(x, y) {
    for (const [ox, oy, a] of [[-1.6, -1.6, 0.25], [1.6, -1.6, 0.75], [1.6, 1.6, 1.25], [-1.6, 1.6, 1.75]]) {
      ctx.moveTo(x + ox + Math.cos(a * Math.PI) * 2, y + oy + Math.sin(a * Math.PI) * 2);
      ctx.arc(x + ox, y + oy, 2, a * Math.PI, (a + 0.5) * Math.PI);
    }
  }

  // Messy wavy hair: short tapered sides that hug the head, a spiky textured top,
  // sharp pieces falling forward and sideways onto the forehead. Drawn as ONE outline
  // from sideburn to sideburn so the top, sides and fringe read as one head of hair.
  const hash = (k) => { const v = Math.sin(k * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); };
  const HAIR_FRONT = 42.5;                                   // lowest fringe tip
  const squash = (y) => HAIR_FRONT - (HAIR_FRONT - y) * 0.6; // top trimmed to 60% height
  const TOP_C = [0, 34], TOP_R = [22, 10];                   // base arc of the top
  const TOP_SPIKES = 9;
  // fringe pieces, right to left: [baseX, baseY, tipX, tipY, nextBaseX, nextBaseY]
  const HAIR_HOOKS = [
    [15.5, 36, 8.5, 41.5, 10, 36.5],
    [10, 36.5, 2.5, 42.5, 4, 37],
    [4, 37, -4, 42.5, -2.5, 37],
    [-2.5, 37, -10, 41, -8.5, 36.5],
    [-8.5, 36.5, -15, 39.5, -13.5, 36],
  ];

  function drawHair(bob, anger) {
    const X = (x) => CX + x, Y = (y) => bob + y, YT = (y) => Y(squash(y));
    const sw = reduce ? 0 : Math.sin(t * 16) * anger * 0.6; // fringe sway
    const arc = (th, r) => [TOP_C[0] + Math.cos(th) * TOP_R[0] * r, TOP_C[1] + Math.sin(th) * TOP_R[1] * r];
    const outline = () => {
      ctx.moveTo(X(-18.6), Y(52));
      ctx.lineTo(X(-20.6), Y(44));
      ctx.lineTo(X(-22), Y(TOP_C[1]));
      // spiky top: valley -> tip -> valley. Tips stick out a fixed distance along the
      // normal (so side spikes don't fan out flat), with bulging sides so they read thick.
      const normal = (th) => {
        const nx = Math.cos(th) / TOP_R[0], ny = Math.sin(th) / TOP_R[1], d = Math.hypot(nx, ny);
        return [nx / d, ny / d];
      };
      const out = (th, r, push) => { const [x, y] = arc(th, r), [nx, ny] = normal(th); return [x + nx * push, y + ny * push]; };
      for (let k = 0; k < TOP_SPIKES; k++) {
        const th0 = Math.PI + (Math.PI * k) / TOP_SPIKES;
        const th1 = Math.PI + (Math.PI * (k + 1)) / TOP_SPIKES;
        const thm = (th0 + th1) / 2;
        const len = 3.6 + hash(k) * 1.6 + (reduce ? 0 : Math.sin(t * 18 + k) * anger * 0.4);
        const lean = Math.cos(thm) * 1.2; // tips lean slightly outward
        const [tx, ty] = out(thm, 1, len);
        const [c1x, c1y] = out((th0 + thm) / 2, 1, len * 0.75);
        const [c2x, c2y] = out((thm + th1) / 2, 1, len * 0.75);
        const [vx, vy] = arc(th1, 1);
        if (k === 0 || k === TOP_SPIKES - 1) {
          // outermost segments stay smooth: 7 spikes across the top
          const [mx, my] = out(thm, 1, 0.8);
          ctx.quadraticCurveTo(X(mx), Y(my), X(vx), Y(vy));
          continue;
        }
        ctx.quadraticCurveTo(X(c1x), Y(c1y), X(tx + lean), Y(ty));
        ctx.quadraticCurveTo(X(c2x), Y(c2y), X(vx), Y(vy));
      }
      ctx.lineTo(X(20.6), Y(44));
      ctx.lineTo(X(18.6), Y(52));
      ctx.lineTo(X(17.8), Y(42));
      ctx.quadraticCurveTo(X(17.2), Y(37), X(15.5), Y(36));
      // sharp fringe pieces swept to the side
      for (const [ax, ay, tx, ty, bx, by] of HAIR_HOOKS) {
        ctx.quadraticCurveTo(X((ax + tx) / 2 + 0.6), Y((ay + ty) / 2 + 1.6), X(tx + sw), Y(ty));
        ctx.quadraticCurveTo(X((tx + bx) / 2 + 0.4 + sw), Y((ty + by) / 2 - 0.6), X(bx), Y(by));
      }
      ctx.quadraticCurveTo(X(-16), Y(35.5), X(-17.8), Y(40));
      ctx.lineTo(X(-17.8), Y(42));
      ctx.closePath();
    };
    ink([outline], P.hair, 2);

    // tapered sides: slightly lighter where the hair is cut short
    for (const s of [-1, 1]) {
      fillPath(P.hairMid, () => {
        ctx.moveTo(X(s * 20.2), Y(38)); ctx.lineTo(X(s * 20), Y(44)); ctx.lineTo(X(s * 18.7), Y(50.5)); ctx.lineTo(X(s * 18.3), Y(42)); ctx.closePath();
      });
    }
    // strand lines running up into each top spike
    for (let k = 0; k < TOP_SPIKES; k += 2) {
      const thm = Math.PI + (Math.PI * (k + 0.5)) / TOP_SPIKES;
      const [tx, ty] = arc(thm, 1.15);
      const [bx, by] = arc(thm, 0.45);
      strokePath(k % 4 ? P.hairMid : P.hairHi, 1, () => {
        ctx.moveTo(X(bx), Y(Math.max(by, 30)));
        ctx.quadraticCurveTo(X((bx + tx) / 2 + 1.5), Y((Math.max(by, 30) + ty) / 2), X(tx), Y(ty));
      });
    }
    // highlight along each fringe piece
    for (const [ax, ay, tx, ty] of HAIR_HOOKS) {
      strokePath(P.hairHi, 1, () => { ctx.moveTo(X(ax - 1), Y(ay + 0.6)); ctx.lineTo(X(tx + 2 + sw), Y(ty - 1.2)); });
    }
    // a couple of flyaway wisps off the top
    strokePath(P.hair, 1.3, () => {
      ctx.moveTo(X(-5), YT(11)); ctx.quadraticCurveTo(X(-6.5), YT(6), X(-3), YT(6.5));
      ctx.moveTo(X(11), YT(11.5)); ctx.quadraticCurveTo(X(13), YT(7), X(15.5), YT(9));
    });
  }

  // ---------- desk + laptop + arms + hands ----------
  function drawDesk() {
    rect(-8, 146, W + 16, H - 138, P.desk);
    rect(-8, 146, W + 16, 1, P.out);
    rect(-8, 147, W + 16, 1, P.deskEdge);
    rect(-8, 170, W + 16, 18, P.deskDark);
  }
  function drawDeck() {
    const X = (x) => CX + x;
    ink([() => {
      ctx.moveTo(X(-DECK.hw0), DECK.y0); ctx.lineTo(X(DECK.hw0), DECK.y0);
      ctx.lineTo(X(DECK.hw1), DECK.y1); ctx.lineTo(X(-DECK.hw1), DECK.y1); ctx.closePath();
    }], P.deck, 2);
    rect(X(-DECK.hw0), DECK.y0, DECK.hw0 * 2, 1, P.deckHi);
    // trackpad on the palm rest
    fillPath(P.deckShade, () => { ctx.moveTo(X(-18), 151.5); ctx.lineTo(X(18), 151.5); ctx.lineTo(X(19), 156); ctx.lineTo(X(-19), 156); ctx.closePath(); });
    for (const k of KEYS) {
      const down = k.flash > 0.05;
      rect(k.x - k.w / 2 + 0.5, k.y0 + (down ? 0.8 : 0), k.w - 1.1, k.y1 - k.y0, down ? P.keyPress : P.key);
      if (!down) rect(k.x - k.w / 2 + 0.5, k.y0, k.w - 1.1, 1, P.keyHi);
    }
    rect(X(-W), 180, W * 2, 2, P.out); // hinge
  }

  function drawArm(h) {
    const s = h.side;
    const shoulder = [CX + s * 43, 108 + BODY_DY];
    const wrist = h.mode === 'grip' ? [coffee.mug[0] + 11 * MUG_SCALE, coffee.mug[1] - 6 * MUG_SCALE] : [h.px + s * 3, h.py + 1];
    const raised = Math.max(0, HAND_TOP - wrist[1]);
    const elbow = [CX + s * (54 - raised * 0.05), 138 - raised * 0.25];
    const upper = () => { ctx.moveTo(...shoulder); ctx.lineTo(...elbow); };
    const fore = () => { ctx.moveTo(...elbow); ctx.lineTo(...wrist); };
    strokePath(P.out, 15, upper);
    strokePath(P.jacket, 12, upper);
    strokePath(P.out, 25, fore);
    strokePath(P.jacket, 22, fore);
    strokePath(P.jacketHi, 1.5, () => { ctx.moveTo(elbow[0] - s * 7, elbow[1] + 2); ctx.lineTo(wrist[0] - s * 9, wrist[1] - 4); });
    ink([ell(wrist[0], wrist[1], h.mode === 'grip' ? 8 : 12.5, h.mode === 'grip' ? 5 : 5.5)], P.jacketMid, 2);
  }

  // hands are closest to the camera, so they are drawn in a local space and scaled up
  const HS = 1.6;
  const HAND_TOP = 136; // fingertips rest on the home row
  // index, middle, ring, pinky: knuckle x (times side), knuckle y, width, segment lengths, fan angle (times -side)
  const FINGERS = [
    { x: -5.6, y: 7.5, w: 4.4, s1: 5, s2: 6.6, a: -0.12 },
    { x: -1.8, y: 8, w: 4.6, s1: 5.6, s2: 7, a: -0.04 },
    { x: 2, y: 7.8, w: 4.3, s1: 5.2, s2: 6.6, a: 0.06 },
    { x: 5.6, y: 7, w: 3.7, s1: 4.2, s2: 5.4, a: 0.16 },
  ];
  function drawHand(h) {
    if (h.mode === 'grip') return; // drawn together with the mug
    const s = h.side;
    ctx.save();
    ctx.translate(h.px, h.py);
    ctx.rotate(h.rot || 0);
    ctx.scale(h.scale || HS, h.scale || HS);
    if (h.lift > 2) drawFistLocal(s); else drawHandLocal(h, s);
    ctx.restore();
    // motion smear while slamming down
    if (!reduce && h.lift < h.prevLift - 1.5) {
      strokePath(P.white, 1.5, () => { for (let k = -1; k <= 1; k++) { ctx.moveTo(h.px + k * 10, h.py - 22); ctx.lineTo(h.px + k * 10, h.py - 8); } });
    }
  }

  // closed fist seen from the front: knuckles on top, curled fingers facing the camera, thumb across
  function drawFistLocal(s) {
    const lw = 1.8 / HS;
    ink([() => ctx.roundRect(-10.5, -3, 21, 10, 4)], P.skinShade, lw);
    for (const f of FINGERS) fillPath(P.skin, ell(s * f.x, -0.5, f.w * 0.42, 1.1)); // knuckle tops
    [3, 2, 1, 0].forEach((i) => {
      const f = FINGERS[i];
      const x = s * f.x;
      ink([() => ctx.roundRect(x - f.w * 0.55, 3, f.w * 1.1, 7.5, f.w * 0.5)], P.skin, lw);
      rect(x - f.w * 0.45, 6.2, f.w * 0.9, 0.6, P.skinShade2);     // middle-joint crease
      rect(x + s * f.w * 0.25, 4, f.w * 0.2, 5.5, P.skinShade);    // side shade
    });
    // thumb wrapped across the index and middle fingers
    const tx0 = s > 0 ? -10.5 : 1;
    ink([() => ctx.roundRect(tx0, 8, 9.5, 4.2, 2)], P.skin, lw);
    rect(s > 0 ? -2.8 : 1.8, 8.8, 1.8, 2.4, P.skinLit);            // thumbnail
  }

  function drawHandLocal(h, s) {
    const lw = 1.8 / HS;
    // thumb: tucked on the inner side, angled toward the space bar
    const th = h.fingers[4];
    ctx.save();
    ctx.translate(-s * 8.5, 4.5);
    ctx.rotate(s * 0.85);
    ink([() => ctx.roundRect(-2.2, 0, 4.4, 5, 2), () => ctx.roundRect(-2.5, 4 + th.p, 5, 5, 2.4)], P.skin, lw);
    fillPath(P.skinShade, () => ctx.roundRect(-2.2, 0, 4.4, 4.5, 2));
    rect(-1.2, 7.2 + th.p, 2.4, 1.3, P.skinLit);
    ctx.restore();
    // back of the hand: faces up and away from the screen light, so it sits in shade
    ink([() => {
      ctx.moveTo(-6.5, -3); ctx.lineTo(6.5, -3);
      ctx.quadraticCurveTo(10.5, 2, 10, 7.5);
      ctx.quadraticCurveTo(0, 10, -10, 7.5);
      ctx.quadraticCurveTo(-10.5, 2, -6.5, -3);
      ctx.closePath();
    }], P.skinShade, lw);
    strokePath(P.skinShade2, 0.8 / HS, () => { for (const f of FINGERS) { ctx.moveTo(s * f.x * 0.5, -1); ctx.lineTo(s * f.x * 0.9, 5.5); } });
    // fingers, pinky first so the index overlaps
    [3, 2, 1, 0].forEach((i) => {
      const f = FINGERS[i], st = h.fingers[i];
      const reach = st.reach || 0;
      const s1 = f.s1, s2 = Math.max(2.5, f.s2 + st.p * 1.6 + st.ry * reach);
      ctx.save();
      ctx.translate(s * f.x + st.rx * reach * 0.9, f.y + st.p * 0.8);
      ctx.rotate(-s * f.a);
      ink([
        () => ctx.roundRect(-f.w / 2, -1, f.w, s1 + 1.5, f.w / 2.4),
        () => ctx.roundRect(-f.w * 0.55, s1 - 0.5, f.w * 1.1, s2, f.w * 0.55),
      ], P.skin, lw);
      fillPath(P.skinShade, () => ctx.roundRect(-f.w / 2, -1, f.w, s1 * 0.85, f.w / 2.4));   // top segment faces away
      rect(-f.w * 0.42, s1 - 0.4, f.w * 0.84, 0.6, P.skinShade2);                             // middle-joint crease
      fillPath(P.skinLit, () => ctx.roundRect(-f.w * 0.3, s1 + s2 - 2.8, f.w * 0.6, 1.9, 0.8)); // nail
      rect(s * f.w * 0.3, s1 + 0.5, f.w * 0.22, s2 - 2, P.skinShade);                         // side shade
      ctx.restore();
    });
    // knuckle highlights
    for (const f of FINGERS) fillPath(P.skin, ell(s * f.x, f.y - 0.6, f.w * 0.38, 0.9));
  }

  // ---------- coffee ----------
  // Right hand reaches for the mug on the deck, brings it up to the mouth, sips, puts it back.
  const MUG_SCALE = 1.3;
  const MUG_REST = [CX + 118, 160];
  const MUG_MOUTH = [CX + 2, 88 + BODY_DY];
  const coffee = { active: false, t0: 0, next: /[?&]coffee\b/.test(location.search) ? 0.8 : 6 + Math.random() * 4, mug: MUG_REST.slice(), carrying: false };
  const ease = (u) => u * u * (3 - 2 * u);
  const lerp2 = (a, b, u) => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u];

  function drawMug(x, by, tilt = 0) {
    ctx.save();
    ctx.translate(x, by);
    ctx.rotate(tilt);
    ctx.scale(MUG_SCALE, MUG_SCALE);
    strokePath(P.out, 3.4, () => ctx.ellipse(6.2, -6, 2.6, 3.2, 0, -Math.PI / 2, Math.PI / 2));
    strokePath(P.deckHi, 1.6, () => ctx.ellipse(6.2, -6, 2.6, 3.2, 0, -Math.PI / 2, Math.PI / 2));
    ink([() => ctx.roundRect(-5, -11, 10, 11, 1.5)], P.white, 2);
    rect(2.5, -10, 2, 9, P.deckHi);   // side shade
    rect(-5, -7.5, 10, 1.5, P.metal); // band
    ctx.restore();
  }
  // hand gripping the mug handle, fingers through the handle, thumb on top
  function drawGrip(x, by, tilt) {
    ctx.save();
    ctx.translate(x, by);
    ctx.rotate(tilt);
    ctx.scale(MUG_SCALE, MUG_SCALE);
    const lw = 1.4;
    ink([() => ctx.roundRect(6, -11, 7, 10, 3)], P.skinShade, lw);
    for (let i = 0; i < 3; i++) ink([() => ctx.roundRect(2.5, -9 + i * 2.8, 7, 2.6, 1.2)], P.skin, lw);
    ink([() => ctx.roundRect(3, -12.6, 6, 2.4, 1.1)], P.skin, lw);
    ctx.restore();
  }
  function mugTilt() {
    const ct = t - coffee.t0;
    return coffee.active && ct > 0.8 && ct < 2.2 ? -0.35 - Math.sin((ct - 0.8) * 3) * 0.08 : 0;
  }

  function updateCoffee(h, now) {
    const kb = [h.x, HAND_TOP + h.y];
    const reach = [MUG_REST[0] + 4, MUG_REST[1] - 16];
    if (!coffee.active) {
      const calm = !active.mega && rage < 0.8 && shown >= active.t.length && cat.state === 'away';
      if (calm && t > coffee.next && !reduce) {
        coffee.active = true;
        coffee.t0 = t;
        holdUntil = Math.max(holdUntil, now + 3.2); // finish the sip before the next line
      } else {
        coffee.mug = MUG_REST.slice();
        coffee.carrying = false;
        return false;
      }
    }
    const ct = t - coffee.t0;
    if (ct >= 3) {
      coffee.active = false;
      coffee.next = t + rnd(10, 18);
      coffee.mug = MUG_REST.slice();
      coffee.carrying = false;
      return false;
    }
    h.lift = 0;
    if (ct < 0.35) {
      [h.px, h.py] = lerp2(kb, reach, ease(ct / 0.35)); h.mode = 'type'; coffee.carrying = false; coffee.mug = MUG_REST.slice();
    } else if (ct < 0.8) {
      coffee.mug = lerp2(MUG_REST, MUG_MOUTH, ease((ct - 0.35) / 0.45)); h.mode = 'grip'; coffee.carrying = true;
    } else if (ct < 2.2) {
      coffee.mug = [MUG_MOUTH[0], MUG_MOUTH[1] - Math.sin((ct - 0.8) * 2.2) * 1.2]; h.mode = 'grip'; coffee.carrying = true;
      mouth = 0;
    } else if (ct < 2.65) {
      coffee.mug = lerp2(MUG_MOUTH, MUG_REST, ease((ct - 2.2) / 0.45)); h.mode = 'grip'; coffee.carrying = true;
    } else {
      [h.px, h.py] = lerp2(reach, kb, ease((ct - 2.65) / 0.35)); h.mode = 'type'; coffee.carrying = false; coffee.mug = MUG_REST.slice();
    }
    return true;
  }

  // ---------- cat ----------
  // An orange tabby jumps onto the lap during calm stretches; its head pokes up over the
  // laptop's far edge and the left hand pets it. It bolts as soon as things get heated.
  const CAT_X = CX + 2;
  const CAT_Y = 147;
  const cat = { state: 'away', t0: 0, next: /[?&]cat\b/.test(location.search) ? 0.5 : 4 + Math.random() * 3, stay: 7, pet: 0, purr: 0 };
  const CAT_IN = 1.2, CAT_OUT = 1.0; // leap durations (s)
  const catCalm = () => !active.mega && rage < 0.75;
  const catUpset = () => !!active.mega || rage > 0.85; // only real rage scares it off
  const CAT_FROM = [CX - 150, 205], CAT_TO = [CX + 150, 205], CAT_LAP = [CAT_X, 144];

  function updateCat(dt) {
    const ct = t - cat.t0;
    if (cat.state === 'away') {
      if (t > cat.next && catCalm() && !coffee.active && !reduce) { cat.state = 'in'; cat.t0 = t; }
    } else if (cat.state === 'in') {
      if (ct >= CAT_IN) { cat.state = 'sit'; cat.t0 = t; cat.stay = rnd(12, 18); }
    } else if (cat.state === 'sit') {
      if (catUpset() || ct > cat.stay) { cat.state = 'out'; cat.t0 = t; }
      else if (cat.pet > 0.8) {
        cat.purr -= dt;
        if (cat.purr <= 0) {
          cat.purr = rnd(0.9, 1.5);
          particles.push({ kind: 'text', text: 'prrr', size: 8, x: CAT_X + 12, y: CAT_Y - 26, vx: 8, vy: -14, life: 0.9 });
        }
      }
    } else if (cat.state === 'out') {
      if (ct >= CAT_OUT) { cat.state = 'away'; cat.next = t + rnd(15, 25); }
    }
    const target = cat.state === 'sit' && t - cat.t0 > 0.3 ? 1 : 0;
    cat.pet += (target - cat.pet) * Math.min(1, dt * 5);
    if (cat.pet < 0.01) cat.pet = 0;
  }

  function drawCatSit(petAmt) {
    const X = (v) => CAT_X + v, Y = (v) => CAT_Y + v;
    const tail = reduce ? 0 : Math.sin(t * 2.2) * 3;
    const tailPath = () => { ctx.moveTo(X(10), Y(0)); ctx.quadraticCurveTo(X(22), Y(-6), X(19 + tail), Y(-22)); };
    strokePath(P.out, 5.5, tailPath);
    strokePath(P.cat, 3.2, tailPath);
    // shoulders (mostly hidden behind the laptop)
    ink([ell(X(0), Y(0), 13, 9)], P.cat, 2);
    fillPath(P.catLight, ell(X(0), Y(-2), 6, 6));
    const lean = petAmt * 1.5;          // leans into the hand
    const hy = -12 + petAmt * 1.2;
    const earUp = 1 - petAmt * 0.6;     // ears flatten while petted
    for (const s of [-1, 1]) {
      ink([() => {
        ctx.moveTo(X(s * 8.5 + lean), Y(hy - 3));
        ctx.lineTo(X(s * (8.5 + 2 * petAmt) + lean), Y(hy - 3 - 10 * earUp));
        ctx.lineTo(X(s * 2.5 + lean), Y(hy - 7));
        ctx.closePath();
      }], P.cat, 2);
      fillPath(P.catLight, () => {
        ctx.moveTo(X(s * 7 + lean), Y(hy - 4));
        ctx.lineTo(X(s * (7.6 + 2 * petAmt) + lean), Y(hy - 3 - 7.5 * earUp));
        ctx.lineTo(X(s * 4 + lean), Y(hy - 6));
        ctx.closePath();
      });
    }
    ink([ell(X(lean), Y(hy), 10, 8.5)], P.cat, 2);
    // tabby stripes
    strokePath(P.catDark, 1, () => {
      for (const o of [-2.5, 0, 2.5]) { ctx.moveTo(X(lean + o), Y(hy - 8)); ctx.lineTo(X(lean + o * 0.8), Y(hy - 4.5)); }
      for (const s of [-1, 1]) { ctx.moveTo(X(lean + s * 10), Y(hy + 1)); ctx.lineTo(X(lean + s * 6.5), Y(hy + 1.5)); }
    });
    fillPath(P.catLight, ell(X(lean), Y(hy + 4), 5, 3.5)); // muzzle
    // eyes: open, or happy closed arcs while petted
    for (const s of [-1, 1]) {
      const ex = X(lean + s * 4.2), ey = Y(hy - 0.5);
      if (petAmt > 0.5) {
        strokePath(P.out, 1.2, () => { ctx.moveTo(ex - 1.8, ey + 0.5); ctx.quadraticCurveTo(ex, ey - 1.5, ex + 1.8, ey + 0.5); });
      } else {
        fillPath(P.iris, ell(ex, ey, 1.8, 2));
        fillPath(P.out, ell(ex, ey, 0.6, 1.7));
        rect(ex - 1, ey - 1.2, 1, 1, P.white);
      }
    }
    // nose, mouth, whiskers
    fillPath(P.catNose, () => { ctx.moveTo(X(lean - 1.3), Y(hy + 2.6)); ctx.lineTo(X(lean + 1.3), Y(hy + 2.6)); ctx.lineTo(X(lean), Y(hy + 3.9)); ctx.closePath(); });
    strokePath(P.catDark, 0.9, () => {
      for (const s of [-1, 1]) { ctx.moveTo(X(lean), Y(hy + 3.9)); ctx.quadraticCurveTo(X(lean + s), Y(hy + 5.5), X(lean + s * 2.2), Y(hy + 4.8)); }
    });
    strokePath(P.line, 0.7, () => {
      for (const s of [-1, 1]) for (const d of [-0.8, 0.8]) { ctx.moveTo(X(lean + s * 4), Y(hy + 4)); ctx.lineTo(X(lean + s * 13), Y(hy + 4 + d * 2)); }
    });
  }

  // mid-air leap, side view, facing +x
  function drawCatLeap(x, y, ang) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(ang);
    const tailPath = () => { ctx.moveTo(-10, 0); ctx.quadraticCurveTo(-18, -2, -24, -8); };
    strokePath(P.out, 5, tailPath);
    strokePath(P.cat, 2.8, tailPath);
    for (const [x0, x1, y1] of [[7, 15, 4], [5, 12, 6], [-7, -15, 5], [-5, -13, 7]]) {
      const leg = () => { ctx.moveTo(x0, 2); ctx.lineTo(x1, y1); };
      strokePath(P.out, 4.5, leg);
      strokePath(P.cat, 2.5, leg);
    }
    ink([ell(0, 0, 12, 5.5)], P.cat, 2);
    fillPath(P.catLight, ell(2, 2.5, 6, 2.2));
    strokePath(P.catDark, 1, () => { for (const o of [-6, -2, 2]) { ctx.moveTo(o, -5); ctx.lineTo(o + 1.5, -1.5); } });
    ink([
      () => { ctx.moveTo(10, -5); ctx.lineTo(11.5, -12); ctx.lineTo(14, -7); ctx.closePath(); },
      () => { ctx.moveTo(15, -6); ctx.lineTo(17.5, -12); ctx.lineTo(18.5, -5); ctx.closePath(); },
      circ(15, -2, 5.5),
    ], P.cat, 2);
    fillPath(P.catLight, ell(18, 0, 2.8, 2.2));
    fillPath(P.out, ell(16.5, -3, 0.8, 1.2));
    ctx.restore();
  }

  function catLeapPos(u, from, to) {
    const p = lerp2(from, to, u);
    return [p[0], p[1] - Math.sin(Math.PI * u) * 40];
  }
  function drawCatLeaping() {
    const ct = t - cat.t0;
    const inbound = cat.state === 'in';
    const u = clamp(ct / (inbound ? CAT_IN : CAT_OUT), 0, 1);
    const from = inbound ? CAT_FROM : CAT_LAP, to = inbound ? CAT_LAP : CAT_TO;
    const [x, y] = catLeapPos(u, from, to);
    const [x2, y2] = catLeapPos(Math.min(1, u + 0.02), from, to);
    drawCatLeap(x, y, Math.atan2(y2 - y, x2 - x) * 0.6);
  }

  function updateHands(dt, mega, now) {
    const heated = mega || rage > 0.85;
    for (const h of hands) {
      h.prevLift = h.lift;
      // index finger rests on F / J
      h.x = KEY[HOME[handName(h)][0]].x - h.side * FINGERS[0].x * HS + (reduce ? 0 : Math.sin(t * 2 + h.ph) * 0.6);
      h.y = reduce ? 0 : Math.sin(t * 9 + h.ph) * 0.6;
      if (h.side === 1 && updateCoffee(h, now)) continue;
      // heated: fists pound the keyboard. Mega = both fists; just heated = right fist, left keeps typing.
      const pounds = mega || (heated && h.side === 1);
      const target = pounds ? Math.max(0, Math.sin(t * 20 + h.ph * 1.85)) * 16 : 0;
      h.lift += (target - h.lift) * Math.min(1, dt * 25);
      if (h.prevLift > 2.5 && h.lift <= 2.5 && pounds) pound(h);
      h.mode = 'type';
      h.px = h.x;
      h.py = HAND_TOP + h.y - h.lift;
      h.rot = 0;
      h.scale = HS;
      // left hand pets the cat: rotates to lie across its head and strokes back and forth
      const petting = h.side === -1 && cat.pet > 0.01;
      if (petting) {
        const e = ease(clamp(cat.pet, 0, 1));
        const stroke = reduce ? 0 : Math.sin(t * 4.5) * 4;
        [h.px, h.py] = lerp2([h.px, h.py], [CAT_X - 21 + stroke, CAT_Y - 21], e);
        h.rot = (-Math.PI / 2) * e;
        h.scale = HS + (0.95 - HS) * e;
      }
      // fingers spring back after each keystroke (the typist drives the presses)
      for (const st of h.fingers) {
        st.p = Math.max(0, st.p - dt * 14);
        if (st.hold > 0) st.hold -= dt;
        else st.reach = Math.max(0, st.reach - dt * 9);
      }
    }
  }

  function menace() {
    if (rage < 0.85 || reduce || Math.floor(t * 8) % 3 === 0) return;
    const words = [['HADİ!', 34, 52], ['OHA!', 238, 40], ['HADİ!', 246, 96]];
    for (const [w, x, y] of words) shoutText(w, x + rnd(-1, 1), y + rnd(-1, 1), 15, P.red);
  }

  // ---------- main loop ----------
  // ?speed=N runs the animation clock faster (handy for screenshots)
  const SPEED = parseFloat((location.search.match(/[?&]speed=([\d.]+)/) || [])[1] || '1');
  let last = performance.now();
  function frame(nowMs) {
    const dt = Math.min(0.05, (nowMs - last) / 1000) * SPEED;
    last = nowMs;
    t += dt;
    const now = nowMs / 1000;

    rage += (rageTarget - rage) * Math.min(1, dt * 3);
    impact = Math.max(0, impact - dt);
    for (const k of KEYS) k.flash = Math.max(0, k.flash - dt * 10);

    tickDialogue(dt, now);
    const mega = !!active.mega;
    updateCat(dt);
    updateHands(dt, mega, now);
    tickTypist(dt);
    tickParticles(dt);

    // render
    ctx.save();
    if (!reduce) {
      const s = (rage - 0.5) * (mega ? 4 : 1.5);
      if (s > 0) ctx.translate(Math.round(rnd(-s, s)), Math.round(rnd(-s, s)));
    }
    if (impact > 0) {
      rect(-8, -8, W + 16, H + 16, P.out);
      speedLines(P.white, 44, 36);
    } else {
      drawBackground();
      if (!reduce && rage > 0.6) speedLines(P.line, 24, 44);
    }
    menace();
    const anger = clamp((rage - 0.4) / 0.6, 0, 1);
    const bob = reduce ? 0 : Math.round(Math.sin(t * 22) * 0.8 * rage);
    // body + head sit a little lower so the tall hair fits in frame
    ctx.save();
    ctx.translate(0, BODY_DY);
    drawBody();
    drawHead(bob, anger, mega && rage > 0.9);
    ctx.restore();
    if (cat.state === 'sit') drawCatSit(ease(clamp(cat.pet, 0, 1)));
    drawDesk();
    drawDeck();
    if (!coffee.carrying) drawMug(coffee.mug[0], coffee.mug[1]);
    for (const h of hands) drawArm(h);
    for (const h of hands) drawHand(h);
    if (coffee.carrying) {
      const tilt = mugTilt();
      drawMug(coffee.mug[0], coffee.mug[1], tilt);
      drawGrip(coffee.mug[0], coffee.mug[1], tilt);
    }
    if (cat.state === 'in' || cat.state === 'out') drawCatLeaping();
    drawParticles();
    ctx.restore();
    quantize();

    requestAnimationFrame(frame);
  }

  // ---------- input ----------
  // click: jump to a random different phrase
  function randomPhrase() {
    let i;
    do { i = Math.floor(rnd(script.length)); } while (i === cur && script.length > 1);
    say(i);
  }
  window.addEventListener('pointerdown', (e) => {
    if (e.target.closest('a, button')) return;
    initAudio();
    randomPhrase();
    document.getElementById('prompt').classList.add('gone');
  });
  muteBtn.addEventListener('click', () => { initAudio(); setMuted(!muted); });
  window.addEventListener('keydown', (e) => {
    if (e.key === 'm' || e.key === 'M') { initAudio(); setMuted(!muted); }
  });

  say(/[?&]mega\b/.test(location.search) ? 2 : 0);
  requestAnimationFrame(frame);
})();
