// =========================
// Setup and easy tuning
// =========================
const CONFIG = {
  lapsToWin: 3,
  canvasWidth: 1280,
  canvasHeight: 720,
  track: {
    cx: 640,
    cy: 360,
    outerA: 470,
    outerB: 260,
    innerA: 270,
    innerB: 120,
    laneStripeCount: 44,
  },
  physics: {
    maxForwardSpeed: 6.8,
    maxReverseSpeed: -2.2,
    acceleration: 0.17,
    brakePower: 0.2,
    drag: 0.024,
    turnSpeed: 0.052,
    grip: 0.12,
    driftGrip: 0.055,
    offRoadDrag: 0.09,
    offRoadAccelerationScale: 0.52,
    collisionBounce: 0.45,
  },
  visuals: {
    grassColor: "#163b27",
    sandColor: "#8a6f4d",
    roadColor: "#2c3038",
    laneColor: "rgba(255,255,255,0.38)",
    curbA: "#ffefef",
    curbB: "#ff4949",
    glowColor: "rgba(77, 226, 255, 0.35)",
  },
  obstacles: [
    { x: 408, y: 197, radius: 15 },
    { x: 874, y: 196, radius: 15 },
    { x: 373, y: 530, radius: 15 },
    { x: 915, y: 528, radius: 15 },
    { x: 520, y: 360, radius: 15 },
    { x: 760, y: 360, radius: 15 },
  ],
  players: [
    {
      name: "Player 1",
      color: "#56f0ff",
      accent: "#b6fbff",
      x: 640,
      y: 210,
      angle: Math.PI / 2,
      controls: { accelerate: "KeyW", brake: "KeyS", left: "KeyA", right: "KeyD" },
    },
    {
      name: "Player 2",
      color: "#ff5f93",
      accent: "#ffd0de",
      x: 705,
      y: 210,
      angle: Math.PI / 2,
      controls: { accelerate: "ArrowUp", brake: "ArrowDown", left: "ArrowLeft", right: "ArrowRight" },
    },
  ],
};

const canvas = document.getElementById("gameCanvas");
const ctx = canvas.getContext("2d");
canvas.width = CONFIG.canvasWidth;
canvas.height = CONFIG.canvasHeight;

const ui = {
  menuOverlay: document.getElementById("menuOverlay"),
  winnerOverlay: document.getElementById("winnerOverlay"),
  winnerTitle: document.getElementById("winnerTitle"),
  winnerSubtitle: document.getElementById("winnerSubtitle"),
  startButton: document.getElementById("startButton"),
  restartButton: document.getElementById("restartButton"),
  playAgainButton: document.getElementById("playAgainButton"),
  targetLapsLabel: document.getElementById("targetLapsLabel"),
  statusLabel: document.getElementById("statusLabel"),
  p1Lap: document.getElementById("p1Lap"),
  p2Lap: document.getElementById("p2Lap"),
  p1Speed: document.getElementById("p1Speed"),
  p2Speed: document.getElementById("p2Speed"),
};

ui.targetLapsLabel.textContent = String(CONFIG.lapsToWin);

const keys = {};
const skidMarks = [];
const particles = [];

const audioController = createAudioController();

// =========================
// Game state
// =========================
const gameState = {
  mode: "menu",
  winner: null,
  lastTime: 0,
  countdownPulse: 0,
  players: [],
};

function createPlayer(baseConfig, index) {
  return {
    ...baseConfig,
    index,
    width: 28,
    height: 48,
    velocityX: 0,
    velocityY: 0,
    speed: 0,
    driftAmount: 0,
    lap: 0,
    checkpoint: false,
    finished: false,
    offRoad: false,
    collisionFlash: 0,
    enginePhase: 0,
    trailTimer: 0,
  };
}

// =========================
// Race flow and UI
// =========================
function resetRace() {
  gameState.players = CONFIG.players.map((player, index) => createPlayer(player, index));
  gameState.winner = null;
  gameState.lastTime = 0;
  skidMarks.length = 0;
  particles.length = 0;
  hideWinner();
  updateHud();
  setStatus("Ready to race");
}

function startRace() {
  resetRace();
  gameState.mode = "racing";
  hideMenu();
  hideWinner();
  setStatus("Race in progress");
  audioController.resume();
}

function finishRace(player) {
  gameState.mode = "finished";
  gameState.winner = player;
  ui.winnerTitle.textContent = `${player.name} Wins!`;
  ui.winnerSubtitle.textContent = `Completed ${CONFIG.lapsToWin} laps with ${Math.round(Math.abs(player.speed) * 40)} speed on the final push.`;
  showWinner();
  setStatus(`${player.name} takes the checkered flag`);
  audioController.win();
}

function updateHud() {
  const [p1, p2] = gameState.players;
  if (!p1 || !p2) return;

  ui.p1Lap.textContent = `${Math.min(p1.lap, CONFIG.lapsToWin)}/${CONFIG.lapsToWin}`;
  ui.p2Lap.textContent = `${Math.min(p2.lap, CONFIG.lapsToWin)}/${CONFIG.lapsToWin}`;
  ui.p1Speed.textContent = `${Math.round(Math.abs(p1.speed) * 40)}`;
  ui.p2Speed.textContent = `${Math.round(Math.abs(p2.speed) * 40)}`;
}

function setStatus(message) {
  ui.statusLabel.textContent = message;
}

function showMenu() {
  ui.menuOverlay.classList.add("overlay--visible");
}

function hideMenu() {
  ui.menuOverlay.classList.remove("overlay--visible");
}

function showWinner() {
  ui.winnerOverlay.classList.add("overlay--visible");
}

function hideWinner() {
  ui.winnerOverlay.classList.remove("overlay--visible");
}

function onKeyChange(event, isDown) {
  if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(event.code)) {
    event.preventDefault();
  }

  keys[event.code] = isDown;

  if (isDown) {
    audioController.resume();
  }
}

window.addEventListener("keydown", (event) => onKeyChange(event, true));
window.addEventListener("keyup", (event) => onKeyChange(event, false));

ui.startButton.addEventListener("click", startRace);
ui.restartButton.addEventListener("click", startRace);
ui.playAgainButton.addEventListener("click", startRace);

function isInsideEllipse(x, y, a, b) {
  const dx = (x - CONFIG.track.cx) / a;
  const dy = (y - CONFIG.track.cy) / b;
  return dx * dx + dy * dy <= 1;
}

function isOnRoad(x, y) {
  const withinOuter = isInsideEllipse(x, y, CONFIG.track.outerA, CONFIG.track.outerB);
  const withinInner = isInsideEllipse(x, y, CONFIG.track.innerA, CONFIG.track.innerB);
  return withinOuter && !withinInner;
}

function getTrackProgressAngle(player) {
  return Math.atan2(player.y - CONFIG.track.cy, player.x - CONFIG.track.cx);
}

// =========================
// Physics and collisions
// =========================
function updatePlayer(player, dt) {
  if (player.finished) return;

  const controls = player.controls;
  const accelerating = keys[controls.accelerate];
  const braking = keys[controls.brake];
  const turningLeft = keys[controls.left];
  const turningRight = keys[controls.right];
  const physics = CONFIG.physics;

  const forwardX = Math.cos(player.angle);
  const forwardY = Math.sin(player.angle);
  const lateralX = -forwardY;
  const lateralY = forwardX;

  const onRoad = isOnRoad(player.x, player.y);
  player.offRoad = !onRoad;

  let accelScale = onRoad ? 1 : physics.offRoadAccelerationScale;
  if (accelerating) {
    player.speed += physics.acceleration * accelScale * dt * 60;
  }
  if (braking) {
    player.speed -= physics.brakePower * dt * 60;
  }

  player.speed *= 1 - (onRoad ? physics.drag : physics.offRoadDrag) * dt * 60;
  player.speed = Math.max(physics.maxReverseSpeed, Math.min(physics.maxForwardSpeed, player.speed));

  const steerInput = (turningRight ? 1 : 0) - (turningLeft ? 1 : 0);
  const steerStrength = Math.min(1, Math.abs(player.speed) / 4.5);
  player.angle += steerInput * physics.turnSpeed * steerStrength * dt * 60 * (player.speed >= 0 ? 1 : -0.7);

  const projectedForward = player.velocityX * forwardX + player.velocityY * forwardY;
  const projectedLateral = player.velocityX * lateralX + player.velocityY * lateralY;
  const targetForward = player.speed;
  const grip = steerInput !== 0 && Math.abs(player.speed) > 3 ? physics.driftGrip : physics.grip;
  const blendedForward = projectedForward + (targetForward - projectedForward) * 0.18;
  const blendedLateral = projectedLateral * (1 - grip * dt * 60);

  player.velocityX = forwardX * blendedForward + lateralX * blendedLateral;
  player.velocityY = forwardY * blendedForward + lateralY * blendedLateral;
  player.x += player.velocityX * dt * 60;
  player.y += player.velocityY * dt * 60;

  player.driftAmount = Math.abs(blendedLateral);
  player.collisionFlash = Math.max(0, player.collisionFlash - dt * 2);
  player.enginePhase += dt * (3 + Math.abs(player.speed));
  player.trailTimer += dt;

  handleWorldCollision(player);
  handleObstacleCollision(player);
  handleLapProgress(player);
  handleSkidMarks(player);
  spawnSpeedParticles(player);
}

function handleWorldCollision(player) {
  const outsideOuter = !isInsideEllipse(player.x, player.y, CONFIG.track.outerA + 12, CONFIG.track.outerB + 12);
  const insideInner = isInsideEllipse(player.x, player.y, CONFIG.track.innerA - 12, CONFIG.track.innerB - 12);

  if (!outsideOuter && !insideInner) return;

  player.x -= player.velocityX * 1.5;
  player.y -= player.velocityY * 1.5;
  player.velocityX *= -CONFIG.physics.collisionBounce;
  player.velocityY *= -CONFIG.physics.collisionBounce;
  player.speed *= -0.18;
  player.collisionFlash = 1;
  audioController.crash(player.index);

  for (let i = 0; i < 8; i += 1) {
    particles.push({
      x: player.x,
      y: player.y,
      vx: (Math.random() - 0.5) * 4,
      vy: (Math.random() - 0.5) * 4,
      life: 0.45 + Math.random() * 0.35,
      color: player.color,
      size: 2 + Math.random() * 3,
    });
  }
}

function handleObstacleCollision(player) {
  CONFIG.obstacles.forEach((obstacle) => {
    const dx = player.x - obstacle.x;
    const dy = player.y - obstacle.y;
    const distance = Math.hypot(dx, dy);
    const collisionDistance = obstacle.radius + player.width * 0.42;

    if (distance === 0 || distance > collisionDistance) return;

    const nx = dx / distance;
    const ny = dy / distance;
    const overlap = collisionDistance - distance;
    player.x += nx * overlap;
    player.y += ny * overlap;
    player.velocityX += nx * 1.35;
    player.velocityY += ny * 1.35;
    player.speed *= 0.72;
    player.collisionFlash = 1;
    audioController.crash(player.index + 3);

    particles.push({
      x: obstacle.x,
      y: obstacle.y,
      vx: nx * 3 + (Math.random() - 0.5) * 2,
      vy: ny * 3 + (Math.random() - 0.5) * 2,
      life: 0.35 + Math.random() * 0.2,
      color: "#ffd29b",
      size: 2 + Math.random() * 3,
    });
  });
}

// =========================
// Lap logic
// =========================
function handleLapProgress(player) {
  const angle = getTrackProgressAngle(player);
  const nearFinishBand = Math.abs(player.x - CONFIG.track.cx) < 85;

  if (player.y > CONFIG.track.cy + 180 && nearFinishBand) {
    player.checkpoint = true;
  }

  if (player.y < CONFIG.track.cy - 180 && nearFinishBand && player.checkpoint) {
    player.lap += 1;
    player.checkpoint = false;
    if (player.lap >= CONFIG.lapsToWin) {
      player.finished = true;
      finishRace(player);
    }
  }

  player.progressAngle = angle;
}

// =========================
// Rendering support
// =========================
function handleSkidMarks(player) {
  if (player.trailTimer < 0.04) return;
  player.trailTimer = 0;

  if (player.driftAmount > 0.55 || player.offRoad) {
    const rearOffset = player.height * 0.35;
    const sideOffset = player.width * 0.24;
    const sin = Math.sin(player.angle);
    const cos = Math.cos(player.angle);

    skidMarks.push({
      x1: player.x - cos * rearOffset + sin * sideOffset,
      y1: player.y - sin * rearOffset - cos * sideOffset,
      x2: player.x - cos * rearOffset - sin * sideOffset,
      y2: player.y - sin * rearOffset + cos * sideOffset,
      alpha: player.offRoad ? 0.26 : 0.18,
      life: player.offRoad ? 1.2 : 0.9,
    });
  }
}

function spawnSpeedParticles(player) {
  if (Math.abs(player.speed) < 3.5) return;

  particles.push({
    x: player.x - Math.cos(player.angle) * (player.height * 0.35),
    y: player.y - Math.sin(player.angle) * (player.height * 0.35),
    vx: -Math.cos(player.angle) * (1 + Math.random() * 2) + (Math.random() - 0.5) * 0.6,
    vy: -Math.sin(player.angle) * (1 + Math.random() * 2) + (Math.random() - 0.5) * 0.6,
    life: 0.2 + Math.random() * 0.15,
    color: "rgba(255,255,255,0.85)",
    size: 1 + Math.random() * 2.5,
  });
}

function resolvePlayerCollisions() {
  const [a, b] = gameState.players;
  if (!a || !b) return;

  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const distance = Math.hypot(dx, dy);
  const minDistance = 34;

  if (distance === 0 || distance > minDistance) return;

  const nx = dx / distance;
  const ny = dy / distance;
  const overlap = minDistance - distance;
  a.x -= nx * overlap * 0.5;
  a.y -= ny * overlap * 0.5;
  b.x += nx * overlap * 0.5;
  b.y += ny * overlap * 0.5;

  const impulse = 0.8;
  a.velocityX -= nx * impulse;
  a.velocityY -= ny * impulse;
  b.velocityX += nx * impulse;
  b.velocityY += ny * impulse;
  a.speed *= 0.92;
  b.speed *= 0.92;
  a.collisionFlash = 0.7;
  b.collisionFlash = 0.7;
  audioController.crash(2);
}

function updateEffects(dt) {
  for (let i = skidMarks.length - 1; i >= 0; i -= 1) {
    skidMarks[i].life -= dt;
    if (skidMarks[i].life <= 0) skidMarks.splice(i, 1);
  }

  for (let i = particles.length - 1; i >= 0; i -= 1) {
    const particle = particles[i];
    particle.life -= dt;
    particle.x += particle.vx * dt * 60;
    particle.y += particle.vy * dt * 60;
    particle.vx *= 0.98;
    particle.vy *= 0.98;
    if (particle.life <= 0) particles.splice(i, 1);
  }
}

function update(dt) {
  if (gameState.mode === "racing") {
    gameState.players.forEach((player) => updatePlayer(player, dt));
    resolvePlayerCollisions();
    updateHud();
    updateEffects(dt);
    audioController.engine(gameState.players);
  } else {
    audioController.engine([]);
    updateEffects(dt);
  }
}

function drawBackground() {
  const gradient = ctx.createLinearGradient(0, 0, 0, canvas.height);
  gradient.addColorStop(0, "#214b35");
  gradient.addColorStop(1, "#10241b");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  for (let i = 0; i < 18; i += 1) {
    const x = (i * 91) % canvas.width;
    const y = (i * 173) % canvas.height;
    ctx.fillStyle = i % 2 === 0 ? "rgba(255,255,255,0.025)" : "rgba(0,0,0,0.05)";
    ctx.beginPath();
    ctx.arc(x + 40, y + 30, 28 + (i % 4) * 8, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawTrack() {
  const { cx, cy, outerA, outerB, innerA, innerB, laneStripeCount } = CONFIG.track;

  ctx.save();
  ctx.fillStyle = CONFIG.visuals.sandColor;
  ctx.beginPath();
  ctx.ellipse(cx, cy, outerA + 34, outerB + 34, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = CONFIG.visuals.roadColor;
  ctx.beginPath();
  ctx.ellipse(cx, cy, outerA, outerB, 0, 0, Math.PI * 2);
  ctx.ellipse(cx, cy, innerA, innerB, 0, 0, Math.PI * 2, true);
  ctx.fill("evenodd");

  drawCurb(cx, cy, outerA, outerB, false);
  drawCurb(cx, cy, innerA, innerB, true);

  ctx.strokeStyle = CONFIG.visuals.laneColor;
  ctx.lineWidth = 4;
  ctx.setLineDash([18, 16]);
  ctx.beginPath();
  ctx.ellipse(cx, cy, (outerA + innerA) / 2, (outerB + innerB) / 2, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  for (let i = 0; i < laneStripeCount; i += 1) {
    const t = (i / laneStripeCount) * Math.PI * 2;
    const x = cx + Math.cos(t) * ((outerA + innerA) / 2);
    const y = cy + Math.sin(t) * ((outerB + innerB) / 2);
    ctx.fillStyle = i % 2 === 0 ? "rgba(255,255,255,0.08)" : "rgba(0,0,0,0.08)";
    ctx.beginPath();
    ctx.arc(x, y, 4, 0, Math.PI * 2);
    ctx.fill();
  }

  drawStartFinishLine();
  ctx.restore();
}

function drawCurb(cx, cy, a, b, reverse) {
  const segments = 48;
  for (let i = 0; i < segments; i += 1) {
    const start = (i / segments) * Math.PI * 2;
    const end = ((i + 1) / segments) * Math.PI * 2;
    ctx.strokeStyle = i % 2 === 0 ? CONFIG.visuals.curbA : CONFIG.visuals.curbB;
    ctx.lineWidth = 16;
    ctx.beginPath();
    ctx.ellipse(cx, cy, a, b, 0, start, end, reverse);
    ctx.stroke();
  }
}

function drawStartFinishLine() {
  const centerX = CONFIG.track.cx;
  const topY = CONFIG.track.cy - CONFIG.track.outerB;
  const width = 110;
  const height = 26;
  const tile = 11;

  ctx.save();
  ctx.translate(centerX - width / 2, topY - 4);
  for (let row = 0; row < 2; row += 1) {
    for (let col = 0; col < width / tile; col += 1) {
      ctx.fillStyle = (row + col) % 2 === 0 ? "#f6f7fb" : "#0b1018";
      ctx.fillRect(col * tile, row * (height / 2), tile, height / 2);
    }
  }
  ctx.restore();

  ctx.fillStyle = "rgba(255,255,255,0.75)";
  ctx.fillRect(centerX - 3, topY - 12, 6, 48);
}

function drawSkidMarks() {
  ctx.save();
  ctx.lineCap = "round";
  skidMarks.forEach((mark) => {
    ctx.strokeStyle = `rgba(15, 10, 10, ${Math.max(0, mark.alpha * mark.life)})`;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(mark.x1, mark.y1);
    ctx.lineTo(mark.x2, mark.y2);
    ctx.stroke();
  });
  ctx.restore();
}

function drawObstaclesAndDecor() {
  CONFIG.obstacles.forEach((cone) => {
    ctx.save();
    ctx.translate(cone.x, cone.y);
    ctx.fillStyle = "rgba(0,0,0,0.25)";
    ctx.beginPath();
    ctx.ellipse(0, 12, 16, 8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#ff8b35";
    ctx.beginPath();
    ctx.moveTo(0, -18);
    ctx.lineTo(-12, 10);
    ctx.lineTo(12, 10);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#fff2cf";
    ctx.fillRect(-10, -1, 20, 5);
    ctx.restore();
  });
}

function drawParticles() {
  particles.forEach((particle) => {
    ctx.fillStyle = particle.color;
    ctx.globalAlpha = Math.max(0, Math.min(1, particle.life * 2));
    ctx.beginPath();
    ctx.arc(particle.x, particle.y, particle.size, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  });
}

function drawCar(player) {
  ctx.save();
  ctx.translate(player.x, player.y);
  ctx.rotate(player.angle);

  ctx.fillStyle = "rgba(0,0,0,0.32)";
  ctx.beginPath();
  ctx.roundRect(-player.width / 2, -player.height / 2 + 6, player.width, player.height, 10);
  ctx.fill();

  ctx.shadowColor = player.color;
  ctx.shadowBlur = player.offRoad ? 8 : 18;
  ctx.fillStyle = player.color;
  ctx.beginPath();
  ctx.roundRect(-player.width / 2, -player.height / 2, player.width, player.height, 10);
  ctx.fill();

  ctx.shadowBlur = 0;
  ctx.fillStyle = player.accent;
  ctx.beginPath();
  ctx.roundRect(-player.width / 2 + 4, -player.height / 2 + 6, player.width - 8, player.height * 0.38, 8);
  ctx.fill();

  ctx.fillStyle = "#0f1724";
  ctx.fillRect(-player.width / 2 - 2, -player.height / 2 + 6, 4, 12);
  ctx.fillRect(player.width / 2 - 2, -player.height / 2 + 6, 4, 12);
  ctx.fillRect(-player.width / 2 - 2, player.height / 2 - 18, 4, 12);
  ctx.fillRect(player.width / 2 - 2, player.height / 2 - 18, 4, 12);

  const pulse = 0.6 + Math.sin(player.enginePhase * 8) * 0.2;
  ctx.fillStyle = `rgba(255, 245, 190, ${0.85 + pulse * 0.1})`;
  ctx.fillRect(-player.width / 2 + 4, -player.height / 2 - 2, 7, 6);
  ctx.fillRect(player.width / 2 - 11, -player.height / 2 - 2, 7, 6);

  ctx.fillStyle = `rgba(255, 80, 80, ${0.6 + player.collisionFlash * 0.4})`;
  ctx.fillRect(-player.width / 2 + 4, player.height / 2 - 4, 6, 6);
  ctx.fillRect(player.width / 2 - 10, player.height / 2 - 4, 6, 6);

  if (Math.abs(player.speed) > 4) {
    ctx.strokeStyle = `rgba(255,255,255,${Math.min(0.22, Math.abs(player.speed) * 0.03)})`;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-6, player.height / 2 + 8);
    ctx.lineTo(-6, player.height / 2 + 22);
    ctx.moveTo(6, player.height / 2 + 8);
    ctx.lineTo(6, player.height / 2 + 22);
    ctx.stroke();
  }

  if (player.collisionFlash > 0) {
    ctx.strokeStyle = `rgba(255,255,255,${player.collisionFlash})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(-player.width / 2 - 3, -player.height / 2 - 3, player.width + 6, player.height + 6, 12);
    ctx.stroke();
  }

  ctx.restore();
}

function drawHudOverlay() {
  ctx.save();
  ctx.fillStyle = "rgba(5, 10, 18, 0.34)";
  ctx.fillRect(18, 16, 230, 88);
  ctx.strokeStyle = "rgba(255,255,255,0.09)";
  ctx.strokeRect(18, 16, 230, 88);

  ctx.fillStyle = "#f4f7ff";
  ctx.font = '700 22px "Orbitron", sans-serif';
  ctx.fillText("RACE STATUS", 34, 44);
  ctx.font = '600 16px "Rajdhani", sans-serif';
  ctx.fillStyle = "#9cb3cf";
  ctx.fillText(`First to ${CONFIG.lapsToWin} laps`, 34, 68);

  const text = gameState.mode === "racing"
    ? "Battle live"
    : gameState.mode === "finished"
      ? "Checkered flag"
      : "Awaiting start";
  ctx.fillText(text, 34, 90);
  ctx.restore();
}

function render() {
  drawBackground();
  drawTrack();
  drawSkidMarks();
  drawObstaclesAndDecor();
  drawParticles();
  gameState.players.forEach(drawCar);
  drawHudOverlay();
}

function loop(timestamp) {
  if (!gameState.lastTime) gameState.lastTime = timestamp;
  const dt = Math.min(0.033, (timestamp - gameState.lastTime) / 1000);
  gameState.lastTime = timestamp;

  update(dt);
  render();
  requestAnimationFrame(loop);
}

// =========================
// Audio
// =========================
function createAudioController() {
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  let ctxAudio = null;
  let masterGain = null;
  let initialized = false;

  function init() {
    if (!AudioCtx || initialized) return;
    ctxAudio = new AudioCtx();
    masterGain = ctxAudio.createGain();
    masterGain.gain.value = 0.06;
    masterGain.connect(ctxAudio.destination);
    initialized = true;
  }

  function resume() {
    init();
    if (ctxAudio && ctxAudio.state === "suspended") {
      ctxAudio.resume().catch(() => {});
    }
  }

  function beep(type, frequency, duration, volume, detune = 0) {
    if (!initialized || !ctxAudio || !masterGain) return;
    const osc = ctxAudio.createOscillator();
    const gain = ctxAudio.createGain();
    osc.type = type;
    osc.frequency.value = frequency;
    osc.detune.value = detune;
    gain.gain.setValueAtTime(volume, ctxAudio.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctxAudio.currentTime + duration);
    osc.connect(gain);
    gain.connect(masterGain);
    osc.start();
    osc.stop(ctxAudio.currentTime + duration);
  }

  return {
    resume,
    engine(players) {
      if (!initialized || !players.length) return;
      const fastPlayer = players.reduce((best, player) => Math.max(best, Math.abs(player.speed)), 0);
      if (fastPlayer < 0.15) return;
      if (Math.random() < 0.22) {
        beep("sawtooth", 90 + fastPlayer * 45, 0.08, 0.015, (Math.random() - 0.5) * 10);
      }
    },
    crash(flavor) {
      resume();
      beep("square", 120 + flavor * 30, 0.12, 0.05);
      beep("triangle", 58, 0.18, 0.04, -120);
    },
    win() {
      resume();
      beep("triangle", 520, 0.15, 0.06);
      window.setTimeout(() => beep("triangle", 660, 0.18, 0.06), 110);
      window.setTimeout(() => beep("triangle", 880, 0.24, 0.06), 220);
    },
  };
}

resetRace();
showMenu();
requestAnimationFrame(loop);
