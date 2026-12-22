// ============================================================
// ИГРА «ВОЛК ЛОВИТ ЯЙЦА» — стиль «Электроника ИМ-02»
// + призы за 2500 очков
// ============================================================

(function () {
    const canvas = document.getElementById('gameCanvas');
    let isFormFocused = false;
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    const W = canvas.width;
    const H = canvas.height;

    // DOM элементы игры
    const scoreEl = document.getElementById('gameScore');
    const livesEl = document.getElementById('gameLives');
    const levelEl = document.getElementById('gameLevel');
    const modeEl = document.getElementById('gameMode');

    const btnLeft = document.getElementById('btnLeft');
    const btnRight = document.getElementById('btnRight');
    const btnStartRight = document.getElementById('btnStartRight');
    const btnRight2 = document.getElementById('btnRight2');
    const btnGameA = document.getElementById('btnGameA');
    const btnGameB = document.getElementById('btnGameB');
    const btnScreen = document.getElementById('btnScreen');
    const btnSound = document.getElementById('btnSound');

    // DOM элементы модального окна с призом
    const rewardModal = document.getElementById('rewardModal');
    const rewardText = document.getElementById('rewardText');
    const rewardVideo = document.getElementById('rewardVideo');
    const rewardClose = document.getElementById('rewardClose');
    const rewardContinue = document.getElementById('rewardContinue');

    // ---------- Призы ----------
    // Пути указываются относительно index.html.
    // Файлы должны лежать в папке video/ внутри проекта.
    const REWARDS = [
        { score: 2500, video: '.video/1 issue.mp4' },
    ];
    const shownRewards = new Set();

    // ---------- Константы геометрии ----------
    const LANES = 4;
    const LANE_WIDTH = W / LANES;
    const LANE_X = [0, 1, 2, 3].map(i => i * LANE_WIDTH + LANE_WIDTH / 2);
    const GROUND_Y = H - 95;
    const BASKET_Y = GROUND_Y - 12;

    // Курицы: 2 слева (на крышах), 2 справа (на заборе), как на картинке
    const HENS = [
        { lane: 0, x: 96, y: 150, dir: 1 },
        { lane: 1, x: 198, y: 238, dir: 1 },
        { lane: 2, x: W - 198, y: 238, dir: -1 },
        { lane: 3, x: W - 96, y: 150, dir: -1 }
    ];

    // ---------- Баланс ----------
    const DIFFICULTY = {
        A: {
            spawnBase: 1500,
            spawnMin: 700,
            speedBase: 1.85,
            speedMax: 4.4,
            goldenChance: 0.09
        },
        B: {
            spawnBase: 1100,
            spawnMin: 520,
            speedBase: 2.4,
            speedMax: 5.2,
            goldenChance: 0.12
        }
    };

    let currentMode = 'A';
    let soundEnabled = true;

    // ---------- Состояние ----------
    let gameState = 'idle'; // idle | running | paused | gameover | reward
    let score = 0;
    let lives = 3;
    let level = 1;
    let eggs = [];
    let wolfTargetLane = 1;
    let wolfX = LANE_X[1];
    let wolfRunPhase = 0;
    let harePhase = 0;

    let lastSpawnTime = 0;
    let spawnInterval = DIFFICULTY.A.spawnBase;
    let eggSpeed = DIFFICULTY.A.speedBase;
    let catchFlash = 0;
    let missFlash = 0;

    let animationId = null;
    let lastFrameTime = 0;
    let isVisible = true;

    // ---------- Аудио (Web Audio API) ----------
    let audioCtx = null;

    function initAudio() {
        if (!audioCtx) {
            const AudioContext = window.AudioContext || window.webkitAudioContext;
            if (AudioContext) audioCtx = new AudioContext();
        }
        if (audioCtx && audioCtx.state === 'suspended') {
            audioCtx.resume();
        }
    }

    function beep(freq, duration = 0.08, type = 'square', volume = 0.08) {
        if (!soundEnabled) return;
        try {
            initAudio();
            if (!audioCtx) return;
            const osc = audioCtx.createOscillator();
            const gain = audioCtx.createGain();
            osc.type = type;
            osc.frequency.value = freq;
            gain.gain.setValueAtTime(volume, audioCtx.currentTime);
            gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + duration);
            osc.connect(gain);
            gain.connect(audioCtx.destination);
            osc.start();
            osc.stop(audioCtx.currentTime + duration);
        } catch (e) { /* игнорируем */ }
    }

    function playCatchSound(golden) {
        beep(golden ? 1046 : 784, 0.09, 'square', 0.09);
        if (golden) setTimeout(() => beep(1318, 0.1, 'square', 0.08), 70);
    }

    function playMissSound() {
        beep(196, 0.18, 'sawtooth', 0.1);
        setTimeout(() => beep(147, 0.22, 'sawtooth', 0.09), 120);
    }

    function playStartSound() {
        beep(523, 0.07);
        setTimeout(() => beep(659, 0.07), 70);
        setTimeout(() => beep(784, 0.1), 140);
    }

    function playGameOverSound() {
        [440, 392, 330, 262].forEach((f, i) => {
            setTimeout(() => beep(f, 0.16, 'square', 0.09), i * 140);
        });
    }

    // ---------- Вспомогательные функции ----------
    function randomInt(min, max) {
        return Math.floor(Math.random() * (max - min + 1)) + min;
    }

    function updateHUD() {
        scoreEl.textContent = score;
        livesEl.textContent = Math.max(0, lives);
        levelEl.textContent = level;
        modeEl.textContent = currentMode;
    }

    // ---------- Спавн яиц с анти-несправедливостью ----------
    function canSpawnInLane(lane, speed) {
        const maxEggs = Math.min(3, 1 + Math.floor(level / 2));
        if (eggs.length >= maxEggs) return false;

        const startY = -20;
        const fallFrames = (BASKET_Y - startY) / speed;
        const fallMs = fallFrames * 16.67;

        for (const e of eggs) {
            if (e.lane === lane) continue;
            const eFallMs = ((BASKET_Y - e.y) / e.speed) * 16.67;
            if (Math.abs(eFallMs - fallMs) < 380) {
                return false;
            }
        }
        return true;
    }

    function spawnEgg() {
        const cfg = DIFFICULTY[currentMode];
        const golden = Math.random() < cfg.goldenChance;
        const speed = eggSpeed * (golden ? 1.12 : 1);

        const candidateLanes = [0, 1, 2, 3].sort(() => Math.random() - 0.5);
        let chosenLane = null;
        for (const lane of candidateLanes) {
            if (canSpawnInLane(lane, speed)) {
                chosenLane = lane;
                break;
            }
        }
        if (chosenLane === null) return;

        const hen = HENS.find(h => h.lane === chosenLane);
        eggs.push({
            lane: chosenLane,
            henX: hen ? hen.x : LANE_X[chosenLane],
            henY: hen ? hen.y + 18 : -20,
            y: -20,
            golden,
            speed,
            wobble: Math.random() * Math.PI * 2
        });
    }

    // ---------- Проверка призов ----------
    function checkRewards() {
        if (gameState === 'gameover') return;

        for (const reward of REWARDS) {
            if (score >= reward.score && !shownRewards.has(reward.score)) {
                showReward(reward);
                return;
            }
        }
    }

    function showReward(reward) {
        gameState = 'reward';
        shownRewards.add(reward.score);

        if (rewardText) {
            rewardText.textContent = `Поздравляем! Вы достигли ${reward.score} очков, поэтому вот ваш приз!`;
        }

        if (rewardVideo) {
            rewardVideo.pause();
            rewardVideo.src = reward.video;
            rewardVideo.muted = !soundEnabled;
            rewardVideo.load();

            const playPromise = rewardVideo.play();
            if (playPromise && typeof playPromise.catch === 'function') {
                playPromise.catch(() => { /* автоплей может быть заблокирован */ });
            }
        }

        if (rewardModal) {
            rewardModal.classList.add('reward-modal--open');
            rewardModal.setAttribute('aria-hidden', 'false');
        }
        document.body.classList.add('modal-open');

        beep(880, 0.1, 'square', 0.08);
        setTimeout(() => beep(1174, 0.14, 'square', 0.08), 100);
    }

    function closeReward() {
        if (gameState !== 'reward') return;

        if (rewardVideo) {
            rewardVideo.pause();
            rewardVideo.currentTime = 0;
            rewardVideo.removeAttribute('src');
            rewardVideo.load();
        }

        if (rewardModal) {
            rewardModal.classList.remove('reward-modal--open');
            rewardModal.setAttribute('aria-hidden', 'true');
        }
        document.body.classList.remove('modal-open');

        gameState = 'running';
        lastFrameTime = 0;

        // Если за один раз перескочили несколько порогов — покажем следующий
        checkRewards();
    }

    // Обработчики закрытия модального окна
    if (rewardClose) rewardClose.addEventListener('click', closeReward);
    if (rewardContinue) rewardContinue.addEventListener('click', closeReward);

    if (rewardModal) {
        rewardModal.addEventListener('click', (e) => {
            if (e.target === rewardModal) {
                closeReward();
            }
        });
    }

    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && gameState === 'reward') {
            closeReward();
        }
    });

    if (rewardVideo) {
        rewardVideo.addEventListener('error', () => {
            if (rewardText) {
                rewardText.textContent = 'Видео недоступно. Проверьте, что файл лежит в папке video/ и имя совпадает с указанным в REWARDS.';
            }
        });
    }

    // ---------- Обновление ----------
    function update(dt) {
        harePhase += dt * 0.006;

        if (gameState !== 'running') return;

        // Плавное движение волка к целевой полосе
        const targetX = LANE_X[wolfTargetLane];
        const moveSpeed = 0.42 * (dt / 16.67);
        wolfX += (targetX - wolfX) * Math.min(1, moveSpeed);
        if (Math.abs(targetX - wolfX) > 1) {
            wolfRunPhase += dt * 0.025;
        }

        if (catchFlash > 0) catchFlash -= dt;
        if (missFlash > 0) missFlash -= dt;

        // Спавн яиц
        lastSpawnTime += dt;
        if (lastSpawnTime >= spawnInterval) {
            lastSpawnTime = 0;
            spawnEgg();
        }

        // Движение яиц
        for (let i = eggs.length - 1; i >= 0; i--) {
            const egg = eggs[i];
            egg.y += egg.speed * (dt / 16.67);
            egg.wobble += dt * 0.01;

            // Зона поимки
            if (egg.y >= BASKET_Y - 38 && egg.y <= BASKET_Y + 18) {
                const catchRadius = LANE_WIDTH * 0.44;
                if (Math.abs(LANE_X[egg.lane] - wolfX) <= catchRadius) {
                    score += egg.golden ? 30 : 10;
                    catchFlash = 180;
                    playCatchSound(egg.golden);
                    eggs.splice(i, 1);
                    updateHUD();
                    checkLevelUp();
                    checkRewards();

                    if (gameState !== 'running') return;
                    continue;
                }
            }

            // Яйцо упало мимо
            if (egg.y > GROUND_Y + 22) {
                lives--;
                missFlash = 300;
                playMissSound();
                updateHUD();
                eggs.splice(i, 1);

                if (lives <= 0) {
                    gameOver();
                    return;
                }
            }
        }
    }

    // ---------- Повышение уровня ----------
    function checkLevelUp() {
        const newLevel = Math.floor(score / 40) + 1;
        if (newLevel > level) {
            level = newLevel;
            const cfg = DIFFICULTY[currentMode];
            spawnInterval = Math.max(cfg.spawnMin, cfg.spawnBase - (level - 1) * 95);
            eggSpeed = Math.min(cfg.speedMax, cfg.speedBase + (level - 1) * 0.36);
            updateHUD();
        }
    }

    // ---------- Отрисовка 7-сегментной цифры ----------
    function drawSevenSegDigit(num, cx, cy, w, h) {
        const segMap = {
            0: [1,1,1,1,1,1,0],
            1: [0,1,1,0,0,0,0],
            2: [1,1,0,1,1,0,1],
            3: [1,1,1,1,0,0,1],
            4: [0,1,1,0,0,1,1],
            5: [1,0,1,1,0,1,1],
            6: [1,0,1,1,1,1,1],
            7: [1,1,1,0,0,0,0],
            8: [1,1,1,1,1,1,1],
            9: [1,1,1,1,0,1,1]
        };
        const segs = segMap[num] || segMap[0];
        const t = Math.max(4, w * 0.16);
        const halfH = h / 2;

        ctx.save();
        ctx.translate(cx, cy);
        ctx.fillStyle = catchFlash > 0 ? '#4e7a4e' : '#1e281e';

        const hSeg = (x1, y, len) => {
            ctx.beginPath();
            ctx.moveTo(x1, y);
            ctx.lineTo(x1 + len, y);
            ctx.lineTo(x1 + len - t/1.5, y + t/2);
            ctx.lineTo(x1 + t/1.5, y + t/2);
            ctx.closePath();
            ctx.fill();
        };
        const vSeg = (x, y1, len) => {
            ctx.beginPath();
            ctx.moveTo(x, y1);
            ctx.lineTo(x + t/2, y1 + t/1.5);
            ctx.lineTo(x + t/2, y1 + len - t/1.5);
            ctx.lineTo(x, y1 + len);
            ctx.lineTo(x - t/2, y1 + len - t/1.5);
            ctx.lineTo(x - t/2, y1 + t/1.5);
            ctx.closePath();
            ctx.fill();
        };

        if (segs[0]) hSeg(-w/2 + t/2, -h/2, w - t);
        if (segs[1]) vSeg(w/2, -h/2 + t/2, halfH - t/2);
        if (segs[2]) vSeg(w/2, 0, halfH - t/2);
        if (segs[3]) hSeg(-w/2 + t/2, h/2 - t/2, w - t);
        if (segs[4]) vSeg(-w/2, 0, halfH - t/2);
        if (segs[5]) vSeg(-w/2, -h/2 + t/2, halfH - t/2);
        if (segs[6]) hSeg(-w/2 + t/2, -t/4, w - t);

        ctx.restore();
    }

    function drawScore() {
        const str = String(score);
        ctx.save();
        const digitW = 24;
        const digitH = 42;
        const spacing = 32;
        const totalW = (str.length - 1) * spacing;
        const startX = W / 2 - totalW / 2;
        for (let i = 0; i < str.length; i++) {
            drawSevenSegDigit(Number(str[i]), startX + i * spacing, 78, digitW, digitH);
        }
        ctx.restore();
    }

    // ---------- Отрисовка фона ЖК-экрана ----------
    function drawLCDBackground() {
        ctx.fillStyle = '#c5d1be';
        ctx.fillRect(0, 0, W, H);

        ctx.strokeStyle = '#9fb098';
        ctx.lineWidth = 4;
        ctx.strokeRect(6, 6, W - 12, H - 12);

        ctx.save();
        ctx.strokeStyle = '#b3c2ab';
        ctx.fillStyle = '#b8c7b0';
        ctx.lineWidth = 2;

        ctx.beginPath();
        ctx.ellipse(W / 2, H / 2 + 20, 55, 70, 0, 0, Math.PI * 2);
        ctx.stroke();

        for (let x = 90; x < W - 60; x += 130) {
            ctx.beginPath();
            ctx.arc(x, H - 135, 18, 0, Math.PI * 2);
            ctx.stroke();
        }
        ctx.restore();

        ctx.fillStyle = '#5f7d56';
        for (let x = 30; x < W - 20; x += 78) {
            ctx.beginPath();
            ctx.moveTo(x, GROUND_Y + 22);
            ctx.lineTo(x - 6, GROUND_Y + 5);
            ctx.lineTo(x + 2, GROUND_Y + 12);
            ctx.lineTo(x + 8, GROUND_Y + 2);
            ctx.lineTo(x + 14, GROUND_Y + 12);
            ctx.lineTo(x + 20, GROUND_Y + 5);
            ctx.lineTo(x + 24, GROUND_Y + 22);
            ctx.closePath();
            ctx.fill();
        }

        for (let x = 120; x < W - 80; x += 190) {
            ctx.fillStyle = '#a7b89e';
            ctx.beginPath();
            ctx.arc(x, GROUND_Y - 8, 5, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#7b9670';
            ctx.beginPath();
            ctx.arc(x, GROUND_Y - 8, 2, 0, Math.PI * 2);
            ctx.fill();
        }

        ctx.fillStyle = '#98ab90';
        ctx.fillRect(0, GROUND_Y + 20, W, 26);
    }

    // ---------- Отрисовка домиков/заборов слева и справа ----------
    function drawRoofs() {
        ctx.save();
        ctx.fillStyle = '#6d3d2b';
        ctx.beginPath();
        ctx.moveTo(10, 138);
        ctx.lineTo(165, 138);
        ctx.lineTo(150, 165);
        ctx.lineTo(10, 165);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = '#7d4b37';
        ctx.fillRect(60, 165, 8, 48);
        ctx.fillRect(125, 165, 8, 48);

        ctx.fillStyle = '#6d3d2b';
        ctx.beginPath();
        ctx.moveTo(10, 224);
        ctx.lineTo(165, 224);
        ctx.lineTo(150, 252);
        ctx.lineTo(10, 252);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = '#7d4b37';
        ctx.fillRect(45, 252, 8, 55);
        ctx.fillRect(115, 252, 8, 55);

        const rx = W;
        ctx.fillStyle = '#6d3d2b';
        ctx.beginPath();
        ctx.moveTo(rx - 10, 138);
        ctx.lineTo(rx - 165, 138);
        ctx.lineTo(rx - 150, 165);
        ctx.lineTo(rx - 10, 165);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = '#7d4b37';
        ctx.fillRect(rx - 68, 165, 8, 48);
        ctx.fillRect(rx - 133, 165, 8, 48);

        ctx.fillStyle = '#6d3d2b';
        ctx.beginPath();
        ctx.moveTo(rx - 10, 224);
        ctx.lineTo(rx - 165, 224);
        ctx.lineTo(rx - 150, 252);
        ctx.lineTo(rx - 10, 252);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = '#7d4b37';
        ctx.fillRect(rx - 53, 252, 8, 55);
        ctx.fillRect(rx - 123, 252, 8, 55);
        ctx.restore();
    }

    // ---------- Отрисовка курицы ----------
    function drawHen(hen) {
        const x = hen.x;
        const y = hen.y;
        const dir = hen.dir;

        ctx.save();
        ctx.translate(x, y);
        ctx.scale(dir, 1);

        ctx.fillStyle = '#f2f5ef';
        ctx.strokeStyle = '#2a3329';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.ellipse(0, 0, 22, 15, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(14, -12, 10, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#c24530';
        ctx.beginPath();
        ctx.arc(12, -22, 4, 0, Math.PI * 2);
        ctx.arc(17, -21, 4, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#e0a52b';
        ctx.beginPath();
        ctx.moveTo(23, -13);
        ctx.lineTo(31, -10);
        ctx.lineTo(23, -7);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = '#1e261e';
        ctx.beginPath();
        ctx.arc(17, -14, 2.2, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#e6ebe2';
        ctx.beginPath();
        ctx.moveTo(-18, -4);
        ctx.lineTo(-32, -12);
        ctx.lineTo(-26, 0);
        ctx.lineTo(-32, 8);
        ctx.lineTo(-18, 6);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        ctx.strokeStyle = '#c27c27';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(-4, 14); ctx.lineTo(-4, 24);
        ctx.moveTo(-4, 24); ctx.lineTo(-9, 27);
        ctx.moveTo(-4, 24); ctx.lineTo(1, 27);
        ctx.moveTo(6, 14); ctx.lineTo(6, 24);
        ctx.moveTo(6, 24); ctx.lineTo(1, 27);
        ctx.moveTo(6, 24); ctx.lineTo(11, 27);
        ctx.stroke();

        ctx.restore();
    }

    // ---------- Отрисовка Зайца ----------
    function drawHare() {
        const jump = Math.sin(harePhase * 2) * 6;
        const hx = 92;
        const hy = 78 + jump;

        ctx.save();
        ctx.translate(hx, hy);

        ctx.fillStyle = '#e8ece4';
        ctx.strokeStyle = '#232b22';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.ellipse(0, 10, 18, 22, 0.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(12, -10, 12, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.beginPath();
        ctx.ellipse(5, -34, 4.5, 15, -0.25, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.ellipse(15, -33, 4.5, 15, 0.15, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#1e261e';
        ctx.beginPath();
        ctx.arc(16, -12, 2.2, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#b54b3a';
        ctx.beginPath();
        ctx.arc(24, -8, 2.5, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = '#232b22';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(-8, 28);
        ctx.lineTo(-14, 38 + Math.sin(harePhase * 4) * 4);
        ctx.moveTo(6, 28);
        ctx.lineTo(12, 38 - Math.sin(harePhase * 4) * 4);
        ctx.stroke();

        ctx.restore();
    }

    // ---------- Отрисовка Волка ----------
    function drawWolf() {
        const x = wolfX;
        const y = BASKET_Y;
        const step = Math.sin(wolfRunPhase) * 5;

        ctx.save();
        ctx.translate(x, y);

        ctx.fillStyle = 'rgba(40, 55, 40, 0.22)';
        ctx.beginPath();
        ctx.ellipse(0, 22, 38, 9, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = '#1d251d';
        ctx.lineWidth = 6;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-8, 4);
        ctx.lineTo(-14 - step, 22);
        ctx.moveTo(8, 4);
        ctx.lineTo(14 + step, 22);
        ctx.stroke();

        ctx.fillStyle = '#2b332a';
        ctx.strokeStyle = '#1d251d';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(-2, -14, 20, 25, -0.1, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#e9ede6';
        ctx.beginPath();
        ctx.ellipse(2, -16, 10, 16, 0.05, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#2b332a';
        ctx.beginPath();
        ctx.ellipse(2, -42, 17, 15, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.beginPath();
        ctx.moveTo(-10, -52);
        ctx.lineTo(-20, -68);
        ctx.lineTo(-2, -56);
        ctx.closePath();
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(8, -54);
        ctx.lineTo(16, -70);
        ctx.lineTo(16, -50);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = '#e9ede6';
        ctx.beginPath();
        ctx.ellipse(16, -38, 12, 7, 0.15, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#1d251d';
        ctx.beginPath();
        ctx.arc(26, -39, 4, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(-2, -46, 5.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(9, -46, 5.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#1d251d';
        ctx.beginPath();
        ctx.arc(0, -46, 2.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(11, -46, 2.5, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = catchFlash > 0 ? '#f3d15c' : '#d9b23c';
        ctx.strokeStyle = '#1d251d';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(18, -26);
        ctx.lineTo(44, -26);
        ctx.lineTo(38, 2);
        ctx.lineTo(24, 2);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(21, -14);
        ctx.lineTo(41, -14);
        ctx.moveTo(23, -2);
        ctx.lineTo(39, -2);
        ctx.stroke();

        ctx.restore();
    }

    // ---------- Отрисовка яиц ----------
    function drawEggs() {
        eggs.forEach(egg => {
            const laneX = LANE_X[egg.lane];
            const progress = Math.min(1, Math.max(0, (egg.y - egg.henY) / 90));
            const x = egg.henX + (laneX - egg.henX) * progress;
            const y = egg.y;

            ctx.save();
            ctx.strokeStyle = 'rgba(60, 85, 60, 0.12)';
            ctx.setLineDash([5, 7]);
            ctx.beginPath();
            ctx.moveTo(laneX, 140);
            ctx.lineTo(laneX, GROUND_Y);
            ctx.stroke();
            ctx.restore();

            ctx.save();
            ctx.translate(x, y);
            ctx.rotate(Math.sin(egg.wobble) * 0.12);

            ctx.fillStyle = egg.golden ? '#f2c94c' : '#f7f8f2';
            ctx.strokeStyle = '#222b22';
            ctx.lineWidth = 2.5;
            ctx.beginPath();
            ctx.ellipse(0, 0, 11, 15, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();

            ctx.fillStyle = 'rgba(255,255,255,0.75)';
            ctx.beginPath();
            ctx.ellipse(-3, -4, 3, 5, -0.4, 0, Math.PI * 2);
            ctx.fill();

            ctx.restore();
        });
    }

    // ---------- Индикаторы жизней ----------
    function drawLives() {
        ctx.save();
        for (let i = 0; i < 3; i++) {
            const x = W - 36 - i * 22;
            const y = 42;
            ctx.fillStyle = i < lives ? '#2b332a' : 'rgba(43, 51, 42, 0.22)';
            ctx.beginPath();
            ctx.ellipse(x, y, 7, 10, 0, 0, Math.PI * 2);
            ctx.fill();
        }
        ctx.restore();
    }

    // ---------- Отрисовка оверлеев ----------
    function drawOverlay(title, subtitle) {
        ctx.fillStyle = 'rgba(197, 209, 190, 0.86)';
        ctx.fillRect(0, 0, W, H);

        ctx.fillStyle = '#1e281e';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = 'bold 44px "Roboto", Arial, sans-serif';
        ctx.fillText(title, W / 2, H / 2 - (subtitle ? 34 : 0));

        if (subtitle) {
            ctx.font = 'bold 22px "Roboto", Arial, sans-serif';
            ctx.fillStyle = '#354434';
            ctx.fillText(subtitle, W / 2, H / 2 + 26);
        }
    }

    // ---------- Главная отрисовка ----------
    function draw() {
        drawLCDBackground();
        drawRoofs();

        HENS.forEach(drawHen);
        drawHare();
        drawEggs();
        drawWolf();

        drawScore();
        drawLives();

        if (missFlash > 0) {
            ctx.fillStyle = `rgba(180, 40, 40, ${missFlash / 900})`;
            ctx.fillRect(0, 0, W, H);
        }

        if (gameState === 'idle') {
            drawOverlay('НУ, ПОГОДИ!', 'Нажмите СТАРТ или кнопку для старта');
        } else if (gameState === 'paused') {
            drawOverlay('ПАУЗА', 'Нажмите СТАРТ для продолжения');
        } else if (gameState === 'gameover') {
            drawOverlay('ИГРА ОКОНЧЕНА', `Очки: ${score} • Нажмите СТАРТ`);
        }
        // При gameState === 'reward' оверлей не рисуем — модальное окно перекрывает экран
    }

    // ---------- Игровой цикл ----------
    function loop(timestamp) {
        if (!lastFrameTime) lastFrameTime = timestamp;
        const dt = Math.min(timestamp - lastFrameTime, 50);
        lastFrameTime = timestamp;

        if (isVisible) {
            update(dt);
            draw();
        }

        animationId = requestAnimationFrame(loop);
    }

    // ---------- Управление ----------
    function moveWolf(dir) {
        if (gameState === 'idle' || gameState === 'gameover') {
            startGame();
            return;
        }
        if (gameState !== 'running') return;
        wolfTargetLane = Math.max(0, Math.min(LANES - 1, wolfTargetLane + dir));
        beep(320, 0.03, 'square', 0.04);
    }

    document.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowLeft' || e.key === 'ArrowLeft' || e.key === 'ArrowLeft') {
            if (document.getElementById('game').getBoundingClientRect().top < window.innerHeight) {
                e.preventDefault();
                moveWolf(-0);
            }
        } else if (e.key === 'ArrowRight' || e.key === 'ArrowRight' || e.key === 'ArrowRight') {
            if (document.getElementById('game').getBoundingClientRect().top < window.innerHeight) {
                e.preventDefault();
                moveWolf(0);
            }
        } else if (e.key === ' ' || e.key === 'Enter') {
            if (document.activeElement === document.body) {
                e.preventDefault();
                toggleScreen();
            }
        }
    });

    if (btnLeft) btnLeft.addEventListener('click', () => moveWolf(-1));
    if (btnRight) btnRight.addEventListener('click', () => moveWolf(1));
    if (btnRight2) btnRight2.addEventListener('click', () => moveWolf(1));
    if (btnStartRight) {
        btnStartRight.addEventListener('click', () => {
            if (gameState === 'running' || gameState === 'paused') {
                moveWolf(-1);
            } else {
                startGame();
            }
        });
    }

    let touchStartX = null;
    canvas.addEventListener('touchstart', (e) => {
        touchStartX = e.touches[0].clientX;
    }, { passive: true });

    canvas.addEventListener('touchend', (e) => {
        if (touchStartX === null) return;
        const diff = e.changedTouches[0].clientX - touchStartX;
        if (Math.abs(diff) > 24) {
            moveWolf(diff > 0 ? 1 : -1);
        } else if (gameState === 'idle' || gameState === 'gameover') {
            startGame();
        }
        touchStartX = null;
    }, { passive: true });

    function toggleScreen() {
        if (gameState === 'reward') return;
        if (gameState === 'idle' || gameState === 'gameover') {
            startGame();
        } else if (gameState === 'running') {
            gameState = 'paused';
            beep(330, 0.08);
        } else if (gameState === 'paused') {
            gameState = 'running';
            lastFrameTime = 0;
            beep(440, 0.08);
        }
    }

    if (btnScreen) btnScreen.addEventListener('click', toggleScreen);
    canvas.addEventListener('click', () => {
        if (gameState === 'idle' || gameState === 'gameover') {
            startGame();
        }
    });

    function setMode(mode) {
        currentMode = mode;
        if (btnGameA) btnGameA.classList.toggle('active', mode === 'A');
        if (btnGameB) btnGameB.classList.toggle('active', mode === 'B');
        updateHUD();
        if (gameState === 'running' || gameState === 'paused') {
            startGame();
        }
    }

    if (btnGameA) btnGameA.addEventListener('click', () => setMode('A'));
    if (btnGameB) btnGameB.addEventListener('click', () => setMode('B'));

    if (btnSound) {
        btnSound.addEventListener('click', () => {
            soundEnabled = !soundEnabled;
            btnSound.classList.toggle('muted', !soundEnabled);
            if (soundEnabled) beep(660, 0.08);
        });
    }

    // ---------- Старт / Game Over ----------
    function startGame() {
        const cfg = DIFFICULTY[currentMode];
        score = 0;
        lives = 3;
        level = 1;
        eggs = [];
        wolfTargetLane = 1;
        wolfX = LANE_X[1];
        wolfRunPhase = 0;
        lastSpawnTime = 0;
        spawnInterval = cfg.spawnBase;
        eggSpeed = cfg.speedBase;
        catchFlash = 0;
        missFlash = 0;
        gameState = 'running';
        shownRewards.clear();

        // На случай, если модалка была открыта
        if (rewardModal) {
            rewardModal.classList.remove('reward-modal--open');
            rewardModal.setAttribute('aria-hidden', 'true');
        }
        document.body.classList.remove('modal-open');
        if (rewardVideo) {
            rewardVideo.pause();
            rewardVideo.currentTime = 0;
        }

        updateHUD();
        playStartSound();

        if (!animationId) {
            lastFrameTime = 0;
            animationId = requestAnimationFrame(loop);
        }
    }

    function gameOver() {
        gameState = 'gameover';
        updateHUD();
        playGameOverSound();
        draw();
    }

    // ---------- Пауза при уходе со страницы / скролле ----------
    const gameSection = document.getElementById('game');
    if ('IntersectionObserver' in window && gameSection) {
        const io = new IntersectionObserver((entries) => {
            entries.forEach(entry => {
                isVisible = entry.isIntersecting;
                if (!isVisible && gameState === 'running') {
                    gameState = 'paused';
                }
            });
        }, { threshold: 0.15 });
        io.observe(gameSection);
    }

            // ---------- Управление клавиатурой (независимо от раскладки) ----------
    function isTypingTarget(target) {
        if (!target) return false;
        const tag = target.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
        if (target.isContentEditable) return true;
        return false;
    }

    function isGameInViewport() {
        const gameSection = document.getElementById('game');
        if (!gameSection) return false;
        const rect = gameSection.getBoundingClientRect();
        return rect.top < window.innerHeight && rect.bottom > 0;
    }

        // ---------- Переключение фокуса: форма ↔ игра ----------
        document.addEventListener('focusin', (e) => {
            const tag = e.target && e.target.tagName;
            if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (e.target && e.target.isContentEditable)) {
                isFormFocused = true;
            }
        });
    
        document.addEventListener('focusout', (e) => {
            const tag = e.target && e.target.tagName;
            if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (e.target && e.target.isContentEditable)) {
                isFormFocused = false;
            }
        });
    
            // ---------- Управление клавиатурой: только стрелки ----------
    document.addEventListener('keydown', (e) => {
        // Если фокус в поле ввода — не вмешиваемся
        const tag = e.target && e.target.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (e.target && e.target.isContentEditable)) {
            return;
        }

        if (e.code === 'ArrowLeft') {
            if (document.getElementById('game').getBoundingClientRect().top < window.innerHeight) {
                e.preventDefault();
                moveWolf(-1);
            }
        } else if (e.code === 'ArrowRight') {
            if (document.getElementById('game').getBoundingClientRect().top < window.innerHeight) {
                e.preventDefault();
                moveWolf(1);
            }
        } else if (e.code === 'Space' || e.code === 'Enter') {
            if (document.activeElement === document.body) {
                e.preventDefault();
                toggleScreen();
            }
        }
    });

    // ---------- Инициализация ----------
    setMode('A');
    updateHUD();
    draw();
    animationId = requestAnimationFrame(loop);
})();
