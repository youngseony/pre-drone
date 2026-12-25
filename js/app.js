// 기초 드론 조종 연습장 (Three.js + 자체 물리 + 7단계 기초 미션 + 미니맵)
(function () {
  const audio = new window.DroneAudio();

  // ---------- 1. 설정 및 드론 상태 ----------
  const BOUND = { xMin: -7, xMax: 7, zMin: -10, zMax: 4.5 }; // z 음수가 앞쪽
  const START = { x: 0, z: 2.2 }; // 출발 H 착륙장 (뒤쪽으로 배치해 점수판과 거리감 확보)
  const TARGET = { x: 0, z: -7.8, r100: 0.48, r80: 0.98, r50: 1.5 }; // 반대편 점수판(과녁)
  const HOVER_Y = 1.0;
  const MAX_Y = 4.0;
  const MIN_FLY_Y = 0.28;

  let speedScale = 1.0; // 0.5(천천히) 또는 1.0(보통)
  let camMode = 'pilot'; // 'pilot'(조종자 시점) | 'top'(위에서 보기)
  let bestScore = 0;

  const D = {
    x: START.x, y: 0, z: START.z,
    yaw: 0, // 라디안 (0 = 앞쪽 -Z, 양수 = 시계방향 우회전)
    vx: 0, vy: 0, vz: 0, wy: 0,
    pitch: 0, roll: 0,
    mode: 'landed', // landed | spinup | takeoff | flying | landing
    spin: 0, propAngle: 0, timer: 0
  };

  // ---------- 2. 기초 연습 8단계 미션 ----------
  const MISSIONS = [
    { id: 'arm',     title: '시동 걸기', hint: 'Space 키. 실제 조종기는 양손 스틱 모으기(↘ ↙)로 시동' },
    { id: 'takeoff', title: '1번 버튼으로 이륙하기', hint: '키보드 1 또는 조종기 1번 버튼' },
    { id: 'climb',   title: '고도 2.0m 이상 올라가기', hint: '왼쪽 스틱 위로 (W 키)' },
    { id: 'yaw',     title: '제자리에서 한 바퀴(360°) 돌기', hint: '왼쪽 스틱 좌·우 (A / D 키)' },
    { id: 'forward', title: '앞으로 3m 이상 전진하기', hint: '오른쪽 스틱 위로 (↑ 키)' },
    { id: 'strafe',  title: '옆으로 2m 이상 이동하기', hint: '오른쪽 스틱 좌·우 (← / → 키)' },
    { id: 'reverse', title: '머리 돌린 상태(역조종)로 이동하기', hint: '드론이 나를 보게(180° 부근) 돌린 뒤 앞뒤좌우 이동' },
    { id: 'land',    title: '앞쪽 점수판에 정밀 착륙하기', hint: '머리를 다시 앞으로 돌린 뒤, 과녁 위에서 2번 버튼(착륙)' }
  ];

  const done = new Set();
  const progress = { yawAcc: 0, fwdAcc: 0, strafeAcc: 0, revAcc: 0 };

  const $missionList = document.getElementById('missionList');
  const $missionCount = document.getElementById('missionCount');
  const $activeMission = document.getElementById('activeMission');

  function renderMissions() {
    $missionList.innerHTML = '';
    let firstPending = null;
    MISSIONS.forEach((m, idx) => {
      const isDone = done.has(m.id);
      if (!isDone && !firstPending) firstPending = { ...m, idx };
      const li = document.createElement('li');
      li.className = 'mission-item' + (isDone ? ' done' : (firstPending && firstPending.id === m.id ? ' cur' : ''));
      li.innerHTML = `<span class="mission-chk">${isDone ? '✓' : ''}</span>
        <div><div>${idx + 1}. ${m.title}</div><span class="mission-hint">${m.hint}</span></div>`;
      $missionList.appendChild(li);
    });
    $missionCount.textContent = `${done.size} / ${MISSIONS.length}`;
    if (firstPending) {
      $activeMission.classList.remove('done');
      $activeMission.textContent = `미션 ${firstPending.idx + 1}: ${firstPending.title}`;
    } else {
      $activeMission.classList.add('done');
      $activeMission.textContent = '🎉 모의연습 미션 완료! 자유롭게 비행해 보세요';
    }
  }

  function completeMission(id) {
    if (done.has(id)) return;
    done.add(id);
    renderMissions();
    if (done.size === MISSIONS.length) {
      audio.playAllClear();
      showToast('🎉 모든 기초 조종 연습을 마쳤습니다! 자유 비행 모드입니다.', 3500);
    } else if (id !== 'takeoff' && id !== 'arm') {
      audio.playMissionDone();
      const item = MISSIONS.find((m) => m.id === id);
      showToast(`✅ 성공: ${item.title}`);
    }
  }

  // ---------- 3. 토스트 & 버튼 제어 ----------
  let toastTimer = null;
  const $toast = document.getElementById('toast');
  function showToast(msg, ms) {
    $toast.textContent = msg;
    $toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => $toast.classList.remove('show'), ms || 1900);
  }

  function flashSvgBtn(id) {
    const el = document.getElementById(id);
    if (!el) return;
    el.classList.add('glow');
    setTimeout(() => el.classList.remove('glow'), 300);
  }

  function arm() {
    audio.init();
    flashSvgBtn('svgBtnArm');
    if (D.mode === 'landed') {
      D.mode = 'arming';
      D.timer = 0;
      audio.playArm();
      showToast('시동 걸기! 실제 조종기는 양손 스틱 모으기(↘ ↙)로 시동을 겁니다', 2600);
      completeMission('arm');
    } else if (D.mode === 'armed') {
      D.mode = 'landed';
      audio.playLand();
      showToast('시동을 껐어요');
    } else if (D.mode === 'arming') {
      showToast('시동이 걸리는 중이에요…');
    } else {
      showToast('비행 중에는 시동을 끌 수 없어요. 먼저 2번(착륙) 버튼을 눌러 주세요');
    }
  }

  function takeoff() {
    audio.init();
    flashSvgBtn('svgBtnTakeoff');
    if (D.mode === 'landed') {
      showToast('먼저 Space(시동 버튼)를 눌러 시동을 걸어 주세요!', 2200);
    } else if (D.mode === 'arming') {
      showToast('시동이 걸리는 중이에요… 잠시 후 1번을 눌러 주세요');
    } else if (D.mode === 'armed') {
      D.mode = 'takeoff';
      D.timer = 0;
      audio.playTakeoff();
      showToast('1번 이륙! 프로펠러가 돌며 1m까지 떠올라요');
      completeMission('takeoff');
    } else if (D.mode === 'landing') {
      D.mode = 'flying';
      audio.playTakeoff();
      showToast('착륙을 취소하고 다시 제자리 비행해요');
    } else {
      showToast('이미 공중에 떠 있어요');
    }
  }

  function land() {
    audio.init();
    flashSvgBtn('svgBtnLand');
    if (D.mode === 'flying' || D.mode === 'takeoff') {
      D.mode = 'landing';
      audio.playLand();
      showToast('2번 착륙! 천천히 바닥으로 내려가요');
    } else {
      showToast('이미 바닥에 내려앉아 있어요');
    }
  }

  function resetAll() {
    audio.init();
    done.clear();
    progress.yawAcc = progress.fwdAcc = progress.strafeAcc = progress.revAcc = 0;
    bestScore = 0;
    document.getElementById('hudScorePill').hidden = true;
    Object.assign(D, {
      x: START.x, y: 0, z: START.z, yaw: 0,
      vx: 0, vy: 0, vz: 0, wy: 0,
      pitch: 0, roll: 0, mode: 'landed', spin: 0, timer: 0
    });
    renderMissions();
    showToast('처음 위치로 초기화했어요');
  }

  // ---------- 4. 입력 처리 (키보드 + 멀티터치 SVG 스틱 + 화면 키보드) ----------
  const keys = new Set();
  const drag = { L: null, R: null };
  const stickVis = { L: { x: 0, y: 0 }, R: { x: 0, y: 0 } };
  const FLIGHT_CODES = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];

  function markKeyBtn(code, on) {
    const el = document.querySelector(`.kbtn[data-k="${code}"]`);
    if (el) el.classList.toggle('on', on);
  }

  window.addEventListener('keydown', (e) => {
    if (FLIGHT_CODES.includes(e.code)) {
      e.preventDefault();
      audio.init();
      keys.add(e.code);
      markKeyBtn(e.code, true);
    } else if (e.code === 'Space') {
      e.preventDefault();
      if (!e.repeat) arm();
    } else if ((e.code === 'Digit1' || e.code === 'Numpad1') && !e.repeat) {
      takeoff();
    } else if ((e.code === 'Digit2' || e.code === 'Numpad2') && !e.repeat) {
      land();
    } else if (e.code === 'KeyR' && !e.repeat) {
      resetAll();
    }
  });

  window.addEventListener('keyup', (e) => {
    keys.delete(e.code);
    markKeyBtn(e.code, false);
  });

  window.addEventListener('blur', () => {
    keys.clear();
    document.querySelectorAll('.kbtn.on').forEach((b) => b.classList.remove('on'));
  });

  document.querySelectorAll('.kbtn[data-k]').forEach((btn) => {
    const code = btn.dataset.k;
    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      audio.init();
      keys.add(code);
      markKeyBtn(code, true);
      btn.setPointerCapture(e.pointerId);
    });
    const release = () => {
      keys.delete(code);
      markKeyBtn(code, false);
    };
    btn.addEventListener('pointerup', release);
    btn.addEventListener('pointercancel', release);
  });

  // SVG 양손 멀티터치 스틱 드래그
  const padSvg = document.getElementById('padSvg');
  const STICK_META = {
    L: { cx: 112, cy: 112, maxR: 19, knob: document.getElementById('knobL'), zone: document.getElementById('zoneL') },
    R: { cx: 308, cy: 112, maxR: 19, knob: document.getElementById('knobR'), zone: document.getElementById('zoneR') }
  };

  function clientToSvg(clientX, clientY) {
    const rect = padSvg.getBoundingClientRect();
    return {
      x: ((clientX - rect.left) / rect.width) * 420,
      y: ((clientY - rect.top) / rect.height) * 230
    };
  }

  ['L', 'R'].forEach((side) => {
    const meta = STICK_META[side];
    meta.zone.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      audio.init();
      meta.zone.setPointerCapture(e.pointerId);
      const pid = e.pointerId;

      const updateDrag = (ev) => {
        if (ev.pointerId !== pid) return;
        const pt = clientToSvg(ev.clientX, ev.clientY);
        let dx = pt.x - meta.cx;
        let dy = pt.y - meta.cy;
        const dist = Math.hypot(dx, dy);
        if (dist > meta.maxR) {
          dx = (dx / dist) * meta.maxR;
          dy = (dy / dist) * meta.maxR;
        }
        drag[side] = { x: dx / meta.maxR, y: dy / meta.maxR };
      };

      const endDrag = (ev) => {
        if (ev.pointerId !== pid) return;
        drag[side] = null;
        meta.zone.removeEventListener('pointermove', updateDrag);
        meta.zone.removeEventListener('pointerup', endDrag);
        meta.zone.removeEventListener('pointercancel', endDrag);
      };

      updateDrag(e);
      meta.zone.addEventListener('pointermove', updateDrag);
      meta.zone.addEventListener('pointerup', endDrag);
      meta.zone.addEventListener('pointercancel', endDrag);
    });
  });

  function readSticks() {
    const axis = (neg, pos) => (keys.has(pos) ? 1 : 0) - (keys.has(neg) ? 1 : 0);
    const L = drag.L ? { ...drag.L } : { x: axis('KeyA', 'KeyD'), y: axis('KeyW', 'KeyS') };
    const R = drag.R ? { ...drag.R } : { x: axis('ArrowLeft', 'ArrowRight'), y: axis('ArrowUp', 'ArrowDown') };
    [L, R].forEach((s) => {
      const len = Math.hypot(s.x, s.y);
      if (len > 1) { s.x /= len; s.y /= len; }
    });
    return { L, R };
  }

  // UI 버튼 연결
  document.getElementById('btnArm').addEventListener('click', arm);
  document.getElementById('btnTakeoff').addEventListener('click', takeoff);
  document.getElementById('btnLand').addEventListener('click', land);
  document.getElementById('svgBtnTakeoff').addEventListener('click', takeoff);
  document.getElementById('svgBtnLand').addEventListener('click', land);
  document.getElementById('btnReset').addEventListener('click', resetAll);

  // 속도 전환
  document.querySelectorAll('[data-speed]').forEach((btn) => {
    btn.addEventListener('click', () => {
      speedScale = parseFloat(btn.dataset.speed);
      document.querySelectorAll('[data-speed]').forEach((b) => b.classList.toggle('active', b === btn));
      showToast(speedScale < 1 ? '입문자 모드: 천천히(50%) 속도로 움직여요' : '보통(100%) 속도로 움직여요');
    });
  });

  // 휴대폰(좁은 화면)에서는 속도 선택을 숨기고 항상 '천천히'(50%)로 움직여요
  const phoneMQ = window.matchMedia('(max-width: 960px)');
  function applyPhoneSpeed() {
    if (!phoneMQ.matches) return;
    speedScale = 0.5;
    document.querySelectorAll('[data-speed]').forEach((b) => b.classList.toggle('active', b.dataset.speed === '0.5'));
    camMode = 'pilot';
    document.querySelectorAll('[data-cam]').forEach((b) => b.classList.toggle('active', b.dataset.cam === 'pilot'));
  }
  applyPhoneSpeed();
  if (phoneMQ.addEventListener) phoneMQ.addEventListener('change', applyPhoneSpeed);
  else if (phoneMQ.addListener) phoneMQ.addListener(applyPhoneSpeed);

  // 시점 전환
  document.querySelectorAll('[data-cam]').forEach((btn) => {
    btn.addEventListener('click', () => {
      camMode = btn.dataset.cam;
      document.querySelectorAll('[data-cam]').forEach((b) => b.classList.toggle('active', b === btn));
      showToast(camMode === 'top' ? '위에서 보기 시점으로 바꿨어요' : '조종자 시점(뒤에서 보기)으로 바꿨어요');
    });
  });

  // 음소거 버튼
  const $btnMute = document.getElementById('btnMute');
  function syncMuteUI() {
    $btnMute.classList.toggle('muted', audio.muted);
    $btnMute.textContent = audio.muted ? '🔇 소리 꺼짐' : '🔊 소리 켜짐';
  }
  $btnMute.addEventListener('click', () => {
    audio.toggleMute();
    syncMuteUI();
  });
  syncMuteUI();

  // ---------- 5. Three.js 3D 비행장 구성 ----------
  const canvas = document.getElementById('scene');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xc9e6fa);
  scene.fog = new THREE.Fog(0xc9e6fa, 18, 42);

  const camera = new THREE.PerspectiveCamera(46, 16 / 10, 0.1, 80);
  camera.position.set(0, 4.4, 10.2);

  // 조명
  const hemiLight = new THREE.HemisphereLight(0xffffff, 0x7cb369, 0.95);
  scene.add(hemiLight);
  const dirLight = new THREE.DirectionalLight(0xffffff, 0.75);
  dirLight.position.set(8, 16, 10);
  scene.add(dirLight);

  // 잔디 바닥
  const groundMat = new THREE.MeshLambertMaterial({ color: 0x99cc7d });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), groundMat);
  ground.rotation.x = -Math.PI / 2;
  scene.add(ground);

  // 비행 구역 바닥 + 1m 격자
  const areaW = BOUND.xMax - BOUND.xMin;
  const areaD = BOUND.zMax - BOUND.zMin;
  const areaCenterZ = (BOUND.zMin + BOUND.zMax) / 2;

  const fieldMat = new THREE.MeshLambertMaterial({ color: 0xaad88e });
  const field = new THREE.Mesh(new THREE.PlaneGeometry(areaW, areaD), fieldMat);
  field.rotation.x = -Math.PI / 2;
  field.position.set(0, 0.004, areaCenterZ);
  scene.add(field);

  // 1m 격자선
  const gridVerts = [];
  for (let x = BOUND.xMin; x <= BOUND.xMax; x++) {
    gridVerts.push(x, 0.008, BOUND.zMin, x, 0.008, BOUND.zMax);
  }
  for (let z = BOUND.zMin; z <= BOUND.zMax; z++) {
    gridVerts.push(BOUND.xMin, 0.008, z, BOUND.xMax, 0.008, z);
  }
  const gridGeo = new THREE.BufferGeometry();
  gridGeo.setAttribute('position', new THREE.Float32BufferAttribute(gridVerts, 3));
  scene.add(new THREE.LineSegments(gridGeo, new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.45 })));

  // 비행 구역 경계선 (빨간 점선 느낌 테두리)
  const borderPts = [
    new THREE.Vector3(BOUND.xMin, 0.015, BOUND.zMin),
    new THREE.Vector3(BOUND.xMax, 0.015, BOUND.zMin),
    new THREE.Vector3(BOUND.xMax, 0.015, BOUND.zMax),
    new THREE.Vector3(BOUND.xMin, 0.015, BOUND.zMax),
    new THREE.Vector3(BOUND.xMin, 0.015, BOUND.zMin)
  ];
  scene.add(new THREE.Line(
    new THREE.BufferGeometry().setFromPoints(borderPts),
    new THREE.LineBasicMaterial({ color: 0xef4444, transparent: true, opacity: 0.75 })
  ));

  // H 착륙장 (CanvasTexture)
  function makeHelipadTexture() {
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    const g = c.getContext('2d');
    g.beginPath();
    g.arc(128, 128, 120, 0, Math.PI * 2);
    g.fillStyle = '#f8fafc';
    g.fill();
    g.lineWidth = 14;
    g.strokeStyle = '#2589d8';
    g.stroke();

    g.fillStyle = '#2589d8';
    g.fillRect(78, 66, 22, 124);
    g.fillRect(156, 66, 22, 124);
    g.fillRect(78, 117, 100, 22);
    return new THREE.CanvasTexture(c);
  }
  const padMesh = new THREE.Mesh(
    new THREE.CircleGeometry(1.05, 40),
    new THREE.MeshBasicMaterial({ map: makeHelipadTexture(), transparent: true })
  );
  padMesh.rotation.x = -Math.PI / 2;
  padMesh.position.set(START.x, 0.012, START.z);
  scene.add(padMesh);

  // 반대편 정밀 착륙 점수판 (과녁: 50 / 80 / 100점)
  function makeTargetTexture() {
    const c = document.createElement('canvas');
    c.width = c.height = 512;
    const g = c.getContext('2d');
    const cx = 256, cy = 256, R = 246;
    const rings = [
      { r: R, col: '#3b82f6', stroke: '#1d4ed8' },               // 50점 (파랑)
      { r: R * (TARGET.r80 / TARGET.r50), col: '#facc15', stroke: '#ca8a04' },  // 80점 (노랑)
      { r: R * (TARGET.r100 / TARGET.r50), col: '#ef4444', stroke: '#b91c1c' }  // 100점 (빨강)
    ];
    rings.forEach((rg) => {
      g.beginPath();
      g.arc(cx, cy, rg.r, 0, Math.PI * 2);
      g.fillStyle = rg.col;
      g.fill();
      g.lineWidth = 6;
      g.strokeStyle = '#ffffff';
      g.stroke();
    });
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = '900 42px "Malgun Gothic", sans-serif';
    g.fillStyle = '#ffffff';
    g.fillText('100', cx, cy + 2);
    g.font = '900 32px "Malgun Gothic", sans-serif';
    g.fillStyle = '#713f12';
    g.fillText('80', cx, cy - 118);
    g.fillText('80', cx, cy + 122);
    g.fillStyle = '#ffffff';
    g.fillText('50', cx, cy - 202);
    g.fillText('50', cx, cy + 204);
    return new THREE.CanvasTexture(c);
  }
  const targetMesh = new THREE.Mesh(
    new THREE.CircleGeometry(TARGET.r50, 48),
    new THREE.MeshBasicMaterial({ map: makeTargetTexture(), transparent: true })
  );
  targetMesh.rotation.x = -Math.PI / 2;
  targetMesh.position.set(TARGET.x, 0.013, TARGET.z);
  scene.add(targetMesh);

  // 앞쪽 방향 기준 깃발 2개
  function addFlag(x, z, color) {
    const pole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.035, 0.035, 1.8, 10),
      new THREE.MeshLambertMaterial({ color: 0x475569 })
    );
    pole.position.set(x, 0.9, z);
    scene.add(pole);

    const cloth = new THREE.Mesh(
      new THREE.BoxGeometry(0.7, 0.42, 0.03),
      new THREE.MeshLambertMaterial({ color })
    );
    cloth.position.set(x + 0.35, 1.56, z);
    scene.add(cloth);
  }
  addFlag(-5.2, -9.2, 0xf97316);
  addFlag(5.2, -9.2, 0x2589d8);

  // ---------- 6. 입체 3D 드론 모델 ----------
  const droneRoot = new THREE.Group();
  const droneTilt = new THREE.Group();
  droneRoot.add(droneTilt);
  scene.add(droneRoot);

  // 중앙 본체
  const bodyMesh = new THREE.Mesh(
    new THREE.BoxGeometry(0.24, 0.11, 0.34),
    new THREE.MeshLambertMaterial({ color: 0x3898ec })
  );
  bodyMesh.position.y = 0.09;
  droneTilt.add(bodyMesh);

  // 앞쪽 빨간 노즈(머리)
  const noseMesh = new THREE.Mesh(
    new THREE.BoxGeometry(0.22, 0.09, 0.06),
    new THREE.MeshLambertMaterial({ color: 0xef4444 })
  );
  noseMesh.position.set(0, 0.095, -0.18);
  droneTilt.add(noseMesh);

  // 윗면 앞 방향 삼각형 화살표
  const arrowShape = new THREE.Shape();
  arrowShape.moveTo(0, 0.11);
  arrowShape.lineTo(-0.07, -0.04);
  arrowShape.lineTo(0.07, -0.04);
  arrowShape.closePath();
  const arrowMesh = new THREE.Mesh(
    new THREE.ShapeGeometry(arrowShape),
    new THREE.MeshBasicMaterial({ color: 0xef4444, side: THREE.DoubleSide })
  );
  arrowMesh.rotation.x = -Math.PI / 2;
  arrowMesh.position.set(0, 0.148, -0.03);
  droneTilt.add(arrowMesh);

  // 4개 암, 보호대, 프로펠러
  const propellers = [];
  const blurDisks = [];
  const ARM_POS = [
    { x: -0.32, z: -0.32, front: true,  dir: 1 },
    { x:  0.32, z: -0.32, front: true,  dir: -1 },
    { x: -0.32, z:  0.32, front: false, dir: -1 },
    { x:  0.32, z:  0.32, front: false, dir: 1 }
  ];

  const whiteMat = new THREE.MeshLambertMaterial({ color: 0xf1f5f9 });
  const redMat = new THREE.MeshLambertMaterial({ color: 0xef4444 });
  const darkMat = new THREE.MeshLambertMaterial({ color: 0x475569 });
  const bladeMat = new THREE.MeshLambertMaterial({ color: 0x22c3d6, transparent: true, opacity: 0.85 });

  ARM_POS.forEach((p) => {
    // 암 연결대
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.03, 0.44), whiteMat);
    arm.position.set(p.x * 0.5, 0.08, p.z * 0.5);
    arm.rotation.y = Math.atan2(p.x, p.z);
    droneTilt.add(arm);

    // 보호대 링 (앞쪽 2개는 빨간색, 뒤쪽 2개는 흰색)
    const guard = new THREE.Mesh(
      new THREE.TorusGeometry(0.24, 0.022, 10, 28),
      p.front ? redMat : whiteMat
    );
    guard.rotation.x = Math.PI / 2;
    guard.position.set(p.x, 0.09, p.z);
    droneTilt.add(guard);

    // 모터 허브
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.06, 12), darkMat);
    hub.position.set(p.x, 0.09, p.z);
    droneTilt.add(hub);

    // 프로펠러 날개 2장
    const propGroup = new THREE.Group();
    propGroup.position.set(p.x, 0.125, p.z);
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.008, 0.045), bladeMat);
    propGroup.add(blade);
    droneTilt.add(propGroup);
    propellers.push({ group: propGroup, dir: p.dir });

    // 회전 시 희미한 블러 원판
    const diskMat = new THREE.MeshBasicMaterial({ color: 0x38d2e2, transparent: true, opacity: 0, side: THREE.DoubleSide });
    const disk = new THREE.Mesh(new THREE.CircleGeometry(0.2, 20), diskMat);
    disk.rotation.x = -Math.PI / 2;
    disk.position.set(p.x, 0.126, p.z);
    droneTilt.add(disk);
    blurDisks.push(diskMat);
  });

  // 드론 앞쪽 "앞" 배지 스프라이트
  function makeFrontBadge() {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d');
    g.beginPath();
    g.arc(64, 64, 52, 0, Math.PI * 2);
    g.fillStyle = '#ef4444';
    g.fill();
    g.lineWidth = 8;
    g.strokeStyle = '#ffffff';
    g.stroke();
    g.fillStyle = '#ffffff';
    g.font = '900 56px "Malgun Gothic", sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('앞', 64, 68);
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthTest: false }));
    sp.scale.set(0.36, 0.36, 1);
    sp.position.set(0, 0.34, -0.78);
    return sp;
  }
  droneTilt.add(makeFrontBadge());

  // 드론 바닥 그림자 + 수직 점선 고도선
  const shadowMat = new THREE.MeshBasicMaterial({ color: 0x0f172a, transparent: true, opacity: 0.3 });
  const shadowMesh = new THREE.Mesh(new THREE.CircleGeometry(0.55, 24), shadowMat);
  shadowMesh.rotation.x = -Math.PI / 2;
  shadowMesh.position.y = 0.016;
  scene.add(shadowMesh);

  const dropGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 1, 0)]);
  const dropLine = new THREE.Line(dropGeo, new THREE.LineDashedMaterial({ color: 0x1e293b, dashSize: 0.14, gapSize: 0.1, transparent: true, opacity: 0.45 }));
  scene.add(dropLine);

  // ---------- 7. 물리 시뮬레이션 ----------
  const BASE_SPEED = 2.2;
  const BASE_CLIMB = 1.15;
  const BASE_YAW = Math.PI * 0.11; // 약 20°/초 (초정밀 회전용)
  let boundWarned = false;

  function stepPhysics(dt, S) {
    const flying = D.mode === 'flying';
    let tvx = 0, tvy = 0, tvz = 0, twy = 0;

    if (flying || D.mode === 'takeoff' || D.mode === 'landing') {
      // 앞 방향: (sin(yaw), -cos(yaw)), 오른쪽: (cos(yaw), sin(yaw))
      const fx = Math.sin(D.yaw), fz = -Math.cos(D.yaw);
      const rx = Math.cos(D.yaw), rz = Math.sin(D.yaw);
      const fwdIn = -S.R.y;
      const rightIn = S.R.x;
      const spd = BASE_SPEED * speedScale;
      tvx = (fx * fwdIn + rx * rightIn) * spd;
      tvz = (fz * fwdIn + rz * rightIn) * spd;
      twy = S.L.x * BASE_YAW * (speedScale < 1 ? 0.65 : 1);
      if (flying) tvy = -S.L.y * BASE_CLIMB * speedScale;
    }

    if (D.mode === 'arming') {
      D.timer += dt;
      if (D.timer > 0.6) {
        D.mode = 'armed';
        showToast('시동 완료! 이제 1번(이륙) 버튼으로 띄워 보세요');
      }
    }
    if (D.mode === 'takeoff') {
      const rem = HOVER_Y - D.y;
      tvy = Math.max(0.15, Math.min(1.05, rem * 2.8));
      if (rem <= 0.01) {
        D.y = HOVER_Y;
        D.vy = 0;
        tvy = 0;
        D.mode = 'flying';
        showToast('제자리 비행(호버링) 중! 스틱을 움직여 보세요');
      }
    }
    if (D.mode === 'landing') {
      tvy = -0.8;
      tvx *= 0.3;
      tvz *= 0.3;
    }
    if (D.mode === 'landed' || D.mode === 'arming' || D.mode === 'armed') {
      tvx = tvy = tvz = twy = 0;
    }

    const kXZ = Math.min(1, dt * 4.0);
    D.vx += (tvx - D.vx) * kXZ;
    D.vz += (tvz - D.vz) * kXZ;
    D.vy += (tvy - D.vy) * Math.min(1, dt * 5.5);
    D.wy += (twy - D.wy) * Math.min(1, dt * 6.5);
    if (D.mode === 'landed' || D.mode === 'arming' || D.mode === 'armed') {
      D.vx = D.vy = D.vz = D.wy = 0;
    }

    const px = D.x, pz = D.z;
    D.x += D.vx * dt;
    D.y += D.vy * dt;
    D.z += D.vz * dt;
    D.yaw += D.wy * dt;

    // 비행 구역 경계
    let hitEdge = false;
    if (D.x < BOUND.xMin) { D.x = BOUND.xMin; D.vx = 0; hitEdge = true; }
    if (D.x > BOUND.xMax) { D.x = BOUND.xMax; D.vx = 0; hitEdge = true; }
    if (D.z < BOUND.zMin) { D.z = BOUND.zMin; D.vz = 0; hitEdge = true; }
    if (D.z > BOUND.zMax) { D.z = BOUND.zMax; D.vz = 0; hitEdge = true; }
    if (hitEdge && !boundWarned) {
      boundWarned = true;
      audio.playBoundary();
      showToast('⚠️ 비행 구역 끝이에요! 반대쪽으로 움직여 주세요');
      setTimeout(() => { boundWarned = false; }, 2200);
    }

    if (D.y > MAX_Y) { D.y = MAX_Y; D.vy = 0; }
    if (flying && D.y < MIN_FLY_Y) { D.y = MIN_FLY_Y; D.vy = Math.max(0, D.vy); }
    if (D.mode === 'landing' && D.y <= 0) {
      D.y = 0;
      D.mode = 'landed';
      D.vx = D.vy = D.vz = 0;
      const distTarget = Math.hypot(D.x - TARGET.x, D.z - TARGET.z);
      let score = 0;
      if (distTarget <= TARGET.r100) score = 100;
      else if (distTarget <= TARGET.r80) score = 80;
      else if (distTarget <= TARGET.r50) score = 50;

      if (score > 0) {
        if (score > bestScore) {
          bestScore = score;
          document.getElementById('hudScore').textContent = bestScore;
          document.getElementById('hudScorePill').hidden = false;
        }
        const praise = score === 100
          ? '🎯 100점! 완벽한 정중앙 착륙이에요!'
          : score === 80
            ? '👏 80점! 아주 정확하게 착륙했어요! (100점에도 도전해 보세요)'
            : '👍 50점! 점수판 착륙 성공! (중앙 100점에 다시 도전해 보세요)';
        const readyForFinal = MISSIONS.every((m) => m.id === 'land' || done.has(m.id));
        if (readyForFinal && !done.has('land')) {
          completeMission('land');
          setTimeout(() => showToast(praise, 3200), 1200);
        } else {
          audio.playMissionDone();
          showToast(praise, 2800);
        }
      } else {
        showToast('착륙 완료! 앞쪽 원형 점수판(과녁) 위에 착륙하면 점수를 얻어요', 2400);
      }
    }
    if (D.y < 0) D.y = 0;

    // 기체 기울기 (로컬 기준)
    const fx = Math.sin(D.yaw), fz = -Math.cos(D.yaw);
    const rx = Math.cos(D.yaw), rz = Math.sin(D.yaw);
    const fwdVel = D.vx * fx + D.vz * fz;
    const rightVel = D.vx * rx + D.vz * rz;
    D.pitch += (-(fwdVel / BASE_SPEED) * 0.28 - D.pitch) * Math.min(1, dt * 7);
    D.roll += (-(rightVel / BASE_SPEED) * 0.28 - D.roll) * Math.min(1, dt * 7);

    // 프로펠러 회전 & 사운드 (시동/공회전 시 0.42 저속 회전, 비행 시 1.0)
    const targetSpin = D.mode === 'landed' ? 0 : (D.mode === 'arming' || D.mode === 'armed' ? 0.42 : 1);
    D.spin += (targetSpin - D.spin) * Math.min(1, dt * (targetSpin ? 2.6 : 1.6));
    D.propAngle += D.spin * dt * 42;
    const moveLoad = Math.hypot(S.R.x, S.R.y);
    audio.updateProp(D.spin, flying ? S.L.y : 0, moveLoad);

    // 기초 미션 진행 체크
    if (flying) {
      if (D.y >= 2.0) completeMission('climb');
      progress.yawAcc += Math.abs(D.wy * dt);
      if (progress.yawAcc >= Math.PI * 2 - 0.1) completeMission('yaw');

      const dx = D.x - px, dz = D.z - pz;
      const moveFwd = dx * fx + dz * fz;
      const moveSide = Math.abs(dx * rx + dz * rz);
      if (S.R.y < -0.25 && moveFwd > 0) progress.fwdAcc += moveFwd;
      if (Math.abs(S.R.x) > 0.25) progress.strafeAcc += moveSide;
      if (progress.fwdAcc >= 3.0) completeMission('forward');
      if (progress.strafeAcc >= 2.0) completeMission('strafe');

      // 역조종 맛보기: 드론이 나를 향한 각도(135°~225°)에서 이동
      const hdgDeg = ((D.yaw * 180 / Math.PI) % 360 + 360) % 360;
      if (hdgDeg >= 135 && hdgDeg <= 225 && (Math.abs(S.R.x) > 0.25 || Math.abs(S.R.y) > 0.25)) {
        progress.revAcc += Math.hypot(dx, dz);
        if (progress.revAcc >= 1.5) completeMission('reverse');
      }
    }
  }

  // ---------- 8. 렌더링 & 미니맵 & UI 갱신 ----------
  const camTarget = new THREE.Vector3(0, 1.0, -2.0);
  const wantPos = new THREE.Vector3();
  const wantLook = new THREE.Vector3();

  function update3D(dt) {
    droneRoot.position.set(D.x, D.y, D.z);
    droneRoot.rotation.y = -D.yaw;
    droneTilt.rotation.set(D.pitch, 0, D.roll);

    propellers.forEach((p) => { p.group.rotation.y = D.propAngle * p.dir; });
    blurDisks.forEach((m) => { m.opacity = D.spin * 0.28; });

    // 그림자 및 점선 고도선
    shadowMesh.position.set(D.x, 0.016, D.z);
    const sScale = 1 + D.y * 0.07;
    shadowMesh.scale.set(sScale, sScale, 1);
    shadowMat.opacity = Math.max(0.1, 0.34 - D.y * 0.045);

    dropLine.visible = D.y > 0.05;
    if (dropLine.visible) {
      const posAttr = dropLine.geometry.attributes.position;
      posAttr.setXYZ(0, D.x, 0.02, D.z);
      posAttr.setXYZ(1, D.x, D.y + 0.06, D.z);
      posAttr.needsUpdate = true;
      dropLine.computeLineDistances();
    }

    // 카메라 이동
    const k = Math.min(1, dt * 3.5);
    if (camMode === 'top') {
      wantPos.set(D.x * 0.5, 13.5, D.z * 0.5 + 1.8);
      wantLook.set(D.x * 0.5, 0, D.z * 0.5);
    } else {
      wantPos.set(D.x * 0.22, 4.3 + D.y * 0.85, 10.2 + D.y * 0.35);
      wantLook.set(D.x * 0.55, 0.8 + D.y * 0.72, -1.8 + D.z * 0.55);
    }
    camera.position.lerp(wantPos, k);
    camTarget.lerp(wantLook, k);
    camera.lookAt(camTarget);

    renderer.render(scene, camera);
  }

  // 미니맵 그리기
  const miniCanvas = document.getElementById('minimap');
  const mctx = miniCanvas.getContext('2d');
  function drawMinimap() {
    const w = miniCanvas.width, h = miniCanvas.height;
    mctx.clearRect(0, 0, w, h);
    mctx.fillStyle = '#dff1d3';
    mctx.fillRect(0, 0, w, h);

    const mx = (x) => ((x - BOUND.xMin) / (BOUND.xMax - BOUND.xMin)) * w;
    const my = (z) => ((z - BOUND.zMin) / (BOUND.zMax - BOUND.zMin)) * h;

    // H 착륙장
    mctx.strokeStyle = '#2589d8';
    mctx.lineWidth = 2;
    mctx.beginPath();
    mctx.arc(mx(START.x), my(START.z), 9, 0, Math.PI * 2);
    mctx.stroke();
    mctx.fillStyle = '#2589d8';
    mctx.font = 'bold 10px sans-serif';
    mctx.textAlign = 'center';
    mctx.textBaseline = 'middle';
    mctx.fillText('H', mx(START.x), my(START.z));

    // 반대편 점수판(과녁)
    const tx = mx(TARGET.x), ty = my(TARGET.z);
    const pxPerM = w / (BOUND.xMax - BOUND.xMin);
    [
      { r: TARGET.r50 * pxPerM, col: '#3b82f6' },
      { r: TARGET.r80 * pxPerM, col: '#facc15' },
      { r: TARGET.r100 * pxPerM, col: '#ef4444' }
    ].forEach((rg) => {
      mctx.beginPath();
      mctx.arc(tx, ty, rg.r, 0, Math.PI * 2);
      mctx.fillStyle = rg.col;
      mctx.fill();
    });

    // 기준 깃발
    mctx.fillStyle = '#f97316';
    mctx.fillRect(mx(-5.2) - 3, my(-9.2) - 3, 6, 6);
    mctx.fillStyle = '#2589d8';
    mctx.fillRect(mx(5.2) - 3, my(-9.2) - 3, 6, 6);

    // 드론 방향 화살표
    mctx.save();
    mctx.translate(mx(D.x), my(D.z));
    mctx.rotate(D.yaw);
    mctx.fillStyle = '#ef4444';
    mctx.beginPath();
    mctx.moveTo(0, -10);
    mctx.lineTo(7, 7);
    mctx.lineTo(0, 3);
    mctx.lineTo(-7, 7);
    mctx.closePath();
    mctx.fill();
    mctx.restore();
  }

  // HUD · 동작 카드 · SVG 스틱 위치 갱신
  const $hudState = document.getElementById('hudState');
  const $hudAlt = document.getElementById('hudAlt');
  const $hudHdg = document.getElementById('hudHdg');
  const $nowTitle = document.getElementById('nowTitle');
  const $nowSub = document.getElementById('nowSub');
  const moveCards = {};
  document.querySelectorAll('.move-card').forEach((el) => { moveCards[el.dataset.m] = el; });
  const stickLbls = {
    up: document.getElementById('lblUp'),
    down: document.getElementById('lblDown'),
    yawL: document.getElementById('lblYawL'),
    yawR: document.getElementById('lblYawR'),
    fwd: document.getElementById('lblFwd'),
    back: document.getElementById('lblBack'),
    rollL: document.getElementById('lblRollL'),
    rollR: document.getElementById('lblRollR')
  };

  const $armBadge = document.getElementById('svgBtnArm');
  function updateUI(S, dt) {
    // 시동(arming) 중에는 양손 스틱이 안쪽 아래(↘ ↙)로 모이는 시각 애니메이션 + 시동 땅콩 표시
    const isArming = D.mode === 'arming';
    $armBadge.classList.toggle('show', isArming);
    const dispS = isArming
      ? { L: { x: 0.85, y: 0.85 }, R: { x: -0.85, y: 0.85 } }
      : S;
    // SVG 스틱 이동
    ['L', 'R'].forEach((side) => {
      const v = stickVis[side], t = dispS[side];
      const f = Math.min(1, dt * 18);
      v.x += (t.x - v.x) * f;
      v.y += (t.y - v.y) * f;
      const meta = STICK_META[side];
      meta.knob.setAttribute('transform', `translate(${(v.x * meta.maxR).toFixed(1)}, ${(v.y * meta.maxR).toFixed(1)})`);
    });

    const stateInfo = {
      landed: ['시동 꺼짐', 'landed'],
      arming: ['시동 중', 'busy'],
      armed:  ['시동 완료', 'armed'],
      takeoff: ['이륙 중', 'busy'],
      flying: ['비행 중', 'flying'],
      landing: ['착륙 중', 'busy']
    }[D.mode];
    $hudState.className = 'pill ' + stateInfo[1];
    $hudState.innerHTML = `상태 <b>${stateInfo[0]}</b>`;
    $hudAlt.textContent = D.y.toFixed(1);
    const deg = Math.round(((D.yaw * 180 / Math.PI) % 360 + 360) % 360);
    $hudHdg.textContent = deg;

    const TH = 0.22;
    const on = {
      up: Math.abs(S.L.y) > TH,
      yaw: Math.abs(S.L.x) > TH,
      fwd: Math.abs(S.R.y) > TH,
      side: Math.abs(S.R.x) > TH
    };
    Object.keys(on).forEach((k) => moveCards[k].classList.toggle('on', on[k]));

    // 조종기 방향 텍스트(상승/하강/좌/우, 전진/후진/좌/우) 실시간 색상 강조
    stickLbls.up.classList.toggle('on', S.L.y < -TH);
    stickLbls.down.classList.toggle('on', S.L.y > TH);
    stickLbls.yawL.classList.toggle('on', S.L.x < -TH);
    stickLbls.yawR.classList.toggle('on', S.L.x > TH);
    stickLbls.fwd.classList.toggle('on', S.R.y < -TH);
    stickLbls.back.classList.toggle('on', S.R.y > TH);
    stickLbls.rollL.classList.toggle('on', S.R.x < -TH);
    stickLbls.rollR.classList.toggle('on', S.R.x > TH);

    const acts = [];
    if (S.L.y < -TH) acts.push('⬆ 상승 중');
    if (S.L.y >  TH) acts.push('⬇ 하강 중');
    if (S.L.x < -TH) acts.push('↺ 좌회전 중');
    if (S.L.x >  TH) acts.push('↻ 우회전 중');
    if (S.R.y < -TH) acts.push('앞으로 전진 중');
    if (S.R.y >  TH) acts.push('뒤로 후진 중');
    if (S.R.x < -TH) acts.push('왼쪽으로 이동 중');
    if (S.R.x >  TH) acts.push('오른쪽으로 이동 중');

    if (D.mode === 'landed') {
      $nowTitle.textContent = '시동이 꺼져 있어요.';
      $nowSub.textContent = 'Space 키(시동 버튼)로 먼저 시동을 걸어 보세요. (실제 조종기는 양손 스틱 모으기로 시동을 겁니다)';
    } else if (D.mode === 'arming') {
      $nowTitle.textContent = '양손 스틱 모으기(↘ ↙)로 시동 거는 중…';
      $nowSub.textContent = '실제 조종기에서는 양쪽 스틱을 안쪽 아래로 모아 시동을 겁니다.';
    } else if (D.mode === 'armed') {
      $nowTitle.textContent = '시동 완료! 프로펠러가 공회전 중이에요.';
      $nowSub.textContent = '이제 1번 버튼(키보드 1)을 눌러 1m 높이로 이륙해 보세요.';
    } else if (D.mode === 'takeoff') {
      $nowTitle.textContent = '이륙하는 중이에요! ⬆';
      $nowSub.textContent = '1m 높이까지 올라간 뒤 제자리에 떠 있어요.';
    } else if (D.mode === 'landing') {
      $nowTitle.textContent = '착륙하는 중이에요 ⬇';
      $nowSub.textContent = '바닥에 닿으면 프로펠러가 멈춰요.';
    } else if (acts.length) {
      $nowTitle.textContent = acts.join(' · ');
      $nowSub.textContent = deg >= 135 && deg <= 225
        ? '💡 지금 드론이 나를 보고 있어요! 좌우·앞뒤가 반대로 보입니다.'
        : '빨간 보호대와 "앞" 표시 쪽이 드론이 전진하는 방향이에요.';
    } else {
      $nowTitle.textContent = '제자리 비행(호버링) 중이에요.';
      $nowSub.textContent = '스틱에서 손을 떼면 드론은 그 자리에 멈춰 떠 있어요.';
    }
  }

  // 리사이즈 대응
  function onResize() {
    const wrap = canvas.parentElement;
    const w = wrap.clientWidth, h = wrap.clientHeight;
    if (w > 0 && h > 0) {
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    }
  }
  new ResizeObserver(onResize).observe(canvas.parentElement);

  // 메인 루프
  let last = performance.now();
  function animate(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    const S = readSticks();
    stepPhysics(dt, S);
    update3D(dt);
    drawMinimap();
    updateUI(S, dt);
    requestAnimationFrame(animate);
  }

  renderMissions();
  onResize();
  requestAnimationFrame(animate);
})();
