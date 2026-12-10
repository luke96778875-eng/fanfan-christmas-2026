/**
 * 3D Particle Christmas Tree with Orbiting Polaroids + Webcam Hand-Gesture Lottery
 * - No hand: dreamy slow rotation
 * - Open palm (张开手): high-speed glowing lottery spin
 * - Closed fist (握拳): randomly draws a Polaroid with stardust burst & center-stage reveal
 * - Supports live webcam via MediaPipe Hands (with PiP skeleton overlay) + manual button controls
 */
(() => {
  class ParticleTreeExperience {
    constructor() {
      this.canvas = document.getElementById('particleTreeCanvas');
      if (!this.canvas) return;
      this.ctx = this.canvas.getContext('2d');

      this.stageEl = document.getElementById('ptStage');
      this.statusBadge = document.getElementById('ptStatusBadge');
      this.statusText = document.getElementById('ptStatusText');
      this.camBtn = document.getElementById('ptCamBtn');
      this.spinBtn = document.getElementById('ptSpinBtn');
      this.drawBtn = document.getElementById('ptDrawBtn');

      // PiP camera elements
      this.pipWrap = document.getElementById('ptPipWrap');
      this.videoEl = document.getElementById('ptCamVideo');
      this.overlayCanvas = document.getElementById('ptCamOverlay');
      this.overlayCtx = this.overlayCanvas ? this.overlayCanvas.getContext('2d') : null;

      // Revealed Polaroid card overlay
      this.revealOverlay = document.getElementById('ptRevealOverlay');
      this.revealImg = document.getElementById('ptRevealImg');
      this.revealCaption = document.getElementById('ptRevealCaption');
      this.revealCloseBtn = document.getElementById('ptRevealClose');
      this.revealZoomBtn = document.getElementById('ptRevealZoom');
      this.revealAgainBtn = document.getElementById('ptRevealAgain');

      // Data
      this.photos = [];
      this.loadedThumbs = [];
      this.lastDrawnId = null;
      this.currentDrawnPhoto = null;

      // 3D scene state
      this.width = 960;
      this.height = 560;
      this.dpr = Math.min(window.devicePixelRatio || 1, 2);
      this.angle = 0;
      this.angularVel = 0.35;
      this.targetVel = 0.35;
      this.time = 0;

      // Particles & 3D Orbiting Polaroids
      this.particles = [];
      this.orbitCards = [];
      this.burstParticles = [];
      this.snowBg = [];

      // Gesture state
      this.camActive = false;
      this.camStream = null;
      this.handsInstance = null;
      this.gestureHistory = [];
      this.currentGesture = 'none'; // 'none' | 'open' | 'fist'
      this.manualSpin = false;
      this.lastDrawTimestamp = 0;
      this.fistConsumed = false; // prevents repeated draws while holding same fist

      // Visibility optimization
      this.inView = false;
      this.rafId = null;
      this.lastFrameTime = 0;

      this._buildTreeParticles();
      this._bindUI();
      this._resize();

      this._ro = new ResizeObserver(() => this._resize());
      this._ro.observe(this.stageEl);

      this._io = new IntersectionObserver(
        (entries) => {
          const visible = entries[0] && entries[0].isIntersecting;
          if (visible && !this.inView) {
            this.inView = true;
            this.lastFrameTime = performance.now();
            this._loop(this.lastFrameTime);
          } else if (!visible && this.inView) {
            this.inView = false;
            if (this.rafId) cancelAnimationFrame(this.rafId);
          }
        },
        { threshold: 0.05 }
      );
      this._io.observe(this.stageEl);
    }

    setPhotos(photoList, openLightboxFn) {
      this.openLightboxFn = openLightboxFn;
      const captioned = photoList.filter((p) => p.caption);
      this.photos = captioned.length ? captioned : photoList;
      this._buildOrbitPolaroids();
    }

    _resize() {
      const rect = this.stageEl.getBoundingClientRect();
      if (rect.width < 100) return;
      this.width = Math.round(rect.width);
      this.height = Math.round(rect.height);
      this.canvas.width = Math.round(this.width * this.dpr);
      this.canvas.height = Math.round(this.height * this.dpr);
      this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    }

    _buildTreeParticles() {
      this.particles = [];
      const count = 920;
      const treeH = 380;
      const maxR = 165;

      for (let i = 0; i < count; i++) {
        // t = 0 at top apex, 1 at base
        const t = Math.pow(Math.random(), 0.72);
        const y = -treeH * 0.52 + t * treeH;
        const spiralTurns = 7.5;
        const baseTheta = t * spiralTurns * Math.PI * 2 + (Math.random() - 0.5) * 0.95;
        const radiusJitter = 0.68 + Math.random() * 0.42;
        const r = Math.max(4, t * maxR * radiusJitter);

        const roll = Math.random();
        let color;
        let size;
        if (roll < 0.52) {
          // Lush emerald pine glow
          color = Math.random() < 0.5 ? '#34d399' : '#10b981';
          size = 1.6 + Math.random() * 2.1;
        } else if (roll < 0.82) {
          // Warm champagne gold fairy lights
          color = Math.random() < 0.5 ? '#ffe6a3' : '#f4c97a';
          size = 1.8 + Math.random() * 2.6;
        } else if (roll < 0.94) {
          // Festive holly crimson baubles
          color = '#ff6b6b';
          size = 2.4 + Math.random() * 2.4;
        } else {
          // Pure snow-starlight white sparkles
          color = '#ffffff';
          size = 1.6 + Math.random() * 2.2;
        }

        this.particles.push({
          y,
          r,
          theta: baseTheta,
          size,
          color,
          phase: Math.random() * Math.PI * 2,
          twinkleSpeed: 1.8 + Math.random() * 3.2
        });
      }

      // Soft ambient snow particles floating around the 3D tree
      this.snowBg = [];
      for (let i = 0; i < 65; i++) {
        this.snowBg.push({
          x: Math.random(),
          y: Math.random(),
          r: 0.8 + Math.random() * 1.8,
          vy: 0.015 + Math.random() * 0.03,
          drift: Math.random() * Math.PI * 2
        });
      }
    }

    _buildOrbitPolaroids() {
      this.orbitCards = [];
      if (!this.photos.length) return;

      // Pick 28 evenly spread photos to orbit as glowing mini Polaroids inside/around the tree
      const totalOrbit = Math.min(28, this.photos.length);
      const step = this.photos.length / totalOrbit;
      const treeH = 340;
      const maxR = 178;

      for (let i = 0; i < totalOrbit; i++) {
        const photo = this.photos[Math.floor(i * step) % this.photos.length];
        const t = 0.14 + (i / totalOrbit) * 0.82; // from near top to bottom
        const y = -treeH * 0.5 + t * treeH;
        const r = 34 + t * maxR;
        const theta = i * 2.39996; // golden angle spiral for balanced 3D coverage

        const img = new Image();
        img.src = photo.thumb;

        this.orbitCards.push({
          photo,
          img,
          y,
          r,
          theta,
          tilt: (Math.random() - 0.5) * 0.24,
          bobPhase: Math.random() * Math.PI * 2
        });
      }
    }

    _bindUI() {
      if (this.camBtn) {
        this.camBtn.addEventListener('click', () => {
          if (this.camActive) this.stopCamera();
          else this.startCamera();
        });
      }

      // Interactive manual fallback: hold to spin fast like Open Palm
      if (this.spinBtn) {
        const startSpin = (e) => {
          e.preventDefault();
          this.manualSpin = true;
          this._hideReveal();
          this._updateStatus('open', '🖐 极速旋转抽奖中… 松手或点「握拳抽取」停下！');
        };
        const stopSpin = () => {
          if (!this.manualSpin) return;
          this.manualSpin = false;
          if (this.currentGesture === 'none') {
            this._updateStatus('none', '✨ 默认慢速旋转 · 可开启摄像头或长按按钮抽奖');
          }
        };
        this.spinBtn.addEventListener('mousedown', startSpin);
        this.spinBtn.addEventListener('touchstart', startSpin, { passive: false });
        window.addEventListener('mouseup', stopSpin);
        window.addEventListener('touchend', stopSpin);
      }

      if (this.drawBtn) {
        this.drawBtn.addEventListener('click', () => {
          this.triggerDraw();
        });
      }

      if (this.revealCloseBtn) {
        this.revealCloseBtn.addEventListener('click', () => this._hideReveal());
      }
      if (this.revealAgainBtn) {
        this.revealAgainBtn.addEventListener('click', () => {
          this._hideReveal();
          this.angularVel = Math.max(this.angularVel, 3.6);
          setTimeout(() => this.triggerDraw(), 420);
        });
      }
      if (this.revealZoomBtn) {
        this.revealZoomBtn.addEventListener('click', () => {
          if (this.currentDrawnPhoto && this.openLightboxFn) {
            const idx = this.photos.findIndex((p) => p.id === this.currentDrawnPhoto.id);
            this.openLightboxFn(this.photos, Math.max(0, idx));
          }
        });
      }
    }

    _updateStatus(mode, text) {
      if (this.statusBadge) {
        this.statusBadge.dataset.mode = mode;
      }
      if (this.statusText) {
        this.statusText.textContent = text;
      }
    }

    /* ==================== Draw Random Polaroid with Golden Stardust Burst ==================== */
    triggerDraw() {
      if (!this.photos.length) return;
      const now = performance.now();
      if (now - this.lastDrawTimestamp < 700) return;
      this.lastDrawTimestamp = now;

      let pick = this.photos[Math.floor(Math.random() * this.photos.length)];
      if (this.photos.length > 1 && pick.id === this.lastDrawnId) {
        pick = this.photos[(this.photos.indexOf(pick) + 1) % this.photos.length];
      }
      this.lastDrawnId = pick.id;
      this.currentDrawnPhoto = pick;

      // Golden starburst explosion from tree center
      const cx = this.width / 2;
      const cy = this.height * 0.52;
      for (let i = 0; i < 70; i++) {
        const ang = Math.random() * Math.PI * 2;
        const spd = 90 + Math.random() * 260;
        this.burstParticles.push({
          x: cx,
          y: cy,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd - 40,
          r: 2 + Math.random() * 3.5,
          color: Math.random() < 0.6 ? '#ffe6a3' : Math.random() < 0.8 ? '#ffffff' : '#ff8587',
          alpha: 1,
          life: 0.9 + Math.random() * 0.6
        });
      }

      // Show Polaroid reveal card
      this.revealImg.src = pick.src;
      this.revealCaption.textContent = pick.caption || `照片 #${String(pick.id).padStart(3, '0')}`;
      this.revealOverlay.classList.remove('hidden');
      // Re-trigger pop animation
      this.revealOverlay.classList.remove('pop-in');
      void this.revealOverlay.offsetWidth;
      this.revealOverlay.classList.add('pop-in');

      this._updateStatus('fist', `✊ 握拳抽出回忆：${pick.caption || '#' + pick.id}`);
    }

    _hideReveal() {
      if (this.revealOverlay) {
        this.revealOverlay.classList.add('hidden');
      }
    }

    /* ==================== Webcam + MediaPipe Hands ==================== */
    async _loadMediaPipeScript() {
      if (window.Hands) return;
      await new Promise((resolve, reject) => {
        const s = document.createElement('script');
        s.src = 'https://cdn.jsdelivr.net/npm/@mediapipe/hands@0.4.1675469240/hands.min.js';
        s.crossOrigin = 'anonymous';
        s.onload = resolve;
        s.onerror = () => reject(new Error('无法加载手势识别库，请检查网络'));
        document.head.appendChild(s);
      });
    }

    async startCamera() {
      if (this.camActive) return;
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        this._updateStatus('none', '⚠️ 当前浏览器不支持摄像头，可使用下方按钮互动');
        return;
      }

      this.camBtn.disabled = true;
      this.camBtn.textContent = '⏳ 正在启动摄像头与手势模型...';

      try {
        await this._loadMediaPipeScript();

        this.camStream = await navigator.mediaDevices.getUserMedia({
          video: { width: 320, height: 240, facingMode: 'user' },
          audio: false
        });
        this.videoEl.srcObject = this.camStream;
        await this.videoEl.play();

        if (!this.handsInstance) {
          this.handsInstance = new window.Hands({
            locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/hands@0.4.1675469240/${file}`
          });
          this.handsInstance.setOptions({
            maxNumHands: 1,
            modelComplexity: 0,
            minDetectionConfidence: 0.65,
            minTrackingConfidence: 0.6
          });
          this.handsInstance.onResults((res) => this._onHandResults(res));
        }

        this.camActive = true;
        this.pipWrap.classList.remove('hidden');
        this.camBtn.disabled = false;
        this.camBtn.textContent = '📷 关闭摄像头手势';
        this.camBtn.classList.add('active');
        this._updateStatus('none', '📷 摄像头已开启 · 张开手快速转，握拳抽拍立得');

        this._pumpCameraFrame();
      } catch (err) {
        console.error('Camera / MediaPipe init failed:', err);
        this.camBtn.disabled = false;
        this.camBtn.textContent = '📷 开启摄像头手势';
        this._updateStatus('none', '⚠️ 未获取到摄像头权限（可使用下方按钮体验互动）');
      }
    }

    stopCamera() {
      this.camActive = false;
      this.currentGesture = 'none';
      this.gestureHistory = [];
      if (this.camStream) {
        this.camStream.getTracks().forEach((t) => t.stop());
        this.camStream = null;
      }
      if (this.videoEl) this.videoEl.srcObject = null;
      if (this.pipWrap) this.pipWrap.classList.add('hidden');
      if (this.camBtn) {
        this.camBtn.textContent = '📷 开启摄像头手势';
        this.camBtn.classList.remove('active');
      }
      this._updateStatus('none', '✨ 默认慢速旋转 · 可开启摄像头或用下方按钮互动');
    }

    async _pumpCameraFrame() {
      if (!this.camActive) return;
      if (this.videoEl.readyState >= 2 && this.handsInstance) {
        try {
          await this.handsInstance.send({ image: this.videoEl });
        } catch {}
      }
      if (this.camActive) {
        setTimeout(() => this._pumpCameraFrame(), 65); // ~15fps gesture tracking = super smooth & low CPU
      }
    }

    _classifyHand(lm) {
      const dist = (a, b) => Math.hypot(lm[a].x - lm[b].x, lm[a].y - lm[b].y);
      const palmSize = Math.max(0.05, dist(0, 9));

      // Check 4 main fingers: tip vs PIP distance from wrist (0)
      const fingerPairs = [
        [8, 6],   // index
        [12, 10], // middle
        [16, 14], // ring
        [20, 18]  // pinky
      ];
      let extended = 0;
      for (const [tip, pip] of fingerPairs) {
        if (dist(0, tip) > dist(0, pip) * 1.12) {
          extended++;
        }
      }

      // Thumb check: tip (4) away from pinky base (17)
      const thumbOpen = dist(4, 17) > palmSize * 0.92;
      if (thumbOpen) extended++;

      if (extended >= 4) return 'open';
      if (extended <= 1) return 'fist';
      return 'neutral';
    }

    _onHandResults(results) {
      // Draw hand skeleton overlay on PiP canvas
      if (this.overlayCtx && this.overlayCanvas) {
        const ow = this.overlayCanvas.width;
        const oh = this.overlayCanvas.height;
        this.overlayCtx.clearRect(0, 0, ow, oh);

        if (results.multiHandLandmarks && results.multiHandLandmarks.length > 0) {
          const lm = results.multiHandLandmarks[0];
          const rawGesture = this._classifyHand(lm);

          // Draw subtle glowing landmark dots & bones
          const color = rawGesture === 'open' ? '#ffe6a3' : rawGesture === 'fist' ? '#ff6b6b' : '#7ee8c0';
          this.overlayCtx.fillStyle = color;
          for (const pt of lm) {
            this.overlayCtx.beginPath();
            this.overlayCtx.arc(pt.x * ow, pt.y * oh, 3, 0, Math.PI * 2);
            this.overlayCtx.fill();
          }

          this._pushGesture(rawGesture);
        } else {
          this._pushGesture('none');
        }
      }
    }

    _pushGesture(g) {
      this.gestureHistory.push(g);
      if (this.gestureHistory.length > 4) this.gestureHistory.shift();

      // Majority vote across last 4 frames to prevent flicker
      const counts = {};
      for (const item of this.gestureHistory) counts[item] = (counts[item] || 0) + 1;
      let stable = 'none';
      let best = 0;
      for (const [k, v] of Object.entries(counts)) {
        if (v > best) {
          best = v;
          stable = k;
        }
      }

      if (stable === 'open') {
        this.currentGesture = 'open';
        this.fistConsumed = false;
        this._hideReveal();
        this._updateStatus('open', '🖐 检测到张开手掌 · 圣诞树极速旋转抽奖中！');
      } else if (stable === 'fist') {
        this.currentGesture = 'fist';
        if (!this.fistConsumed) {
          this.fistConsumed = true;
          this.triggerDraw();
        }
      } else if (stable === 'none') {
        this.currentGesture = 'none';
        this.fistConsumed = false;
        if (!this.manualSpin && this.revealOverlay.classList.contains('hidden')) {
          this._updateStatus('none', '📷 未检测到手 · 圣诞树默认慢速旋转');
        }
      }
    }

    /* ==================== 3D Render Loop ==================== */
    _loop(now) {
      if (!this.inView) return;
      const dt = Math.min(0.05, Math.max(0.001, (now - this.lastFrameTime) / 1000));
      this.lastFrameTime = now;
      this.time += dt;

      // Determine target rotation velocity based on gesture / manual spin
      const spinningFast = this.manualSpin || this.currentGesture === 'open';
      if (spinningFast) {
        this.targetVel = 4.6;
      } else if (!this.revealOverlay.classList.contains('hidden')) {
        this.targetVel = 0.14; // gentle dramatic slow-mo while admiring drawn Polaroid
      } else {
        this.targetVel = 0.35; // peaceful default rotation
      }

      // Smooth inertia easing
      const ease = spinningFast ? 3.8 : 2.2;
      this.angularVel += (this.targetVel - this.angularVel) * Math.min(1, dt * ease);
      this.angle += this.angularVel * dt;

      this._updateBurst(dt);
      this._draw(spinningFast);

      this.rafId = requestAnimationFrame((t) => this._loop(t));
    }

    _updateBurst(dt) {
      for (let i = this.burstParticles.length - 1; i >= 0; i--) {
        const b = this.burstParticles[i];
        b.vy += 180 * dt;
        b.vx *= Math.pow(0.45, dt);
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        b.life -= dt;
        b.alpha = Math.max(0, b.life);
        if (b.life <= 0) this.burstParticles.splice(i, 1);
      }
    }

    _draw(spinningFast) {
      const ctx = this.ctx;
      const w = this.width;
      const h = this.height;
      const cx = w * 0.5;
      const cy = h * 0.54;
      const fov = 560;
      const camZ = 480;
      const scaleFit = Math.min(1, w / 520, h / 480);

      ctx.clearRect(0, 0, w, h);

      // 1. Deep radial glow behind tree (intensifies during fast lottery spin!)
      const glowRadius = (spinningFast ? 290 : 230) * scaleFit;
      const bgGlow = ctx.createRadialGradient(cx, cy - 10, 10, cx, cy, glowRadius);
      bgGlow.addColorStop(0, spinningFast ? 'rgba(255, 218, 125, 0.28)' : 'rgba(244, 201, 122, 0.14)');
      bgGlow.addColorStop(0.5, spinningFast ? 'rgba(184, 50, 52, 0.14)' : 'rgba(28, 96, 68, 0.12)');
      bgGlow.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = bgGlow;
      ctx.fillRect(0, 0, w, h);

      // 2. Ambient background snowflakes
      ctx.fillStyle = 'rgba(255, 250, 242, 0.45)';
      for (const s of this.snowBg) {
        s.y = (s.y + s.vy * 0.016) % 1;
        const sx = ((s.x + Math.sin(this.time + s.drift) * 0.015 + 1) % 1) * w;
        const sy = s.y * h;
        ctx.beginPath();
        ctx.arc(sx, sy, s.r, 0, Math.PI * 2);
        ctx.fill();
      }

      // 3. Glowing base ring under the tree
      ctx.save();
      ctx.beginPath();
      ctx.ellipse(cx, cy + 195 * scaleFit, 150 * scaleFit, 22 * scaleFit, 0, 0, Math.PI * 2);
      const floorGrad = ctx.createRadialGradient(
        cx, cy + 195 * scaleFit, 10,
        cx, cy + 195 * scaleFit, 150 * scaleFit
      );
      floorGrad.addColorStop(0, spinningFast ? 'rgba(255, 224, 140, 0.34)' : 'rgba(244, 201, 122, 0.18)');
      floorGrad.addColorStop(1, 'rgba(244, 201, 122, 0)');
      ctx.fillStyle = floorGrad;
      ctx.fill();
      ctx.restore();

      // 4. Collect all 3D renderables (particles + orbiting Polaroids) and depth-sort by z!
      const renderList = [];

      for (const p of this.particles) {
        const th = p.theta + this.angle;
        const x3 = Math.cos(th) * p.r * scaleFit;
        const z3 = Math.sin(th) * p.r * scaleFit;
        const y3 = p.y * scaleFit;
        const proj = fov / (camZ + z3);
        renderList.push({
          kind: 'dot',
          z: z3,
          sx: cx + x3 * proj,
          sy: cy + y3 * proj,
          proj,
          p
        });
      }

      for (const card of this.orbitCards) {
        const th = card.theta + this.angle;
        const x3 = Math.cos(th) * card.r * scaleFit;
        const z3 = Math.sin(th) * card.r * scaleFit;
        const bob = Math.sin(this.time * 1.8 + card.bobPhase) * 4;
        const y3 = (card.y + bob) * scaleFit;
        const proj = fov / (camZ + z3);
        renderList.push({
          kind: 'card',
          z: z3,
          sx: cx + x3 * proj,
          sy: cy + y3 * proj,
          proj,
          card
        });
      }

      // Painter's algorithm: far (large z) to near (small z)
      renderList.sort((a, b) => b.z - a.z);

      for (const item of renderList) {
        if (item.kind === 'dot') {
          const { p, sx, sy, proj, z } = item;
          const depthAlpha = Math.max(0.22, Math.min(1, 1 - (z + 180) / 420));
          const twinkle = 0.65 + 0.35 * Math.sin(this.time * p.twinkleSpeed + p.phase);
          const rad = Math.max(0.9, p.size * proj * scaleFit);

          ctx.globalAlpha = depthAlpha * twinkle;
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(sx, sy, rad, 0, Math.PI * 2);
          ctx.fill();

          // Speed streak when spinning rapidly like a lottery!
          if (spinningFast && rad > 1.8) {
            ctx.strokeStyle = p.color;
            ctx.lineWidth = rad * 0.7;
            ctx.globalAlpha = depthAlpha * 0.35;
            ctx.beginPath();
            ctx.moveTo(sx, sy);
            ctx.lineTo(sx - this.angularVel * 2.4 * proj, sy);
            ctx.stroke();
          }
        } else {
          // Orbiting Mini Polaroid Card inside the Christmas tree!
          const { card, sx, sy, proj, z } = item;
          const depthAlpha = Math.max(0.35, Math.min(1, 1.08 - (z + 190) / 440));
          const cw = 40 * proj * scaleFit;
          const ch = 48 * proj * scaleFit;
          const pad = Math.max(2, cw * 0.08);

          ctx.save();
          ctx.globalAlpha = depthAlpha;
          ctx.translate(sx, sy);
          ctx.rotate(card.tilt);

          // Polaroid cream paper frame
          ctx.shadowColor = spinningFast ? 'rgba(255, 224, 140, 0.55)' : 'rgba(0, 0, 0, 0.45)';
          ctx.shadowBlur = spinningFast ? 12 : 6;
          ctx.fillStyle = '#fbf5ea';
          ctx.fillRect(-cw / 2, -ch / 2, cw, ch);

          // Photo thumbnail inside Polaroid
          ctx.shadowBlur = 0;
          if (card.img.complete && card.img.naturalWidth > 0) {
            const iw = cw - pad * 2;
            const ih = ch - pad * 3.4;
            ctx.drawImage(card.img, -cw / 2 + pad, -ch / 2 + pad, iw, ih);
          } else {
            ctx.fillStyle = '#2c2320';
            ctx.fillRect(-cw / 2 + pad, -ch / 2 + pad, cw - pad * 2, ch - pad * 3.4);
          }

          ctx.restore();
        }
      }

      ctx.globalAlpha = 1;

      // 5. Radiant 3D Star Topper at the apex of the particle tree
      const starY = cy - 210 * scaleFit;
      ctx.save();
      ctx.translate(cx, starY);
      const starPulse = 1 + Math.sin(this.time * (spinningFast ? 10 : 3.2)) * 0.14;
      ctx.scale(starPulse, starPulse);

      const starGlow = ctx.createRadialGradient(0, 0, 2, 0, 0, 34 * scaleFit);
      starGlow.addColorStop(0, 'rgba(255, 245, 200, 0.95)');
      starGlow.addColorStop(0.45, 'rgba(244, 201, 122, 0.45)');
      starGlow.addColorStop(1, 'rgba(244, 201, 122, 0)');
      ctx.fillStyle = starGlow;
      ctx.beginPath();
      ctx.arc(0, 0, 34 * scaleFit, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#fff5cc';
      ctx.beginPath();
      const spikes = 5;
      const outerR = 14 * scaleFit;
      const innerR = 6 * scaleFit;
      for (let i = 0; i < spikes * 2; i++) {
        const r = i % 2 === 0 ? outerR : innerR;
        const a = (i * Math.PI) / spikes - Math.PI / 2;
        if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
        else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      // 6. Golden Stardust Burst Particles (on Fist Draw!)
      for (const b of this.burstParticles) {
        ctx.globalAlpha = b.alpha;
        ctx.fillStyle = b.color;
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
  }

  window.ParticleTreeExperience = ParticleTreeExperience;
})();
