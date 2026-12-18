(function (root) {
  'use strict';

  const DEFAULT_VIDEO_GUIDES = [
    {
      gameId: 'codenames',
      title: 'Codenames Anh–Việt',
      icon: '🔤',
      url: 'https://youtube.com/shorts/gF8geqfVZKw?si=qQIxEZnBpRwaZqGw',
      note: 'Video hướng dẫn nhanh cách chơi Codenames (YouTube Shorts).',
    },
    {
      gameId: 'love-letter',
      title: 'Love Letter',
      icon: '💌',
      url: 'https://youtu.be/Q6pdAId_L0I?si=XV_9d1_njUB7q0t_',
      note: 'Video hướng dẫn chi tiết cách chơi Love Letter.',
    },
    {
      gameId: 'bang',
      title: 'BANG!',
      icon: '🤠',
      url: 'https://youtu.be/cQpejMz6Erw?si=1rOMjQVO3Q8lzPPI',
      note: 'Video hướng dẫn Luật 4 Phe, Tầm Bắn & Thẻ Bài Cơ Bản của BANG! (khanhkhanhlele).',
    },
    {
      gameId: 'king-of-tokyo',
      title: 'King of Tokyo',
      icon: '🦖',
      url: 'https://youtu.be/PvgQh6qV_c0?si=pdBgEwiCRECMo_3q',
      note: 'Video hướng dẫn nhanh luật King of Tokyo (Vua Quái Thú) — bản coup-online cân bằng cho 4–8 người.',
    },
  ];

  class VideoHuongDanChoi {
    constructor(initialGuides = []) {
      this._guides = new Map();
      this._ui = null;
      this._activeGameId = null;

      if (Array.isArray(initialGuides)) {
        for (const item of initialGuides) {
          if (item && item.gameId) {
            this.register(item.gameId, item);
          }
        }
      }
    }

    static parseYouTubeUrl(rawUrl) {
      const str = String(rawUrl || '').trim();
      if (!str) return null;

      let parsed;
      try {
        parsed = new URL(str);
      } catch {
        return null;
      }

      const host = parsed.hostname.replace(/^www\./i, '').toLowerCase();
      const parts = parsed.pathname.split('/').filter(Boolean);
      let videoId = '';
      let isShort = false;

      if (host === 'youtu.be') {
        videoId = parts[0] || '';
      } else if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'youtube-nocookie.com') {
        if (parts[0] === 'shorts' && parts[1]) {
          videoId = parts[1];
          isShort = true;
        } else if (parts[0] === 'embed' && parts[1]) {
          videoId = parts[1];
        } else if (parts[0] === 'watch' || !parts[0]) {
          videoId = parsed.searchParams.get('v') || '';
        }
      } else {
        return null;
      }

      // Clean videoId (allow standard YouTube ID characters)
      videoId = String(videoId).trim();
      if (!/^[A-Za-z0-9_-]{6,20}$/.test(videoId)) {
        return null;
      }

      return {
        videoId,
        isShort,
        embedUrl: `https://www.youtube.com/embed/${videoId}?rel=0&modestbranding=1`,
        watchUrl: isShort
          ? `https://www.youtube.com/shorts/${videoId}`
          : `https://www.youtube.com/watch?v=${videoId}`,
      };
    }

    register(gameId, { title, icon = '🎬', url, note = '' } = {}) {
      if (!gameId) {
        throw new Error('VideoHuongDanChoi.register requires gameId');
      }
      const parsed = VideoHuongDanChoi.parseYouTubeUrl(url);
      if (!parsed) {
        throw new Error(`Invalid YouTube URL for "${gameId}": ${url}`);
      }
      const entry = {
        gameId: String(gameId),
        title: String(title || gameId),
        icon: String(icon || '🎬'),
        url: String(url),
        note: String(note || ''),
        ...parsed,
      };
      this._guides.set(entry.gameId, entry);
      return entry;
    }

    has(gameId) {
      return this._guides.has(gameId);
    }

    get(gameId) {
      return this._guides.get(gameId) || null;
    }

    list() {
      return Array.from(this._guides.values());
    }

    mount({
      modalEl,
      tabsEl,
      noteEl,
      frameWrapEl,
      iframeEl,
      externalLinkEl,
      closeBtnEl,
      getCurrentGameType = null,
    } = {}) {
      this._ui = {
        modalEl,
        tabsEl,
        noteEl,
        frameWrapEl,
        iframeEl,
        externalLinkEl,
        closeBtnEl,
        getCurrentGameType,
      };

      if (tabsEl) {
        tabsEl.addEventListener('click', (e) => {
          const btn = e.target.closest('button[data-videotab]');
          if (!btn) return;
          this.selectGame(btn.dataset.videotab);
        });
      }

      if (closeBtnEl) {
        closeBtnEl.addEventListener('click', () => this.close());
      }

      if (modalEl) {
        modalEl.addEventListener('click', (e) => {
          if (e.target === modalEl) {
            this.close();
          }
        });
      }

      if (typeof document !== 'undefined' && document.addEventListener) {
        document.addEventListener('keydown', (e) => {
          if (
            e.key === 'Escape' &&
            this._ui &&
            this._ui.modalEl &&
            !this._ui.modalEl.classList.contains('hidden')
          ) {
            this.close();
          }
        });
      }

      return this;
    }

    _renderTabs() {
      if (!this._ui || !this._ui.tabsEl) return;
      const tabsEl = this._ui.tabsEl;
      tabsEl.innerHTML = '';
      const doc = tabsEl.ownerDocument || (typeof document !== 'undefined' ? document : null);
      if (!doc) return;

      for (const guide of this.list()) {
        const btn = doc.createElement('button');
        btn.type = 'button';
        btn.className = `seg-btn${guide.gameId === this._activeGameId ? ' active' : ''}`;
        btn.dataset.videotab = guide.gameId;
        btn.textContent = `${guide.icon} ${guide.title}`;
        tabsEl.appendChild(btn);
      }
    }

    selectGame(gameId, fallbackNotice = '') {
      const guide = this.get(gameId) || this.list()[0] || null;
      if (!guide || !this._ui) return false;

      this._activeGameId = guide.gameId;
      const { tabsEl, noteEl, frameWrapEl, iframeEl, externalLinkEl } = this._ui;

      if (tabsEl) {
        tabsEl.querySelectorAll('button[data-videotab]').forEach((b) => {
          b.classList.toggle('active', b.dataset.videotab === guide.gameId);
        });
      }

      if (noteEl) {
        noteEl.textContent = fallbackNotice || guide.note || '';
        noteEl.classList.toggle('hidden', !noteEl.textContent);
      }

      if (frameWrapEl) {
        frameWrapEl.classList.toggle('is-short', Boolean(guide.isShort));
        frameWrapEl.classList.toggle('is-wide', !guide.isShort);
      }

      if (iframeEl) {
        iframeEl.title = `Video hướng dẫn chơi ${guide.title}`;
        iframeEl.src = guide.embedUrl;
      }

      if (externalLinkEl) {
        externalLinkEl.href = guide.watchUrl;
      }

      return true;
    }

    open(preferredGameId) {
      if (!this._ui || !this._ui.modalEl) return false;

      const currentGameId =
        preferredGameId ||
        (typeof this._ui.getCurrentGameType === 'function' ? this._ui.getCurrentGameType() : null);

      const matched = currentGameId && this.has(currentGameId);
      const targetId = matched ? currentGameId : this.list()[0]?.gameId;
      if (!targetId) return false;

      const fallbackNotice =
        currentGameId && !matched
          ? 'Game này nhóm bạn đã quen luật — bên dưới là video hướng dẫn Codenames, Love Letter, BANG! & King of Tokyo:'
          : '';

      this._activeGameId = targetId;
      this._renderTabs();
      this.selectGame(targetId, fallbackNotice);
      this._ui.modalEl.classList.remove('hidden');
      return true;
    }

    close() {
      if (!this._ui) return;
      if (this._ui.modalEl) {
        this._ui.modalEl.classList.add('hidden');
      }
      if (this._ui.iframeEl) {
        this._ui.iframeEl.src = '';
      }
    }
  }

  const videoHuongDanChoi = new VideoHuongDanChoi(DEFAULT_VIDEO_GUIDES);

  if (root && typeof root === 'object') {
    root.VideoHuongDanChoi = VideoHuongDanChoi;
    root.videoHuongDanChoi = videoHuongDanChoi;
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
      VideoHuongDanChoi,
      DEFAULT_VIDEO_GUIDES,
      videoHuongDanChoi,
    };
  }
})(typeof window !== 'undefined' ? window : globalThis);
