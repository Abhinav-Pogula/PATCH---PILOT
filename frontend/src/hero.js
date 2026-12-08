import { readRepository, repositoryName } from './api.js';

(function () {
  const root = document.getElementById('pp-root');
  const gridCanvas = document.getElementById('pp-grid');
  const crowd = document.getElementById('pp-crowd');
  const form = document.getElementById('pp-form');
  const inputPill = document.getElementById('pp-input-pill');
  const input = document.getElementById('pp-input');
  const status = document.getElementById('pp-status');
  const submitBtn = document.getElementById('pp-submit-btn');
  const flyingPlane = document.getElementById('pp-flying-plane');
  const trailPath = document.getElementById('pp-trail-path');
  const trailSvg = trailPath ? trailPath.ownerSVGElement : null;
  const transitionRepo = document.getElementById('pp-transition-repo');

  if (!root || !gridCanvas || !crowd) return;

  /* 1. Interactive Background Grid */
  const gctx = gridCanvas.getContext('2d');
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  let W = root.clientWidth || window.innerWidth || 1280;
  let H = root.clientHeight || window.innerHeight || 720;
  let mouseX = W * 0.5;
  let mouseY = H * 0.36;
  const CELL = 48;

  function sizeGrid() {
    W = root.clientWidth || window.innerWidth || 1280;
    H = root.clientHeight || window.innerHeight || 720;
    gridCanvas.width = W * dpr;
    gridCanvas.height = H * dpr;
    gctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  sizeGrid();

  window.addEventListener('pointermove', (e) => {
    const rect = root.getBoundingClientRect();
    mouseX = e.clientX - rect.left;
    mouseY = e.clientY - rect.top;
  });

  function drawGrid(now) {
    gctx.clearRect(0, 0, W, H);
    const cols = Math.ceil(W / CELL) + 1;
    const rows = Math.ceil(H / CELL) + 1;

    gctx.strokeStyle = 'rgba(255, 255, 255, 0.11)';
    gctx.lineWidth = 1;
    gctx.beginPath();
    for (let c = 0; c <= cols; c++) {
      if (c % 4 === 0) continue;
      const x = c * CELL + 0.5;
      gctx.moveTo(x, 0);
      gctx.lineTo(x, H);
    }
    for (let r = 0; r <= rows; r++) {
      if (r % 4 === 0) continue;
      const y = r * CELL + 0.5;
      gctx.moveTo(0, y);
      gctx.lineTo(W, y);
    }
    gctx.stroke();

    gctx.strokeStyle = 'rgba(255, 255, 255, 0.20)';
    gctx.lineWidth = 1;
    gctx.beginPath();
    for (let c = 0; c <= cols; c += 4) {
      const x = c * CELL + 0.5;
      gctx.moveTo(x, 0);
      gctx.lineTo(x, H);
    }
    for (let r = 0; r <= rows; r += 4) {
      const y = r * CELL + 0.5;
      gctx.moveTo(0, y);
      gctx.lineTo(W, y);
    }
    gctx.stroke();

    gctx.fillStyle = 'rgba(16, 185, 129, 0.45)';
    for (let c = 0; c <= cols; c += 4) {
      for (let r = 0; r <= rows; r += 4) {
        gctx.fillRect(c * CELL - 1, r * CELL - 1, 3, 3);
      }
    }

    const radius = 240;
    const cStart = Math.max(0, Math.floor((mouseX - radius) / CELL));
    const cEnd = Math.min(cols, Math.ceil((mouseX + radius) / CELL));
    const rStart = Math.max(0, Math.floor((mouseY - radius) / CELL));
    const rEnd = Math.min(rows, Math.ceil((mouseY + radius) / CELL));

    for (let c = cStart; c <= cEnd; c++) {
      for (let r = rStart; r <= rEnd; r++) {
        const cx = c * CELL + CELL * 0.5;
        const cy = r * CELL + CELL * 0.5;
        const dist = Math.hypot(cx - mouseX, cy - mouseY);
        if (dist < radius) {
          const falloff = 1 - dist / radius;
          const pulse = 0.85 + 0.15 * Math.sin(now * 2 + c * 0.6 + r * 0.4);
          gctx.fillStyle = `rgba(16, 185, 129, ${(falloff * falloff * 0.16 * pulse).toFixed(3)})`;
          gctx.fillRect(c * CELL + 1, r * CELL + 1, CELL - 2, CELL - 2);
          gctx.strokeStyle = `rgba(16, 185, 129, ${(falloff * 0.35).toFixed(3)})`;
          gctx.strokeRect(c * CELL + 0.5, r * CELL + 0.5, CELL - 1, CELL - 1);
        }
      }
    }
  }

  /* 2. Hand-Drawn Doodle Ink Characters (Sketchy Open-Peeps Style) */
  const PEEPS = [
    () => `<svg class="peep-svg pp-peep" viewBox="0 0 140 232" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path d="M35 186C37 140 41 104 51 94C57 88 83 88 89 94C99 104 103 140 105 186Z" fill="#18181B" stroke="#000000" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M33 186C35 138 40 99 54 92L61 136L57 186Z" fill="#FFFFFF" stroke="#000000" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M107 186C105 138 100 99 86 92L79 136L83 186Z" fill="#FFFFFF" stroke="#000000" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M44 48C40 42 42 36 48 39M96 48C101 42 99 36 93 39" stroke="#000000" stroke-width="2.6" stroke-linecap="round"/>
      <path d="M49 46C49 27 59 20 71 20C83 20 91 28 91 46V64C91 77 82 85 70 85C58 85 49 77 49 64Z" fill="#FFFFFF" stroke="#000000" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M51 37L90 48" stroke="#000000" stroke-width="2.6" stroke-linecap="round"/>
      <ellipse cx="78" cy="46" rx="7" ry="6" fill="#000000"/>
      <circle cx="60" cy="46" r="2.3" fill="#000000"/>
      <path d="M57 62C62 59 77 59 82 62C81 71 60 72 57 62Z" fill="#FFFFFF" stroke="#000000" stroke-width="2.4" stroke-linejoin="round"/>
      <path d="M63 60V69M70 60V69M76 60V69M59 65H80" stroke="#000000" stroke-width="1.8" stroke-linecap="round"/>
    </svg>`,
    () => `<svg class="peep-svg pp-peep" viewBox="0 0 140 232" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path d="M38 186L42 104C44 93 55 88 70 88C85 88 96 93 98 104L102 186Z" fill="#000000" stroke="#000000" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M59 90L70 107L81 90Z" fill="#FFFFFF" stroke="#000000" stroke-width="2.4" stroke-linejoin="round"/>
      <path class="greeting-hand" d="M43 138C30 132 23 122 21 112C20 106 24 103 27 108L31 104C33 102 36 105 34 110L38 109C41 110 40 116 37 119L45 126" fill="#FFFFFF" stroke="#000000" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M97 138C110 132 117 122 119 112C120 106 116 103 113 108L109 104C107 102 104 105 106 110L102 109C99 110 100 116 103 119L95 126" fill="#FFFFFF" stroke="#000000" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M52 38C52 28 60 24 70 24C80 24 88 28 88 38V63C88 75 80 83 70 83C60 83 52 75 52 63Z" fill="#FFFFFF" stroke="#000000" stroke-width="3" stroke-linecap="round"/>
      <path d="M50 36L53 19L88 18L89 35C82 31 60 31 50 36Z" fill="#000000" stroke="#000000" stroke-width="2.4" stroke-linejoin="round"/>
      <path d="M59 44C61 42 64 42 65 44M75 44C77 42 80 42 81 44" stroke="#000000" stroke-width="2" stroke-linecap="round"/>
      <circle cx="62" cy="51" r="2.2" fill="#000000"/><circle cx="77" cy="51" r="2.2" fill="#000000"/>
      <path d="M68 53L67 60L71 60" stroke="#000000" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M63 68C67 72 74 72 78 68" stroke="#000000" stroke-width="2.4" stroke-linecap="round"/>
    </svg>`,
    () => `<svg class="peep-svg pp-peep" viewBox="0 0 140 232" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path d="M32 186C34 134 40 94 70 90C100 94 106 134 108 186Z" fill="#18181B" stroke="#000000" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M40 88C38 54 46 22 70 22C94 22 102 54 100 92C90 104 52 104 40 88Z" fill="#18181B" stroke="#000000" stroke-width="3" stroke-linejoin="round"/>
      <path d="M44 96C56 105 84 105 96 96" stroke="#FFFFFF" stroke-width="2.2" stroke-linecap="round"/>
      <path d="M52 44C52 33 60 28 70 28C80 28 88 33 88 44V63C88 74 80 82 70 82C60 82 52 74 52 63Z" fill="#FFFFFF" stroke="#000000" stroke-width="2.8"/>
      <circle cx="62" cy="52" r="6.5" fill="none" stroke="#000000" stroke-width="2.1"/>
      <circle cx="78" cy="52" r="6.5" fill="none" stroke="#000000" stroke-width="2.1"/>
      <line x1="68.5" y1="52" x2="71.5" y2="52" stroke="#000000" stroke-width="2.1"/>
      <circle cx="62" cy="52" r="1.8" fill="#000000"/><circle cx="78" cy="52" r="1.8" fill="#000000"/>
      <path d="M64 68C68 72 73 72 77 68" stroke="#000000" stroke-width="2.3" stroke-linecap="round"/>
    </svg>`,
    () => `<svg class="peep-svg pp-peep" viewBox="0 0 140 232" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path d="M36 186L42 100C45 91 56 88 70 88C84 88 95 91 98 100L104 186Z" fill="#FFFFFF" stroke="#000000" stroke-width="3" stroke-linejoin="round"/>
      <path d="M55 92V186M85 92V186" stroke="#000000" stroke-width="2.8" stroke-linecap="round"/>
      <path d="M56 105H84M56 116H84M56 127H84M56 138H84M56 149H84M56 160H84" stroke="#000000" stroke-width="2.3"/>
      <ellipse cx="70" cy="39" rx="39" ry="10" transform="rotate(-4 70 39)" fill="#000000"/>
      <path d="M49 36C50 19 59 14 70 14C81 14 90 19 91 36Z" fill="#000000"/>
      <path d="M52 44C52 35 60 32 70 32C80 32 88 35 88 44V65C88 76 80 83 70 83C60 83 52 76 52 65Z" fill="#FFFFFF" stroke="#000000" stroke-width="3"/>
      <circle cx="62" cy="52" r="6" fill="none" stroke="#000000" stroke-width="2.2"/>
      <circle cx="78" cy="52" r="6" fill="none" stroke="#000000" stroke-width="2.2"/>
      <line x1="68" y1="52" x2="72" y2="52" stroke="#000000" stroke-width="2.2"/>
      <circle cx="62" cy="52" r="1.6" fill="#000000"/><circle cx="78" cy="52" r="1.6" fill="#000000"/>
      <path d="M59 66C64 62 76 62 81 66C76 70 64 70 59 66Z" fill="#000000"/>
      <path d="M66 74C68 77 72 77 74 74" stroke="#000000" stroke-width="2.4" stroke-linecap="round"/>
    </svg>`,
    () => `<svg class="peep-svg pp-peep" viewBox="0 0 140 232" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path d="M38 186L43 102C46 92 56 88 70 88C84 88 94 92 97 102L102 186Z" fill="#FFFFFF" stroke="#000000" stroke-width="3" stroke-linejoin="round"/>
      <path d="M57 90L70 112L83 90" fill="none" stroke="#000000" stroke-width="2.6" stroke-linejoin="round"/>
      <path d="M70 112V186" stroke="#000000" stroke-width="2.2" stroke-linecap="round"/>
      <path d="M46 47C41 37 45 25 53 23C56 15 67 13 75 18C83 14 94 19 95 28C101 33 99 44 93 49Z" fill="#000000" stroke="#000000" stroke-width="2.4" stroke-linejoin="round"/>
      <path d="M52 40C52 30 60 26 70 26C80 26 88 30 88 40V64C88 75 80 83 70 83C60 83 52 75 52 64Z" fill="#FFFFFF" stroke="#000000" stroke-width="3"/>
      <path d="M53 39C60 32 76 32 87 39" stroke="#000000" stroke-width="3" stroke-linecap="round"/>
      <circle cx="62" cy="52" r="2.2" fill="#000000"/><circle cx="77" cy="52" r="2.2" fill="#000000"/>
      <path d="M62 67C66 72 74 72 78 67" stroke="#000000" stroke-width="2.5" stroke-linecap="round"/>
    </svg>`,
    () => `<svg class="peep-svg pp-peep" viewBox="0 0 140 232" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path d="M37 186L43 102C45 92 55 88 70 88C85 88 95 92 97 102L103 186Z" fill="#18181B" stroke="#000000" stroke-width="3" stroke-linejoin="round"/>
      <path d="M54 90C59 102 81 102 86 90" fill="none" stroke="#FFFFFF" stroke-width="2.4" stroke-linecap="round"/>
      <path d="M63 98C62 110 64 120 63 128M77 98C78 110 76 120 77 128" stroke="#FFFFFF" stroke-width="2.2" stroke-linecap="round"/>
      <path d="M46 52C46 27 56 19 70 19C84 19 94 27 94 52" fill="none" stroke="#000000" stroke-width="4.5" stroke-linecap="round"/>
      <rect x="41" y="45" width="9" height="19" rx="4.5" fill="#000000"/>
      <rect x="90" y="45" width="9" height="19" rx="4.5" fill="#000000"/>
      <rect x="51" y="34" width="38" height="48" rx="18" fill="#FFFFFF" stroke="#000000" stroke-width="3"/>
      <path d="M51 42C56 29 67 26 77 28C84 29 88 35 89 42C82 36 74 35 66 36C59 37 54 39 51 42Z" fill="#000000"/>
      <rect x="55" y="48" width="12" height="9" rx="2.5" fill="none" stroke="#000000" stroke-width="2.2"/>
      <rect x="73" y="48" width="12" height="9" rx="2.5" fill="none" stroke="#000000" stroke-width="2.2"/>
      <line x1="67" y1="52" x2="73" y2="52" stroke="#000000" stroke-width="2.2"/>
      <path d="M64 69C67 72 73 72 76 69" stroke="#000000" stroke-width="2.3" stroke-linecap="round"/>
    </svg>`,
    () => `<svg class="peep-svg pp-peep" viewBox="0 0 140 232" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path d="M46 40C42 54 39 74 42 94L98 94C101 74 98 54 94 40C88 22 52 22 46 40Z" fill="#000000"/>
      <path d="M38 186L44 102C46 92 56 88 70 88C84 88 94 92 96 102L102 186Z" fill="#FFFFFF" stroke="#000000" stroke-width="3" stroke-linejoin="round"/>
      <path d="M77 116H89V129H77Z" fill="none" stroke="#000000" stroke-width="2" stroke-linejoin="round"/>
      <path d="M52 40C52 30 60 26 70 26C80 26 88 30 88 40V64C88 75 80 83 70 83C60 83 52 75 52 64Z" fill="#FFFFFF" stroke="#000000" stroke-width="3"/>
      <path d="M52 41C60 33 73 33 88 42" stroke="#000000" stroke-width="3" stroke-linecap="round"/>
      <circle cx="62" cy="52" r="2.2" fill="#000000"/><circle cx="77" cy="52" r="2.2" fill="#000000"/>
      <path d="M63 67C67 71 74 71 78 67" stroke="#000000" stroke-width="2.4" stroke-linecap="round"/>
    </svg>`,
    () => `<svg class="peep-svg pp-peep" viewBox="0 0 140 232" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path d="M37 186L43 102C46 92 56 88 70 88C84 88 94 92 97 102L103 186Z" fill="#18181B" stroke="#000000" stroke-width="3" stroke-linejoin="round"/>
      <path d="M66 122L74 122L69 135H76L65 152L68 137H62Z" fill="#FFFFFF"/>
      <line x1="70" y1="32" x2="70" y2="17" stroke="#000000" stroke-width="2.6" stroke-linecap="round"/>
      <circle cx="70" cy="14" r="4.2" fill="#FFFFFF" stroke="#000000" stroke-width="2.4"/>
      <rect x="50" y="33" width="40" height="49" rx="18" fill="#FFFFFF" stroke="#000000" stroke-width="3"/>
      <circle cx="60" cy="54" r="5.5" fill="none" stroke="#000000" stroke-width="2"/>
      <circle cx="70" cy="46" r="5" fill="none" stroke="#000000" stroke-width="2"/>
      <circle cx="80" cy="54" r="5.5" fill="none" stroke="#000000" stroke-width="2"/>
      <circle cx="60" cy="54" r="1.6" fill="#000000"/><circle cx="70" cy="46" r="1.6" fill="#000000"/><circle cx="80" cy="54" r="1.6" fill="#000000"/>
      <path d="M62 69C66 65 74 65 78 69" stroke="#000000" stroke-width="2.3" stroke-linecap="round"/>
      <path d="M64 68L65 72L67 68M73 68L75 72L76 68" stroke="#000000" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
    </svg>`,
  ];

  /* 3. Randomized Time-Aware Greetings, Facts, Jokes & Commands */
  const rnd = Math.random;

  function timeGreetings() {
    const hour = new Date().getHours();
    if (hour >= 5 && hour < 12) {
      return [
        'Good morning, builder!',
        'Morning! Coffee and commits?',
        'Good morning! Ready to ship?',
      ];
    }
    if (hour >= 12 && hour < 17) {
      return [
        'Good afternoon, dev!',
        'Good afternoon! Ready to squash a bug?',
        'Afternoon! Let’s inspect a repo.',
      ];
    }
    if (hour >= 17 && hour < 21) {
      return [
        'Good evening, coder!',
        'Good evening! Time for a clean PR.',
        'Evening! What are we fixing tonight?',
      ];
    }
    return [
      'Burning the midnight oil?',
      'Good night, fellow debugger!',
      'Late-night coding session?',
    ];
  }

  const FACTS_AND_FUN = [
    'Fact: Linus built Git in just 10 days!',
    'Fact: The first computer bug was a real moth.',
    'Git tracks snapshots, not just file diffs.',
    'Fact: 90%+ of modern apps run on open source.',
    'Works on my machine! ¯\\_(ツ)_/¯',
    '99 little bugs in the code... patch one!',
    'My rubber duck just approved this PR.',
    'Did you try turning the server off and on?',
    'git push --force? Bold move today.',
    'Tabs or spaces? Choose wisely!',
    'Missing semicolon on line 1... classic.',
    'Commit often, push with confidence!',
  ];

  const PROMPTS = [
    'Enter a GitHub repo link above!',
    'Try typing owner/repo & hit Send!',
    'Enter a command or repo URL!',
    'Found a good first issue yet?',
    'Try vercel/next.js or fastapi/fastapi!',
    'Paste a repo to map its architecture.',
    'Curious about a stack? Drop the link!',
  ];

  function shuffle(arr) {
    const copy = [...arr];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }

  let deck = [];
  let lastLine = '';
  let greetingCount = 0;

  function nextLine() {
    if (greetingCount === 0) {
      greetingCount++;
      const greetings = timeGreetings();
      const pick = greetings[Math.floor(rnd() * greetings.length)];
      lastLine = pick;
      return pick;
    }
    if (!deck.length) {
      deck = shuffle([...timeGreetings().slice(0, 2), ...FACTS_AND_FUN, ...PROMPTS]);
    }
    let line = deck.pop();
    if (line === lastLine && deck.length) {
      const swap = deck.pop();
      deck.unshift(line);
      line = swap;
    }
    lastLine = line;
    return line;
  }

  /* 4. Populate Balanced Full-Width Crowd (Every Character Moves From Start!) */
  const people = [];
  let totalPeeps = 32;
  const OUTLINE =
    'drop-shadow(1.5px 0 0 #FFFFFF) drop-shadow(-1.5px 0 0 #FFFFFF) drop-shadow(0 1.5px 0 #FFFFFF) drop-shadow(0 -1.5px 0 #FFFFFF)';

  function depthFilter(depth) {
    const contrast = depth >= 0.55 ? 1 : (0.86 + 0.14 * (depth / 0.55)).toFixed(2);
    const brightness = depth >= 0.55 ? 1 : (0.84 + 0.16 * (depth / 0.55)).toFixed(2);
    return depth >= 0.55
      ? OUTLINE
      : `contrast(${contrast}) brightness(${brightness}) ${OUTLINE}`;
  }

  let inputEnergy = 1;
  if (input) {
    input.addEventListener('focus', () => { inputEnergy = 1.3; });
    input.addEventListener('blur', () => { inputEnergy = 1; });
    input.addEventListener('input', () => { inputEnergy = 1.55; });
  }

  function place(p, idx, anywhere) {
    const type = idx % PEEPS.length;
    const layer = (idx * 2 + (idx % 3)) % 3;
    const crowdScale = Math.min(0.95, Math.max(0.72, (crowd.clientHeight || 240) / 255));
    p.type = type;
    // Depth 0 = back row, 1 = mid row, 2 = front row anchored right at the viewport bottom edge
    p.depth = layer === 0 ? 0.15 : layer === 1 ? 0.55 : 0.95;
    p.bottomPx = layer === 0 ? 22 + rnd() * 12 : layer === 1 ? 8 + rnd() * 10 : -8 + rnd() * 6;
    const width = (92 + p.depth * 38) * crowdScale;
    p.w = width + 3;
    p.h = width * 1.58 + 3;
    p.dir = idx % 2 === 0 ? 1 : -1;
    // Cohesive speed range prevents bunching/clumping while keeping natural variation
    p.speed = 25 + 9 * p.depth + rnd() * 4;
    if (anywhere) {
      const slot = 100 / totalPeeps;
      p.x = Math.max(0.5, Math.min(99.5, idx * slot + slot * (0.25 + rnd() * 0.5)));
    } else {
      p.x = p.dir > 0 ? -5 : 105;
    }
    p.ph = rnd() * 6.283;
    p.bob = 0;
    p.px = (p.x / 100) * W;
    p.el.style.cssText = `bottom:${p.bottomPx.toFixed(1)}px;width:${p.w.toFixed(1)}px;height:${p.h.toFixed(1)}px;z-index:${Math.round(p.depth * 100) + idx}`;
    p.svg.style.opacity = p.depth >= 0.55 ? '1' : (0.82 + 0.18 * p.depth).toFixed(2);
    p.svg.style.filter = depthFilter(p.depth);
    p.svg.style.transform = `scaleX(${p.dir})`;
  }

  function populateCrowd() {
    people.length = 0;
    crowd.replaceChildren();
    totalPeeps = Math.max(24, Math.min(38, Math.round(W / 38)));
    for (let i = 0; i < totalPeeps; i++) {
      const el = document.createElement('div');
      el.className = 'pp-pw';
      el.innerHTML = `<div class="pp-pe"><div class="pp-hp">${PEEPS[i % PEEPS.length]()}</div></div>`;
      crowd.appendChild(el);
      const svg = el.querySelector('.pp-peep');
      const leg = (x) =>
        `<g class="pp-leg"><path d="M${x} 168 l1 27 -2 20 13 1" fill="none" stroke="#18181b" stroke-width="10" stroke-linejoin="round" stroke-linecap="round"/></g>`;
      svg.insertAdjacentHTML('afterbegin', leg(57) + leg(81));
      const p = {
        idx: i,
        el,
        pe: el.firstChild,
        svg,
        legs: svg.querySelectorAll('.pp-leg'),
      };
      place(p, i, true);
      people.push(p);
    }
  }
  populateCrowd();

  /* 5. Calm Random Speech Bubbles (1-2 popups per ~15s, no spamming) */
  const activeBubble = (() => {
    const tip = document.createElement('div');
    tip.className = 'pp-tip';
    tip.setAttribute('aria-hidden', 'true');
    tip.innerHTML = '<div class="pp-cen"><div class="pp-tbox"></div></div>';
    root.appendChild(tip);
    return {
      tip,
      box: tip.querySelector('.pp-tbox'),
      person: null,
      t0: 0,
      dur: 4.2,
      nextAt: 0.8,
      lastIdx: -1,
    };
  })();

  function resetBubbles() {
    if (activeBubble.person) {
      activeBubble.person.el.classList.remove('is-speaking');
      activeBubble.person = null;
    }
    activeBubble.box.style.transform = 'scale(0)';
    activeBubble.box.style.opacity = '0';
  }

  function updateBubbles(now) {
    const formRect = form ? form.getBoundingClientRect() : null;
    const rootRect = root.getBoundingClientRect();
    const minTop = formRect ? Math.max(70, formRect.bottom - rootRect.top + 38) : 70;

    if (activeBubble.person) {
      const p = activeBubble.person;
      const age = now - activeBubble.t0;
      const outOfBounds = p.px < 90 || p.px > W - 90;

      if (age > activeBubble.dur - 0.32 || outOfBounds) {
        activeBubble.box.style.transform = 'scale(0)';
        activeBubble.box.style.opacity = '0';
        p.el.classList.remove('is-speaking');
      }

      if (age >= activeBubble.dur || (outOfBounds && age > 0.4)) {
        p.el.classList.remove('is-speaking');
        activeBubble.person = null;
        // Calm 5.5s-8.5s gap so popups happen ~1-2 times every 15 seconds
        activeBubble.nextAt = now + 5.5 + rnd() * 3.0;
        return;
      }

      const half = Math.max(85, activeBubble.box.offsetWidth / 2 + 12);
      const x = Math.max(half, Math.min(W - half, p.px));
      const rawY = H - p.bottomPx - p.h * 0.94 + p.bob - 10;
      const y = Math.max(minTop, Math.min(H - 60, rawY));
      activeBubble.tip.style.zIndex = String(220 + Math.round(p.depth * 100));
      activeBubble.tip.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`;
      const boxW = activeBubble.box.offsetWidth || 180;
      const pointer = Math.max(12, Math.min(boxW - 12, boxW / 2 + p.px - x));
      activeBubble.box.style.setProperty('--pointer', `${pointer.toFixed(1)}px`);
      return;
    }

    if (now >= activeBubble.nextAt) {
      const candidates = people.filter((p) => {
        if (p.depth < 0.5 || p.idx === activeBubble.lastIdx) return false;
        if (p.px < 150 || p.px > W - 150) return false;
        const occluded = people.some(
          (other) => other !== p && other.bottomPx < p.bottomPx && Math.abs(other.px - p.px) < other.w * 0.36,
        );
        return !occluded;
      });
      const pool = candidates.length
        ? candidates
        : people.filter((p) => p.idx !== activeBubble.lastIdx && p.px > 120 && p.px < W - 120);

      if (!pool.length) {
        activeBubble.nextAt = now + 0.6;
        return;
      }

      const picked = pool[Math.floor(rnd() * pool.length)];
      activeBubble.person = picked;
      activeBubble.lastIdx = picked.idx;
      activeBubble.t0 = now;
      activeBubble.dur = 4.0 + rnd() * 1.2;
      picked.el.classList.add('is-speaking');
      activeBubble.box.textContent = nextLine();
      activeBubble.box.style.maxWidth = `${Math.max(180, Math.min(300, W - 48))}px`;
      activeBubble.box.style.transform = 'scale(1)';
      activeBubble.box.style.opacity = '1';
      activeBubble.tip.hidden = false;
    }
  }
  resetBubbles();

  /* 6. Continuous Crowd Animation Loop */
  function tick(now, dt) {
    inputEnergy += (1 - inputEnergy) * Math.min(1, dt * 1.8);
    for (const p of people) {
      const distance = p.speed * inputEnergy * dt;
      p.x += (p.dir * distance * 100) / W;
      p.ph += (distance * Math.PI) / (p.w * 0.22);
      if (p.x > 107 || p.x < -7) place(p, p.idx, false);
      const s = Math.sin(p.ph);
      const stride = s * 25;
      p.legs[0].setAttribute('transform', `rotate(${stride.toFixed(1)} 57 168)`);
      p.legs[1].setAttribute('transform', `rotate(${(-stride).toFixed(1)} 81 168)`);
      const tilt = s * (2.0 + 0.9 * p.depth) * Math.min(1.15, inputEnergy);
      p.bob = -Math.abs(s) * (1.8 + 1.6 * p.depth);
      p.px = (p.x / 100) * W;
      p.pe.style.transform = `translate3d(${(p.px - p.w / 2).toFixed(1)}px,${p.bob.toFixed(1)}px,0) rotate(${tilt.toFixed(2)}deg)`;
    }

    const ordered = [...people].sort((a, b) => b.bottomPx - a.bottomPx || a.idx - b.idx);
    for (let i = 0; i < ordered.length; i++) {
      ordered[i].el.style.zIndex = String(10 + i * 2);
    }

    updateBubbles(now);
    drawGrid(now);
  }

  /* 7. Send Button -> Paper Plane Morph, Flight Arc & Smooth Page Transition */
  let isLaunching = false;

  function resetLaunchState() {
    isLaunching = false;
    root.classList.remove('is-transitioning');
    if (input) input.readOnly = false;
    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.classList.remove('is-morphing', 'is-launching');
    }
    if (flyingPlane) flyingPlane.style.opacity = '0';
    if (trailPath) {
      trailPath.style.transition = '';
      trailPath.style.opacity = '0';
      trailPath.setAttribute('d', '');
    }
    root.getAnimations?.().forEach((a) => a.cancel());
    if (status) status.textContent = '';
  }

  function launchToRepository(rawValue) {
    if (isLaunching) return;
    const repo = repositoryName(rawValue);
    if (!repo) {
      if (status) status.textContent = 'Enter a GitHub repository URL or owner/repo (e.g. vercel/next.js).';
      if (inputPill) {
        inputPill.classList.remove('pp-shake');
        void inputPill.offsetWidth;
        inputPill.classList.add('pp-shake');
      }
      input?.focus();
      return;
    }

    isLaunching = true;
    if (submitBtn) submitBtn.disabled = true;
    if (input) input.readOnly = true;
    if (status) status.textContent = `Launching ${repo}…`;
    if (transitionRepo) transitionRepo.textContent = repo;

    // Warm GitHub cache in background without blocking the smooth transition
    readRepository(repo).catch(() => null);

    if (!submitBtn || !flyingPlane || !trailPath || !trailSvg) {
      location.assign('./repository.html?' + new URLSearchParams({ repo }));
      return;
    }

    const rootRect = root.getBoundingClientRect();
    const btnRect = submitBtn.getBoundingClientRect();
    const startX = btnRect.left - rootRect.left + btnRect.width / 2;
    const startY = btnRect.top - rootRect.top + btnRect.height / 2;

    // Phase 1: Morph Send button into a circular paper-plane launcher
    submitBtn.classList.add('is-morphing');

    setTimeout(() => {
      const endX = rootRect.width + 72;
      const endY = Math.max(44, startY - Math.min(340, rootRect.height * 0.42));
      const cp1X = startX + 140;
      const cp1Y = startY - 170;
      const cp2X = rootRect.width * 0.72;
      const cp2Y = endY + 36;

      trailSvg.setAttribute('viewBox', `0 0 ${rootRect.width} ${rootRect.height}`);
      const d = `M ${startX.toFixed(1)} ${startY.toFixed(1)} C ${cp1X.toFixed(1)} ${cp1Y.toFixed(1)}, ${cp2X.toFixed(1)} ${cp2Y.toFixed(1)}, ${endX.toFixed(1)} ${endY.toFixed(1)}`;
      trailPath.setAttribute('d', d);
      const pathLen = trailPath.getTotalLength();
      trailPath.style.strokeDasharray = `${pathLen}`;
      trailPath.style.strokeDashoffset = `${pathLen}`;
      trailPath.style.opacity = '1';

      submitBtn.classList.add('is-launching');

      const cubic = (t, p0, p1, p2, p3) => {
        const mt = 1 - t;
        return mt * mt * mt * p0 + 3 * mt * mt * t * p1 + 3 * mt * t * t * p2 + t * t * t * p3;
      };

      const duration = 980;
      const tStart = performance.now();
      let transitionTriggered = false;

      function animateFlight(nowMs) {
        const rawT = Math.min(1, (nowMs - tStart) / duration);
        const t = 1 - Math.pow(1 - rawT, 2.1);

        const x = cubic(t, startX, cp1X, cp2X, endX);
        const y = cubic(t, startY, cp1Y, cp2Y, endY);
        const nt = Math.min(1, t + 0.02);
        const nx = cubic(nt, startX, cp1X, cp2X, endX);
        const ny = cubic(nt, startY, cp1Y, cp2Y, endY);
        const angle = Math.atan2(ny - y, nx - x) * (180 / Math.PI) + 45;
        const scale = 1 + Math.sin(rawT * Math.PI) * 0.24;

        flyingPlane.style.opacity = rawT > 0.9 ? `${((1 - rawT) / 0.1).toFixed(2)}` : '1';
        flyingPlane.style.transform = `translate(${(x - 23).toFixed(1)}px, ${(y - 23).toFixed(1)}px) rotate(${angle.toFixed(1)}deg) scale(${scale.toFixed(2)})`;
        trailPath.style.strokeDashoffset = `${(pathLen * (1 - t)).toFixed(1)}`;

        if (rawT > 0.38 && !transitionTriggered) {
          transitionTriggered = true;
          root.classList.add('is-transitioning');
        }

        if (rawT < 1) {
          requestAnimationFrame(animateFlight);
        } else {
          trailPath.style.transition = 'opacity 0.3s ease';
          trailPath.style.opacity = '0';
          const fade = root.animate?.(
            [{ opacity: 1 }, { opacity: 0 }],
            { duration: 220, easing: 'ease-out', fill: 'forwards' },
          );
          Promise.resolve(fade?.finished).finally(() => {
            location.assign('./repository.html?' + new URLSearchParams({ repo }));
          });
        }
      }

      requestAnimationFrame(animateFlight);
    }, 180);
  }

  if (form && input) {
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      launchToRepository(input.value);
    });
  }

  document.querySelectorAll('.pp-sample-repo').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (!input || isLaunching) return;
      input.value = btn.dataset.sampleRepo || '';
      launchToRepository(input.value);
    });
  });

  window.addEventListener('pageshow', (event) => {
    if (event.persisted || isLaunching) {
      resetLaunchState();
    }
  });

  let last = performance.now();
  let now = 0;

  new ResizeObserver(() => {
    if (W === root.clientWidth && H === root.clientHeight) return;
    sizeGrid();
    populateCrowd();
    resetBubbles();
    tick(now, 0);
  }).observe(root);

  tick(0, 0);
  function loop(ms) {
    const dt = Math.min(0.1, Math.max(0.001, (ms - last) / 1000));
    last = ms;
    now += dt;
    tick(now, dt);
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);
})();
