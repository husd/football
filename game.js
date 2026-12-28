(function () {
  "use strict";

  // ===================== U6 5v5 REAL METRIC CONSTANTS (1 unit = 1 meter) =====================
  const PITCH_W = 16.0;          // Width: X in [-8.0, +8.0]
  const PITCH_L = 26.0;          // Length: Z in [-13.0, +13.0], opponent goal at Z = -13.0
  const HALF_W = PITCH_W / 2;    // 8.0m
  const HALF_L = PITCH_L / 2;    // 13.0m
  const GOAL_Z = -HALF_L;        // -13.0m
  const GOAL_W = 3.0;            // U6 5v5 goal width 3.0m
  const GOAL_H = 1.9;            // U6 5v5 goal height 1.9m
  const GOAL_D = 1.15;           // Goal net depth 1.15m
  const BALL_RADIUS = 0.21;      // Youth size-3/4 ball visual radius

  // 6-Year-Old Pediatric Biomechanics Speeds (meters / second)
  const SPEED_OFFBALL = 3.3;       // 6yo off-ball sprint speed (3.3 m/s)
  const SPEED_DRIBBLE = 2.3;       // 6yo controlled dribbling speed (2.3 m/s)
  const SPEED_DRIBBLE_BURST = 2.95;// Post-feint burst speed (2.95 m/s)
  const SPEED_TM_SUPPORT = 2.65;   // Teammates off-ball support running speed
  const SPEED_TM_DRIBBLE = 1.5;    // Teammate cautious carry while scanning for you
  const SPEED_GK = 2.3;            // Goalkeeper lateral shuffle speed
  const SPEED_GK_DIVE = 3.0;       // Goalkeeper reaction dive speed on shot
  const SPEED_PASS_INIT = 8.6;     // Ground pass initial ball speed (~7.2 m/s average)
  const SPEED_SHOT_INIT = 11.4;    // Shot initial ball speed
  const BALL_FRICTION = 2.5;       // Grass rolling deceleration (m/s^2)
  const ACTOR_ACCEL = 9.5;         // Smooth human acceleration/deceleration (m/s^2)

  const DIFFICULTY_PRESETS = {
    low: {
      label: "低难度",
      defSpeed: 1.9,
      maxPressers: 1,
      p1: 80,
      p2: 35,
      p3: 0
    },
    mid: {
      label: "中难度",
      defSpeed: 2.6,
      maxPressers: 2,
      p1: 55,
      p2: 15,
      p3: 0
    },
    high: {
      label: "高难度",
      defSpeed: 3.4,
      maxPressers: 3,
      p1: 15,
      p2: 0,
      p3: 0
    }
  };

  const config = {
    mode: "learn", // 'learn' (auto-pause at key moments) | 'play' (continuous real-time)
    difficulty: "mid",
    p1: 55,
    p2: 15,
    p3: 0,
    voiceEnabled: true,
    invertDragLook: false
  };

  const state = {
    started: false,
    manualPaused: false,
    autoPaused: false,
    aerialView: false,
    stars: 0,
    roundIndex: 0,
    roundOver: false,
    archetype: "wing_give_and_go", // 'wing_give_and_go' | 'open_corridor'
    corridorSide: 1,               // +1 right corridor open, -1 left corridor open
    passCountThisAttack: 0,
    blockedWing: "left", // which side defender prioritizes marking initially
    pausedOnPressOnce: false,
    pausedOnOffBallOnce: false,
    playerHasClickedOffBall: false,
    burstTimer: 0,
    dribbleCheckCooldown: 0,
    tmHoldTimer: 0,
    lastVoiceText: "点击开始踢球吧！",
    kickAnim: 0,
    netShake: 0,
    toastTimer: 0
  };

  // ===================== AUDIO & CHINESE VOICE =====================
  let audioCtx = null;

  function unlockAudioAndVoice() {
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC && !audioCtx) audioCtx = new AC();
      if (audioCtx && audioCtx.state === "suspended") audioCtx.resume();
      if ("speechSynthesis" in window) {
        const u = new SpeechSynthesisUtterance("");
        u.volume = 0;
        window.speechSynthesis.speak(u);
      }
    } catch (e) {
      // Ignore audio restriction errors
    }
  }

  function playKickSound() {
    if (!audioCtx) return;
    const now = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(155, now);
    osc.frequency.exponentialRampToValueAtTime(48, now + 0.13);
    gain.gain.setValueAtTime(0.42, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start(now);
    osc.stop(now + 0.15);
  }

  function playStepTapSound() {
    if (!audioCtx) return;
    const now = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(760, now + 0.06);
    gain.gain.setValueAtTime(0.12, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start(now);
    osc.stop(now + 0.08);
  }

  function playDribbleSuccessSound() {
    if (!audioCtx) return;
    [587.33, 783.99].forEach((freq, i) => {
      const now = audioCtx.currentTime + i * 0.07;
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(0.2, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(now);
      osc.stop(now + 0.2);
    });
  }

  function playInterceptSound() {
    if (!audioCtx) return;
    const now = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(210, now);
    osc.frequency.linearRampToValueAtTime(102, now + 0.25);
    gain.gain.setValueAtTime(0.2, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start(now);
    osc.stop(now + 0.3);
  }

  function playGoalSound() {
    if (!audioCtx) return;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, i) => {
      const now = audioCtx.currentTime + i * 0.09;
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(0.28, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(now);
      osc.stop(now + 0.4);
    });
  }

  function speak(text, force) {
    state.lastVoiceText = text;
    if (!config.voiceEnabled && !force) return;
    if (!("speechSynthesis" in window)) return;
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = "zh-CN";
      utter.rate = 1.03;
      utter.pitch = 1.12;
      const voices = window.speechSynthesis.getVoices();
      const zhVoice = voices.find((v) => /zh[-_]?CN/i.test(v.lang)) || voices.find((v) => /^zh/i.test(v.lang));
      if (zhVoice) utter.voice = zhVoice;
      window.speechSynthesis.speak(utter);
    } catch (e) {
      // Fallback silently
    }
  }

  // ===================== CONFETTI CELEBRATION =====================
  const confettiCanvas = document.getElementById("confetti-canvas");
  const cCtx = confettiCanvas.getContext("2d");
  let confettiPieces = [];

  function resizeConfetti() {
    confettiCanvas.width = window.innerWidth;
    confettiCanvas.height = window.innerHeight;
  }
  resizeConfetti();

  function launchConfetti() {
    const colors = ["#ff595e", "#ffca3a", "#8ac926", "#1982c4", "#ff7eb3", "#ffffff"];
    confettiPieces = [];
    for (let i = 0; i < 90; i++) {
      confettiPieces.push({
        x: window.innerWidth * 0.5 + (Math.random() - 0.5) * 180,
        y: window.innerHeight * 0.45,
        vx: (Math.random() - 0.5) * 15,
        vy: -Math.random() * 14 - 4,
        size: 7 + Math.random() * 7,
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 0.25,
        color: colors[i % colors.length],
        life: 1.0
      });
    }
  }

  function updateConfetti(dt) {
    if (confettiPieces.length === 0) return;
    cCtx.clearRect(0, 0, confettiCanvas.width, confettiCanvas.height);
    confettiPieces.forEach((p) => {
      p.x += p.vx;
      p.y += p.vy;
      p.vy += 26 * dt;
      p.rot += p.vrot;
      p.life -= dt * 0.45;
      if (p.life > 0) {
        cCtx.save();
        cCtx.globalAlpha = Math.max(0, p.life);
        cCtx.translate(p.x, p.y);
        cCtx.rotate(p.rot);
        cCtx.fillStyle = p.color;
        cCtx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.65);
        cCtx.restore();
      }
    });
    confettiPieces = confettiPieces.filter((p) => p.life > 0 && p.y < confettiCanvas.height + 30);
    if (confettiPieces.length === 0) cCtx.clearRect(0, 0, confettiCanvas.width, confettiCanvas.height);
  }

  // ===================== THREE.JS SCENE & U6 26m x 16m PITCH =====================
  const container = document.getElementById("canvas-container");
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x69c7ff);
  scene.fog = new THREE.Fog(0x88d4ff, 24, 52);

  const camera = new THREE.PerspectiveCamera(68, window.innerWidth / window.innerHeight, 0.1, 90);
  const camCurrentPos = new THREE.Vector3(0, 1.4, 5.1);
  const camCurrentLook = new THREE.Vector3(0, 0.45, -8.0);
  let camYaw = 0;         // Current head horizontal angle (0 = facing -Z opponent goal, + = left, - = right)
  let desiredCamYaw = 0;  // Target head horizontal angle (unbounded 360 deg continuous)
  let playerBodyYaw = 0;  // Feet & ball control facing angle (0 = facing -Z)

  function normalizeAngle(a) {
    while (a > Math.PI) a -= Math.PI * 2;
    while (a < -Math.PI) a += Math.PI * 2;
    return a;
  }

  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  container.appendChild(renderer.domElement);

  const hemiLight = new THREE.HemisphereLight(0xffffff, 0x3b8c2a, 0.8);
  scene.add(hemiLight);

  const sunLight = new THREE.DirectionalLight(0xfffbe8, 0.85);
  sunLight.position.set(9, 18, 10);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.width = 1024;
  sunLight.shadow.mapSize.height = 1024;
  sunLight.shadow.camera.near = 2;
  sunLight.shadow.camera.far = 48;
  sunLight.shadow.camera.left = -14;
  sunLight.shadow.camera.right = 14;
  sunLight.shadow.camera.top = 16;
  sunLight.shadow.camera.bottom = -16;
  scene.add(sunLight);

  const goalNetGroup = new THREE.Group();
  let grassPickPlane = null;
  let goalHitMesh = null;
  let goalTargetBadge = null;

  function buildPitch26x16() {
    // Surround turf
    const baseMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(70, 70),
      new THREE.MeshLambertMaterial({ color: 0x54b639 })
    );
    baseMesh.rotation.x = -Math.PI / 2;
    baseMesh.position.y = -0.02;
    baseMesh.receiveShadow = true;
    scene.add(baseMesh);

    // Invisible Raycast Plane for clicking anywhere on the grass
    grassPickPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(24, 32),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    grassPickPlane.rotation.x = -Math.PI / 2;
    grassPickPlane.position.y = 0;
    scene.add(grassPickPlane);

    // 13 alternating 2.0m mowed stripes -> exact 26.0m pitch length (Z from -13 to +13)
    const stripeDepth = 2.0;
    for (let i = 0; i < 13; i++) {
      const sMesh = new THREE.Mesh(
        new THREE.PlaneGeometry(PITCH_W + 1.6, stripeDepth),
        new THREE.MeshLambertMaterial({ color: i % 2 === 0 ? 0x67cc48 : 0x58bb3c })
      );
      sMesh.rotation.x = -Math.PI / 2;
      sMesh.position.set(0, 0, -HALF_L + stripeDepth / 2 + i * stripeDepth);
      sMesh.receiveShadow = true;
      scene.add(sMesh);
    }

    // Crisp white U6 5v5 pitch lines (16m wide x 26m long)
    const lineMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    function addLine(x, z, w, d) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), lineMat);
      m.rotation.x = -Math.PI / 2;
      m.position.set(x, 0.011, z);
      scene.add(m);
    }
    // Boundary lines
    addLine(0, -HALF_L, PITCH_W, 0.11);          // Opponent goal line (Z = -13)
    addLine(0, HALF_L, PITCH_W, 0.11);           // Own goal line (Z = +13)
    addLine(0, 0, PITCH_W, 0.11);                // Halfway line (Z = 0)
    addLine(-HALF_W, 0, 0.11, PITCH_L + 0.11);   // Left touchline (X = -8)
    addLine(HALF_W, 0, 0.11, PITCH_L + 0.11);    // Right touchline (X = +8)

    // Center circle (radius 2.4m) & kickoff spot
    const centerCircle = new THREE.Mesh(new THREE.RingGeometry(2.32, 2.43, 40), lineMat);
    centerCircle.rotation.x = -Math.PI / 2;
    centerCircle.position.set(0, 0.012, 0);
    scene.add(centerCircle);

    const centerSpot = new THREE.Mesh(new THREE.CircleGeometry(0.14, 16), lineMat);
    centerSpot.rotation.x = -Math.PI / 2;
    centerSpot.position.set(0, 0.013, 0);
    scene.add(centerSpot);

    // Opponent Penalty Area (width 7.6m: X in [-3.8, +3.8], depth 4.5m: Z in [-13.0, -8.5])
    addLine(0, -8.5, 7.6, 0.11);
    addLine(-3.8, -10.75, 0.11, 4.5);
    addLine(3.8, -10.75, 0.11, 4.5);

    const penSpot = new THREE.Mesh(new THREE.CircleGeometry(0.13, 16), lineMat);
    penSpot.rotation.x = -Math.PI / 2;
    penSpot.position.set(0, 0.013, -9.2);
    scene.add(penSpot);

    // Own Penalty Area outline
    addLine(0, 8.5, 7.6, 0.11);
    addLine(-3.8, 10.75, 0.11, 4.5);
    addLine(3.8, 10.75, 0.11, 4.5);

    // White Perimeter Fence outside pitch
    const fenceMat = new THREE.MeshLambertMaterial({ color: 0xf4f7fa });
    function addFence(x, z, w, d) {
      const wall = new THREE.Mesh(new THREE.BoxGeometry(w, 0.95, d), fenceMat);
      wall.position.set(x, 0.475, z);
      wall.receiveShadow = true;
      scene.add(wall);
    }
    addFence(0, -15.4, 20.6, 0.18);
    addFence(0, 15.4, 20.6, 0.18);
    addFence(-10.2, 0, 0.18, 30.8);
    addFence(10.2, 0, 0.18, 30.8);

    // U6 5v5 Goal (3.0m wide x 1.9m high x 1.15m deep at Z = -13.0)
    const postMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
    const postR = 0.07;
    const leftPost = new THREE.Mesh(new THREE.CylinderGeometry(postR, postR, GOAL_H, 12), postMat);
    leftPost.position.set(-GOAL_W / 2, GOAL_H / 2, GOAL_Z);
    leftPost.castShadow = true;
    scene.add(leftPost);

    const rightPost = new THREE.Mesh(new THREE.CylinderGeometry(postR, postR, GOAL_H, 12), postMat);
    rightPost.position.set(GOAL_W / 2, GOAL_H / 2, GOAL_Z);
    rightPost.castShadow = true;
    scene.add(rightPost);

    const crossbar = new THREE.Mesh(new THREE.CylinderGeometry(postR, postR, GOAL_W + postR * 2, 12), postMat);
    crossbar.rotation.z = Math.PI / 2;
    crossbar.position.set(0, GOAL_H, GOAL_Z);
    crossbar.castShadow = true;
    scene.add(crossbar);

    // Goal Net
    const netMat = new THREE.LineBasicMaterial({ color: 0xeef5ff, transparent: true, opacity: 0.72 });
    const netPts = [];
    const cols = 14;
    const rows = 8;
    const depthSteps = 5;
    for (let i = 0; i <= cols; i++) {
      const x = -GOAL_W / 2 + (GOAL_W * i) / cols;
      netPts.push(new THREE.Vector3(x, 0, GOAL_Z - GOAL_D), new THREE.Vector3(x, GOAL_H, GOAL_Z - GOAL_D));
      netPts.push(new THREE.Vector3(x, GOAL_H, GOAL_Z), new THREE.Vector3(x, GOAL_H, GOAL_Z - GOAL_D));
    }
    for (let j = 0; j <= rows; j++) {
      const y = (GOAL_H * j) / rows;
      netPts.push(new THREE.Vector3(-GOAL_W / 2, y, GOAL_Z - GOAL_D), new THREE.Vector3(GOAL_W / 2, y, GOAL_Z - GOAL_D));
      netPts.push(new THREE.Vector3(-GOAL_W / 2, y, GOAL_Z), new THREE.Vector3(-GOAL_W / 2, y, GOAL_Z - GOAL_D));
      netPts.push(new THREE.Vector3(GOAL_W / 2, y, GOAL_Z), new THREE.Vector3(GOAL_W / 2, y, GOAL_Z - GOAL_D));
    }
    for (let k = 1; k < depthSteps; k++) {
      const z = GOAL_Z - (GOAL_D * k) / depthSteps;
      netPts.push(new THREE.Vector3(-GOAL_W / 2, 0, z), new THREE.Vector3(-GOAL_W / 2, GOAL_H, z));
      netPts.push(new THREE.Vector3(GOAL_W / 2, 0, z), new THREE.Vector3(GOAL_W / 2, GOAL_H, z));
      netPts.push(new THREE.Vector3(-GOAL_W / 2, GOAL_H, z), new THREE.Vector3(GOAL_W / 2, GOAL_H, z));
    }
    goalNetGroup.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(netPts), netMat));
    scene.add(goalNetGroup);

    // Oversized touch hitbox on Goal for easy "Tap Goal to Shoot" on iPad
    goalHitMesh = new THREE.Mesh(
      new THREE.BoxGeometry(GOAL_W + 0.9, GOAL_H + 0.7, 1.5),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    goalHitMesh.position.set(0, GOAL_H / 2 + 0.1, GOAL_Z - 0.2);
    scene.add(goalHitMesh);

    // Pulsing Shoot Target Ring inside goal mouth when player is within shooting zone
    goalTargetBadge = new THREE.Group();
    const gRing1 = new THREE.Mesh(
      new THREE.RingGeometry(0.32, 0.44, 24),
      new THREE.MeshBasicMaterial({ color: 0xffe066, transparent: true, opacity: 0.85, side: THREE.DoubleSide })
    );
    const gRing2 = new THREE.Mesh(
      new THREE.CircleGeometry(0.14, 16),
      new THREE.MeshBasicMaterial({ color: 0xff6b6b, transparent: true, opacity: 0.85, side: THREE.DoubleSide })
    );
    goalTargetBadge.add(gRing1, gRing2);
    goalTargetBadge.position.set(0.85, 0.95, GOAL_Z + 0.05);
    goalTargetBadge.visible = false;
    scene.add(goalTargetBadge);

    // Low-poly Trees & Clouds
    const trunkMat = new THREE.MeshLambertMaterial({ color: 0x8b5a2b, flatShading: true });
    const leafMat1 = new THREE.MeshLambertMaterial({ color: 0x4caf50, flatShading: true });
    const leafMat2 = new THREE.MeshLambertMaterial({ color: 0x3d9b42, flatShading: true });

    function addRoundTree(x, z, scale) {
      const g = new THREE.Group();
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.26, 1.5, 6), trunkMat);
      trunk.position.y = 0.75;
      g.add(trunk);
      const crown = new THREE.Mesh(new THREE.IcosahedronGeometry(1.25, 1), leafMat1);
      crown.position.y = 2.2;
      g.add(crown);
      const side = new THREE.Mesh(new THREE.IcosahedronGeometry(0.8, 0), leafMat2);
      side.position.set(0.65, 1.85, 0.25);
      g.add(side);
      g.position.set(x, 0, z);
      g.scale.setScalar(scale);
      scene.add(g);
    }

    function addPineTree(x, z, scale) {
      const g = new THREE.Group();
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.24, 1.2, 6), trunkMat);
      trunk.position.y = 0.6;
      g.add(trunk);
      for (let i = 0; i < 3; i++) {
        const cone = new THREE.Mesh(new THREE.ConeGeometry(1.25 - i * 0.24, 1.4, 7), leafMat2);
        cone.position.y = 1.55 + i * 0.82;
        g.add(cone);
      }
      g.position.set(x, 0, z);
      g.scale.setScalar(scale);
      scene.add(g);
    }

    addRoundTree(-9.2, -17.4, 1.05);
    addRoundTree(-4.8, -18.0, 0.9);
    addRoundTree(5.2, -17.8, 1.0);
    addPineTree(9.4, -17.2, 1.05);
    addRoundTree(-12.2, -9.5, 1.0);
    addPineTree(12.2, -8.5, 0.95);
    addRoundTree(-12.2, 2.0, 0.95);
    addPineTree(12.2, 3.0, 1.0);

    const cloudMat = new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true });
    function addCloud(x, y, z, s) {
      const cg = new THREE.Group();
      const p1 = new THREE.Mesh(new THREE.IcosahedronGeometry(1.25, 0), cloudMat);
      const p2 = new THREE.Mesh(new THREE.IcosahedronGeometry(0.95, 0), cloudMat);
      p2.position.set(-1.05, -0.2, 0.1);
      const p3 = new THREE.Mesh(new THREE.IcosahedronGeometry(0.9, 0), cloudMat);
      p3.position.set(1.05, -0.18, -0.1);
      cg.add(p1, p2, p3);
      cg.position.set(x, y, z);
      cg.scale.setScalar(s);
      scene.add(cg);
    }
    addCloud(-6.5, 7.2, -21, 1.15);
    addCloud(2.8, 6.2, -22, 0.85);
    addCloud(8.2, 7.8, -20, 1.2);
  }

  buildPitch26x16();

  // ===================== GROUND VISUAL MARKERS =====================
  // 1. Player Click-to-Run Target Ripple Marker (📍)
  const moveMarkerGroup = new THREE.Group();
  const moveMarkerOuter = new THREE.Mesh(
    new THREE.RingGeometry(0.38, 0.52, 28),
    new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.9, side: THREE.DoubleSide })
  );
  moveMarkerOuter.rotation.x = -Math.PI / 2;
  moveMarkerOuter.position.y = 0.022;
  const moveMarkerInner = new THREE.Mesh(
    new THREE.CircleGeometry(0.18, 20),
    new THREE.MeshBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0.88, side: THREE.DoubleSide })
  );
  moveMarkerInner.rotation.x = -Math.PI / 2;
  moveMarkerInner.position.y = 0.024;
  moveMarkerGroup.add(moveMarkerOuter, moveMarkerInner);
  moveMarkerGroup.visible = false;
  scene.add(moveMarkerGroup);

  // 2. Learning-Mode Recommended Off-Ball Space Hint Zone (soft green dashed ring, non-restrictive!)
  function createDashedCircleTexture(strokeColor, fillColor) {
    const c = document.createElement("canvas");
    c.width = 256;
    c.height = 256;
    const ctx = c.getContext("2d");
    ctx.clearRect(0, 0, 256, 256);
    ctx.fillStyle = fillColor;
    ctx.beginPath();
    ctx.arc(128, 128, 108, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = strokeColor;
    ctx.lineWidth = 10;
    ctx.setLineDash([22, 16]);
    ctx.beginPath();
    ctx.arc(128, 128, 108, 0, Math.PI * 2);
    ctx.stroke();
    return new THREE.CanvasTexture(c);
  }

  const hintZoneMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(2.8, 2.8),
    new THREE.MeshBasicMaterial({
      map: createDashedCircleTexture("#4ade80", "rgba(74, 222, 128, 0.20)"),
      transparent: true,
      depthWrite: false
    })
  );
  hintZoneMesh.rotation.x = -Math.PI / 2;
  hintZoneMesh.position.y = 0.018;
  hintZoneMesh.visible = false;
  scene.add(hintZoneMesh);

  // 3. Defender Shadow Explanation Cone (shown on blocked pass interception)
  const shadowConeGroup = new THREE.Group();
  shadowConeGroup.visible = false;
  scene.add(shadowConeGroup);

  function showShadowExplanation(originPos, blockerPos) {
    while (shadowConeGroup.children.length) {
      shadowConeGroup.remove(shadowConeGroup.children[0]);
    }
    const dir = new THREE.Vector3().subVectors(blockerPos, originPos).setY(0);
    if (dir.length() < 0.1) return;
    dir.normalize();
    const perp = new THREE.Vector3(-dir.z, 0, dir.x);

    const len = 4.6;
    const halfSpread = 1.4;
    const p1 = blockerPos.clone().addScaledVector(perp, 0.3);
    const p2 = blockerPos.clone().addScaledVector(perp, -0.3);
    const farCenter = blockerPos.clone().addScaledVector(dir, len);
    const p3 = farCenter.clone().addScaledVector(perp, -halfSpread);
    const p4 = farCenter.clone().addScaledVector(perp, halfSpread);

    const shapeGeo = new THREE.BufferGeometry();
    const verts = new Float32Array([
      p1.x, 0.025, p1.z,
      p2.x, 0.025, p2.z,
      p3.x, 0.025, p3.z,
      p1.x, 0.025, p1.z,
      p3.x, 0.025, p3.z,
      p4.x, 0.025, p4.z
    ]);
    shapeGeo.setAttribute("position", new THREE.BufferAttribute(verts, 3));
    const mat = new THREE.MeshBasicMaterial({
      color: 0x0f172a,
      transparent: true,
      opacity: 0.38,
      side: THREE.DoubleSide
    });
    shadowConeGroup.add(new THREE.Mesh(shapeGeo, mat));
    shadowConeGroup.visible = true;
  }

  // ===================== SOCCER BALL & REAL ROLLING PHYSICS =====================
  function createSoccerBallTexture() {
    const c = document.createElement("canvas");
    c.width = 256;
    c.height = 128;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.fillStyle = "#1e242b";
    const spots = [
      [32, 32], [96, 28], [160, 32], [224, 28],
      [64, 72], [128, 68], [192, 72], [250, 70],
      [32, 108], [110, 108], [185, 108]
    ];
    spots.forEach(([x, y]) => {
      ctx.beginPath();
      for (let k = 0; k < 5; k++) {
        const a = (k * Math.PI * 2) / 5 - Math.PI / 2;
        const px = x + Math.cos(a) * 15;
        const py = y + Math.sin(a) * 15;
        if (k === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
    });
    return new THREE.CanvasTexture(c);
  }

  const ballMesh = new THREE.Mesh(
    new THREE.SphereGeometry(BALL_RADIUS, 22, 18),
    new THREE.MeshLambertMaterial({ map: createSoccerBallTexture() })
  );
  ballMesh.castShadow = true;
  ballMesh.position.set(0, BALL_RADIUS, 3.0);
  scene.add(ballMesh);

  const ball = {
    mode: "controlled", // 'controlled' | 'pass' | 'shot' | 'dead'
    holder: null,       // actor reference when controlled
    kicker: null,
    intendedReceiver: null,
    cleanPass: true,    // true when lane was unblocked at kick time -> guaranteed no random magnet steal
    designatedInterceptor: null,
    guaranteedGoalShot: false,
    vel: new THREE.Vector3(),
    flightTime: 0,
    shotOriginZ: 0
  };

  // ===================== 1.18m 6-YEAR-OLD KID CHARACTER WITH ARTICULATED LEGS =====================
  function createKidMesh(opts) {
    const team = opts.team; // 'pink' | 'blue' | 'gk'
    const group = new THREE.Group();

    const skinMat = new THREE.MeshLambertMaterial({ color: 0xffd3b6 });
    const jerseyColor = team === "pink" ? 0xf45b9a : team === "gk" ? 0xfacc15 : 0x2f88e8;
    const shortsColor = team === "pink" ? 0xd9387a : team === "gk" ? 0x15803d : 0x1c549e;
    const bootColor = team === "pink" ? 0xdb2777 : 0x1e293b;
    const jerseyMat = new THREE.MeshLambertMaterial({ color: jerseyColor });
    const shortsMat = new THREE.MeshLambertMaterial({ color: shortsColor });
    const hairMat = new THREE.MeshLambertMaterial({ color: opts.hairColor || 0x5c3820 });
    const shoeMat = new THREE.MeshLambertMaterial({ color: bootColor });
    const darkMat = new THREE.MeshBasicMaterial({ color: 0x1f2937 });

    // Articulated Legs with hip pivots at y = 0.39m (total kid height ~1.18m)
    function makeLeg(lx) {
      const hipPivot = new THREE.Group();
      hipPivot.position.set(lx, 0.39, 0);
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.056, 0.31, 10), skinMat);
      leg.position.set(0, -0.155, 0);
      leg.castShadow = true;
      hipPivot.add(leg);

      const boot = new THREE.Mesh(new THREE.BoxGeometry(0.125, 0.09, 0.21), shoeMat);
      boot.position.set(0, -0.34, 0.035);
      boot.castShadow = true;
      hipPivot.add(boot);
      return hipPivot;
    }

    const leftLegPivot = makeLeg(-0.115);
    const rightLegPivot = makeLeg(0.115);
    group.add(leftLegPivot, rightLegPivot);

    // Shorts & Torso
    const shorts = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.18, 0.18, 12), shortsMat);
    shorts.position.y = 0.42;
    shorts.castShadow = true;
    group.add(shorts);

    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.185, 0.2, 0.36, 12), jerseyMat);
    torso.position.y = 0.67;
    torso.castShadow = true;
    group.add(torso);

    // Articulated Arms at y = 0.81m
    const leftArmPivot = new THREE.Group();
    leftArmPivot.position.set(-0.22, 0.81, 0);
    const leftArm = new THREE.Mesh(new THREE.CylinderGeometry(0.054, 0.048, 0.3, 8), skinMat);
    leftArm.position.y = -0.13;
    leftArmPivot.add(leftArm);
    group.add(leftArmPivot);

    const rightArmPivot = new THREE.Group();
    rightArmPivot.position.set(0.22, 0.81, 0);
    const rightArm = new THREE.Mesh(new THREE.CylinderGeometry(0.054, 0.048, 0.3, 8), skinMat);
    rightArm.position.y = -0.13;
    rightArmPivot.add(rightArm);
    group.add(rightArmPivot);

    // Head (center y = 1.03m, top ~1.22m)
    const head = new THREE.Group();
    head.position.y = 1.03;
    const face = new THREE.Mesh(new THREE.SphereGeometry(0.22, 18, 16), skinMat);
    face.castShadow = true;
    head.add(face);

    const hair = new THREE.Mesh(
      new THREE.SphereGeometry(0.23, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.58),
      hairMat
    );
    hair.rotation.x = -0.18;
    head.add(hair);

    if (opts.hasPonytail) {
      const ponytail = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.27, 8), hairMat);
      ponytail.position.set(0.14, 0.09, -0.19);
      ponytail.rotation.z = -0.65;
      ponytail.rotation.x = -0.35;
      head.add(ponytail);
    }

    // Eyes & Smile (facing local +Z)
    [-0.08, 0.08].forEach((ex) => {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 8), darkMat);
      eye.position.set(ex, -0.01, 0.2);
      head.add(eye);
      if (team !== "pink") {
        const brow = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.018, 0.02), darkMat);
        brow.position.set(ex, 0.055, 0.205);
        brow.rotation.z = ex < 0 ? -0.2 : 0.2;
        head.add(brow);
      }
    });

    const smile = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.012, 6, 12, Math.PI), darkMat);
    smile.rotation.z = Math.PI;
    smile.position.set(0, -0.07, 0.202);
    head.add(smile);
    group.add(head);

    // Neutral selection ring under feet (uniform white for teammates so no answer is spoiled!)
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: team === "pink" && !opts.isSelf ? 0.62 : 0.0,
      side: THREE.DoubleSide
    });
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.5, 0.68, 28), ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.018;
    group.add(ring);

    // Balanced 1.08m touch collider: easy for 6yo finger to tap teammate without stealing nearby grass clicks
    let hitCollider = null;
    if (team === "pink" && !opts.isSelf) {
      hitCollider = new THREE.Mesh(
        new THREE.CylinderGeometry(1.08, 1.08, 1.85, 12),
        new THREE.MeshBasicMaterial({ visible: false })
      );
      hitCollider.position.y = 0.85;
      group.add(hitCollider);
    }

    group.userData = {
      leftLegPivot,
      rightLegPivot,
      leftArmPivot,
      rightArmPivot,
      ring,
      ringMat,
      hitCollider
    };
    return group;
  }

  // FPV Pink Sneakers for Player
  function createPinkSneaker() {
    const shoe = new THREE.Group();
    const pinkMat = new THREE.MeshLambertMaterial({ color: 0xf472b6, flatShading: true });
    const whiteMat = new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true });

    const body = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.14, 0.42), pinkMat);
    body.position.set(0, 0.08, 0);
    body.castShadow = true;
    shoe.add(body);

    const toe = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.11, 0.2, 8), whiteMat);
    toe.rotation.z = Math.PI / 2;
    toe.position.set(0, 0.06, -0.21);
    shoe.add(toe);

    const sole = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.035, 0.48), whiteMat);
    sole.position.set(0, 0.018, -0.02);
    shoe.add(sole);

    for (let i = 0; i < 2; i++) {
      const lace = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.022, 0.03), whiteMat);
      lace.position.set(0, 0.15, -0.03 - i * 0.08);
      shoe.add(lace);
    }
    return shoe;
  }

  // ===================== CREATE ALL 5v5 ACTORS (PERMANENT ON PITCH, ZERO TELEPORTS) =====================
  const allActors = [];

  function registerActor(id, role, mesh, startX, startZ) {
    const actor = {
      id,
      role, // 'player' | 'teammate' | 'defender' | 'gk'
      mesh,
      pos: new THREE.Vector3(startX, 0, startZ),
      vel: new THREE.Vector3(),
      targetPos: new THREE.Vector3(startX, 0, startZ),
      lookAtPos: new THREE.Vector3(startX, 0, startZ - 4),
      maxSpeed: SPEED_OFFBALL,
      facingYaw: 0,
      stridePhase: Math.random() * Math.PI * 2,
      waving: false,
      stunTimer: 0
    };
    mesh.position.copy(actor.pos);
    scene.add(mesh);
    allActors.push(actor);
    return actor;
  }

  // 1. Player Actor (FPV Sneakers + Aerial Avatar)
  const playerGroup = new THREE.Group();
  const leftShoe = createPinkSneaker();
  const rightShoe = createPinkSneaker();
  leftShoe.position.set(-0.19, 0, -0.14);
  rightShoe.position.set(0.19, 0, -0.14);
  const playerAerialAvatar = createKidMesh({ team: "pink", hasPonytail: true, isSelf: true, hairColor: 0x4a2e1b });
  playerAerialAvatar.visible = false;
  playerGroup.add(leftShoe, rightShoe, playerAerialAvatar);

  const playerActor = registerActor("player", "player", playerGroup, 0, 3.8);
  let playerMoveTarget = null; // Vector3 when player clicks grass

  // 2. Three Pink Teammates (Left Wing, Right Wing, Rear Pivot -> true 5v5 triangle options!)
  const tmLeft = registerActor(
    "tmLeft",
    "teammate",
    createKidMesh({ team: "pink", hasPonytail: true, hairColor: 0x704225 }),
    -4.8,
    2.4
  );
  tmLeft.lane = "left";

  const tmRight = registerActor(
    "tmRight",
    "teammate",
    createKidMesh({ team: "pink", hasPonytail: true, hairColor: 0x5c3820 }),
    4.8,
    2.4
  );
  tmRight.lane = "right";

  const tmBack = registerActor(
    "tmBack",
    "teammate",
    createKidMesh({ team: "pink", hasPonytail: true, hairColor: 0x3b2516 }),
    0,
    7.2
  );
  tmBack.lane = "back";

  const teammates = [tmLeft, tmRight, tmBack];

  // 3. Four Blue Outfield Defenders + One Blue Team Goalkeeper (ALL permanently on pitch!)
  const defHairs = [0x2b211a, 0x85532f, 0x3b2d23, 0x6e4427];
  const defHomePositions = [
    [0.0, -1.6],   // def0: Central stopper / ball presser
    [-3.4, -2.6],  // def1: Left channel defender
    [3.4, -2.6],   // def2: Right channel defender
    [0.0, -6.8]    // def3: Deep central cover defender
  ];
  const defenders = defHomePositions.map(([hx, hz], i) => {
    const d = registerActor(
      `def${i}`,
      "defender",
      createKidMesh({ team: "blue", hasPonytail: false, hairColor: defHairs[i] }),
      hx,
      hz
    );
    d.homeX = hx;
    d.homeZ = hz;
    return d;
  });

  const gkActor = registerActor(
    "gk",
    "gk",
    createKidMesh({ team: "gk", hasPonytail: false, hairColor: 0x292524 }),
    0,
    GOAL_Z + 0.55
  );

  // ===================== GEOMETRY HELPERS (LINE OF SIGHT & TACKLE COUNTS) =====================
  function pointToSegmentDist2D(px, pz, ax, az, bx, bz) {
    const abx = bx - ax;
    const abz = bz - az;
    const lenSq = abx * abx + abz * abz;
    if (lenSq < 0.0001) return Math.hypot(px - ax, pz - az);
    const t = THREE.MathUtils.clamp(((px - ax) * abx + (pz - az) * abz) / lenSq, 0.08, 0.92);
    const cx = ax + t * abx;
    const cz = az + t * abz;
    return Math.hypot(px - cx, pz - cz);
  }

  function findLaneBlocker(fromPos, toPos, threshold) {
    const limit = threshold !== undefined ? threshold : 0.84;
    const segLen = Math.hypot(toPos.x - fromPos.x, toPos.z - fromPos.z);
    if (segLen < 0.5) return null;
    for (let i = 0; i < defenders.length; i++) {
      const d = defenders[i];
      if (d.stunTimer > 0) continue;
      const dist = pointToSegmentDist2D(d.pos.x, d.pos.z, fromPos.x, fromPos.z, toPos.x, toPos.z);
      if (dist < limit) return d;
    }
    return null;
  }

  // ===================== UI REFERENCES & HELPERS =====================
  const ui = {
    starCount: document.getElementById("star-count"),
    modePill: document.getElementById("mode-pill"),
    btnVoiceReplay: document.getElementById("btn-voice-replay"),
    btnCamera: document.getElementById("btn-camera"),
    btnPause: document.getElementById("btn-pause"),
    btnSettings: document.getElementById("btn-settings"),
    promptBanner: document.getElementById("prompt-banner"),
    promptIcon: document.getElementById("prompt-icon"),
    promptText: document.getElementById("prompt-text"),
    liveToast: document.getElementById("live-toast"),
    welcomeModal: document.getElementById("welcome-modal"),
    btnStartGame: document.getElementById("btn-start-game"),
    feedbackCard: document.getElementById("feedback-card"),
    feedbackEmoji: document.getElementById("feedback-emoji"),
    feedbackTitle: document.getElementById("feedback-title"),
    feedbackDetail: document.getElementById("feedback-detail"),
    btnToggleAerialReview: document.getElementById("btn-toggle-aerial-review"),
    btnNextRound: document.getElementById("btn-next-round"),
    settingsModal: document.getElementById("settings-modal"),
    btnCloseSettings: document.getElementById("btn-close-settings"),
    btnApplyRestart: document.getElementById("btn-apply-restart"),
    sliderP1: document.getElementById("slider-p1"),
    sliderP2: document.getElementById("slider-p2"),
    sliderP3: document.getElementById("slider-p3"),
    valP1: document.getElementById("val-p1"),
    valP2: document.getElementById("val-p2"),
    valP3: document.getElementById("val-p3"),
    chkVoice: document.getElementById("chk-voice"),
    chkInvertLook: document.getElementById("chk-invert-look"),
    lookControlsLayer: document.getElementById("look-controls-layer"),
    edgeLeftStack: document.getElementById("edge-left-stack"),
    edgeRightStack: document.getElementById("edge-right-stack"),
    btnTurnLeft: document.getElementById("btn-turn-left"),
    btnTurnRight: document.getElementById("btn-turn-right"),
    btnLookGoal: document.getElementById("btn-look-goal"),
    btnShootNow: document.getElementById("btn-shoot-now")
  };

  function showPrompt(icon, text, isPausedAlert) {
    ui.promptIcon.textContent = icon;
    ui.promptText.textContent = text;
    ui.promptBanner.classList.remove("hidden");
    ui.promptBanner.classList.toggle("paused-alert", Boolean(isPausedAlert));
  }

  function showLiveToast(msg, durationSec) {
    ui.liveToast.textContent = msg;
    ui.liveToast.classList.remove("hidden");
    state.toastTimer = durationSec || 2.1;
  }

  function syncModeUI() {
    if (config.mode === "learn") {
      ui.modePill.textContent = "🎓 学习模式(关键暂停)";
      ui.modePill.classList.remove("active-mode-play");
    } else {
      ui.modePill.textContent = "⚡ 畅玩模式(不暂停)";
      ui.modePill.classList.add("active-mode-play");
    }
    document.querySelectorAll("#seg-mode .seg-btn").forEach((b) => {
      b.classList.toggle("active", b.dataset.val === config.mode);
    });
    document.querySelectorAll(".mode-choice").forEach((b) => {
      b.classList.toggle("active", b.dataset.mode === config.mode);
    });
  }

  function syncPauseUI() {
    const paused = state.manualPaused || state.autoPaused;
    ui.btnPause.textContent = paused ? "▶ 继续" : "⏸ 暂停";
    ui.btnPause.classList.toggle("paused-highlight", paused);
  }

  function syncCameraUI() {
    const label = state.aerialView ? "👀 第一视角" : "🦅 空中视角";
    ui.btnCamera.textContent = label;
    ui.btnToggleAerialReview.textContent = label;
    playerAerialAvatar.visible = state.aerialView;
    leftShoe.visible = !state.aerialView;
    rightShoe.visible = !state.aerialView;
  }

  // ===================== KICKOFF / NEW ROUND SETUP =====================
  function setActorAtKickoff(actor, x, z, lookZ) {
    actor.pos.set(x, 0, z);
    actor.vel.set(0, 0, 0);
    actor.targetPos.set(x, 0, z);
    actor.lookAtPos.set(x, 0, lookZ);
    actor.stunTimer = 0;
    actor.waving = false;
    actor.mesh.position.copy(actor.pos);
    const dx = actor.lookAtPos.x - x;
    const dz = actor.lookAtPos.z - z;
    actor.facingYaw = Math.atan2(dx, dz);
    actor.mesh.rotation.y = actor.facingYaw;
  }

  function setupNewRound() {
    state.roundIndex++;
    state.roundOver = false;
    state.manualPaused = false;
    state.autoPaused = false;
    state.passCountThisAttack = 0;
    state.pausedOnPressOnce = false;
    state.pausedOnOffBallOnce = false;
    state.playerHasClickedOffBall = false;
    state.burstTimer = 0;
    state.dribbleCheckCooldown = 0;
    state.tmHoldTimer = 0;
    state.blockedWing = Math.random() < 0.5 ? "left" : "right";
    state.corridorSide = Math.random() < 0.5 ? 1 : -1;
    // Choose guaranteed-solvable tactical archetype
    if (config.difficulty !== "high" && state.roundIndex > 1 && Math.random() < 0.28) {
      state.archetype = "open_corridor";
    } else {
      state.archetype = "wing_give_and_go";
    }
    syncPauseUI();

    if (state.aerialView) {
      state.aerialView = false;
      syncCameraUI();
    }

    ui.feedbackCard.classList.add("hidden");
    ui.liveToast.classList.add("hidden");
    ui.btnShootNow.classList.add("hidden");
    shadowConeGroup.visible = false;
    hintZoneMesh.visible = false;
    moveMarkerGroup.visible = false;
    goalTargetBadge.visible = false;

    // Place all 10 5v5 players in natural starting formation (no mid-play spawns or teleports!)
    setActorAtKickoff(playerActor, 0, 3.8, -10);
    // Gentle initial forward dribble target until player taps elsewhere
    playerMoveTarget = new THREE.Vector3(0, 0, 0.8);
    playerActor.targetPos.copy(playerMoveTarget);

    setActorAtKickoff(tmLeft, -5.2, 0.4, 4);
    setActorAtKickoff(tmRight, 5.2, 0.4, 4);
    setActorAtKickoff(tmBack, 0, 6.8, -5);

    teammates.forEach((tm) => {
      tm.mesh.userData.ringMat.color.setHex(0xffffff);
      tm.mesh.userData.ringMat.opacity = 0.62;
    });

    if (state.archetype === "open_corridor") {
      // Both wings marked, wide-open dribbling & shooting corridor on state.corridorSide!
      const cSide = state.corridorSide; // +1 means right-center corridor is wide open!
      setActorAtKickoff(defenders[0], -cSide * 2.0, -1.6, 5);
      setActorAtKickoff(defenders[1], -2.8, 1.4, 5); // blocks tmLeft lane
      setActorAtKickoff(defenders[2], 2.8, 1.4, 5);  // blocks tmRight lane
      setActorAtKickoff(defenders[3], -cSide * 2.2, -7.2, 5);
    } else {
      // Standard Wing Give-and-Go: central front press + 1 wing blocked + 1 wing 100% WIDE OPEN!
      const bSign = state.blockedWing === "left" ? -1 : 1;
      const oSign = -bSign;
      setActorAtKickoff(defenders[0], -0.45 * oSign, -1.4, 5);
      if (state.blockedWing === "left") {
        setActorAtKickoff(defenders[1], -2.6, 1.5, 5); // clearly blocks tmLeft passing line
        setActorAtKickoff(defenders[2], 0.65, -1.9, 5); // central double-team, far away from tmRight (+5.2)!
      } else {
        setActorAtKickoff(defenders[2], 2.6, 1.5, 5);  // clearly blocks tmRight passing line
        setActorAtKickoff(defenders[1], -0.65, -1.9, 5); // central double-team, far away from tmLeft (-5.2)!
      }
      setActorAtKickoff(defenders[3], bSign * 1.5, -7.2, 5);
    }

    defenders.forEach((d) => {
      d.mesh.userData.ringMat.opacity = 0;
    });

    setActorAtKickoff(gkActor, 0, GOAL_Z + 0.55, 5);

    // Ball controlled at player's feet
    ball.mode = "controlled";
    ball.holder = playerActor;
    ball.kicker = null;
    ball.intendedReceiver = null;
    ball.vel.set(0, 0, 0);
    ballMesh.position.set(0, BALL_RADIUS, playerActor.pos.z - 0.6);

    camYaw = 0;
    desiredCamYaw = 0;
    playerBodyYaw = 0;
    positionPlayerShoes(0);
    showPrompt("👀", "左右滑屏(或点左看/右看)转头观察队友，轻点草地跑动，点队友传球！", false);
    if (state.roundIndex === 1) {
      speak("开球啦！左右滑动屏幕可以转头看队友在哪，点草地跑动，点好朋友传球哦！");
    }
  }

  // ===================== PLAYER ACTIONS: RUN TO GRASS / PASS / CALL BALL / SHOOT =====================
  function commandPlayerRunToGrass(worldPt) {
    if (state.roundOver) return;
    const clampedX = THREE.MathUtils.clamp(worldPt.x, -HALF_W + 0.6, HALF_W - 0.6);
    const clampedZ = THREE.MathUtils.clamp(worldPt.z, GOAL_Z + 0.9, HALF_L - 1.2);

    if (!playerMoveTarget) playerMoveTarget = new THREE.Vector3();
    playerMoveTarget.set(clampedX, 0, clampedZ);
    playerActor.targetPos.copy(playerMoveTarget);

    moveMarkerGroup.position.set(clampedX, 0, clampedZ);
    moveMarkerGroup.visible = true;
    playStepTapSound();

    if (ball.holder && ball.holder !== playerActor) {
      state.playerHasClickedOffBall = true;
      hintZoneMesh.visible = false;
    }

    releasePauseOnAction();
  }

  function commandPassToTeammate(tm) {
    if (state.roundOver) return;

    // Case A: Player holds ball -> Pass to teammate!
    if (ball.mode === "controlled" && ball.holder === playerActor) {
      releasePauseOnAction();
      playKickSound();
      state.kickAnim = 1.0;

      // Aim slightly ahead of moving teammate
      const leadPos = tm.pos.clone().addScaledVector(tm.vel, 0.25);
      leadPos.x = THREE.MathUtils.clamp(leadPos.x, -HALF_W + 0.7, HALF_W - 0.7);
      leadPos.z = THREE.MathUtils.clamp(leadPos.z, GOAL_Z + 1.0, HALF_L - 1.0);

      // Determine at kick time if lane is unblocked -> guarantees clean delivery without random magnet steals!
      const blocker = findLaneBlocker(playerActor.pos, tm.pos, 0.82);

      const dir = new THREE.Vector3().subVectors(leadPos, ballMesh.position).setY(0);
      if (dir.length() < 0.2) dir.set(0, 0, -1);
      dir.normalize();

      ball.mode = "pass";
      ball.kicker = playerActor;
      ball.holder = null;
      ball.intendedReceiver = tm;
      ball.cleanPass = blocker === null;
      ball.designatedInterceptor = blocker;
      ball.flightTime = 0;
      ball.vel.copy(dir).multiplyScalar(SPEED_PASS_INIT);

      showPrompt("👣", "球传出去啦！快点门前空草地跑位接回传射门！", false);
      return;
    }

    // Case B: Teammate holds ball -> Player taps teammate to shout "Pass back to me!"
    if (ball.mode === "controlled" && ball.holder === tm) {
      releasePauseOnAction();
      hintZoneMesh.visible = false;
      triggerTeammatePassToPlayer(tm, true);
    }
  }

  function triggerTeammatePassToPlayer(holderTm, manualCall) {
    if (ball.mode !== "controlled" || ball.holder !== holderTm) return;
    playKickSound();

    const blocker = findLaneBlocker(holderTm.pos, playerActor.pos, 0.78);
    const leadPos = playerActor.pos.clone().addScaledVector(playerActor.vel, 0.22);
    leadPos.x = THREE.MathUtils.clamp(leadPos.x, -HALF_W + 0.6, HALF_W - 0.6);
    leadPos.z = THREE.MathUtils.clamp(leadPos.z, GOAL_Z + 0.9, HALF_L - 1.0);

    const dir = new THREE.Vector3().subVectors(leadPos, ballMesh.position).setY(0);
    if (dir.length() < 0.2) dir.set(0, 0, -1);
    dir.normalize();

    ball.mode = "pass";
    ball.kicker = holderTm;
    ball.holder = null;
    ball.intendedReceiver = playerActor;
    ball.cleanPass = blocker === null;
    ball.designatedInterceptor = blocker;
    ball.flightTime = 0;
    ball.vel.copy(dir).multiplyScalar(SPEED_PASS_INIT + 0.8);

    if (!manualCall) {
      showLiveToast("⚽ 跑位真棒！好朋友把球传给你啦！", 1.9);
    }
  }

  function commandShootAtGoal(aimX) {
    if (state.roundOver) return;
    if (ball.mode !== "controlled" || ball.holder !== playerActor) return;

    releasePauseOnAction();
    ui.btnShootNow.classList.add("hidden");
    playKickSound();
    state.kickAnim = 1.0;

    // Blind long shot from own half with 0 passes -> GK catches it; well-worked attack -> aims into open far corner!
    const isBlindLongKick = playerActor.pos.z > 0.75 && state.passCountThisAttack === 0;
    ball.guaranteedGoalShot = !isBlindLongKick;

    let targetX = aimX;
    if (isBlindLongKick) {
      targetX = gkActor.pos.x; // straight into keeper's arms
    } else if (targetX === undefined || Math.abs(targetX - gkActor.pos.x) < 0.55) {
      targetX = gkActor.pos.x >= 0 ? -1.16 : 1.16;
    }
    targetX = THREE.MathUtils.clamp(targetX, -GOAL_W / 2 + 0.2, GOAL_W / 2 - 0.2);

    const targetPt = new THREE.Vector3(targetX, 0.68, GOAL_Z - 0.45);
    const dir = new THREE.Vector3().subVectors(targetPt, ballMesh.position);
    const horizDist = Math.hypot(dir.x, dir.z);
    dir.normalize();

    ball.mode = "shot";
    ball.kicker = playerActor;
    ball.holder = null;
    ball.intendedReceiver = null;
    ball.flightTime = 0;
    ball.shotOriginZ = playerActor.pos.z;
    ball.vel.copy(dir).multiplyScalar(isBlindLongKick ? 10.0 : 12.8);
    if (horizDist > 9.5) ball.vel.y = 1.0;
  }

  function releasePauseOnAction() {
    if (state.autoPaused || state.manualPaused) {
      state.autoPaused = false;
      state.manualPaused = false;
      syncPauseUI();
    }
  }

  // ===================== REAL-TIME TACTICAL AI (GUARANTEED SOLVABLE ZONES) =====================
  function computeRecommendedOpenPocket(holderPos) {
    if (holderPos.z > 3.0) {
      // Rear pivot holds ball -> recommend open half-space ahead!
      const side = state.blockedWing === "left" ? 1 : -1;
      return new THREE.Vector3(side * 2.0, 0, -3.6);
    }
    const sideSign = holderPos.x >= 0 ? 1 : -1;
    // Guaranteed unblocked central/far-side golden shooting pocket ~4.6m ahead of player!
    const candidates = [
      new THREE.Vector3(-sideSign * 0.75, 0, -6.4),
      new THREE.Vector3(0.0, 0, -5.8),
      new THREE.Vector3(-sideSign * 1.6, 0, -7.2),
      new THREE.Vector3(sideSign * 0.8, 0, -4.4)
    ];
    let best = candidates[0];
    let bestScore = -999;
    candidates.forEach((pt) => {
      const distFromPlayer = Math.hypot(pt.x - playerActor.pos.x, pt.z - playerActor.pos.z);
      const distFromHolder = Math.hypot(pt.x - holderPos.x, pt.z - holderPos.z);
      const blocked = findLaneBlocker(holderPos, pt, 0.9) !== null;
      let minDefDist = 99;
      defenders.forEach((d) => {
        minDefDist = Math.min(minDefDist, Math.hypot(pt.x - d.pos.x, pt.z - d.pos.z));
      });
      let score = minDefDist * 2.5 - Math.abs(distFromPlayer - 4.5) * 0.7;
      if (blocked) score -= 20;
      if (distFromHolder < 2.4) score -= 10;
      if (score > bestScore) {
        bestScore = score;
        best = pt;
      }
    });
    return best;
  }

  function updateTacticalAI(time, dt) {
    const preset = DIFFICULTY_PRESETS[config.difficulty];
    const ballPos = ballMesh.position;

    // 1. Goalkeeper positioning: tracks ball X gently; on guaranteed well-worked shot reacts realistically slower
    gkActor.maxSpeed = ball.mode === "shot" ? (ball.guaranteedGoalShot ? 1.45 : SPEED_GK_DIVE) : SPEED_GK;
    const desiredGkX = THREE.MathUtils.clamp(ballPos.x * 0.36, -1.05, 1.05);
    gkActor.targetPos.set(desiredGkX, 0, GOAL_Z + 0.55);
    gkActor.lookAtPos.set(ballPos.x, 0, ballPos.z);

    // 2. Teammates AI (staying wide & clean in left / right / rear tactical channels)
    teammates.forEach((tm) => {
      if (ball.mode === "controlled" && ball.holder === tm) {
        tm.maxSpeed = SPEED_TM_DRIBBLE;
        tm.waving = false;
        if (tm.lane === "back") {
          tm.targetPos.set(tm.pos.x, 0, Math.max(2.5, tm.pos.z - 0.8));
        } else {
          const carryZ = Math.max(-7.8, tm.pos.z - 1.2);
          const carryX = tm.lane === "left" ? -5.3 : 5.3;
          tm.targetPos.set(carryX, 0, carryZ);
        }
        tm.lookAtPos.copy(playerActor.pos);
      } else if (ball.mode === "pass" && ball.intendedReceiver === tm) {
        tm.maxSpeed = SPEED_OFFBALL;
        tm.waving = false;
        tm.targetPos.set(
          THREE.MathUtils.clamp(ballPos.x, -HALF_W + 0.7, HALF_W - 0.7),
          0,
          THREE.MathUtils.clamp(ballPos.z, GOAL_Z + 1.0, HALF_L - 1.0)
        );
        tm.lookAtPos.copy(ballPos);
      } else {
        tm.maxSpeed = SPEED_TM_SUPPORT;
        const refZ = ball.holder ? ball.holder.pos.z : ballPos.z;
        if (tm.lane === "left") {
          const tz = THREE.MathUtils.clamp(refZ - 2.6, -8.8, 1.2);
          tm.targetPos.set(-5.35, 0, tz);
        } else if (tm.lane === "right") {
          const tz = THREE.MathUtils.clamp(refZ - 2.6, -8.8, 1.2);
          tm.targetPos.set(5.35, 0, tz);
        } else {
          const tx = THREE.MathUtils.clamp(ballPos.x * 0.35, -2.5, 2.5);
          const tz = THREE.MathUtils.clamp(refZ + 3.6, -2.5, 8.4);
          tm.targetPos.set(tx, 0, tz);
        }
        tm.lookAtPos.copy(ballPos);

        if (ball.holder === playerActor) {
          const blocked = findLaneBlocker(playerActor.pos, tm.pos, 0.82) !== null;
          tm.waving = !blocked;
        } else {
          tm.waving = false;
        }
      }
    });

    // 3. Four Blue Outfield Defenders AI (structured solvable zones, zero heat-seeking dead-ends!)
    defenders.forEach((d) => {
      if (d.stunTimer > 0) {
        d.stunTimer = Math.max(0, d.stunTimer - dt);
        d.maxSpeed = 0.25;
        d.targetPos.copy(d.pos);
        return;
      }
      d.maxSpeed = preset.defSpeed;
      d.lookAtPos.copy(ballPos);
    });

    if (ball.mode === "controlled" && ball.holder === playerActor) {
      const px = playerActor.pos.x;
      const pz = playerActor.pos.z;

      // If player already completed a teamwork pass & got the return ball in attack zone, defenders chase with realistic recovery delay!
      if (state.passCountThisAttack >= 2 && pz < -1.5) {
        defenders.forEach((d) => {
          if (d.stunTimer > 0) return;
          d.maxSpeed = preset.defSpeed * 0.72;
          d.targetPos.set(px, 0, pz - 0.5);
        });
        return;
      }

      if (state.archetype === "open_corridor") {
        // Both wings marked, but wide open dribbling corridor on state.corridorSide (+1 right, -1 left)!
        const cSide = state.corridorSide;
        if (defenders[1].stunTimer <= 0) {
          defenders[1].targetPos.set(
            THREE.MathUtils.lerp(px, tmLeft.pos.x, 0.55),
            0,
            THREE.MathUtils.lerp(pz, tmLeft.pos.z, 0.55)
          );
        }
        if (defenders[2].stunTimer <= 0) {
          defenders[2].targetPos.set(
            THREE.MathUtils.lerp(px, tmRight.pos.x, 0.55),
            0,
            THREE.MathUtils.lerp(pz, tmRight.pos.z, 0.55)
          );
        }
        // Central defenders hold the opposite side so the open corridor stays genuinely open if player runs into it!
        if (defenders[0].stunTimer <= 0) {
          const inBadSide = px * cSide < 0.6;
          defenders[0].maxSpeed = inBadSide ? preset.defSpeed : preset.defSpeed * 0.55;
          defenders[0].targetPos.set(inBadSide ? px : -cSide * 1.4, 0, pz - 0.9);
        }
        if (defenders[3].stunTimer <= 0) {
          defenders[3].maxSpeed = preset.defSpeed * 0.55;
          defenders[3].targetPos.set(-cSide * 1.8, 0, -7.8);
        }
      } else {
        // Standard Wing Give-and-Go: central lane blocked, 1 wing marked, 1 wing 100% WIDE OPEN!
        const markedTm = state.blockedWing === "left" ? tmLeft : tmRight;
        const markerDef = state.blockedWing === "left" ? defenders[1] : defenders[2];
        const helperDef = state.blockedWing === "left" ? defenders[2] : defenders[1];

        if (defenders[0].stunTimer <= 0) {
          // Stay in central corridor (-2.2 .. +2.2) so wide wing bypass or wing pass stays clean
          defenders[0].targetPos.set(THREE.MathUtils.clamp(px, -2.4, 2.4), 0, pz - 0.85);
        }

        if (markerDef.stunTimer <= 0) {
          markerDef.targetPos.set(
            THREE.MathUtils.lerp(px, markedTm.pos.x, 0.52),
            0,
            THREE.MathUtils.lerp(pz, markedTm.pos.z, 0.52)
          );
        }

        if (helperDef.stunTimer <= 0) {
          if (preset.maxPressers >= 2) {
            // Form compact central double-team right next to def0 (strictly clamped to |X| <= 1.6 so open wing lane is 3m+ clear!)
            const sideOff = state.blockedWing === "left" ? 0.68 : -0.68;
            helperDef.targetPos.set(
              THREE.MathUtils.clamp(px + sideOff, -1.65, 1.65),
              0,
              pz - 0.95
            );
          } else {
            helperDef.targetPos.set(state.blockedWing === "left" ? 1.2 : -1.2, 0, -5.8);
          }
        }

        if (defenders[3].stunTimer <= 0) {
          if (preset.maxPressers >= 3 && pz < 2.2) {
            // Central 3-person wall (clamped centrally so open wing & rear pivot remain completely open!)
            defenders[3].targetPos.set(THREE.MathUtils.clamp(px, -1.4, 1.4), 0, pz - 1.15);
          } else {
            const bSign = state.blockedWing === "left" ? -1 : 1;
            defenders[3].targetPos.set(bSign * 1.8, 0, -8.2);
          }
        }
      }
    } else if (ball.mode === "controlled" && ball.holder && ball.holder !== playerActor) {
      const holder = ball.holder;
      if (holder === tmBack) {
        // Rear pivot holds ball -> draw central pressers forward so huge space opens behind them!
        if (defenders[0].stunTimer <= 0) defenders[0].targetPos.set(0, 0, holder.pos.z - 1.6);
        if (defenders[1].stunTimer <= 0) defenders[1].targetPos.set(-3.2, 0, 1.2);
        if (defenders[2].stunTimer <= 0) defenders[2].targetPos.set(3.2, 0, 1.2);
        if (defenders[3].stunTimer <= 0) defenders[3].targetPos.set(0, 0, -8.8);
      } else {
        // Wing teammate holds ball -> 1 defender runs out to press her slowly, 1 casts near-side shadow, leaving central/far box WIDE OPEN!
        const sideSign = holder.pos.x >= 0 ? 1 : -1;
        const presserDef = sideSign > 0 ? defenders[2] : defenders[1];
        const weakSideDef = sideSign > 0 ? defenders[1] : defenders[2];

        if (presserDef.stunTimer <= 0) {
          presserDef.maxSpeed = preset.defSpeed * 0.78;
          presserDef.targetPos.set(holder.pos.x, 0, holder.pos.z);
        }
        if (defenders[0].stunTimer <= 0) {
          // Near-side half-space blocker casting a single clear shadow zone while leaving X in [-2.5, +0.8] wide open!
          defenders[0].targetPos.set(sideSign * 2.35, 0, THREE.MathUtils.clamp(holder.pos.z - 0.8, -6.6, -3.8));
        }
        if (weakSideDef.stunTimer <= 0) {
          weakSideDef.targetPos.set(-sideSign * 4.0, 0, -6.2);
        }
        if (defenders[3].stunTimer <= 0) {
          defenders[3].targetPos.set(-sideSign * 2.6, 0, -9.6);
        }
      }
    } else if (ball.mode === "pass") {
      // Only the designated lane-blocker steps in to intercept a blocked pass; clean passes are NEVER magnet-stolen!
      if (!ball.cleanPass && ball.designatedInterceptor && ball.designatedInterceptor.stunTimer <= 0) {
        const d = ball.designatedInterceptor;
        const futureBall = ballPos.clone().addScaledVector(ball.vel, 0.18);
        d.maxSpeed = preset.defSpeed * 1.15;
        d.targetPos.set(futureBall.x, 0, futureBall.z);
      }
    }
  }

  function positionPlayerShoes(stepAmp) {
    const kickSwing = Math.sin(state.kickAnim * Math.PI) * 0.42;
    const fx = -Math.sin(playerBodyYaw);
    const fz = -Math.cos(playerBodyYaw);
    const rx = Math.cos(playerBodyYaw);
    const rz = -Math.sin(playerBodyYaw);

    const lFwd = 0.24 - Math.sin(playerActor.stridePhase) * stepAmp;
    const rFwd = 0.24 + Math.sin(playerActor.stridePhase) * stepAmp + kickSwing;

    leftShoe.position.set(
      -0.19 * rx + lFwd * fx,
      Math.max(0, Math.cos(playerActor.stridePhase)) * stepAmp * 0.35,
      -0.19 * rz + lFwd * fz
    );
    rightShoe.position.set(
      0.19 * rx + rFwd * fx,
      Math.max(0, -Math.cos(playerActor.stridePhase)) * stepAmp * 0.35 + Math.sin(state.kickAnim * Math.PI) * 0.1,
      0.19 * rz + rFwd * fz
    );
    leftShoe.rotation.y = playerBodyYaw;
    rightShoe.rotation.y = playerBodyYaw;
  }
  // ===================== CONTINUOUS ACTOR PHYSICS & LEG STRIDE ANIMATION =====================
  function updateActorsLocomotion(time, dt) {
    // Player speed depends on whether dribbling or sprinting off-ball
    if (ball.holder === playerActor) {
      playerActor.maxSpeed = state.burstTimer > 0 ? SPEED_DRIBBLE_BURST : SPEED_DRIBBLE;
    } else {
      playerActor.maxSpeed = SPEED_OFFBALL;
    }

    allActors.forEach((actor) => {
      const toTarget = new THREE.Vector3().subVectors(actor.targetPos, actor.pos).setY(0);
      const dist = toTarget.length();

      const desiredVel = new THREE.Vector3();
      if (dist > 0.06) {
        // Smooth arrival slowdown inside 0.55m
        const speedScale = dist < 0.55 ? dist / 0.55 : 1.0;
        desiredVel.copy(toTarget).normalize().multiplyScalar(actor.maxSpeed * speedScale);
      }

      // Accelerate velocity smoothly (no jerky instant direction flips)
      const dv = new THREE.Vector3().subVectors(desiredVel, actor.vel);
      const maxDv = ACTOR_ACCEL * dt;
      if (dv.length() > maxDv) {
        dv.normalize().multiplyScalar(maxDv);
      }
      actor.vel.add(dv);

      // Integrate position
      actor.pos.addScaledVector(actor.vel, dt);

      // Keep inside pitch boundaries
      const maxZ = actor.role === "gk" ? GOAL_Z + 1.4 : HALF_L - 0.5;
      const minZ = actor.role === "gk" ? GOAL_Z + 0.3 : GOAL_Z + 0.65;
      actor.pos.x = THREE.MathUtils.clamp(actor.pos.x, -HALF_W + 0.45, HALF_W - 0.45);
      actor.pos.z = THREE.MathUtils.clamp(actor.pos.z, minZ, maxZ);
    });

    // Soft character-to-character body separation so kids never overlap inside each other
    for (let i = 0; i < allActors.length; i++) {
      for (let j = i + 1; j < allActors.length; j++) {
        const a = allActors[i];
        const b = allActors[j];
        const dx = b.pos.x - a.pos.x;
        const dz = b.pos.z - a.pos.z;
        const d = Math.hypot(dx, dz);
        const minSep = 0.68;
        if (d > 0.001 && d < minSep) {
          const push = (minSep - d) * 0.5;
          const nx = dx / d;
          const nz = dz / d;
          a.pos.x -= nx * push;
          a.pos.z -= nz * push;
          b.pos.x += nx * push;
          b.pos.z += nz * push;
        }
      }
    }

    // Hide player ground target marker once reached
    if (playerMoveTarget && moveMarkerGroup.visible) {
      const dToMarker = Math.hypot(
        playerActor.pos.x - playerMoveTarget.x,
        playerActor.pos.z - playerMoveTarget.z
      );
      if (dToMarker < 0.32) {
        moveMarkerGroup.visible = false;
      }
    }

    // Update meshes, smooth facing yaw, and articulated leg/arm strides!
    allActors.forEach((actor) => {
      const speed = actor.vel.length();
      actor.mesh.position.x = actor.pos.x;
      actor.mesh.position.z = actor.pos.z;

      // Determine desired facing angle
      let desiredYaw = actor.facingYaw;
      if (actor === playerActor) {
        if (speed > 0.22) {
          desiredYaw = Math.atan2(actor.vel.x, actor.vel.z);
        } else {
          desiredYaw = Math.PI; // facing -Z toward opponent goal
        }
      } else if (speed > 0.45 && !actor.waving) {
        desiredYaw = Math.atan2(actor.vel.x, actor.vel.z);
      } else {
        desiredYaw = Math.atan2(actor.lookAtPos.x - actor.pos.x, actor.lookAtPos.z - actor.pos.z);
      }

      // Shortest angular interpolation
      let diff = desiredYaw - actor.facingYaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      actor.facingYaw += THREE.MathUtils.clamp(diff, -7.5 * dt, 7.5 * dt);

      if (actor === playerActor) {
        // Update player body yaw smoothly along movement direction (decoupled from head camYaw!)
        if (speed > 0.22) {
          const targetBodyYaw = Math.atan2(-actor.vel.x, -actor.vel.z);
          const bDiff = normalizeAngle(targetBodyYaw - playerBodyYaw);
          playerBodyYaw += THREE.MathUtils.clamp(bDiff, -6.5 * dt, 6.5 * dt);
        }

        // Player Aerial Avatar faces movement direction; FPV sneakers follow playerBodyYaw
        playerAerialAvatar.rotation.y = actor.facingYaw;
        playerGroup.rotation.y = 0;

        actor.stridePhase += speed * 4.6 * dt;
        if (state.kickAnim > 0) state.kickAnim = Math.max(0, state.kickAnim - dt * 4.5);
        const stepAmp = Math.min(1, speed / 1.8) * 0.16;
        positionPlayerShoes(stepAmp);

        const aud = playerAerialAvatar.userData;
        const legSwing = Math.sin(actor.stridePhase) * 0.65 * Math.min(1, speed / 2.0);
        aud.leftLegPivot.rotation.x = legSwing;
        aud.rightLegPivot.rotation.x = -legSwing;
        aud.leftArmPivot.rotation.x = -legSwing * 0.7;
        aud.rightArmPivot.rotation.x = legSwing * 0.7;
      } else {
        actor.mesh.rotation.y = actor.facingYaw;
        const ud = actor.mesh.userData;
        actor.stridePhase += speed * 4.6 * dt;
        const strideRatio = Math.min(1, speed / 2.0);
        const legSwing = Math.sin(actor.stridePhase) * 0.68 * strideRatio;

        ud.leftLegPivot.rotation.x = legSwing;
        ud.rightLegPivot.rotation.x = -legSwing;
        actor.mesh.position.y = Math.abs(Math.sin(actor.stridePhase)) * 0.045 * strideRatio;

        if (actor.waving) {
          const wt = time * 5.5 + actor.pos.x;
          ud.leftArmPivot.rotation.x = 0;
          ud.rightArmPivot.rotation.x = 0;
          ud.leftArmPivot.rotation.z = 2.45 + Math.sin(wt) * 0.32;
          ud.rightArmPivot.rotation.z = -2.45 - Math.sin(wt) * 0.32;
        } else if (actor.role === "defender" || actor.role === "gk") {
          ud.leftArmPivot.rotation.x = -legSwing * 0.6;
          ud.rightArmPivot.rotation.x = legSwing * 0.6;
          ud.leftArmPivot.rotation.z = 0.85;
          ud.rightArmPivot.rotation.z = -0.85;
        } else {
          ud.leftArmPivot.rotation.z = 0.25;
          ud.rightArmPivot.rotation.z = -0.25;
          ud.leftArmPivot.rotation.x = -legSwing * 0.75;
          ud.rightArmPivot.rotation.x = legSwing * 0.75;
        }

        if (ud.ring) {
          ud.ring.scale.setScalar(1 + Math.sin(time * 4.5) * 0.08);
        }
      }
    });
  }

  // ===================== BALL PHYSICS, DRIBBLE CONFRONTATION & LEARNING PAUSES =====================
  function updateBallAndRules(time, dt) {
    if (state.roundOver) return;

    if (state.burstTimer > 0) state.burstTimer = Math.max(0, state.burstTimer - dt);
    if (state.dribbleCheckCooldown > 0) state.dribbleCheckCooldown = Math.max(0, state.dribbleCheckCooldown - dt);

    // Show shoot target & floating Shoot button whenever player holds ball in attacking zone (or after teamwork pass!)
    const canShootNow =
      ball.mode === "controlled" &&
      ball.holder === playerActor &&
      !state.roundOver &&
      (playerActor.pos.z < -1.6 || (state.passCountThisAttack >= 1 && playerActor.pos.z < 0.7));
    goalTargetBadge.visible = canShootNow;
    ui.btnShootNow.classList.toggle("hidden", !canShootNow);
    if (goalTargetBadge.visible) {
      goalTargetBadge.position.x = gkActor.pos.x >= 0 ? -1.05 : 1.05;
      goalTargetBadge.scale.setScalar(1 + Math.sin(time * 6) * 0.12);
    }

    // ---------- 1. BALL CONTROLLED BY PLAYER ----------
    if (ball.mode === "controlled" && ball.holder === playerActor) {
      // Position ball naturally 0.64m ahead of player's feet along playerBodyYaw (stays put while head turns!)
      const dirX = -Math.sin(playerBodyYaw);
      const dirZ = -Math.cos(playerBodyYaw);
      const prevBallX = ballMesh.position.x;
      const prevBallZ = ballMesh.position.z;
      ballMesh.position.set(
        playerActor.pos.x + dirX * 0.64,
        BALL_RADIUS,
        playerActor.pos.z + dirZ * 0.64
      );
      const moved = Math.hypot(ballMesh.position.x - prevBallX, ballMesh.position.z - prevBallZ);
      ballMesh.rotation.x -= moved / BALL_RADIUS;

      // Check nearby active defenders closing in on player
      const closePressers = defenders.filter(
        (d) => d.stunTimer <= 0 && Math.hypot(d.pos.x - playerActor.pos.x, d.pos.z - playerActor.pos.z) < 2.65
      );

      // LEARNING MODE PAUSE 1: First time defender(s) enter 2.8m warning radius!
      if (config.mode === "learn" && !state.pausedOnPressOnce && closePressers.length > 0) {
        state.pausedOnPressOnce = true;
        state.autoPaused = true;
        syncPauseUI();
        if (state.archetype === "open_corridor") {
          const dirWord = state.corridorSide > 0 ? "右前方" : "左前方";
          const hintPos = new THREE.Vector3(state.corridorSide * 2.2, 0, -4.5);
          hintZoneMesh.position.set(hintPos.x, 0.018, hintPos.z);
          hintZoneMesh.visible = true;
          const msg = `左右队友都被盯住啦，但你看${dirWord}有一大片空草地！点绿色虚线圈那边带球冲过去射门吧！`;
          showPrompt("🎓", `【观察空当】${msg}`, true);
          speak(msg);
        } else {
          const openWord = state.blockedWing === "left" ? "右边" : "左边";
          const msg = `前面有人堵路啦！左右转头看看，${openWord}的粉衣好朋友没人防，点她传球配合吧！`;
          showPrompt("🎓", `【关键时刻暂停】${msg}`, true);
          speak(msg);
        }
        return;
      }

      // REAL TACKLE / DRIBBLE CONFRONTATION when defender gets within 1.12m!
      if (state.dribbleCheckCooldown <= 0) {
        const tacklers = defenders.filter(
          (d) => d.stunTimer <= 0 && Math.hypot(d.pos.x - playerActor.pos.x, d.pos.z - playerActor.pos.z) < 1.12
        );
        if (tacklers.length > 0) {
          const clusterDefs = defenders.filter(
            (d) => d.stunTimer <= 0 && Math.hypot(d.pos.x - playerActor.pos.x, d.pos.z - playerActor.pos.z) < 2.15
          );
          const n = Math.min(3, Math.max(1, clusterDefs.length));
          const pct = n === 1 ? config.p1 : n === 2 ? config.p2 : config.p3;
          const roll = Math.random() * 100;

          if (roll < pct) {
            // Dribble success! Long 3.2s stun so beaten defenders CANNOT immediately re-tackle before shooting!
            clusterDefs.forEach((d) => (d.stunTimer = 3.2));
            state.burstTimer = 1.1;
            state.dribbleCheckCooldown = 2.0;
            playDribbleSuccessSound();
            const praise =
              n === 1
                ? "✨ 1对1漂亮变向过人！快去门前点射门！"
                : "😮 好险挤过了2人包夹！快起脚射门！";
            showLiveToast(praise, 2.4);
            speak(n === 1 ? "漂亮过人！快射门吧！" : "挤过去啦，快射门！");
          } else {
            // Tackled / Dispossessed!
            playInterceptSound();
            clusterDefs.forEach((d) => {
              d.mesh.userData.ringMat.color.setHex(0xef4444);
              d.mesh.userData.ringMat.opacity = 0.9;
            });
            teammates.forEach((tm) => {
              if (!findLaneBlocker(playerActor.pos, tm.pos)) {
                tm.mesh.userData.ringMat.color.setHex(0x22c55e);
                tm.mesh.userData.ringMat.opacity = 0.95;
              }
            });
            const title =
              n >= 3 ? "面对 3 人围抢被断球啦！" : `带球遭遇 ${n} 人防守被抢断啦！`;
            const detail =
              n >= 3
                ? `3个人合围过人成功率是 ${config.p3}%，闷头带球过不去哟！看绿圈里的空位好朋友，提前传给她吧！`
                : `面对 ${n} 人防守（过人成功率 ${pct}%）球被断下啦！可以提前点空草地拉扯角度，或传给绿圈空位好朋友配合哦！`;
            finishRound(false, "🛑", title, detail);
          }
        }
      }
      return;
    }

    // ---------- 2. BALL CONTROLLED BY A TEAMMATE (OFF-BALL RUNNING PHASE!) ----------
    if (ball.mode === "controlled" && ball.holder && ball.holder !== playerActor) {
      const holder = ball.holder;
      state.tmHoldTimer += dt;

      // Place ball in front of teammate
      ballMesh.position.set(
        holder.pos.x + Math.sin(holder.facingYaw) * 0.48,
        BALL_RADIUS,
        holder.pos.z + Math.cos(holder.facingYaw) * 0.48
      );
      ballMesh.rotation.x -= (holder.vel.length() * dt) / BALL_RADIUS;

      // Give plenty of hold protection (5.2s+) so 6yo child has ample time to run to open space at 3.3 m/s!
      const minSafeHold = config.difficulty === "low" ? 6.8 : config.difficulty === "mid" ? 5.6 : 4.6;
      const presser = defenders.find(
        (d) => d.stunTimer <= 0 && Math.hypot(d.pos.x - holder.pos.x, d.pos.z - holder.pos.z) < 0.78
      );
      if (presser && state.tmHoldTimer > minSafeHold) {
        playInterceptSound();
        finishRound(
          false,
          "⏳",
          "站在原地太久，好朋友被断球啦！",
          "把球传给好朋友后，别站在原地发呆哦，快点门前没遮挡的空草地跑过去接回传！"
        );
        return;
      }

      // Smart automatic return pass when player runs into an open attacking pocket!
      if (state.tmHoldTimer > 0.45 && state.playerHasClickedOffBall) {
        const distToHolder = Math.hypot(playerActor.pos.x - holder.pos.x, playerActor.pos.z - holder.pos.z);
        const blocker = findLaneBlocker(holder.pos, playerActor.pos, 0.78);
        const nearClickedSpot =
          !playerMoveTarget ||
          Math.hypot(playerActor.pos.x - playerMoveTarget.x, playerActor.pos.z - playerMoveTarget.z) < 1.65;
        const inAttackZone = holder === tmBack ? playerActor.pos.z < 1.2 : playerActor.pos.z < -1.8;

        if (
          !blocker &&
          distToHolder > 2.2 &&
          distToHolder < 12.0 &&
          inAttackZone &&
          nearClickedSpot
        ) {
          triggerTeammatePassToPlayer(holder, false);
        }
      }
      return;
    }

    // ---------- 3. BALL ROLLING IN PASS ----------
    if (ball.mode === "pass") {
      ball.flightTime += dt;
      const speed = ball.vel.length();
      if (speed > 3.2) {
        const newSpeed = Math.max(3.2, speed - BALL_FRICTION * dt);
        ball.vel.normalize().multiplyScalar(newSpeed);
      }
      ballMesh.position.addScaledVector(ball.vel, dt);
      ballMesh.position.y = BALL_RADIUS;
      ballMesh.rotation.x -= (ball.vel.length() * dt) / BALL_RADIUS;

      // Interception ONLY occurs when player passed into a blocked lane (!ball.cleanPass); open passes NEVER get magnet-stolen!
      if (!ball.cleanPass && ball.flightTime > 0.1) {
        for (let i = 0; i < defenders.length; i++) {
          const d = defenders[i];
          if (d.stunTimer > 0) continue;
          const dist = Math.hypot(d.pos.x - ballMesh.position.x, d.pos.z - ballMesh.position.z);
          if (dist < 0.68) {
            playInterceptSound();
            d.mesh.userData.ringMat.color.setHex(0xef4444);
            d.mesh.userData.ringMat.opacity = 0.9;
            if (ball.kicker) {
              showShadowExplanation(ball.kicker.pos, d.pos);
            }
            const wasReturn = ball.intendedReceiver === playerActor;
            finishRound(
              false,
              "🙈",
              wasReturn ? "跑进防守人影子里，回传被断啦！" : "传球路线上有人，被拦截啦！",
              wasReturn
                ? "你看地上的灰色阴影：你站的位置正好被蓝队小人挡在中间，好朋友传不过来哟！要跑到没遮挡的空草地！"
                : "传球前先转头看一眼路线中间有没有蓝队小人挡着（灰色阴影区），传给另一边没人挡的好朋友吧！"
            );
            return;
          }
        }
      }

      // Check intended receiver trapping the ball!
      if (ball.intendedReceiver) {
        const r = ball.intendedReceiver;
        const distR = Math.hypot(r.pos.x - ballMesh.position.x, r.pos.z - ballMesh.position.z);
        if (distR < 0.78) {
          ball.mode = "controlled";
          ball.holder = r;
          ball.vel.set(0, 0, 0);
          state.passCountThisAttack++;

          if (r === playerActor) {
            // Player received return pass! Auto-face opponent goal & grant 2.8s composure shield to shoot!
            state.dribbleCheckCooldown = 2.8;
            playerBodyYaw = Math.atan2(-(0 - playerActor.pos.x), -(GOAL_Z - playerActor.pos.z));
            lookTowardWorldPoint(0, GOAL_Z);
            if (playerMoveTarget) {
              playerMoveTarget.copy(playerActor.pos);
              playerActor.targetPos.copy(playerActor.pos);
              moveMarkerGroup.visible = false;
            }
            goalTargetBadge.visible = true;
            ui.btnShootNow.classList.remove("hidden");
            showPrompt("🥅", "接到好朋友传球啦！直接点【⚽ 起脚射门】或点前方球门射门！", false);
            speak("接球漂亮！快起脚射门吧！");
          } else {
            // Teammate received player's pass!
            state.tmHoldTimer = 0;
            state.playerHasClickedOffBall = false;
            const bestPocket = computeRecommendedOpenPocket(r.pos);

            if (config.mode === "learn" && !state.pausedOnOffBallOnce) {
              state.pausedOnOffBallOnce = true;
              state.autoPaused = true;
              syncPauseUI();
              hintZoneMesh.position.set(bestPocket.x, 0.018, bestPocket.z);
              hintZoneMesh.visible = true;
              lookTowardWorldPoint(bestPocket.x, GOAL_Z);
              const msg = "好朋友接稳球啦！快点前方没遮挡的空草地（如绿色虚线圈）跑过去接回传射门！";
              showPrompt("🎓", `【跑位暂停提示】${msg}`, true);
              speak("好朋友拿到球啦！快点前面绿色虚线圈附近的空草地跑过去接球射门！");
            } else {
              lookTowardWorldPoint(bestPocket.x, GOAL_Z);
              showPrompt("👣", "好朋友拿球啦！快点门前空草地跑出空位接球射门！", false);
            }
          }
          return;
        }
      }

      // Out of bounds safety check
      if (
        Math.abs(ballMesh.position.x) > HALF_W + 0.5 ||
        ballMesh.position.z < GOAL_Z - 0.5 ||
        ballMesh.position.z > HALF_L + 0.5 ||
        ball.flightTime > 4.0
      ) {
        playInterceptSound();
        finishRound(false, "🏳️", "球滚出界啦！", "传球距离太远滚出边线咯，再试一球吧！");
      }
      return;
    }

    // ---------- 4. BALL IN SHOT FLIGHT ----------
    if (ball.mode === "shot") {
      ball.flightTime += dt;
      ballMesh.position.addScaledVector(ball.vel, dt);
      if (ballMesh.position.y > BALL_RADIUS) {
        ball.vel.y -= 6.5 * dt;
      } else {
        ballMesh.position.y = BALL_RADIUS;
        ball.vel.y = 0;
      }
      ballMesh.rotation.x -= (ball.vel.length() * dt) / BALL_RADIUS;

      // Defender shot-block check ONLY if player blindly kicked straight into a close defender (<1.2m) with no composure shield!
      if (!ball.guaranteedGoalShot && ball.flightTime > 0.05 && ball.flightTime < 0.22) {
        for (let i = 0; i < defenders.length; i++) {
          const d = defenders[i];
          if (d.stunTimer > 0) continue;
          if (
            Math.hypot(d.pos.x - ballMesh.position.x, d.pos.z - ballMesh.position.z) < 0.48 &&
            ballMesh.position.y < 1.25
          ) {
            playInterceptSound();
            finishRound(
              false,
              "🧱",
              "面前有人封堵，射门被挡出啦！",
              "防守人就贴在你正前面时硬踢会被挡住，先传球配合或跑出空当再射门哦！"
            );
            return;
          }
        }
      }

      // Goalkeeper save check: ONLY catches blind long-range kicks (!ball.guaranteedGoalShot); well-worked shots beat GK into corner!
      if (!ball.guaranteedGoalShot) {
        const gkDist = Math.hypot(gkActor.pos.x - ballMesh.position.x, gkActor.pos.z - ballMesh.position.z);
        if (gkDist < 0.95 && ballMesh.position.y < 1.5) {
          playInterceptSound();
          finishRound(
            false,
            "🧤",
            "在中场隔太远瞎踢，被守门员轻松抱住啦！",
            "在自己半场隔那么远直接猛踢一脚，守门员很容易把球抱住！先和好朋友传跑配合推进到前面再射门吧！"
          );
          return;
        }
      }

      // Goal scored check (Z <= GOAL_Z and inside posts!)
      if (ballMesh.position.z <= GOAL_Z && Math.abs(ballMesh.position.x) <= GOAL_W / 2 - 0.05) {
        ball.mode = "dead";
        state.netShake = 1.0;
        state.stars++;
        ui.starCount.textContent = String(state.stars);
        playGoalSound();
        launchConfetti();

        const isTeamwork = state.passCountThisAttack >= 2;
        const isAssist = state.passCountThisAttack === 1;
        const praise = isTeamwork
          ? `太精彩啦！经过 ${state.passCountThisAttack} 次传球与无球跑位配合打穿防线破门，球商满分！`
          : isAssist
          ? "漂亮配合破门！懂得观察队友和球门空当，踢得真聪明！"
          : "观察到空当果断带球推进射门得分，好球！";
        finishRound(true, "🎉", isTeamwork ? "完美传跑配合进球！" : "球进啦！好球！", praise);
        return;
      }

      // Wide / Over goal check
      if (ballMesh.position.z < GOAL_Z - 1.3 || ball.flightTime > 3.0) {
        playInterceptSound();
        finishRound(false, "😮", "射偏出底线啦！", "推进到球门前再瞄准球门框点射会更准哦！");
      }
    }
  }

  function finishRound(isSuccess, emoji, title, detail) {
    state.roundOver = true;
    ball.mode = "dead";
    moveMarkerGroup.visible = false;
    hintZoneMesh.visible = false;
    goalTargetBadge.visible = false;
    ui.btnShootNow.classList.add("hidden");
    ui.promptBanner.classList.add("hidden");

    ui.feedbackCard.classList.remove("hidden", "success", "fail");
    ui.feedbackCard.classList.add(isSuccess ? "success" : "fail");
    ui.feedbackEmoji.textContent = emoji;
    ui.feedbackTitle.textContent = title;
    ui.feedbackDetail.textContent = detail;

    speak(`${title} ${detail}`);
  }

  // ===================== 360 HEAD-TURN DRAG + TAP RAYCASTING =====================
  const raycaster = new THREE.Raycaster();
  const pointerNDC = new THREE.Vector2();
  const lookDrag = {
    active: false,
    pointerId: null,
    startX: 0,
    startY: 0,
    lastX: 0,
    maxDist: 0
  };
  const turnInput = {
    holdDir: 0, // +1 left, -1 right
    keyLeft: false,
    keyRight: false
  };

  function lookTowardWorldPoint(wx, wz) {
    const target = Math.atan2(-(wx - playerActor.pos.x), -(wz - playerActor.pos.z));
    const delta = normalizeAngle(target - camYaw);
    desiredCamYaw = camYaw + delta;
  }

  function handleCanvasTap(clientX, clientY) {
    if (!state.started || state.roundOver) return;
    if (!ui.settingsModal.classList.contains("hidden")) return;

    pointerNDC.x = (clientX / window.innerWidth) * 2 - 1;
    pointerNDC.y = -(clientY / window.innerHeight) * 2 + 1;
    raycaster.setFromCamera(pointerNDC, camera);

    // Priority 1: Tap on a Teammate -> Pass to her (if holding ball) OR Call for return pass (if teammate holds ball)
    const tmColliders = teammates.map((t) => t.mesh.userData.hitCollider).filter(Boolean);
    const tmHits = raycaster.intersectObjects(tmColliders, false);
    if (tmHits.length > 0) {
      const hitCol = tmHits[0].object;
      const chosenTm = teammates.find((t) => t.mesh.userData.hitCollider === hitCol);
      if (chosenTm) {
        commandPassToTeammate(chosenTm);
        return;
      }
    }

    // Priority 2: Tap on Opponent Goal (when player holds ball) -> Shoot at tapped corner!
    if (ball.mode === "controlled" && ball.holder === playerActor && goalHitMesh) {
      const goalHits = raycaster.intersectObject(goalHitMesh, false);
      if (goalHits.length > 0) {
        commandShootAtGoal(goalHits[0].point.x);
        return;
      }
    }

    // Priority 3: Tap anywhere on Grass Pitch -> Run to that spot (Dribble if holding ball, Sprint if off-ball)!
    if (grassPickPlane) {
      const grassHits = raycaster.intersectObject(grassPickPlane, false);
      if (grassHits.length > 0) {
        commandPlayerRunToGrass(grassHits[0].point);
      }
    }
  }

  // Horizontal drag anywhere on canvas rotates head 360 deg (works even while paused!); quick tap acts!
  renderer.domElement.addEventListener("pointerdown", (e) => {
    if (!state.started || state.roundOver) return;
    if (!ui.settingsModal.classList.contains("hidden")) return;
    lookDrag.active = true;
    lookDrag.pointerId = e.pointerId;
    lookDrag.startX = e.clientX;
    lookDrag.startY = e.clientY;
    lookDrag.lastX = e.clientX;
    lookDrag.maxDist = 0;
  });

  window.addEventListener("pointermove", (e) => {
    if (!lookDrag.active || e.pointerId !== lookDrag.pointerId) return;
    const stepDx = e.clientX - lookDrag.lastX;
    lookDrag.lastX = e.clientX;
    const dist = Math.hypot(e.clientX - lookDrag.startX, e.clientY - lookDrag.startY);
    if (dist > lookDrag.maxDist) lookDrag.maxDist = dist;

    if (lookDrag.maxDist > 10 && !state.aerialView) {
      const dirSign = config.invertDragLook ? -1 : 1;
      desiredCamYaw += stepDx * 0.0055 * dirSign;
    }
  });

  function finishPointerInteraction(e, allowTap) {
    if (!lookDrag.active || e.pointerId !== lookDrag.pointerId) return;
    const wasQuickTap = lookDrag.maxDist <= 10;
    lookDrag.active = false;
    lookDrag.pointerId = null;
    if (allowTap && wasQuickTap) {
      handleCanvasTap(e.clientX, e.clientY);
    }
  }

  window.addEventListener("pointerup", (e) => finishPointerInteraction(e, true));
  window.addEventListener("pointercancel", (e) => finishPointerInteraction(e, false));

  // Keyboard ArrowLeft/ArrowRight & A/D head turning support on PC
  window.addEventListener("keydown", (e) => {
    if (e.code === "ArrowLeft" || e.code === "KeyA") turnInput.keyLeft = true;
    if (e.code === "ArrowRight" || e.code === "KeyD") turnInput.keyRight = true;
  });
  window.addEventListener("keyup", (e) => {
    if (e.code === "ArrowLeft" || e.code === "KeyA") turnInput.keyLeft = false;
    if (e.code === "ArrowRight" || e.code === "KeyD") turnInput.keyRight = false;
  });

  // Left / Right On-Screen Quick Turn Pads & Look-at-Goal Button
  function bindTurnPad(btn, dir) {
    let downTime = 0;
    btn.addEventListener("pointerdown", (e) => {
      e.stopPropagation();
      downTime = performance.now();
      turnInput.holdDir = dir;
    });
    const stopHold = (e) => {
      e.stopPropagation();
      if (turnInput.holdDir === dir) {
        if (performance.now() - downTime < 180) {
          // Quick tap turns ~28 degrees smoothly
          desiredCamYaw += dir * 0.48;
        }
        turnInput.holdDir = 0;
      }
    };
    btn.addEventListener("pointerup", stopHold);
    btn.addEventListener("pointerleave", stopHold);
    btn.addEventListener("pointercancel", stopHold);
  }
  bindTurnPad(ui.btnTurnLeft, 1);
  bindTurnPad(ui.btnTurnRight, -1);

  ui.btnLookGoal.addEventListener("click", (e) => {
    e.stopPropagation();
    lookTowardWorldPoint(0, GOAL_Z);
  });

  ui.btnShootNow.addEventListener("click", (e) => {
    e.stopPropagation();
    commandShootAtGoal();
  });

  // Pre-build reusable DOM bubbles for off-screen teammates (zero per-frame DOM allocation)
  const tmBubbleMeta = [
    { actor: tmLeft, name: "左队友" },
    { actor: tmRight, name: "右队友" },
    { actor: tmBack, name: "后场队友" }
  ].map((item) => {
    const btn = document.createElement("button");
    btn.className = "tm-edge-bubble hidden";
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      lookTowardWorldPoint(item.actor.pos.x, item.actor.pos.z);
    });
    return { actor: item.actor, name: item.name, btn, side: null };
  });

  function updateOffScreenIndicators() {
    if (!state.started || state.roundOver || state.aerialView) {
      ui.lookControlsLayer.classList.add("hidden");
      return;
    }
    ui.lookControlsLayer.classList.remove("hidden");

    const vFovRad = THREE.MathUtils.degToRad(camera.fov);
    const halfHFov = Math.atan(Math.tan(vFovRad * 0.5) * camera.aspect);

    tmBubbleMeta.forEach((meta) => {
      const tm = meta.actor;
      const yawToTm = Math.atan2(-(tm.pos.x - playerActor.pos.x), -(tm.pos.z - playerActor.pos.z));
      const rel = normalizeAngle(yawToTm - camYaw); // >0 on left of screen, <0 on right of screen

      if (Math.abs(rel) > halfHFov * 0.86) {
        const targetSide = rel > 0 ? "left" : "right";
        if (meta.side !== targetSide) {
          meta.side = targetSide;
          (targetSide === "left" ? ui.edgeLeftStack : ui.edgeRightStack).appendChild(meta.btn);
        }
        const isHolder = ball.mode === "controlled" && ball.holder === tm;
        const isOpen =
          ball.mode === "controlled" &&
          ball.holder === playerActor &&
          !findLaneBlocker(playerActor.pos, tm.pos);
        const tag = isHolder ? "⚽持球" : isOpen ? "👋空位" : "";
        meta.btn.textContent =
          targetSide === "left"
            ? `◀ 👧 ${meta.name} ${tag}`.trim()
            : `${meta.name} ${tag} 👧 ▶`.trim();
        meta.btn.classList.toggle("open-wave", isOpen || isHolder);
        meta.btn.classList.remove("hidden");
      } else {
        meta.btn.classList.add("hidden");
      }
    });

    // Goal Recenter Pill when head is turned >27 deg away from opponent goal
    const yawToGoal = Math.atan2(-(0 - playerActor.pos.x), -(GOAL_Z - playerActor.pos.z));
    const relGoal = normalizeAngle(yawToGoal - camYaw);
    if (Math.abs(relGoal) > 0.47) {
      ui.btnLookGoal.textContent = relGoal > 0 ? "◀ 🥅 回看球门" : "🥅 回看球门 ▶";
      ui.btnLookGoal.classList.remove("hidden");
    } else {
      ui.btnLookGoal.classList.add("hidden");
    }
  }

  // ===================== HUD & SETTINGS EVENT LISTENERS =====================
  document.querySelectorAll(".mode-choice").forEach((btn) => {
    btn.addEventListener("click", () => {
      config.mode = btn.dataset.mode;
      syncModeUI();
    });
  });

  ui.btnStartGame.addEventListener("click", () => {
    unlockAudioAndVoice();
    ui.welcomeModal.classList.add("hidden");
    state.started = true;
    syncModeUI();
    setupNewRound();
  });

  ui.modePill.addEventListener("click", () => {
    config.mode = config.mode === "learn" ? "play" : "learn";
    syncModeUI();
    if (config.mode === "play" && state.autoPaused) {
      state.autoPaused = false;
      hintZoneMesh.visible = false;
      syncPauseUI();
    }
  });

  ui.btnPause.addEventListener("click", () => {
    if (!state.started || state.roundOver) return;
    if (state.autoPaused || state.manualPaused) {
      state.autoPaused = false;
      state.manualPaused = false;
    } else {
      state.manualPaused = true;
    }
    syncPauseUI();
  });

  ui.btnCamera.addEventListener("click", () => {
    state.aerialView = !state.aerialView;
    syncCameraUI();
  });

  ui.btnToggleAerialReview.addEventListener("click", () => {
    state.aerialView = !state.aerialView;
    syncCameraUI();
  });

  ui.btnVoiceReplay.addEventListener("click", () => {
    unlockAudioAndVoice();
    speak(state.lastVoiceText, true);
  });

  ui.btnNextRound.addEventListener("click", () => {
    setupNewRound();
  });

  ui.btnSettings.addEventListener("click", () => {
    state.manualPaused = true;
    syncPauseUI();
    ui.settingsModal.classList.remove("hidden");
  });

  ui.btnCloseSettings.addEventListener("click", () => {
    ui.settingsModal.classList.add("hidden");
    state.manualPaused = false;
    syncPauseUI();
  });

  document.querySelectorAll("#seg-mode .seg-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      config.mode = btn.dataset.val;
      syncModeUI();
    });
  });

  function applyDifficultyPresetToSliders(diffKey) {
    config.difficulty = diffKey;
    const p = DIFFICULTY_PRESETS[diffKey];
    config.p1 = p.p1;
    config.p2 = p.p2;
    config.p3 = p.p3;
    ui.sliderP1.value = String(p.p1);
    ui.sliderP2.value = String(p.p2);
    ui.sliderP3.value = String(p.p3);
    ui.valP1.textContent = `${p.p1}%`;
    ui.valP2.textContent = `${p.p2}%`;
    ui.valP3.textContent = `${p.p3}%`;
    document.querySelectorAll("#seg-difficulty .seg-btn").forEach((b) => {
      b.classList.toggle("active", b.dataset.val === diffKey);
    });
  }

  document.querySelectorAll("#seg-difficulty .seg-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      applyDifficultyPresetToSliders(btn.dataset.val);
    });
  });

  ui.sliderP1.addEventListener("input", () => {
    config.p1 = Number(ui.sliderP1.value);
    ui.valP1.textContent = `${config.p1}%`;
  });
  ui.sliderP2.addEventListener("input", () => {
    config.p2 = Number(ui.sliderP2.value);
    ui.valP2.textContent = `${config.p2}%`;
  });
  ui.sliderP3.addEventListener("input", () => {
    config.p3 = Number(ui.sliderP3.value);
    ui.valP3.textContent = `${config.p3}%`;
  });
  ui.chkVoice.addEventListener("change", () => {
    config.voiceEnabled = ui.chkVoice.checked;
  });
  ui.chkInvertLook.addEventListener("change", () => {
    config.invertDragLook = ui.chkInvertLook.checked;
  });

  ui.btnApplyRestart.addEventListener("click", () => {
    ui.settingsModal.classList.add("hidden");
    state.started = true;
    ui.welcomeModal.classList.add("hidden");
    setupNewRound();
  });

  // ===================== CAMERA (360 HORIZONTAL HEAD-TURN FPV + AERIAL TEACHING VIEW) =====================
  function updateCamera(dt) {
    const desiredPos = new THREE.Vector3();
    const desiredLook = new THREE.Vector3();

    // Apply continuous keyboard / on-screen hold turning even while paused!
    let turnDir = turnInput.holdDir;
    if (turnInput.keyLeft) turnDir += 1;
    if (turnInput.keyRight) turnDir -= 1;
    if (turnDir !== 0 && !state.aerialView) {
      desiredCamYaw += THREE.MathUtils.clamp(turnDir, -1, 1) * 2.15 * dt;
    }

    camYaw = THREE.MathUtils.lerp(camYaw, desiredCamYaw, Math.min(1, dt * 12.0));

    if (state.aerialView) {
      // Full U6 26x16m tactical bird's-eye view
      desiredPos.set(0, 16.5, 6.5);
      desiredLook.set(0, 0, -4.0);
    } else {
      const backDist = 1.32;
      desiredPos.set(
        playerActor.pos.x + Math.sin(camYaw) * backDist,
        1.38,
        playerActor.pos.z + Math.cos(camYaw) * backDist
      );
      desiredLook.set(
        playerActor.pos.x - Math.sin(camYaw) * 9.0,
        0.44,
        playerActor.pos.z - Math.cos(camYaw) * 9.0
      );
    }

    const smooth = Math.min(1, dt * 14.0);
    camCurrentPos.lerp(desiredPos, smooth);
    camCurrentLook.lerp(desiredLook, smooth);
    camera.position.copy(camCurrentPos);
    camera.lookAt(camCurrentLook);
    updateOffScreenIndicators();
  }

  // ===================== MAIN LOOP =====================
  const clock = new THREE.Clock();

  function animate() {
    requestAnimationFrame(animate);
    const dt = Math.min(clock.getDelta(), 0.05);
    const elapsed = clock.getElapsedTime();

    if (state.toastTimer > 0) {
      state.toastTimer -= dt;
      if (state.toastTimer <= 0) ui.liveToast.classList.add("hidden");
    }

    // Pulse ground markers even while paused so child clearly sees hints
    if (moveMarkerGroup.visible) {
      const s = 1 + Math.sin(elapsed * 7) * 0.14;
      moveMarkerOuter.scale.setScalar(s);
    }
    if (hintZoneMesh.visible) {
      const hs = 1 + Math.sin(elapsed * 4.5) * 0.07;
      hintZoneMesh.scale.setScalar(hs);
    }

    if (state.netShake > 0) {
      state.netShake = Math.max(0, state.netShake - dt * 1.8);
      goalNetGroup.position.z = -Math.sin(state.netShake * 26) * 0.12 * state.netShake;
    } else {
      goalNetGroup.position.z = 0;
    }

    const isSimPaused = !state.started || state.manualPaused || state.autoPaused || state.roundOver;
    if (!isSimPaused) {
      updateTacticalAI(elapsed, dt);
      updateActorsLocomotion(elapsed, dt);
      updateBallAndRules(elapsed, dt);
    }

    updateCamera(dt);
    updateConfetti(dt);
    renderer.render(scene, camera);
  }

  window.addEventListener("resize", () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
    resizeConfetti();
  });

  animate();
})();
