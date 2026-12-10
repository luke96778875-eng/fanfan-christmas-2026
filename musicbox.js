/**
 * Unified Christmas Music Box & Custom Audio Manager
 * - 10 built-in polyphonic Web Audio API music-box melodies (Christmas + Romantic classics)
 * - Custom local audio files (MP3 / M4A / WAV / OGG) persisted in IndexedDB
 * - Custom audio URLs persisted in localStorage
 * - Unified Play/Pause, Prev/Next, Volume, Loop mode, and Video Auto-Pause
 */
class ChristmasMusicBox {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.delayNode = null;

    // HTML5 Audio element for custom tracks
    this.audioEl = new Audio();
    this.audioEl.preload = 'auto';
    this.audioEl.addEventListener('ended', () => {
      if (this.loopOne) {
        this.audioEl.currentTime = 0;
        this.audioEl.play().catch(() => {});
      } else {
        this.nextTrack();
      }
    });
    this.audioEl.addEventListener('error', () => {
      if (this.onError) this.onError('该自定义音频无法播放，已自动切换下一首');
      this.nextTrack();
    });

    this.isPlaying = false;
    this.pausedByVideo = false;
    this.loopOne = false;
    this.volume = 0.7;
    this.timer = null;
    this.currentId = 'featured-0';
    this.noteIndex = 0;
    this.customTracks = []; // { id, name, type: 'file'|'url', src, blobUrl?, tag }
    this.db = null;

    // 4 handpicked songs built directly into the website
    this.featuredTracks = [
      { id: 'featured-0', name: '方大同 - 特别的人', tag: '专属精选', type: 'featured', src: 'media/music/song_01.mp3' },
      { id: 'featured-1', name: '李荣浩 - 恋人', tag: '专属精选', type: 'featured', src: 'media/music/song_02.mp3' },
      { id: 'featured-2', name: '雀跃 - 任然&小来', tag: '专属精选', type: 'featured', src: 'media/music/song_03.mp3' },
      { id: 'featured-3', name: '孙燕姿 - 我怀念的', tag: '专属精选', type: 'featured', src: 'media/music/song_04.mp3' }
    ];

    // Note frequency table (C3 .. E6)
    const N = {
      R: 0,
      G3: 196.00, A3: 220.00, B3: 246.94,
      C4: 261.63, Cs4: 277.18, D4: 293.66, Ds4: 311.13, E4: 329.63, F4: 349.23, Fs4: 369.99, G4: 392.00, Gs4: 415.30, A4: 440.00, Bb4: 466.16, B4: 493.88,
      C5: 523.25, Cs5: 554.37, D5: 587.33, Ds5: 622.25, E5: 659.25, F5: 698.46, Fs5: 739.99, G5: 783.99, A5: 880.00, B5: 987.77,
      C6: 1046.50, D6: 1174.66, E6: 1318.51
    };

    this.builtinTracks = [
      {
        id: 'builtin-0',
        name: '平安夜 · Silent Night',
        tag: '经典圣诞',
        type: 'builtin',
        tempo: 460,
        notes: [
          [N.G4, 1.5, N.C4], [N.A4, 0.5], [N.G4, 1], [N.E4, 3, N.C4],
          [N.G4, 1.5, N.C4], [N.A4, 0.5], [N.G4, 1], [N.E4, 3, N.C4],
          [N.D5, 2, N.G4], [N.D5, 1], [N.B4, 3, N.G4],
          [N.C5, 2, N.E4], [N.C5, 1], [N.G4, 3, N.C4],
          [N.A4, 2, N.F4], [N.A4, 1], [N.C5, 1.5, N.F4], [N.B4, 0.5], [N.A4, 1],
          [N.G4, 1.5, N.E4], [N.A4, 0.5], [N.G4, 1], [N.E4, 3, N.C4],
          [N.D5, 2, N.G4], [N.D5, 1], [N.F5, 1.5, N.B4], [N.D5, 0.5], [N.B4, 1],
          [N.C5, 3, N.E4], [N.E5, 3, N.G4],
          [N.C5, 1.5, N.E4], [N.G4, 0.5], [N.E4, 1], [N.G4, 1.5, N.D4], [N.F4, 0.5], [N.D4, 1],
          [N.C4, 4, N.E4], [N.R, 1]
        ]
      },
      {
        id: 'builtin-1',
        name: '祝你圣诞快乐 · Merry Christmas',
        tag: '经典圣诞',
        type: 'builtin',
        tempo: 360,
        notes: [
          [N.G4, 1], [N.C5, 1, N.E4], [N.C5, 0.5], [N.D5, 0.5], [N.C5, 0.5], [N.B4, 0.5],
          [N.A4, 1, N.F4], [N.A4, 1], [N.A4, 1],
          [N.D5, 1, N.G4], [N.D5, 0.5], [N.E5, 0.5], [N.D5, 0.5], [N.C5, 0.5],
          [N.B4, 1, N.G4], [N.G4, 1], [N.G4, 1],
          [N.E5, 1, N.C5], [N.E5, 0.5], [N.F5, 0.5], [N.E5, 0.5], [N.D5, 0.5],
          [N.C5, 1, N.A4], [N.A4, 1], [N.G4, 0.5], [N.G4, 0.5],
          [N.A4, 1, N.F4], [N.D5, 1, N.G4], [N.B4, 1, N.G4], [N.C5, 2.5, N.E4], [N.R, 1]
        ]
      },
      {
        id: 'builtin-2',
        name: '铃儿响叮当 · Jingle Bells',
        tag: '欢快圣诞',
        type: 'builtin',
        tempo: 295,
        notes: [
          [N.E5, 1, N.C4], [N.E5, 1], [N.E5, 2, N.G4],
          [N.E5, 1, N.C4], [N.E5, 1], [N.E5, 2, N.G4],
          [N.E5, 1, N.C4], [N.G5, 1], [N.C5, 1.5, N.E4], [N.D5, 0.5], [N.E5, 3, N.C4], [N.R, 0.5],
          [N.F5, 1, N.F4], [N.F5, 1], [N.F5, 1.5], [N.F5, 0.5],
          [N.F5, 1, N.C4], [N.E5, 1], [N.E5, 1], [N.E5, 0.5], [N.E5, 0.5],
          [N.E5, 1, N.D4], [N.D5, 1], [N.D5, 1], [N.E5, 1], [N.D5, 2, N.G4], [N.G5, 2, N.B4],
          [N.E5, 1, N.C4], [N.E5, 1], [N.E5, 2, N.G4],
          [N.E5, 1, N.C4], [N.G5, 1], [N.C5, 1.5, N.E4], [N.D5, 0.5], [N.C5, 3.5, N.E4], [N.R, 1]
        ]
      },
      {
        id: 'builtin-3',
        name: '圣诞树 · O Christmas Tree',
        tag: '温暖圣诞',
        type: 'builtin',
        tempo: 420,
        notes: [
          [N.G4, 1], [N.C5, 1.5, N.E4], [N.C5, 0.5], [N.C5, 1], [N.D5, 1, N.G4],
          [N.E5, 1.5, N.C4], [N.E5, 0.5], [N.E5, 1.5], [N.E5, 0.5],
          [N.D5, 0.5, N.G4], [N.E5, 0.5], [N.F5, 1, N.F4], [N.B4, 1, N.G4], [N.D5, 1], [N.C5, 2, N.E4], [N.R, 0.5],
          [N.G5, 0.5, N.C5], [N.G5, 0.5], [N.E5, 1], [N.A5, 1.5, N.F4], [N.G5, 0.5],
          [N.G5, 0.5, N.C5], [N.F5, 0.5], [N.F5, 2, N.D4],
          [N.F5, 0.5, N.G4], [N.F5, 0.5], [N.D5, 1], [N.G5, 1.5, N.G4], [N.F5, 0.5],
          [N.F5, 0.5, N.C5], [N.E5, 0.5], [N.E5, 2, N.C4], [N.R, 1]
        ]
      },
      {
        id: 'builtin-4',
        name: '普世欢腾 · Joy to the World',
        tag: '璀璨冬夜',
        type: 'builtin',
        tempo: 360,
        notes: [
          [N.C6, 2, N.C4], [N.B5, 1.5, N.G4], [N.A5, 0.5], [N.G5, 3, N.E4], [N.F5, 1, N.F4],
          [N.E5, 2, N.C4], [N.D5, 2, N.G4], [N.C5, 3, N.C4], [N.G5, 1],
          [N.A5, 3, N.F4], [N.A5, 1], [N.B5, 3, N.G4], [N.B5, 1], [N.C6, 3.5, N.C4], [N.R, 0.5],
          [N.C6, 1, N.E4], [N.C6, 1], [N.B5, 1], [N.A5, 1], [N.G5, 1.5, N.C4], [N.F5, 0.5], [N.E5, 1], [N.C6, 1],
          [N.C6, 1, N.E4], [N.B5, 1], [N.A5, 1], [N.G5, 1.5], [N.F5, 0.5], [N.E5, 1],
          [N.E5, 1, N.C4], [N.E5, 1], [N.E5, 1], [N.E5, 0.5], [N.F5, 0.5], [N.G5, 2.5, N.C4],
          [N.F5, 0.5, N.G4], [N.E5, 0.5], [N.D5, 1], [N.D5, 1], [N.D5, 0.5], [N.E5, 0.5], [N.F5, 2.5],
          [N.E5, 0.5, N.C4], [N.D5, 0.5], [N.C5, 1], [N.C6, 2, N.E4], [N.A5, 1, N.F4],
          [N.G5, 1.5, N.C4], [N.F5, 0.5], [N.E5, 1], [N.F5, 1, N.G4], [N.E5, 2, N.C4], [N.D5, 2, N.G4], [N.C5, 4, N.C4]
        ]
      },
      {
        id: 'builtin-5',
        name: '初雪颂歌 · The First Noel',
        tag: '浪漫初雪',
        type: 'builtin',
        tempo: 420,
        notes: [
          [N.E4, 0.5], [N.D4, 0.5], [N.C4, 1.5, N.C4], [N.D4, 0.5], [N.E4, 0.5], [N.F4, 0.5], [N.G4, 2, N.E4],
          [N.A4, 0.5], [N.B4, 0.5], [N.C5, 1, N.F4], [N.B4, 1, N.G4], [N.A4, 1, N.F4], [N.G4, 2, N.C4],
          [N.A4, 0.5], [N.B4, 0.5], [N.C5, 1, N.E4], [N.B4, 1, N.G4], [N.A4, 1, N.F4],
          [N.G4, 1, N.C4], [N.A4, 1, N.F4], [N.B4, 1, N.G4], [N.C5, 1, N.E4], [N.G4, 1], [N.F4, 1, N.D4], [N.E4, 2.5, N.C4], [N.R, 0.5],
          [N.E4, 0.5], [N.D4, 0.5], [N.C4, 1.5, N.C4], [N.D4, 0.5], [N.E4, 0.5], [N.F4, 0.5], [N.G4, 2, N.E4],
          [N.C5, 1, N.E4], [N.B4, 1, N.G4], [N.A4, 2, N.F4], [N.A4, 1], [N.G4, 2.5, N.C4], [N.R, 0.5],
          [N.C5, 1, N.E4], [N.B4, 1, N.G4], [N.A4, 1, N.F4], [N.G4, 1, N.E4], [N.A4, 1, N.F4], [N.B4, 1, N.G4],
          [N.C5, 1, N.E4], [N.G4, 1], [N.F4, 1, N.D4], [N.E4, 3, N.C4], [N.R, 1]
        ]
      },
      {
        id: 'builtin-6',
        name: '卡农八音盒 · Canon in C',
        tag: '永恒浪漫',
        type: 'builtin',
        tempo: 410,
        notes: [
          [N.E5, 2, N.C4], [N.D5, 2, N.G3], [N.C5, 2, N.A3], [N.B4, 2, N.E4],
          [N.A4, 2, N.F4], [N.G4, 2, N.C4], [N.A4, 2, N.F4], [N.B4, 2, N.G4],
          [N.C5, 1, N.C4], [N.E5, 1], [N.G5, 1, N.G3], [N.B4, 1], [N.A4, 1, N.A3], [N.C5, 1], [N.E5, 1, N.E4], [N.G4, 1],
          [N.F4, 1, N.F4], [N.A4, 1], [N.C5, 1, N.C4], [N.E4, 1], [N.F4, 1, N.F4], [N.A4, 1], [N.G4, 1, N.G4], [N.B4, 1],
          [N.E5, 1, N.C4], [N.C5, 0.5], [N.D5, 0.5], [N.E5, 1, N.G3], [N.D5, 0.5], [N.C5, 0.5],
          [N.C5, 1, N.A3], [N.A4, 0.5], [N.B4, 0.5], [N.C5, 1, N.E4], [N.B4, 0.5], [N.A4, 0.5],
          [N.A4, 1, N.F4], [N.G4, 0.5], [N.F4, 0.5], [N.G4, 1, N.C4], [N.C5, 1],
          [N.A4, 1, N.F4], [N.C5, 1], [N.B4, 2, N.G4], [N.C5, 4, N.C4]
        ]
      },
      {
        id: 'builtin-7',
        name: '月亮代表我的心 · 致翻翻',
        tag: '浪漫情歌',
        type: 'builtin',
        tempo: 460,
        notes: [
          [N.G4, 1], [N.C5, 1.5, N.C4], [N.E5, 0.5], [N.G5, 1.5, N.E4], [N.E5, 0.5],
          [N.D5, 1, N.G4], [N.C5, 1], [N.A4, 2, N.A3],
          [N.C5, 1.5, N.F4], [N.D5, 0.5], [N.E5, 1.5, N.C4], [N.C5, 0.5],
          [N.D5, 3, N.G4], [N.R, 0.5], [N.G4, 0.5],
          [N.C5, 1.5, N.C4], [N.E5, 0.5], [N.G5, 1.5, N.E4], [N.E5, 0.5],
          [N.D5, 1, N.G4], [N.C5, 1], [N.A4, 2, N.A3],
          [N.C5, 1.5, N.F4], [N.D5, 0.5], [N.E5, 1, N.G4], [N.D5, 1],
          [N.C5, 3.5, N.C4], [N.R, 0.5],
          [N.E5, 1, N.E4], [N.G5, 1], [N.A5, 1.5, N.F4], [N.G5, 0.5],
          [N.E5, 1.5, N.C4], [N.D5, 0.5], [N.C5, 2, N.A3],
          [N.D5, 1.5, N.F4], [N.E5, 0.5], [N.D5, 1, N.G4], [N.C5, 1],
          [N.D5, 3, N.G4], [N.R, 0.5], [N.G4, 0.5],
          [N.C5, 1.5, N.C4], [N.E5, 0.5], [N.G5, 1.5, N.E4], [N.E5, 0.5],
          [N.D5, 1, N.G4], [N.C5, 1], [N.A4, 2, N.A3],
          [N.C5, 1.5, N.F4], [N.D5, 0.5], [N.E5, 1, N.G4], [N.D5, 1],
          [N.C5, 4, N.C4], [N.R, 1]
        ]
      },
      {
        id: 'builtin-8',
        name: '友谊地久天长 · Auld Lang Syne',
        tag: '岁末温情',
        type: 'builtin',
        tempo: 440,
        notes: [
          [N.G4, 1], [N.C5, 1.5, N.C4], [N.C5, 0.5], [N.C5, 1], [N.E5, 1, N.E4],
          [N.D5, 1.5, N.G4], [N.C5, 0.5], [N.D5, 1], [N.E5, 1],
          [N.C5, 1.5, N.C4], [N.C5, 0.5], [N.E5, 1], [N.G5, 1, N.E4], [N.A5, 3, N.F4], [N.A5, 1],
          [N.G5, 1.5, N.C4], [N.E5, 0.5], [N.E5, 1], [N.C5, 1],
          [N.D5, 1.5, N.G4], [N.C5, 0.5], [N.D5, 1], [N.E5, 1],
          [N.C5, 1.5, N.A3], [N.A4, 0.5], [N.A4, 1, N.F4], [N.G4, 1, N.G4], [N.C5, 3.5, N.C4], [N.R, 1]
        ]
      },
      {
        id: 'builtin-9',
        name: '星夜摇篮曲 · Winter Lullaby',
        tag: '晚安星光',
        type: 'builtin',
        tempo: 450,
        notes: [
          [N.C5, 1, N.C4], [N.C5, 1], [N.G5, 1, N.E4], [N.G5, 1],
          [N.A5, 1, N.F4], [N.A5, 1], [N.G5, 2, N.C4],
          [N.F5, 1, N.F4], [N.F5, 1], [N.E5, 1, N.C4], [N.E5, 1],
          [N.D5, 1, N.G4], [N.D5, 1], [N.C5, 2, N.C4],
          [N.G5, 1, N.E4], [N.G5, 1], [N.F5, 1, N.F4], [N.F5, 1],
          [N.E5, 1, N.C4], [N.E5, 1], [N.D5, 2, N.G4],
          [N.G5, 1, N.E4], [N.G5, 1], [N.F5, 1, N.F4], [N.F5, 1],
          [N.E5, 1, N.C4], [N.E5, 1], [N.D5, 2, N.G4],
          [N.C5, 1, N.C4], [N.C5, 1], [N.G5, 1, N.E4], [N.G5, 1],
          [N.A5, 1, N.F4], [N.A5, 1], [N.G5, 2, N.C4],
          [N.F5, 1, N.F4], [N.F5, 1], [N.E5, 1, N.C4], [N.E5, 1],
          [N.D5, 1, N.G4], [N.D5, 1], [N.C5, 3.5, N.C4], [N.R, 1]
        ]
      }
    ];

    this.audioEl.volume = this.volume;
    this.readyPromise = this._loadCustomTracks();
  }

  /* ==================== IndexedDB & LocalStorage for Custom Music ==================== */
  _openDB() {
    return new Promise((resolve, reject) => {
      if (!window.indexedDB) return resolve(null);
      const req = indexedDB.open('fanfan_christmas_music_db', 1);
      req.onupgradeneeded = (e) => {
        const db = e.target.result;
        if (!db.objectStoreNames.contains('files')) {
          db.createObjectStore('files', { keyPath: 'id' });
        }
      };
      req.onsuccess = (e) => resolve(e.target.result);
      req.onerror = () => resolve(null);
    });
  }

  async _loadCustomTracks() {
    const loaded = [];
    // 1. Load URL tracks from localStorage
    try {
      const savedUrls = JSON.parse(localStorage.getItem('fanfan_custom_music_urls') || '[]');
      if (Array.isArray(savedUrls)) {
        savedUrls.forEach((t) => loaded.push({ ...t, type: 'url', tag: '自定义链接' }));
      }
    } catch {}

    // 2. Load local uploaded audio files from IndexedDB
    this.db = await this._openDB();
    if (this.db) {
      await new Promise((resolve) => {
        try {
          const tx = this.db.transaction('files', 'readonly');
          const store = tx.objectStore('files');
          const req = store.getAll();
          req.onsuccess = () => {
            const rows = req.result || [];
            rows.forEach((row) => {
              if (row.blob) {
                const url = URL.createObjectURL(row.blob);
                loaded.push({
                  id: row.id,
                  name: row.name,
                  type: 'file',
                  src: url,
                  tag: '本地导入'
                });
              }
            });
            resolve();
          };
          req.onerror = () => resolve();
        } catch {
          resolve();
        }
      });
    }

    this.customTracks = loaded;
    if (this.onPlaylistChange) this.onPlaylistChange(this.getAllTracks());
  }

  async addLocalFiles(fileList) {
    const added = [];
    for (const file of Array.from(fileList)) {
      if (!file.type.startsWith('audio/') && !/\.(mp3|m4a|wav|ogg|flac|aac)$/i.test(file.name)) {
        continue;
      }
      const id = `custom-file-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const cleanName = file.name.replace(/\.[^.]+$/, '');
      const blobUrl = URL.createObjectURL(file);
      const track = { id, name: cleanName, type: 'file', src: blobUrl, tag: '本地导入' };

      if (this.db) {
        await new Promise((resolve) => {
          try {
            const tx = this.db.transaction('files', 'readwrite');
            tx.objectStore('files').put({ id, name: cleanName, blob: file });
            tx.oncomplete = () => resolve();
            tx.onerror = () => resolve();
          } catch {
            resolve();
          }
        });
      }

      this.customTracks.unshift(track);
      added.push(track);
    }

    if (added.length) {
      if (this.onPlaylistChange) this.onPlaylistChange(this.getAllTracks());
      this.selectTrack(added[0].id, true);
    }
    return added;
  }

  addCustomUrl(name, url) {
    const cleanUrl = (url || '').trim();
    if (!cleanUrl) return null;
    const id = `custom-url-${Date.now()}`;
    const cleanName = (name || '').trim() || '自定义在线音乐';
    const track = { id, name: cleanName, type: 'url', src: cleanUrl, tag: '自定义链接' };
    this.customTracks.unshift(track);
    this._saveUrlTracks();
    if (this.onPlaylistChange) this.onPlaylistChange(this.getAllTracks());
    this.selectTrack(id, true);
    return track;
  }

  async removeCustomTrack(id) {
    const idx = this.customTracks.findIndex((t) => t.id === id);
    if (idx === -1) return;
    const [removed] = this.customTracks.splice(idx, 1);

    if (removed.type === 'file') {
      if (removed.src) URL.revokeObjectURL(removed.src);
      if (this.db) {
        await new Promise((resolve) => {
          try {
            const tx = this.db.transaction('files', 'readwrite');
            tx.objectStore('files').delete(id);
            tx.oncomplete = () => resolve();
            tx.onerror = () => resolve();
          } catch {
            resolve();
          }
        });
      }
    } else {
      this._saveUrlTracks();
    }

    if (this.currentId === id) {
      this.stopAllEngines();
      const all = this.getAllTracks();
      this.currentId = all[0].id;
      if (this.isPlaying) this.play();
    }
    if (this.onPlaylistChange) this.onPlaylistChange(this.getAllTracks());
    if (this.onTrackChange) this.onTrackChange(this.getCurrentTrack());
  }

  _saveUrlTracks() {
    try {
      const urls = this.customTracks
        .filter((t) => t.type === 'url')
        .map(({ id, name, src }) => ({ id, name, src }));
      localStorage.setItem('fanfan_custom_music_urls', JSON.stringify(urls));
    } catch {}
  }

  /* ==================== Track List & Selection ==================== */
  getAllTracks() {
    // 4 handpicked songs first, then user-uploaded custom tracks, then 10 built-in music box tracks
    return [...this.featuredTracks, ...this.customTracks, ...this.builtinTracks];
  }

  getCurrentTrack() {
    const all = this.getAllTracks();
    return all.find((t) => t.id === this.currentId) || all[0];
  }

  getCurrentTrackName() {
    const t = this.getCurrentTrack();
    return t ? t.name : '圣诞八音盒';
  }

  selectTrack(id, autoPlay = true) {
    const all = this.getAllTracks();
    const target = all.find((t) => t.id === id);
    if (!target) return;

    this.stopAllEngines();
    this.currentId = target.id;
    this.noteIndex = 0;

    if (this.onTrackChange) this.onTrackChange(target);
    if (autoPlay) {
      this.isPlaying = false;
      this.play();
    } else {
      this.isPlaying = false;
      if (this.onStateChange) this.onStateChange(false);
    }
  }

  setVolume(val) {
    this.volume = Math.max(0, Math.min(1, Number(val)));
    this.audioEl.volume = this.volume;
    if (this.masterGain) {
      this.masterGain.gain.value = 0.28 * this.volume;
    }
  }

  toggleLoopOne() {
    this.loopOne = !this.loopOne;
    return this.loopOne;
  }

  /* ==================== Web Audio Music Box Engine ==================== */
  _initContext() {
    if (this.ctx) return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    this.ctx = new AudioCtx();

    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = 0.28 * this.volume;

    this.delayNode = this.ctx.createDelay();
    this.delayNode.delayTime.value = 0.28;
    const feedback = this.ctx.createGain();
    feedback.gain.value = 0.25;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 2400;

    this.masterGain.connect(this.ctx.destination);
    this.masterGain.connect(this.delayNode);
    this.delayNode.connect(filter);
    filter.connect(feedback);
    feedback.connect(this.delayNode);
    filter.connect(this.ctx.destination);
  }

  _playTone(freq, durationSec, volume = 0.35) {
    if (!freq || !this.ctx) return;
    const now = this.ctx.currentTime;

    const osc1 = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(freq, now);

    osc2.type = 'triangle';
    osc2.frequency.setValueAtTime(freq * 2, now);

    const osc2Gain = this.ctx.createGain();
    osc2Gain.gain.value = 0.14;

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.018);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + Math.max(durationSec * 1.45, 0.55));

    osc1.connect(gain);
    osc2.connect(osc2Gain);
    osc2Gain.connect(gain);
    gain.connect(this.masterGain);

    osc1.start(now);
    osc2.start(now);
    const stopAt = now + Math.max(durationSec * 1.6, 0.65);
    osc1.stop(stopAt);
    osc2.stop(stopAt);
  }

  _scheduleNextNote() {
    if (!this.isPlaying) return;
    const track = this.getCurrentTrack();
    if (!track || track.type !== 'builtin') return;

    const [freq, beats, harmony] = track.notes[this.noteIndex];
    const ms = beats * track.tempo;

    if (freq > 0) this._playTone(freq, ms / 1000, 0.38);
    if (harmony && harmony > 0) this._playTone(harmony, (ms / 1000) * 1.3, 0.18);

    this.noteIndex++;
    if (this.noteIndex >= track.notes.length) {
      this.noteIndex = 0;
      if (!this.loopOne) {
        this.nextTrack();
        return;
      }
    }

    this.timer = setTimeout(() => this._scheduleNextNote(), ms);
  }

  stopAllEngines() {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    this.audioEl.pause();
  }

  /* ==================== Playback Controls ==================== */
  play() {
    const track = this.getCurrentTrack();
    if (!track) return;

    this.isPlaying = true;
    this.pausedByVideo = false;

    if (track.type === 'builtin') {
      this.audioEl.pause();
      this._initContext();
      if (this.ctx.state === 'suspended') this.ctx.resume();
      if (this.timer) clearTimeout(this.timer);
      this._scheduleNextNote();
    } else {
      if (this.timer) {
        clearTimeout(this.timer);
        this.timer = null;
      }
      if (this.audioEl.src !== track.src) {
        this.audioEl.src = track.src;
      }
      this.audioEl.volume = this.volume;
      this.audioEl.play().catch(() => {});
    }

    if (this.onStateChange) this.onStateChange(true);
    if (this.onTrackChange) this.onTrackChange(track);
  }

  pause() {
    this.isPlaying = false;
    this.stopAllEngines();
    if (this.onStateChange) this.onStateChange(false);
  }

  toggle() {
    if (this.isPlaying) this.pause();
    else this.play();
  }

  nextTrack() {
    const all = this.getAllTracks();
    const idx = all.findIndex((t) => t.id === this.currentId);
    const next = all[(idx + 1) % all.length];
    this.selectTrack(next.id, true);
  }

  prevTrack() {
    const all = this.getAllTracks();
    const idx = all.findIndex((t) => t.id === this.currentId);
    const prev = all[(idx - 1 + all.length) % all.length];
    this.selectTrack(prev.id, true);
  }

  pauseForVideo() {
    if (this.isPlaying) {
      this.pausedByVideo = true;
      this.pause();
    }
  }

  resumeAfterVideo() {
    if (this.pausedByVideo) {
      this.pausedByVideo = false;
      this.play();
    }
  }
}

window.ChristmasMusicBox = ChristmasMusicBox;
