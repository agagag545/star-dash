(() => {
  "use strict";

  const canvas = document.getElementById("gameCanvas");
  const ctx = canvas.getContext("2d");

  const ui = {
    overlay: document.getElementById("gameOverlay"),
    startPanel: document.getElementById("startPanel"),
    resultPanel: document.getElementById("resultPanel"),
    pausePanel: document.getElementById("pausePanel"),
    startButton: document.getElementById("startButton"),
    restartButton: document.getElementById("restartButton"),
    resumeButton: document.getElementById("resumeButton"),
    pauseButton: document.getElementById("pauseButton"),
    soundButton: document.getElementById("soundButton"),
    dashButton: document.getElementById("dashButton"),
    score: document.getElementById("scoreValue"),
    lives: document.getElementById("livesValue"),
    time: document.getElementById("timeValue"),
    comboBadge: document.getElementById("comboBadge"),
    combo: document.getElementById("comboValue"),
    dashMeter: document.getElementById("dashMeter"),
    dashFill: document.getElementById("dashFill"),
    resultEyebrow: document.getElementById("resultEyebrow"),
    resultTitle: document.getElementById("resultTitle"),
    finalScore: document.getElementById("finalScore"),
    bestScore: document.getElementById("bestScoreText"),
  };

  const W = canvas.width;
  const H = canvas.height;
  const GAME_TIME = 60;
  const DASH_COOLDOWN = 2.2;
  const DASH_DURATION = 0.28;
  const keys = Object.create(null);
  const touchDirections = { up: false, down: false, left: false, right: false };
  const stars = [];
  const enemies = [];
  const particles = [];
  const ripples = [];
  const backgroundStars = [];
  const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

  let state = "ready";
  let score = 0;
  let lives = 3;
  let timeLeft = GAME_TIME;
  let combo = 0;
  let comboTimer = 0;
  let enemySpawnTimer = 0;
  let starSpawnTimer = 0;
  let lastTime = 0;
  let elapsed = 0;
  let shake = 0;
  let soundEnabled = true;
  let audioContext = null;
  let animationId = 0;
  let bestScore = readBestScore();

  const player = {
    x: W / 2,
    y: H / 2,
    radius: 17,
    speed: 245,
    vx: 0,
    vy: 0,
    facingX: 1,
    facingY: 0,
    invincible: 0,
    dashTime: 0,
    dashCooldown: 0,
    dashX: 1,
    dashY: 0,
  };

  makeBackground();
  draw();
  animationId = requestAnimationFrame(loop);

  function readBestScore() {
    try {
      return Number.parseInt(localStorage.getItem("starDashBest"), 10) || 0;
    } catch {
      return 0;
    }
  }

  function saveBestScore(value) {
    try {
      localStorage.setItem("starDashBest", String(value));
    } catch {
      // 保存できない設定でもゲーム自体は続ける。
    }
  }

  function makeBackground() {
    backgroundStars.length = 0;
    for (let i = 0; i < 90; i += 1) {
      backgroundStars.push({
        x: Math.random() * W,
        y: Math.random() * H,
        size: Math.random() * 1.6 + 0.35,
        alpha: Math.random() * 0.55 + 0.15,
        phase: Math.random() * Math.PI * 2,
        layer: Math.random() * 0.8 + 0.2,
      });
    }
  }

  function resetGame() {
    score = 0;
    lives = 3;
    timeLeft = GAME_TIME;
    combo = 0;
    comboTimer = 0;
    enemySpawnTimer = 0.45;
    starSpawnTimer = 0;
    elapsed = 0;
    shake = 0;
    stars.length = 0;
    enemies.length = 0;
    particles.length = 0;
    ripples.length = 0;

    Object.keys(keys).forEach((key) => { keys[key] = false; });
    Object.keys(touchDirections).forEach((key) => { touchDirections[key] = false; });

    Object.assign(player, {
      x: W / 2,
      y: H / 2,
      vx: 0,
      vy: 0,
      facingX: 1,
      facingY: 0,
      invincible: 1.2,
      dashTime: 0,
      dashCooldown: 0,
      dashX: 1,
      dashY: 0,
    });

    for (let i = 0; i < 4; i += 1) spawnStar();
    updateUI();
  }

  function startGame() {
    ensureAudio();
    resetGame();
    state = "playing";
    lastTime = performance.now();
    setPanel(null);
    playTone(440, 0.09, "sine", 0.035);
    window.setTimeout(() => playTone(660, 0.12, "sine", 0.035), 80);
  }

  function endGame(reason) {
    if (state !== "playing") return;
    state = "ended";
    const isNewBest = score > bestScore;
    if (isNewBest) {
      bestScore = score;
      saveBestScore(bestScore);
    }

    ui.resultEyebrow.textContent = reason === "life" ? "ゲームオーバー" : "タイムアップ！";
    ui.resultTitle.textContent = isNewBest ? "ベストスコア更新！" : score >= 3000 ? "ナイスダッシュ！" : "もう一度チャレンジ！";
    ui.finalScore.textContent = score.toLocaleString("ja-JP");
    ui.bestScore.textContent = `ベストスコア：${bestScore.toLocaleString("ja-JP")}`;
    setPanel("result");
    playTone(reason === "life" ? 170 : 520, 0.18, "triangle", 0.04);
    window.setTimeout(() => playTone(reason === "life" ? 120 : 700, 0.3, "triangle", 0.035), 170);
  }

  function togglePause(forceResume = false) {
    if (state === "playing" && !forceResume) {
      state = "paused";
      setPanel("pause");
      ui.pauseButton.textContent = "▶";
      ui.pauseButton.setAttribute("aria-label", "再開");
      return;
    }
    if (state === "paused") {
      state = "playing";
      lastTime = performance.now();
      setPanel(null);
      ui.pauseButton.textContent = "Ⅱ";
      ui.pauseButton.setAttribute("aria-label", "一時停止");
    }
  }

  function setPanel(panel) {
    if (panel === null) canvas.focus({ preventScroll: true });
    ui.startPanel.hidden = panel !== "start";
    ui.resultPanel.hidden = panel !== "result";
    ui.pausePanel.hidden = panel !== "pause";
    ui.overlay.classList.toggle("is-visible", panel !== null);
    ui.overlay.setAttribute("aria-hidden", panel === null ? "true" : "false");
    if (panel === "result" || panel === "pause") {
      const focusTarget = panel === "result" ? ui.restartButton : ui.resumeButton;
      requestAnimationFrame(() => focusTarget.focus({ preventScroll: true }));
    }
  }

  function loop(timestamp) {
    const dt = Math.min((timestamp - lastTime) / 1000 || 0, 0.034);
    lastTime = timestamp;
    if (state === "playing") update(dt);
    draw();
    animationId = requestAnimationFrame(loop);
  }

  function update(dt) {
    elapsed += dt;
    timeLeft = Math.max(0, timeLeft - dt);
    if (timeLeft <= 0) {
      updateUI();
      endGame("time");
      return;
    }

    updatePlayer(dt);
    updateSpawns(dt);
    updateStars(dt);
    updateEnemies(dt);
    updateParticles(dt);
    updateRipples(dt);

    if (comboTimer > 0) {
      comboTimer -= dt;
      if (comboTimer <= 0) combo = 0;
    }
    shake = Math.max(0, shake - dt * 28);
    updateUI();
  }

  function updatePlayer(dt) {
    player.invincible = Math.max(0, player.invincible - dt);
    player.dashCooldown = Math.max(0, player.dashCooldown - dt);
    player.dashTime = Math.max(0, player.dashTime - dt);

    let dx = 0;
    let dy = 0;
    if (keys.arrowleft || keys.a || touchDirections.left) dx -= 1;
    if (keys.arrowright || keys.d || touchDirections.right) dx += 1;
    if (keys.arrowup || keys.w || touchDirections.up) dy -= 1;
    if (keys.arrowdown || keys.s || touchDirections.down) dy += 1;

    if (dx || dy) {
      const length = Math.hypot(dx, dy);
      dx /= length;
      dy /= length;
      player.facingX = dx;
      player.facingY = dy;
    }

    if (player.dashTime > 0) {
      player.vx = player.dashX * 690;
      player.vy = player.dashY * 690;
      if (!reducedMotion && Math.random() < 0.8) {
        particles.push(makeParticle(player.x, player.y, "#42e8f5", 0.45, 5, 45));
      }
    } else {
      const smoothing = 1 - Math.pow(0.0008, dt);
      player.vx += (dx * player.speed - player.vx) * smoothing;
      player.vy += (dy * player.speed - player.vy) * smoothing;
      if (!dx && !dy) {
        player.vx *= Math.pow(0.001, dt);
        player.vy *= Math.pow(0.001, dt);
      }
    }

    player.x += player.vx * dt;
    player.y += player.vy * dt;
    const margin = player.radius + 6;
    player.x = clamp(player.x, margin, W - margin);
    player.y = clamp(player.y, margin, H - margin);
  }

  function tryDash() {
    if (state !== "playing" || player.dashCooldown > 0) return;
    let dx = player.facingX;
    let dy = player.facingY;
    const inputX = (keys.arrowright || keys.d || touchDirections.right ? 1 : 0) - (keys.arrowleft || keys.a || touchDirections.left ? 1 : 0);
    const inputY = (keys.arrowdown || keys.s || touchDirections.down ? 1 : 0) - (keys.arrowup || keys.w || touchDirections.up ? 1 : 0);
    if (inputX || inputY) {
      const length = Math.hypot(inputX, inputY);
      dx = inputX / length;
      dy = inputY / length;
    }
    player.dashX = dx;
    player.dashY = dy;
    player.dashTime = DASH_DURATION;
    player.dashCooldown = DASH_COOLDOWN;
    player.invincible = Math.max(player.invincible, DASH_DURATION + 0.06);
    ripples.push({ x: player.x, y: player.y, radius: 10, life: 0.35, maxLife: 0.35, color: "#42e8f5" });
    playTone(240, 0.09, "sawtooth", 0.025, 720);
  }

  function updateSpawns(dt) {
    starSpawnTimer -= dt;
    if (starSpawnTimer <= 0 && stars.length < 5) {
      spawnStar();
      starSpawnTimer = 1.5 + Math.random() * 0.9;
    }

    enemySpawnTimer -= dt;
    const progress = 1 - timeLeft / GAME_TIME;
    if (enemySpawnTimer <= 0 && enemies.length < 14) {
      spawnEnemy(progress);
      enemySpawnTimer = Math.max(0.48, 1.65 - progress * 0.9) + Math.random() * 0.35;
    }
  }

  function spawnStar() {
    const point = safePoint(75, 125);
    stars.push({
      x: point.x,
      y: point.y,
      radius: 14,
      rotation: Math.random() * Math.PI,
      pulse: Math.random() * Math.PI * 2,
    });
  }

  function spawnEnemy(progress) {
    const side = Math.floor(Math.random() * 4);
    const margin = 32;
    let x;
    let y;
    if (side === 0) { x = Math.random() * W; y = -margin; }
    if (side === 1) { x = W + margin; y = Math.random() * H; }
    if (side === 2) { x = Math.random() * W; y = H + margin; }
    if (side === 3) { x = -margin; y = Math.random() * H; }
    const radius = 15 + Math.random() * 7;
    enemies.push({
      x,
      y,
      radius,
      speed: 76 + Math.random() * 38 + progress * 58,
      phase: Math.random() * Math.PI * 2,
      spin: (Math.random() - 0.5) * 3,
      angle: 0,
      hitByDash: false,
    });
  }

  function safePoint(edgeMargin, playerDistance) {
    let x = W / 2;
    let y = H / 2;
    for (let i = 0; i < 30; i += 1) {
      x = edgeMargin + Math.random() * (W - edgeMargin * 2);
      y = edgeMargin + Math.random() * (H - edgeMargin * 2);
      if (Math.hypot(x - player.x, y - player.y) >= playerDistance) break;
    }
    return { x, y };
  }

  function updateStars(dt) {
    for (let i = stars.length - 1; i >= 0; i -= 1) {
      const star = stars[i];
      star.rotation += dt * 1.3;
      star.pulse += dt * 3.5;
      if (circlesTouch(player, star)) {
        stars.splice(i, 1);
        combo = comboTimer > 0 ? combo + 1 : 1;
        comboTimer = 3.1;
        const multiplier = Math.min(combo, 8);
        score += 100 * multiplier;
        burst(star.x, star.y, "#ffd84a", 14, 150);
        ripples.push({ x: star.x, y: star.y, radius: 6, life: 0.42, maxLife: 0.42, color: "#ffd84a" });
        playTone(560 + multiplier * 45, 0.08, "sine", 0.035);
        if (stars.length < 2) spawnStar();
      }
    }
  }

  function updateEnemies(dt) {
    for (let i = enemies.length - 1; i >= 0; i -= 1) {
      const enemy = enemies[i];
      const angle = Math.atan2(player.y - enemy.y, player.x - enemy.x);
      const wobble = Math.sin(elapsed * 2.3 + enemy.phase) * 0.18;
      enemy.x += Math.cos(angle + wobble) * enemy.speed * dt;
      enemy.y += Math.sin(angle + wobble) * enemy.speed * dt;
      enemy.angle += enemy.spin * dt;

      if (!circlesTouch(player, enemy)) {
        if (player.dashTime <= 0) enemy.hitByDash = false;
        continue;
      }

      if (player.dashTime > 0) {
        if (!enemy.hitByDash) {
          enemy.hitByDash = true;
          score += 40;
          burst(enemy.x, enemy.y, "#42e8f5", 8, 110);
          const knockAngle = Math.atan2(enemy.y - player.y, enemy.x - player.x);
          enemy.x += Math.cos(knockAngle) * 48;
          enemy.y += Math.sin(knockAngle) * 48;
          enemy.speed *= 0.92;
          playTone(290, 0.05, "square", 0.018);
        }
      } else if (player.invincible <= 0) {
        lives -= 1;
        combo = 0;
        comboTimer = 0;
        player.invincible = 1.8;
        shake = reducedMotion ? 0 : 12;
        burst(player.x, player.y, "#ff4f89", 22, 210);
        ripples.push({ x: player.x, y: player.y, radius: 12, life: 0.55, maxLife: 0.55, color: "#ff4f89" });
        const pushAngle = Math.atan2(player.y - enemy.y, player.x - enemy.x);
        player.x += Math.cos(pushAngle) * 38;
        player.y += Math.sin(pushAngle) * 38;
        enemy.x -= Math.cos(pushAngle) * 55;
        enemy.y -= Math.sin(pushAngle) * 55;
        playTone(105, 0.22, "sawtooth", 0.04);
        if (lives <= 0) {
          updateUI();
          endGame("life");
          return;
        }
      }
    }
  }

  function makeParticle(x, y, color, life = 0.65, size = 4, speed = 100) {
    const angle = Math.random() * Math.PI * 2;
    return {
      x,
      y,
      vx: Math.cos(angle) * Math.random() * speed,
      vy: Math.sin(angle) * Math.random() * speed,
      life,
      maxLife: life,
      size: Math.random() * size + 1,
      color,
    };
  }

  function burst(x, y, color, count, speed) {
    if (reducedMotion) return;
    for (let i = 0; i < count; i += 1) particles.push(makeParticle(x, y, color, 0.45 + Math.random() * 0.45, 5, speed));
  }

  function updateParticles(dt) {
    for (let i = particles.length - 1; i >= 0; i -= 1) {
      const p = particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= Math.pow(0.08, dt);
      p.vy *= Math.pow(0.08, dt);
    }
  }

  function updateRipples(dt) {
    for (let i = ripples.length - 1; i >= 0; i -= 1) {
      ripples[i].life -= dt;
      ripples[i].radius += dt * 115;
      if (ripples[i].life <= 0) ripples.splice(i, 1);
    }
  }

  function updateUI() {
    ui.score.textContent = score.toLocaleString("ja-JP");
    ui.time.textContent = String(Math.ceil(timeLeft));
    const liveHearts = "♥ ".repeat(Math.max(0, lives)).trim();
    const emptyHearts = "♡ ".repeat(Math.max(0, 3 - lives)).trim();
    ui.lives.textContent = `${liveHearts}${liveHearts && emptyHearts ? " " : ""}${emptyHearts}`;
    ui.lives.setAttribute("aria-label", `ライフ${lives}`);
    ui.combo.textContent = String(combo);
    ui.comboBadge.classList.toggle("is-visible", combo >= 2 && comboTimer > 0);

    const dashProgress = 1 - player.dashCooldown / DASH_COOLDOWN;
    ui.dashFill.style.transform = `scaleX(${clamp(dashProgress, 0, 1)})`;
    const dashReady = player.dashCooldown <= 0;
    ui.dashMeter.setAttribute("aria-label", dashReady ? "ダッシュ準備完了" : "ダッシュ回復中");
    ui.dashButton.classList.toggle("is-cooling", !dashReady);
  }

  function draw() {
    ctx.save();
    ctx.clearRect(0, 0, W, H);

    if (shake > 0 && state === "playing") {
      ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
    }

    drawBackground();
    drawGrid();
    ripples.forEach(drawRipple);
    stars.forEach(drawStar);
    enemies.forEach(drawEnemy);
    particles.forEach(drawParticle);
    drawPlayer();
    drawVignette();
    ctx.restore();
  }

  function drawBackground() {
    const gradient = ctx.createRadialGradient(W * 0.5, H * 0.35, 20, W * 0.5, H * 0.45, W * 0.72);
    gradient.addColorStop(0, "#102e4c");
    gradient.addColorStop(0.55, "#081a2e");
    gradient.addColorStop(1, "#030b17");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, W, H);

    for (const dot of backgroundStars) {
      const twinkle = reducedMotion ? 0.86 : 0.68 + Math.sin(elapsed * (0.7 + dot.layer) + dot.phase) * 0.32;
      ctx.globalAlpha = dot.alpha * twinkle;
      ctx.fillStyle = dot.size > 1.25 ? "#b9ecff" : "#79a9c8";
      ctx.beginPath();
      ctx.arc(dot.x, dot.y, dot.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawGrid() {
    ctx.save();
    ctx.strokeStyle = "rgba(82, 175, 222, 0.065)";
    ctx.lineWidth = 1;
    const grid = 48;
    const offsetX = reducedMotion ? 0 : (elapsed * 5) % grid;
    const offsetY = reducedMotion ? 0 : (elapsed * 3) % grid;
    ctx.beginPath();
    for (let x = -grid + offsetX; x < W + grid; x += grid) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, H);
    }
    for (let y = -grid + offsetY; y < H + grid; y += grid) {
      ctx.moveTo(0, y);
      ctx.lineTo(W, y);
    }
    ctx.stroke();
    ctx.restore();
  }

  function drawStar(star) {
    const pulse = 1 + Math.sin(star.pulse) * 0.12;
    ctx.save();
    ctx.translate(star.x, star.y);
    ctx.rotate(star.rotation);
    ctx.scale(pulse, pulse);
    ctx.shadowColor = "#ffd84a";
    ctx.shadowBlur = 24;
    ctx.fillStyle = "#ffd84a";
    starPath(ctx, 0, 0, star.radius, star.radius * 0.47, 5);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = "#fff6b7";
    starPath(ctx, -2, -3, star.radius * 0.43, star.radius * 0.19, 5);
    ctx.fill();
    ctx.restore();
  }

  function starPath(context, x, y, outer, inner, points) {
    context.beginPath();
    for (let i = 0; i < points * 2; i += 1) {
      const radius = i % 2 === 0 ? outer : inner;
      const angle = -Math.PI / 2 + (i * Math.PI) / points;
      const px = x + Math.cos(angle) * radius;
      const py = y + Math.sin(angle) * radius;
      if (i === 0) context.moveTo(px, py);
      else context.lineTo(px, py);
    }
    context.closePath();
  }

  function drawEnemy(enemy) {
    ctx.save();
    ctx.translate(enemy.x, enemy.y);
    ctx.rotate(enemy.angle);
    ctx.shadowColor = "rgba(255, 55, 100, 0.8)";
    ctx.shadowBlur = 18;
    ctx.fillStyle = "#e73766";
    ctx.beginPath();
    for (let i = 0; i < 12; i += 1) {
      const angle = (i / 12) * Math.PI * 2;
      const radius = i % 2 === 0 ? enemy.radius * 1.2 : enemy.radius * 0.82;
      const x = Math.cos(angle) * radius;
      const y = Math.sin(angle) * radius;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = "#6d102e";
    ctx.beginPath();
    ctx.arc(0, 0, enemy.radius * 0.68, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#ffecf2";
    ctx.beginPath();
    ctx.arc(-enemy.radius * 0.24, -enemy.radius * 0.1, enemy.radius * 0.13, 0, Math.PI * 2);
    ctx.arc(enemy.radius * 0.24, -enemy.radius * 0.1, enemy.radius * 0.13, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawPlayer() {
    const blinking = !reducedMotion && player.invincible > 0 && player.dashTime <= 0 && Math.floor(player.invincible * 12) % 2 === 0;
    if (blinking) return;

    ctx.save();
    ctx.translate(player.x, player.y);
    ctx.rotate(Math.atan2(player.facingY, player.facingX));

    if (player.dashTime > 0) {
      const trail = ctx.createLinearGradient(-70, 0, 10, 0);
      trail.addColorStop(0, "rgba(66, 232, 245, 0)");
      trail.addColorStop(1, "rgba(66, 232, 245, 0.7)");
      ctx.fillStyle = trail;
      ctx.beginPath();
      ctx.moveTo(-74, 0);
      ctx.lineTo(-9, -13);
      ctx.lineTo(-9, 13);
      ctx.closePath();
      ctx.fill();
    }

    ctx.shadowColor = "#42e8f5";
    ctx.shadowBlur = player.dashTime > 0 ? 34 : 20;
    const body = ctx.createLinearGradient(-18, -16, 20, 16);
    body.addColorStop(0, "#b7ffff");
    body.addColorStop(0.52, "#42e8f5");
    body.addColorStop(1, "#2287ff");
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.moveTo(23, 0);
    ctx.lineTo(-13, -16);
    ctx.lineTo(-7, 0);
    ctx.lineTo(-13, 16);
    ctx.closePath();
    ctx.fill();

    ctx.shadowBlur = 0;
    ctx.fillStyle = "#eaffff";
    ctx.beginPath();
    ctx.arc(3, 0, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawParticle(particle) {
    const alpha = particle.life / particle.maxLife;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = particle.color;
    ctx.shadowColor = particle.color;
    ctx.shadowBlur = 9;
    ctx.beginPath();
    ctx.arc(particle.x, particle.y, particle.size * alpha, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawRipple(ripple) {
    if (reducedMotion) return;
    ctx.save();
    ctx.globalAlpha = ripple.life / ripple.maxLife;
    ctx.strokeStyle = ripple.color;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(ripple.x, ripple.y, ripple.radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  function drawVignette() {
    const gradient = ctx.createRadialGradient(W / 2, H / 2, H * 0.32, W / 2, H / 2, W * 0.7);
    gradient.addColorStop(0, "rgba(0, 0, 0, 0)");
    gradient.addColorStop(1, "rgba(0, 3, 10, 0.48)");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, W, H);
  }

  function circlesTouch(a, b) {
    const radius = a.radius + b.radius;
    return (a.x - b.x) ** 2 + (a.y - b.y) ** 2 <= radius ** 2;
  }

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  function ensureAudio() {
    if (!soundEnabled || audioContext) return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (AudioCtx) audioContext = new AudioCtx();
  }

  function playTone(frequency, duration, type = "sine", volume = 0.03, endFrequency = null) {
    if (!soundEnabled) return;
    ensureAudio();
    if (!audioContext) return;
    if (audioContext.state === "suspended") audioContext.resume().catch(() => {});
    const now = audioContext.currentTime;
    const oscillator = audioContext.createOscillator();
    const gain = audioContext.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, now);
    if (endFrequency) oscillator.frequency.exponentialRampToValueAtTime(endFrequency, now + duration);
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    oscillator.connect(gain);
    gain.connect(audioContext.destination);
    oscillator.start(now);
    oscillator.stop(now + duration);
  }

  function handleKey(event, pressed) {
    const key = event.key.toLowerCase();
    const target = event.target;
    const interactiveTarget = target instanceof HTMLElement
      && (target.matches("button, input, select, textarea, a[href]") || target.isContentEditable);
    if (interactiveTarget && (key === " " || key === "enter")) return;
    const gameKeys = ["arrowup", "arrowdown", "arrowleft", "arrowright", "w", "a", "s", "d", " ", "shift"];
    if (gameKeys.includes(key)) event.preventDefault();
    keys[key] = pressed;

    if (!pressed) return;
    if ((key === " " || key === "shift") && !event.repeat) {
      if (state === "ready" || state === "ended") startGame();
      else tryDash();
    }
    if (!event.repeat && (key === "escape" || key === "p")) togglePause();
    if (key === "enter" && (state === "ready" || state === "ended")) startGame();
  }

  document.addEventListener("keydown", (event) => handleKey(event, true), { passive: false });
  document.addEventListener("keyup", (event) => handleKey(event, false), { passive: false });

  document.querySelectorAll("[data-direction]").forEach((button) => {
    const direction = button.dataset.direction;
    const press = (event) => {
      event.preventDefault();
      touchDirections[direction] = true;
      button.classList.add("is-pressed");
      if (button.setPointerCapture && event.pointerId !== undefined) button.setPointerCapture(event.pointerId);
    };
    const release = (event) => {
      event.preventDefault();
      touchDirections[direction] = false;
      button.classList.remove("is-pressed");
    };
    button.addEventListener("pointerdown", press);
    button.addEventListener("pointerup", release);
    button.addEventListener("pointercancel", release);
    button.addEventListener("lostpointercapture", release);
    button.addEventListener("keydown", (event) => {
      if (event.key !== " " && event.key !== "Enter") return;
      event.preventDefault();
      touchDirections[direction] = true;
      button.classList.add("is-pressed");
    });
    button.addEventListener("keyup", (event) => {
      if (event.key !== " " && event.key !== "Enter") return;
      event.preventDefault();
      touchDirections[direction] = false;
      button.classList.remove("is-pressed");
    });
    button.addEventListener("click", (event) => {
      if (event.detail !== 0) return;
      touchDirections[direction] = true;
      window.setTimeout(() => { touchDirections[direction] = false; }, 140);
    });
  });

  ui.startButton.addEventListener("click", startGame);
  ui.restartButton.addEventListener("click", startGame);
  ui.resumeButton.addEventListener("click", () => togglePause(true));
  ui.pauseButton.addEventListener("click", () => togglePause());
  ui.dashButton.addEventListener("click", tryDash);
  ui.soundButton.addEventListener("click", () => {
    soundEnabled = !soundEnabled;
    ui.soundButton.textContent = soundEnabled ? "♪" : "×";
    ui.soundButton.classList.toggle("is-off", !soundEnabled);
    ui.soundButton.setAttribute("aria-label", soundEnabled ? "音を切る" : "音を出す");
    if (soundEnabled) playTone(520, 0.08, "sine", 0.03);
  });

  document.addEventListener("visibilitychange", () => {
    if (document.hidden && state === "playing") togglePause();
  });

  window.addEventListener("blur", () => {
    Object.keys(keys).forEach((key) => { keys[key] = false; });
    Object.keys(touchDirections).forEach((key) => { touchDirections[key] = false; });
  });

  window.addEventListener("beforeunload", () => cancelAnimationFrame(animationId));
})();
