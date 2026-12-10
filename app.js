(() => {
  const DEFAULT_WISHES = [
    { text: '愿成景林（翻翻）永远开心自由，被爱和好运包围 ❄', date: '2026 圣诞初始星愿' },
    { text: '希望明年、后年、每一年圣诞节都能一起亮起圣诞树 🎄', date: '2026 圣诞初始星愿' },
    { text: '从 2026 年立秋开始，一起去吃很多好吃的、看很多风景 ✨', date: '2026 圣诞初始星愿' }
  ];

  // State
  let allPhotos = [];
  let filteredPhotos = [];
  let polaroidPool = [];
  let polaroidPageSize = 12;
  let polaroidShown = 0;
  let allVideos = [];
  let photoPageSize = 24;
  let photoShown = 0;
  let videoPageSize = 9;
  let videoShown = 0;
  let currentVideoIndex = 0;
  let lightboxList = [];
  let lightboxIndex = 0;
  let slideshowTimer = null;

  const musicBox = new window.ChristmasMusicBox();

  // DOM helpers
  const $ = (id) => document.getElementById(id);

  function showToast(msg) {
    const t = $('toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(showToast._tid);
    showToast._tid = setTimeout(() => t.classList.remove('show'), 2600);
  }

  function shuffleArray(arr) {
    const copy = arr.slice();
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }

  /* ==================== 1. Layered Snowfall Canvas ==================== */
  let snowDensity = 1; // 1 = cozy, 2 = blizzard, 0 = off
  function initSnowCanvas() {
    const canvas = $('snowCanvas');
    const ctx = canvas.getContext('2d');
    let width = (canvas.width = window.innerWidth);
    let height = (canvas.height = window.innerHeight);

    const flakes = [];
    const MAX_FLAKES = 130;

    function createFlake(randomY = true) {
      const isGold = Math.random() < 0.18;
      return {
        x: Math.random() * width,
        y: randomY ? Math.random() * height : -10,
        r: isGold ? Math.random() * 2.2 + 1 : Math.random() * 3 + 0.9,
        vy: Math.random() * 0.85 + 0.35,
        vx: (Math.random() - 0.5) * 0.45,
        drift: Math.random() * Math.PI * 2,
        alpha: Math.random() * 0.55 + 0.25,
        gold: isGold
      };
    }

    for (let i = 0; i < MAX_FLAKES; i++) flakes.push(createFlake(true));

    window.addEventListener('resize', () => {
      width = canvas.width = window.innerWidth;
      height = canvas.height = window.innerHeight;
    });

    function tick() {
      ctx.clearRect(0, 0, width, height);
      if (snowDensity > 0) {
        const count = snowDensity === 2 ? flakes.length : Math.floor(flakes.length * 0.6);
        for (let i = 0; i < count; i++) {
          const f = flakes[i];
          f.drift += 0.012;
          f.y += f.vy * (snowDensity === 2 ? 1.45 : 1);
          f.x += f.vx + Math.sin(f.drift) * 0.35;

          if (f.y > height + 10) {
            flakes[i] = createFlake(false);
            continue;
          }
          if (f.x < -10) f.x = width + 10;
          if (f.x > width + 10) f.x = -10;

          ctx.beginPath();
          ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
          ctx.fillStyle = f.gold
            ? `rgba(244, 201, 122, ${f.alpha})`
            : `rgba(255, 250, 245, ${f.alpha})`;
          ctx.fill();
        }
      }
      requestAnimationFrame(tick);
    }
    tick();

    $('snowToggleBtn').addEventListener('click', () => {
      snowDensity = (snowDensity + 1) % 3;
      const labels = ['飘雪已暂停', '柔和圣诞飘雪', '浪漫大雪模式 ❄'];
      showToast(labels[snowDensity]);
    });
  }

  /* ==================== 2. Live Anniversary & Christmas Timer ==================== */
  function initTimers() {
    // 2026年立秋: 2026-08-07 00:00:00 (UTC+8)
    const anniversary = new Date('2026-08-07T00:00:00+08:00').getTime();
    const christmas2026 = new Date('2026-12-25T00:00:00+08:00').getTime();

    function update() {
      const now = Date.now();
      const diff = Math.max(0, now - anniversary);
      const days = Math.floor(diff / 86400000);
      const hours = Math.floor((diff % 86400000) / 3600000);
      const mins = Math.floor((diff % 3600000) / 60000);
      const secs = Math.floor((diff % 60000) / 1000);

      $('tDays').textContent = String(days);
      $('tHours').textContent = String(hours).padStart(2, '0');
      $('tMins').textContent = String(mins).padStart(2, '0');
      $('tSecs').textContent = String(secs).padStart(2, '0');

      const toXmas = christmas2026 - now;
      const badge = $('christmasBadgeText');
      if (toXmas > 86400000) {
        const d = Math.ceil(toXmas / 86400000);
        badge.textContent = `距离 2026 圣诞节还有 ${d} 天 · 我们的第一个圣诞`;
      } else if (toXmas > -86400000) {
        badge.textContent = '🎄 2026 圣诞快乐 · 我们的第一个圣诞节';
      } else {
        badge.textContent = '❄ 2026 冬日纪念 · 我们的第一个圣诞节';
      }
    }

    update();
    setInterval(update, 1000);
  }

  /* ==================== 3. Music Box, Music Library Drawer & Opening Curtain ==================== */
  function initMusicAndCurtain() {
    const toggleBtn = $('musicToggleBtn');
    const musicLabel = $('musicLabel');
    const drawer = $('musicDrawer');
    const drawerPlayBtn = $('drawerPlayBtn');
    const drawerNowPlaying = $('drawerNowPlaying');
    const trackListEl = $('musicTrackList');

    function renderPlaylist() {
      const tracks = musicBox.getAllTracks();
      const cur = musicBox.getCurrentTrack();
      const customCount = musicBox.customTracks.length;
      const featuredCount = musicBox.featuredTracks.length;
      const builtinCount = musicBox.builtinTracks.length;
      $('musicCountLabel').textContent = `共 ${tracks.length} 首（专属精选 ${featuredCount} 首 + 八音盒 ${builtinCount} 首${customCount ? ` + 自定义 ${customCount} 首` : ''}）`;

      trackListEl.innerHTML = '';
      tracks.forEach((t) => {
        const isCurrent = cur && cur.id === t.id;
        const row = document.createElement('div');
        row.className = 'music-track-item' + (isCurrent ? ' active' : '');

        const info = document.createElement('div');
        info.className = 'music-track-info';

        const icon = document.createElement('span');
        icon.textContent = isCurrent && musicBox.isPlaying ? '♫' : '♪';
        icon.style.color = isCurrent ? '#ffe6b3' : '#c8bfb2';

        const nameSpan = document.createElement('span');
        nameSpan.className = 'music-track-name';
        nameSpan.textContent = t.name;

        info.appendChild(icon);
        info.appendChild(nameSpan);

        const right = document.createElement('div');
        right.style.display = 'flex';
        right.style.alignItems = 'center';
        right.style.gap = '6px';

        const isUserCustom = t.type === 'file' || t.type === 'url';
        const tag = document.createElement('span');
        tag.className = 'music-track-tag' + (t.type !== 'builtin' ? ' custom' : '');
        tag.textContent = t.tag || '八音盒';
        right.appendChild(tag);

        if (isUserCustom) {
          const delBtn = document.createElement('button');
          delBtn.type = 'button';
          delBtn.className = 'music-track-del';
          delBtn.title = '移除这首自定义音乐';
          delBtn.textContent = '✕';
          delBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            musicBox.removeCustomTrack(t.id);
            showToast(`已移除：${t.name}`);
          });
          right.appendChild(delBtn);
        }

        row.appendChild(info);
        row.appendChild(right);
        row.addEventListener('click', () => {
          musicBox.selectTrack(t.id, true);
          showToast(`正在播放：${t.name}`);
        });
        trackListEl.appendChild(row);
      });
    }

    function syncUI() {
      const playing = musicBox.isPlaying;
      const curName = musicBox.getCurrentTrackName();
      toggleBtn.classList.toggle('playing', playing);
      $('musicIcon').textContent = playing ? '♫' : '♪';
      musicLabel.textContent = playing ? curName.split(' · ')[0] : '八音盒';
      drawerPlayBtn.textContent = playing ? '⏸ 暂停' : '▶ 播放';
      drawerNowPlaying.textContent = `${playing ? '正在播放' : '当前曲目'}：${curName}`;
      renderPlaylist();
    }

    musicBox.onStateChange = syncUI;
    musicBox.onTrackChange = syncUI;
    musicBox.onPlaylistChange = renderPlaylist;
    musicBox.onError = (msg) => showToast(msg);

    toggleBtn.addEventListener('click', () => {
      musicBox.toggle();
      showToast(musicBox.isPlaying ? `正在播放：${musicBox.getCurrentTrackName()}` : '音乐已暂停');
    });

    $('nextTrackBtn').addEventListener('click', () => {
      musicBox.nextTrack();
      showToast(`切换曲目：${musicBox.getCurrentTrackName()}`);
    });

    $('musicDrawerBtn').addEventListener('click', () => {
      drawer.classList.toggle('hidden');
      if (!drawer.classList.contains('hidden')) renderPlaylist();
    });

    $('musicDrawerClose').addEventListener('click', () => drawer.classList.add('hidden'));
    $('drawerPrevBtn').addEventListener('click', () => musicBox.prevTrack());
    $('drawerPlayBtn').addEventListener('click', () => musicBox.toggle());
    $('drawerNextBtn').addEventListener('click', () => musicBox.nextTrack());

    $('drawerLoopBtn').addEventListener('click', () => {
      const single = musicBox.toggleLoopOne();
      $('drawerLoopBtn').textContent = single ? '🔂 单曲' : '🔁 列表';
      showToast(single ? '已切换：单曲循环' : '已切换：列表顺序循环');
    });

    $('musicVolumeSlider').addEventListener('input', (e) => {
      musicBox.setVolume(e.target.value);
    });

    // Local audio file upload (persisted in IndexedDB)
    $('customMusicFileInput').addEventListener('change', async (e) => {
      const files = e.target.files;
      if (!files || !files.length) return;
      const added = await musicBox.addLocalFiles(files);
      e.target.value = '';
      if (added.length) {
        showToast(`🎵 已导入 ${added.length} 首本地音乐并开始播放`);
      } else {
        showToast('请选择 MP3 / M4A / WAV / OGG 等音频文件');
      }
    });

    // Custom audio URL form
    $('customMusicUrlForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const nameInput = $('customMusicName');
      const urlInput = $('customMusicUrl');
      const track = musicBox.addCustomUrl(nameInput.value, urlInput.value);
      if (track) {
        nameInput.value = '';
        urlInput.value = '';
        showToast(`🔗 已添加并播放：${track.name}`);
      }
    });

    const VALID_CODES = new Set(['翻翻', '成景林', '0807', '20260807', '立秋', '2026立秋', '2026年立秋', 'fanfan']);
    const passForm = $('passcodeForm');
    const passInput = $('passcodeInput');
    const passError = $('passcodeError');
    const passWrap = passForm ? passForm.querySelector('.passcode-input-wrap') : null;

    document.body.classList.add('site-locked');

    function unlockSite() {
      document.body.classList.remove('site-locked');
      $('openingCurtain').classList.add('opened');
      musicBox.play();
      showToast('🎄 暗号正确！圣诞快乐，我的翻翻');
    }

    if (passForm) {
      passForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const raw = (passInput.value || '').trim().toLowerCase();
        if (VALID_CODES.has(raw)) {
          passError.textContent = '';
          unlockSite();
        } else {
          passError.textContent = '暗号不太对哦～ 试试你的小名，或立秋纪念日四位数字';
          if (passWrap) {
            passWrap.classList.remove('shake');
            void passWrap.offsetWidth;
            passWrap.classList.add('shake');
          }
          passInput.focus();
        }
      });
    } else {
      $('openGiftBtn').addEventListener('click', unlockSite);
    }

    musicBox.readyPromise.then(syncUI);
    syncUI();
  }

  /* ==================== 4. Interactive Christmas Tree Baubles ==================== */
  function initChristmasTree() {
    const container = $('treeOrnaments');
    const positions = [
      { x: 50, y: 26, color: 'gold' },
      { x: 42, y: 36, color: 'red' },
      { x: 58, y: 38, color: 'pearl' },
      { x: 35, y: 49, color: 'gold' },
      { x: 50, y: 51, color: 'red' },
      { x: 64, y: 50, color: 'gold' },
      { x: 30, y: 63, color: 'pearl' },
      { x: 44, y: 66, color: 'gold' },
      { x: 59, y: 64, color: 'red' },
      { x: 72, y: 66, color: 'pearl' },
      { x: 25, y: 78, color: 'red' },
      { x: 41, y: 79, color: 'pearl' },
      { x: 57, y: 79, color: 'gold' },
      { x: 74, y: 78, color: 'red' }
    ];

    container.innerHTML = '';
    positions.forEach((pos, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `bauble ${pos.color}`;
      btn.style.left = `${pos.x}%`;
      btn.style.top = `${pos.y}%`;
      btn.style.animationDelay = `${(idx * 0.25).toFixed(2)}s`;
      btn.title = '点击摘下一颗回忆彩球';
      btn.addEventListener('click', () => {
        if (!allPhotos.length) return;
        const randIdx = Math.floor(Math.random() * allPhotos.length);
        openLightbox(allPhotos, randIdx, '🎄 圣诞树彩球里的随机回忆');
      });
      container.appendChild(btn);
    });

    $('treeStar').addEventListener('click', () => {
      showToast('✨ 圣诞星已点亮：愿翻翻所愿皆成真！');
      if (allPhotos.length) {
        openLightbox(allPhotos, Math.floor(Math.random() * allPhotos.length), '★ 圣诞星送给翻翻的惊喜瞬间');
      }
    });

    $('blindBoxBtn').addEventListener('click', () => {
      if (!allPhotos.length) return;
      const randIdx = Math.floor(Math.random() * allPhotos.length);
      openLightbox(allPhotos, randIdx, '🎁 圣诞回忆盲盒');
    });
  }

  /* ==================== 5. Polaroid Wall ==================== */
  const POLAROID_TILTS = [-2.8, 2.2, -1.9, 2.6, 2.0, -2.5, 1.7, -2.2, -1.6, 2.4, -2.1, 1.8];

  function resetPolaroids() {
    if (!allPhotos.length) return;
    const captioned = allPhotos.filter((p) => p.caption);
    polaroidPool = shuffleArray(captioned.length ? captioned : allPhotos);
    $('polaroidWall').innerHTML = '';
    polaroidShown = 0;
    renderMorePolaroids();
  }

  function renderMorePolaroids() {
    const wall = $('polaroidWall');
    if (!polaroidPool.length) return;
    const batch = polaroidPool.slice(polaroidShown, polaroidShown + polaroidPageSize);

    batch.forEach((photo, offset) => {
      const idx = polaroidShown + offset;
      const card = document.createElement('div');
      card.className = 'polaroid-card';
      card.style.setProperty('--tilt', `${POLAROID_TILTS[idx % POLAROID_TILTS.length]}deg`);
      const caption = photo.caption || `#${String(photo.id).padStart(3, '0')}`;

      card.innerHTML = `
        <div class="polaroid-img-wrap">
          <img src="${photo.thumb}" alt="${caption}" loading="lazy" />
        </div>
        <p class="polaroid-caption">${caption}</p>
      `;
      card.addEventListener('click', () => {
        openLightbox(polaroidPool, idx);
      });
      wall.appendChild(card);
    });

    polaroidShown += batch.length;
    const prog = $('polaroidProgress');
    if (prog) {
      prog.textContent = `共精选 ${polaroidPool.length} 张专属配文拍立得（已展示 ${polaroidShown} / ${polaroidPool.length} 张），每张配文都对应照片里的真实画面`;
    }

    const btn = $('loadMorePolaroidsBtn');
    if (btn) {
      if (polaroidShown >= polaroidPool.length) {
        btn.style.display = 'none';
      } else {
        btn.style.display = 'inline-flex';
        btn.textContent = `加载更多拍立得（还有 ${polaroidPool.length - polaroidShown} 张）`;
      }
    }
  }

  /* ==================== 6. Christmas Cinema (Videos) ==================== */
  function loadVideoIntoTheater(idx, autoPlay = false) {
    if (!allVideos.length) return;
    currentVideoIndex = (idx + allVideos.length) % allVideos.length;
    const v = allVideos[currentVideoIndex];
    const player = $('featuredVideo');

    $('theaterTitle').textContent = `正在放映：心动影像 #${String(v.id).padStart(2, '0')} (${v.sizeMB} MB)`;
    player.src = v.src;
    if (autoPlay) {
      player.play().catch(() => {});
    }

    document.querySelectorAll('.video-card').forEach((el) => {
      el.classList.toggle('active', Number(el.dataset.index) === currentVideoIndex);
    });
  }

  function renderMoreVideos() {
    const grid = $('videoGrid');
    const nextBatch = allVideos.slice(videoShown, videoShown + videoPageSize);
    nextBatch.forEach((v, offset) => {
      const idx = videoShown + offset;
      const card = document.createElement('div');
      card.className = 'video-card' + (idx === currentVideoIndex ? ' active' : '');
      card.dataset.index = String(idx);
      card.innerHTML = `
        <div class="video-thumb-box">
          <video src="${v.src}#t=0.5" muted playsinline preload="metadata"></video>
          <div class="video-play-badge">
            <div class="video-play-circle">▶</div>
          </div>
        </div>
        <div class="video-meta">
          <span>心动影像 #${String(v.id).padStart(2, '0')}</span>
          <small>${v.sizeMB} MB</small>
        </div>
      `;
      card.addEventListener('click', () => {
        loadVideoIntoTheater(idx, true);
        $('cinema').scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
      grid.appendChild(card);
    });

    videoShown += nextBatch.length;
    const btn = $('loadMoreVideosBtn');
    if (videoShown >= allVideos.length) {
      btn.style.display = 'none';
    } else {
      btn.style.display = 'inline-flex';
      btn.textContent = `加载更多影像（剩余 ${allVideos.length - videoShown} 段）`;
    }
  }

  function initCinemaControls() {
    const player = $('featuredVideo');
    player.addEventListener('play', () => musicBox.pauseForVideo());
    player.addEventListener('pause', () => musicBox.resumeAfterVideo());
    player.addEventListener('ended', () => musicBox.resumeAfterVideo());

    $('prevVideoBtn').addEventListener('click', () => loadVideoIntoTheater(currentVideoIndex - 1, true));
    $('nextVideoBtn').addEventListener('click', () => loadVideoIntoTheater(currentVideoIndex + 1, true));
    $('randomVideoBtn').addEventListener('click', () => {
      const r = Math.floor(Math.random() * allVideos.length);
      loadVideoIntoTheater(r, true);
    });
    $('loadMoreVideosBtn').addEventListener('click', renderMoreVideos);
  }

  /* ==================== 7. Complete Photo Gallery ==================== */
  function applyPhotoFilter(filterType) {
    if (filterType === 'all') {
      filteredPhotos = allPhotos.slice();
    } else if (filterType === 'portrait') {
      filteredPhotos = allPhotos.filter((p) => p.orient === 'portrait');
    } else if (filterType === 'landscape') {
      filteredPhotos = allPhotos.filter((p) => p.orient === 'landscape');
    } else if (filterType === 'shuffle') {
      filteredPhotos = shuffleArray(allPhotos);
    }

    $('photoGrid').innerHTML = '';
    photoShown = 0;
    renderMorePhotos();
  }

  function renderMorePhotos() {
    const grid = $('photoGrid');
    const batch = filteredPhotos.slice(photoShown, photoShown + photoPageSize);

    batch.forEach((photo, offset) => {
      const idx = photoShown + offset;
      const tile = document.createElement('div');
      tile.className = 'photo-tile';
      tile.innerHTML = `
        <div class="photo-tile-inner">
          <img src="${photo.thumb}" alt="冬日回忆 #${photo.id}" loading="lazy" />
        </div>
        <span class="photo-num">#${String(photo.id).padStart(3, '0')}</span>
      `;
      tile.addEventListener('click', () => openLightbox(filteredPhotos, idx));
      grid.appendChild(tile);
    });

    photoShown += batch.length;
    $('galleryProgress').textContent = `已展示 ${photoShown} / ${filteredPhotos.length} 张冬日胶片，点击任意照片查看高清原图`;

    const btn = $('loadMorePhotosBtn');
    if (photoShown >= filteredPhotos.length) {
      btn.style.display = 'none';
    } else {
      btn.style.display = 'inline-flex';
      btn.textContent = `加载更多回忆（还有 ${filteredPhotos.length - photoShown} 张）`;
    }
  }

  function initGalleryControls() {
    document.querySelectorAll('.filter-pill').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.filter-pill').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        applyPhotoFilter(btn.dataset.filter);
      });
    });

    $('loadMorePhotosBtn').addEventListener('click', renderMorePhotos);
    $('loadMorePolaroidsBtn').addEventListener('click', renderMorePolaroids);
    $('shufflePolaroidsBtn').addEventListener('click', () => {
      resetPolaroids();
      showToast('✨ 已为你随机换上一批新的拍立得回忆');
    });
    $('startSlideshowBtn').addEventListener('click', () => {
      if (!allPhotos.length) return;
      openLightbox(shuffleArray(allPhotos), 0, '🎞 圣诞浪漫轮播');
      startSlideshow();
    });
  }

  /* ==================== 8. Full-Screen Photo Lightbox ==================== */
  function openLightbox(list, index, customCaption) {
    lightboxList = list;
    lightboxIndex = index;
    updateLightboxView(customCaption);
    $('lightbox').classList.remove('hidden');
    document.body.style.overflow = 'hidden';
  }

  function updateLightboxView(customCaption) {
    const item = lightboxList[lightboxIndex];
    if (!item) return;
    $('lbImg').src = item.src;
    $('lbDownload').href = item.src;
    const label = item.caption || customCaption || `照片 #${String(item.id).padStart(3, '0')}`;
    $('lbCaption').textContent = `${label} · 第 ${lightboxIndex + 1} / ${lightboxList.length} 张`;
  }

  function closeLightbox() {
    stopSlideshow();
    $('lightbox').classList.add('hidden');
    document.body.style.overflow = '';
  }

  function startSlideshow() {
    stopSlideshow();
    $('lbSlideBtn').textContent = '⏸ 暂停轮播';
    slideshowTimer = setInterval(() => {
      lightboxIndex = (lightboxIndex + 1) % lightboxList.length;
      updateLightboxView();
    }, 3200);
  }

  function stopSlideshow() {
    if (slideshowTimer) {
      clearInterval(slideshowTimer);
      slideshowTimer = null;
    }
    $('lbSlideBtn').textContent = '▶ 自动播放';
  }

  function initLightbox() {
    $('lbClose').addEventListener('click', closeLightbox);
    $('lightbox').addEventListener('click', (e) => {
      if (e.target === $('lightbox')) closeLightbox();
    });
    $('lbPrev').addEventListener('click', () => {
      lightboxIndex = (lightboxIndex - 1 + lightboxList.length) % lightboxList.length;
      updateLightboxView();
    });
    $('lbNext').addEventListener('click', () => {
      lightboxIndex = (lightboxIndex + 1) % lightboxList.length;
      updateLightboxView();
    });
    $('lbSlideBtn').addEventListener('click', () => {
      if (slideshowTimer) stopSlideshow();
      else startSlideshow();
    });

    window.addEventListener('keydown', (e) => {
      if ($('lightbox').classList.contains('hidden')) return;
      if (e.key === 'Escape') closeLightbox();
      if (e.key === 'ArrowLeft') $('lbPrev').click();
      if (e.key === 'ArrowRight') $('lbNext').click();
    });

    // Touch swipe left/right support for mobile phones & tablets
    let touchStartX = 0;
    $('lightbox').addEventListener('touchstart', (e) => {
      if (e.touches.length === 1) touchStartX = e.touches[0].clientX;
    }, { passive: true });
    $('lightbox').addEventListener('touchend', (e) => {
      if (!touchStartX || !e.changedTouches.length) return;
      const dx = e.changedTouches[0].clientX - touchStartX;
      touchStartX = 0;
      if (Math.abs(dx) > 48) {
        if (dx > 0) $('lbPrev').click();
        else $('lbNext').click();
      }
    }, { passive: true });
  }

  /* ==================== 9. Gift Box & Love Letter ==================== */
  function initGiftLetter() {
    $('giftBoxBtn').addEventListener('click', () => {
      $('giftBoxStage').classList.add('hidden');
      $('loveLetterPaper').classList.remove('hidden');
      if (window.refreshCardSnowplows) {
        requestAnimationFrame(() => window.refreshCardSnowplows());
      }
      showToast('💌 圣诞情书已拆开，致最爱的翻翻');
    });
  }

  /* ==================== 10. Wishing Star Wall ==================== */
  function initWishes() {
    const STORAGE_KEY = 'fanfan_christmas_2026_wishes';
    let wishes = [];
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      wishes = saved ? JSON.parse(saved) : DEFAULT_WISHES.slice();
    } catch {
      wishes = DEFAULT_WISHES.slice();
    }

    function renderWishes() {
      const sky = $('wishSky');
      sky.innerHTML = '';
      wishes.forEach((w) => {
        const card = document.createElement('div');
        card.className = 'wish-card';
        const p = document.createElement('p');
        p.textContent = w.text;
        const small = document.createElement('small');
        small.textContent = `✦ ${w.date}`;
        card.appendChild(p);
        card.appendChild(small);
        sky.appendChild(card);
      });
    }

    $('wishForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const input = $('wishInput');
      const text = input.value.trim();
      if (!text) return;
      const now = new Date();
      const dateStr = `${now.getFullYear()}.${String(now.getMonth() + 1).padStart(2, '0')}.${String(now.getDate()).padStart(2, '0')} 翻翻的星愿`;
      wishes.unshift({ text, date: dateStr });
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(wishes));
      } catch {}
      input.value = '';
      renderWishes();
      showToast('⭐ 心愿已挂上圣诞星空！');
    });

    renderWishes();
  }

  /* ==================== Bootstrap ==================== */
  async function bootstrap() {
    initSnowCanvas();
    initTimers();
    initMusicAndCurtain();
    initChristmasTree();
    initCinemaControls();
    initGalleryControls();
    initLightbox();
    initGiftLetter();
    initWishes();

    try {
      const res = await fetch(`data/media.json?v=${Date.now()}`);
      const data = await res.json();
      allPhotos = data.photos || [];
      allVideos = data.videos || [];

      $('statPhotos').textContent = String(allPhotos.length);
      $('statVideos').textContent = String(allVideos.length);
      $('cinemaCount').textContent = String(allVideos.length);

      resetPolaroids();
      if (window.ParticleTreeExperience) {
        const pt = new window.ParticleTreeExperience();
        pt.setPhotos(allPhotos, openLightbox);
        window._particleTree = pt;
      }
      if (allVideos.length) {
        loadVideoIntoTheater(0, false);
        renderMoreVideos();
      }
      applyPhotoFilter('all');
    } catch (err) {
      console.error('Failed to load media manifest:', err);
      $('galleryProgress').textContent = '请通过本地服务器打开页面以加载照片和视频。';
    }
  }

  document.addEventListener('DOMContentLoaded', bootstrap);
})();
