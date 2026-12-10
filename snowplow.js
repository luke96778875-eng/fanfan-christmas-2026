/**
 * Realistic Canvas Snowplow Bulldozer perched on top of large cards.
 * - Patrols BACK AND FORTH (pushes right & dumps off right edge, turns around, pushes left & dumps off left edge)
 * - Snow behind the bulldozer continuously and organically thickens back up in real time
 * - Snow pushed off either edge tumbles with gravity, breaks into soft feathered snow puffs,
 *   and smoothly dissolves into the background with zero visible canvas boundary
 */
(() => {
  class CardSnowplow {
    constructor(hostEl) {
      this.host = hostEl;
      this.canvas = document.createElement('canvas');
      this.canvas.className = 'snowplow-canvas';
      this.canvas.setAttribute('aria-hidden', 'true');
      this.host.appendChild(this.canvas);
      this.ctx = this.canvas.getContext('2d');

      // Generous invisible runway so falling snow fades to alpha 0 long before any edge
      this.marginX = 90;
      this.topSpace = 56;
      this.dropSpace = 150;
      this.height = this.topSpace + this.dropSpace;

      this.boxW = 0;
      this.width = 0;
      this.dpr = Math.min(window.devicePixelRatio || 1, 2);

      // 1D snow height field across [0 .. boxW] in 2px bins
      this.binSize = 2;
      this.bins = 0;
      this.snow = new Float32Array(0);
      this.targetSnow = new Float32Array(0);
      this.binRate = new Float32Array(0);

      // Bulldozer state (x is chassis center in box coordinates [0 .. boxW])
      this.x = 24;
      this.vx = 0;
      this.dir = 1; // 1 = facing/pushing right, -1 = facing/pushing left
      this.phase = 'push'; // 'push' | 'bite_back' | 'dump' | 'turn'
      this.phaseTimer = 0;
      this.biteTargetX = 0;
      this.bladeLoad = 0;
      this.trackOffset = 0;
      this.bladeLift = 0;
      this.engineTick = 0;

      // Particles: falling snow chunks & soft snow mist, plus exhaust puffs
      this.chunks = [];
      this.exhaust = [];
      this.active = false;
      this.rafId = null;
      this.lastTime = 0;

      this.resize();
      this.seedSnow(true);
      this.startLeg(1);

      this._ro = new ResizeObserver(() => this.resize());
      this._ro.observe(this.host);

      this._io = new IntersectionObserver(
        (entries) => {
          const visible = entries[0] && entries[0].isIntersecting;
          if (visible && !this.active) {
            this.active = true;
            this.lastTime = performance.now();
            this.loop(this.lastTime);
          } else if (!visible && this.active) {
            this.active = false;
            if (this.rafId) cancelAnimationFrame(this.rafId);
          }
        },
        { threshold: 0.05 }
      );
      this._io.observe(this.host);
    }

    resize() {
      const rect = this.host.getBoundingClientRect();
      if (rect.width < 80) return;
      const newBoxW = Math.round(rect.width);
      if (Math.abs(newBoxW - this.boxW) < 4) return;

      this.boxW = newBoxW;
      this.width = this.boxW + this.marginX * 2;
      this.canvas.width = Math.round(this.width * this.dpr);
      this.canvas.height = Math.round(this.height * this.dpr);
      this.canvas.style.width = `${this.width}px`;
      this.canvas.style.height = `${this.height}px`;
      this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

      const newBins = Math.max(10, Math.ceil(this.boxW / this.binSize));
      this.bins = newBins;
      this.snow = new Float32Array(newBins);
      this.targetSnow = new Float32Array(newBins);
      this.binRate = new Float32Array(newBins);
      this.seedSnow(true);
    }

    seedSnow(immediate = false) {
      const n = this.bins;
      if (!n) return;
      const p1 = Math.random() * 6.28;
      const p2 = Math.random() * 6.28;
      for (let i = 0; i < n; i++) {
        const t = i / (n - 1);
        const edgeFade =
          Math.sin(Math.min(1, t * 14) * (Math.PI / 2)) *
          Math.sin(Math.min(1, (1 - t) * 14) * (Math.PI / 2));
        const h =
          (13 +
            Math.sin(t * 9 + p1) * 3.4 +
            Math.cos(t * 21 + p2) * 1.9 +
            Math.sin(t * 43) * 0.7) *
          (0.35 + 0.65 * edgeFade);
        this.targetSnow[i] = Math.max(3.5, h);
        // Slightly varied natural snowfall thickening speed per bin
        this.binRate[i] = 0.75 + Math.sin(t * 17 + p1) * 0.2 + Math.random() * 0.25;
        if (immediate) this.snow[i] = this.targetSnow[i];
      }
    }

    startLeg(direction) {
      this.dir = direction;
      this.phase = 'push';
      this.phaseTimer = 0;
      this.bladeLoad = 0;
      this.bladeLift = 0;
      const step = Math.max(95, this.boxW * 0.3);
      if (this.dir === 1) {
        this.x = Math.max(18, Math.min(this.x, 32));
        this.biteTargetX = this.x + step;
      } else {
        this.x = Math.min(this.boxW - 18, Math.max(this.x, this.boxW - 32));
        this.biteTargetX = this.x - step;
      }
    }

    spawnSnowChunk(wx, wy, vx, vy, r, isMist = false) {
      if (this.chunks.length > 180) return;
      this.chunks.push({
        x: wx,
        y: wy,
        vx,
        vy,
        r,
        isMist,
        age: 0,
        maxAge: isMist ? 1.35 + Math.random() * 0.6 : 1.55 + Math.random() * 0.7,
        baseAlpha: isMist ? 0.32 + Math.random() * 0.16 : 0.78 + Math.random() * 0.2
      });
    }

    spawnExhaust(wx, wy) {
      if (this.exhaust.length > 26) return;
      this.exhaust.push({
        x: wx,
        y: wy,
        vx: -this.dir * (8 + Math.random() * 10),
        vy: -14 - Math.random() * 12,
        r: 2.2 + Math.random() * 1.6,
        alpha: 0.44
      });
    }

    update(dt) {
      if (!this.bins) return;
      this.engineTick += dt;

      const bladeOffset = 26 * this.dir;
      const prevBladeX = this.x + bladeOffset;

      // 1. CONTINUOUS NATURAL SNOW ACCUMULATION behind & away from the bulldozer!
      // Wherever the bulldozer has already passed, snow slowly thickens back up organically.
      const clearLeft = Math.min(this.x - 24, prevBladeX - 8);
      const clearRight = Math.max(this.x + 24, prevBladeX + 8);
      for (let i = 0; i < this.bins; i++) {
        const bx = i * this.binSize;
        if (bx >= clearLeft && bx <= clearRight) continue; // don't grow directly under tracks/blade
        if (this.snow[i] < this.targetSnow[i]) {
          // Smooth asymptotic thickening so cleared trail gradually builds back into fluffy snow
          const deficit = this.targetSnow[i] - this.snow[i];
          this.snow[i] += Math.min(deficit, (0.55 + deficit * 0.085) * this.binRate[i] * dt);
        }
      }

      // 2. Exhaust puffs under load
      if (
        (this.phase === 'push' || this.phase === 'dump') &&
        Math.random() < dt * (4 + this.bladeLoad * 0.04)
      ) {
        this.spawnExhaust(this.marginX + this.x + 11 * this.dir, this.topSpace - 27);
      }

      // 3. Bulldozer state machine (Back & Forth!)
      if (this.phase === 'push') {
        this.bladeLift += (0 - this.bladeLift) * Math.min(1, dt * 8);

        const loadFactor = Math.max(0.45, 1 - this.bladeLoad / 340);
        const speed = 50 * loadFactor;
        this.vx = speed * this.dir;
        this.x += this.vx * dt;
        this.trackOffset += this.vx * dt;

        const newBladeX = this.x + bladeOffset;
        const minX = Math.min(prevBladeX, newBladeX) - 3;
        const maxX = Math.max(prevBladeX, newBladeX) + 3;
        const startBin = Math.max(0, Math.floor(minX / this.binSize));
        const endBin = Math.min(this.bins - 1, Math.ceil(maxX / this.binSize));

        for (let b = startBin; b <= endBin; b++) {
          const residual = 1.3;
          if (this.snow[b] > residual) {
            const scooped = this.snow[b] - residual;
            this.snow[b] = residual;
            this.bladeLoad += scooped * 0.88;

            if (Math.random() < 0.2) {
              this.spawnSnowChunk(
                this.marginX + b * this.binSize + 4 * this.dir,
                this.topSpace - Math.min(22, 6 + this.bladeLoad * 0.09),
                this.dir * (10 + Math.random() * 20),
                -14 - Math.random() * 20,
                1.8 + Math.random() * 2.0,
                false
              );
            }
          }
        }

        // Check edge reached or bite checkpoint reached
        const hitRightEdge = this.dir === 1 && newBladeX >= this.boxW - 4;
        const hitLeftEdge = this.dir === -1 && newBladeX <= 4;

        if (hitRightEdge || hitLeftEdge) {
          this.phase = 'dump';
          this.phaseTimer = 0;
        } else if (
          (this.dir === 1 && newBladeX >= this.biteTargetX && this.biteTargetX < this.boxW - 48) ||
          (this.dir === -1 && newBladeX <= this.biteTargetX && this.biteTargetX > 48)
        ) {
          this.depositMoundAhead(newBladeX + 10 * this.dir);
          this.phase = 'bite_back';
          this.phaseTimer = 0;
        }
      } else if (this.phase === 'bite_back') {
        // Brief reverse & re-push ("一点一点推")
        this.phaseTimer += dt;
        if (this.phaseTimer < 0.2) {
          this.vx = 0;
        } else if (this.phaseTimer < 0.65) {
          this.bladeLift += (0.35 - this.bladeLift) * Math.min(1, dt * 8);
          this.vx = -32 * this.dir;
          this.x += this.vx * dt;
          this.trackOffset += this.vx * dt;
        } else if (this.phaseTimer < 0.85) {
          this.vx = 0;
          this.bladeLift += (0 - this.bladeLift) * Math.min(1, dt * 10);
        } else {
          this.phase = 'push';
          const step = Math.max(100, this.boxW * 0.32);
          this.biteTargetX =
            this.dir === 1
              ? Math.min(this.boxW + 10, this.biteTargetX + step)
              : Math.max(-10, this.biteTargetX - step);
        }
      } else if (this.phase === 'dump') {
        // Push the accumulated snow pile gently over the edge so it cascades & dissolves!
        this.phaseTimer += dt;
        const edgeX = this.dir === 1 ? this.boxW : 0;
        const targetBladeX = edgeX + 4 * this.dir;
        const curBladeX = this.x + bladeOffset;

        if ((this.dir === 1 && curBladeX < targetBladeX) || (this.dir === -1 && curBladeX > targetBladeX)) {
          this.vx = 24 * this.dir;
          this.x += this.vx * dt;
          this.trackOffset += this.vx * dt;
        } else {
          this.vx = 0;
        }

        const spillRate = Math.min(this.bladeLoad, 165 * dt);
        if (spillRate > 0.2) {
          this.bladeLoad = Math.max(0, this.bladeLoad - spillRate);
          const count = Math.max(1, Math.round(spillRate * 0.45));
          for (let i = 0; i < count; i++) {
            const isMist = Math.random() < 0.42;
            this.spawnSnowChunk(
              this.marginX + edgeX + this.dir * (2 + Math.random() * 10),
              this.topSpace - 3 - Math.random() * 13,
              this.dir * (10 + Math.random() * 24),
              -6 + Math.random() * 16,
              isMist ? 5.5 + Math.random() * 6.5 : 2.2 + Math.random() * 3.2,
              isMist
            );
          }
        }

        if (this.bladeLoad <= 0.4 && this.phaseTimer > 0.85) {
          this.bladeLoad = 0;
          this.phase = 'turn';
          this.phaseTimer = 0;
        }
      } else if (this.phase === 'turn') {
        // Lift blade, back slightly onto the box, flip direction, and push back the other way!
        this.phaseTimer += dt;
        this.bladeLift += (0.85 - this.bladeLift) * Math.min(1, dt * 6);

        if (this.phaseTimer < 0.45) {
          this.vx = -26 * this.dir;
          this.x += this.vx * dt;
          this.trackOffset += this.vx * dt;
        } else if (this.phaseTimer < 0.85) {
          this.vx = 0;
        } else {
          // Turn around to face the opposite side & refresh target heights slightly
          this.seedSnow(false);
          this.startLeg(-this.dir);
        }
      }

      // 4. Update falling snow chunks & soft snow mist (smooth seamless fade into background!)
      for (let i = this.chunks.length - 1; i >= 0; i--) {
        const c = this.chunks[i];
        c.age += dt;
        // Soft air drag + gentle gravity
        const gravity = c.isMist ? 52 : 115;
        c.vy += gravity * dt;
        c.vx *= Math.pow(0.55, dt); // air resistance slows horizontal drift gently
        c.x += c.vx * dt;
        c.y += c.vy * dt;
        if (c.isMist) {
          c.r += dt * 4.5; // powder mist disperses softly into the night air
        }

        if (c.age >= c.maxAge || c.y > this.height - 6) {
          this.chunks.splice(i, 1);
        }
      }

      // 5. Update exhaust puffs
      for (let i = this.exhaust.length - 1; i >= 0; i--) {
        const e = this.exhaust[i];
        e.x += e.vx * dt;
        e.y += e.vy * dt;
        e.r += dt * 4.5;
        e.alpha -= dt * 0.55;
        if (e.alpha <= 0.02) this.exhaust.splice(i, 1);
      }
    }

    depositMoundAhead(centerX) {
      const depositTotal = this.bladeLoad * 0.62;
      this.bladeLoad -= depositTotal;
      const spreadBins = 10;
      const centerBin = Math.floor(centerX / this.binSize);
      for (let offset = -spreadBins; offset <= spreadBins; offset++) {
        const b = centerBin + offset;
        if (b < 0 || b >= this.bins) continue;
        const w = Math.cos((offset / spreadBins) * (Math.PI / 2));
        this.snow[b] = Math.min(28, this.snow[b] + (depositTotal / (spreadBins * 1.25)) * w);
      }
    }

    draw() {
      const ctx = this.ctx;
      ctx.clearRect(0, 0, this.width, this.height);
      if (!this.bins) return;

      const baseY = this.topSpace;

      // 1. Dynamic snow bank resting on top of the box
      ctx.save();
      ctx.shadowColor = 'rgba(135, 190, 248, 0.34)';
      ctx.shadowBlur = 7;
      ctx.shadowOffsetY = 2;

      const grad = ctx.createLinearGradient(0, baseY - 24, 0, baseY + 10);
      grad.addColorStop(0, '#ffffff');
      grad.addColorStop(0.7, '#eef6ff');
      grad.addColorStop(1, '#cfe4fa');

      ctx.beginPath();
      ctx.moveTo(this.marginX, baseY + 4);
      for (let i = 0; i < this.bins; i++) {
        const px = this.marginX + i * this.binSize;
        const py = baseY - this.snow[i];
        ctx.lineTo(px, py);
      }
      ctx.lineTo(this.marginX + this.boxW, baseY + 4);

      for (let i = this.bins - 1; i >= 0; i -= 6) {
        const px = this.marginX + i * this.binSize;
        const droop = this.snow[i] > 3 ? 4 + Math.sin(i * 0.55) * 3.5 : 1.5;
        ctx.lineTo(px, baseY + droop);
      }
      ctx.closePath();
      ctx.fillStyle = grad;
      ctx.fill();
      ctx.restore();

      // 2. Rolling snow wave right in front of the blade (mirrored cleanly for dir = 1 or -1)
      if (this.bladeLoad > 1.2) {
        const waveH = Math.min(24, 6 + Math.sqrt(this.bladeLoad) * 1.55);
        const waveW = Math.min(30, 10 + Math.sqrt(this.bladeLoad) * 1.7);

        ctx.save();
        ctx.translate(this.marginX + this.x + 29 * this.dir, baseY);
        ctx.scale(this.dir, 1);

        const wGrad = ctx.createRadialGradient(
          waveW * 0.3,
          -waveH * 0.55,
          2,
          waveW * 0.35,
          -waveH * 0.3,
          waveW
        );
        wGrad.addColorStop(0, '#ffffff');
        wGrad.addColorStop(0.7, '#eaf4ff');
        wGrad.addColorStop(1, '#c5ddf7');

        ctx.beginPath();
        ctx.moveTo(-4, 2);
        ctx.quadraticCurveTo(waveW * 0.15, -waveH * 1.15, waveW * 0.65, -waveH * 0.72);
        ctx.quadraticCurveTo(waveW * 1.05, -waveH * 0.25, waveW, 2);
        ctx.closePath();
        ctx.fillStyle = wGrad;
        ctx.fill();
        ctx.restore();
      }

      // 3. Exhaust puffs
      for (const e of this.exhaust) {
        ctx.beginPath();
        ctx.arc(e.x, e.y, e.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(225, 232, 242, ${e.alpha})`;
        ctx.fill();
      }

      // 4. Miniature bulldozer (mirrored cleanly based on this.dir)
      this.drawBulldozer(ctx, this.marginX + this.x, baseY);

      // 5. Soft feathered snow chunks & powder mist that seamlessly dissolve into background
      for (const c of this.chunks) {
        // Compute multi-factor smooth dissolve so alpha reaches 0 well inside canvas bounds
        const lifeFade = Math.max(0, 1 - c.age / c.maxAge);
        const fallDist = Math.max(0, c.y - baseY);
        const yFade = Math.max(0, 1 - fallDist / (this.dropSpace * 0.78));
        const edgeDistX =
          c.x < this.marginX
            ? this.marginX - c.x
            : c.x > this.marginX + this.boxW
            ? c.x - (this.marginX + this.boxW)
            : 0;
        const xFade = Math.max(0, 1 - edgeDistX / (this.marginX * 0.78));

        const alpha = c.baseAlpha * Math.pow(lifeFade, 1.35) * Math.pow(yFade, 1.5) * Math.pow(xFade, 1.4);
        if (alpha <= 0.01) continue;

        // Radial feathered gradient so every snow particle melts softly into the background
        const rad = c.r * (c.isMist ? 1.5 : 1.35);
        const g = ctx.createRadialGradient(c.x, c.y, 0, c.x, c.y, rad);
        g.addColorStop(0, `rgba(248, 252, 255, ${alpha})`);
        g.addColorStop(0.55, `rgba(228, 242, 255, ${alpha * 0.55})`);
        g.addColorStop(1, 'rgba(215, 235, 255, 0)');

        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(c.x, c.y, rad, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    drawBulldozer(ctx, cx, baseY) {
      const vibrating = this.phase === 'push' || this.phase === 'dump';
      const bounceY = vibrating ? Math.sin(this.engineTick * 38) * 0.55 : 0;
      const loadTilt = this.phase === 'push' ? -Math.min(0.055, this.bladeLoad * 0.00022) : 0;

      ctx.save();
      ctx.translate(cx, baseY + bounceY);
      ctx.scale(this.dir, 1);
      ctx.rotate(loadTilt);

      // Warm Headlight beam shining onto the snow ahead
      const beamGrad = ctx.createLinearGradient(20, -14, 72, -4);
      beamGrad.addColorStop(0, 'rgba(255, 238, 170, 0.42)');
      beamGrad.addColorStop(1, 'rgba(255, 238, 170, 0)');
      ctx.fillStyle = beamGrad;
      ctx.beginPath();
      ctx.moveTo(20, -15);
      ctx.lineTo(74, -24);
      ctx.lineTo(74, 2);
      ctx.lineTo(20, -11);
      ctx.closePath();
      ctx.fill();

      // --- Caterpillar Track Assembly ---
      ctx.fillStyle = '#232832';
      ctx.beginPath();
      ctx.roundRect(-18, -9, 36, 9.5, 4.5);
      ctx.fill();
      ctx.strokeStyle = '#11141a';
      ctx.lineWidth = 1.2;
      ctx.stroke();

      // Moving track cleats
      ctx.fillStyle = '#4e5666';
      const cleatStep = 5.5;
      const localTrack = this.trackOffset * this.dir;
      const offset = ((localTrack % cleatStep) + cleatStep) % cleatStep;
      for (let tx = -15 + offset; tx <= 14; tx += cleatStep) {
        ctx.fillRect(tx, -1, 2.2, 1.5);
        ctx.fillRect(tx, -9.8, 2.2, 1.3);
      }

      // Bogie wheels
      for (const wx of [-12, -4, 4, 12]) {
        ctx.beginPath();
        ctx.arc(wx, -4.3, 2.7, 0, Math.PI * 2);
        ctx.fillStyle = '#d89b38';
        ctx.fill();
        ctx.beginPath();
        ctx.arc(wx, -4.3, 1.1, 0, Math.PI * 2);
        ctx.fillStyle = '#2b303a';
        ctx.fill();
      }

      // --- Main Engine Hood ---
      const bodyGrad = ctx.createLinearGradient(0, -21, 0, -9);
      bodyGrad.addColorStop(0, '#f7c948');
      bodyGrad.addColorStop(1, '#cf8a1d');
      ctx.fillStyle = bodyGrad;
      ctx.beginPath();
      ctx.roundRect(-16, -20, 35, 11.5, [4, 4, 1, 1]);
      ctx.fill();
      ctx.strokeStyle = 'rgba(70, 42, 8, 0.55)';
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.fillStyle = 'rgba(40, 28, 12, 0.45)';
      ctx.fillRect(6, -18, 8, 1.6);
      ctx.fillRect(6, -15, 8, 1.6);
      ctx.fillRect(6, -12, 8, 1.6);

      // Exhaust pipe
      ctx.fillStyle = '#3a404d';
      ctx.fillRect(10, -27, 2.6, 7.5);
      ctx.fillRect(9.2, -27.5, 4.2, 1.4);

      // Headlight lamp
      ctx.beginPath();
      ctx.arc(19.2, -14.2, 2, 0, Math.PI * 2);
      ctx.fillStyle = '#fff8cf';
      ctx.fill();

      // --- Operator Cab ---
      ctx.fillStyle = '#e8ab2b';
      ctx.beginPath();
      ctx.roundRect(-14, -31, 17, 12, [3, 4, 0, 0]);
      ctx.fill();
      ctx.strokeStyle = 'rgba(70, 42, 8, 0.5)';
      ctx.stroke();

      const glassGrad = ctx.createLinearGradient(-11, -29, 1, -20);
      glassGrad.addColorStop(0, '#5a7899');
      glassGrad.addColorStop(0.55, '#ffe7b3');
      glassGrad.addColorStop(1, '#d69c5a');
      ctx.fillStyle = glassGrad;
      ctx.beginPath();
      ctx.roundRect(-11.5, -29, 12, 8.2, 1.8);
      ctx.fill();

      // Festive Christmas crimson cab roof & blinking amber beacon
      ctx.fillStyle = '#b83234';
      ctx.beginPath();
      ctx.roundRect(-15.5, -32.8, 20, 2.6, 1.3);
      ctx.fill();

      const blink = Math.sin(this.engineTick * 9) > 0;
      ctx.beginPath();
      ctx.arc(-5.5, -34.6, 2.1, 0, Math.PI * 2);
      ctx.fillStyle = blink ? '#ffda66' : '#b86814';
      ctx.fill();
      if (blink) {
        ctx.beginPath();
        ctx.arc(-5.5, -34.6, 6, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(255, 210, 90, 0.28)';
        ctx.fill();
      }

      // --- Hydraulic Arm + Curved Snowplow Blade ---
      const liftY = -this.bladeLift * 5.5;
      ctx.strokeStyle = '#5c6678';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(8, -11);
      ctx.lineTo(25, -6 + liftY);
      ctx.stroke();

      ctx.strokeStyle = '#c5cedb';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(15, -16);
      ctx.lineTo(25.5, -13 + liftY);
      ctx.stroke();

      ctx.save();
      ctx.translate(25, liftY);
      ctx.beginPath();
      ctx.moveTo(-1, -18);
      ctx.quadraticCurveTo(5.5, -9, 3.5, 1);
      ctx.lineTo(-0.5, 1);
      ctx.quadraticCurveTo(1.5, -9, -4.5, -18);
      ctx.closePath();
      const bladeGrad = ctx.createLinearGradient(-4, -18, 5, 1);
      bladeGrad.addColorStop(0, '#f2b830');
      bladeGrad.addColorStop(0.65, '#c47e18');
      bladeGrad.addColorStop(1, '#8590a1');
      ctx.fillStyle = bladeGrad;
      ctx.fill();
      ctx.strokeStyle = '#3d2a12';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.restore();

      ctx.restore();
    }

    loop(now) {
      if (!this.active) return;
      const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
      this.lastTime = now;
      this.update(dt);
      this.draw();
      this.rafId = requestAnimationFrame((t) => this.loop(t));
    }
  }

  function initSnowplows() {
    const targets = document.querySelectorAll('.love-timer-card, .theater-frame, .love-letter-paper');
    targets.forEach((el) => {
      if (!el._snowplow) {
        el._snowplow = new CardSnowplow(el);
      }
    });
  }

  window.initCardSnowplows = initSnowplows;
  window.refreshCardSnowplows = () => {
    document.querySelectorAll('.love-timer-card, .theater-frame, .love-letter-paper').forEach((el) => {
      if (el._snowplow) {
        el._snowplow.resize();
        el._snowplow.seedSnow(true);
        el._snowplow.startLeg(1);
      }
    });
  };

  document.addEventListener('DOMContentLoaded', initSnowplows);
})();
