'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { VideoHuongDanChoi, videoHuongDanChoi } = require('../public/games/videoGuide');

function makeClassList(initial = []) {
  const set = new Set(initial);
  return {
    add: (...cls) => cls.forEach((c) => set.add(c)),
    remove: (...cls) => cls.forEach((c) => set.delete(c)),
    toggle: (c, force) => {
      if (force === undefined) {
        if (set.has(c)) set.delete(c);
        else set.add(c);
      } else if (force) set.add(c);
      else set.delete(c);
    },
    contains: (c) => set.has(c),
  };
}

function makeFakeElement() {
  const children = [];
  return {
    classList: makeClassList(),
    dataset: {},
    children,
    innerHTML: '',
    textContent: '',
    src: '',
    href: '',
    title: '',
    ownerDocument: {
      createElement: () => makeFakeElement(),
    },
    addEventListener: () => {},
    appendChild: (c) => {
      children.push(c);
      return c;
    },
    querySelectorAll: (sel) => (sel === 'button[data-videotab]' ? children : []),
  };
}

test('1. VideoHuongDanChoi.parseYouTubeUrl handles Shorts, youtu.be, watch, embed & invalid URLs', () => {
  const shorts = VideoHuongDanChoi.parseYouTubeUrl(
    'https://youtube.com/shorts/gF8geqfVZKw?si=qQIxEZnBpRwaZqGw',
  );
  assert.deepEqual(shorts, {
    videoId: 'gF8geqfVZKw',
    isShort: true,
    embedUrl: 'https://www.youtube.com/embed/gF8geqfVZKw?rel=0&modestbranding=1',
    watchUrl: 'https://www.youtube.com/shorts/gF8geqfVZKw',
  });

  const shortLink = VideoHuongDanChoi.parseYouTubeUrl(
    'https://youtu.be/Q6pdAId_L0I?si=XV_9d1_njUB7q0t_',
  );
  assert.deepEqual(shortLink, {
    videoId: 'Q6pdAId_L0I',
    isShort: false,
    embedUrl: 'https://www.youtube.com/embed/Q6pdAId_L0I?rel=0&modestbranding=1',
    watchUrl: 'https://www.youtube.com/watch?v=Q6pdAId_L0I',
  });

  const watch = VideoHuongDanChoi.parseYouTubeUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=5s');
  assert.equal(watch.videoId, 'dQw4w9WgXcQ');
  assert.equal(watch.isShort, false);

  assert.equal(VideoHuongDanChoi.parseYouTubeUrl('https://example.com/abc'), null);
  assert.equal(VideoHuongDanChoi.parseYouTubeUrl('not-a-url'), null);
});

test('2. Default VideoHuongDanChoi registers codenames, love-letter, bang & king-of-tokyo and supports registering new games', () => {
  assert.equal(videoHuongDanChoi.has('codenames'), true);
  assert.equal(videoHuongDanChoi.has('love-letter'), true);
  assert.equal(videoHuongDanChoi.has('bang'), true);
  assert.equal(videoHuongDanChoi.has('king-of-tokyo'), true);
  assert.equal(videoHuongDanChoi.get('bang').videoId, 'cQpejMz6Erw');
  assert.equal(videoHuongDanChoi.get('king-of-tokyo').videoId, 'PvgQh6qV_c0');
  assert.equal(videoHuongDanChoi.has('coup'), false);
  assert.equal(videoHuongDanChoi.has('werewolf'), false);
  assert.equal(videoHuongDanChoi.list().length, 4);

  const custom = new VideoHuongDanChoi();
  custom.register('coup', {
    title: 'Coup',
    icon: '🃏',
    url: 'https://youtu.be/abcDEF12345',
  });
  assert.equal(custom.has('coup'), true);
  assert.equal(custom.get('coup').videoId, 'abcDEF12345');
  assert.throws(() => custom.register('bad', { title: 'Bad', url: 'https://example.com' }));
});

test('3. VideoHuongDanChoi mount/open/close sets short vs wide aspect, fallback notice & resets iframe src', () => {
  const modalEl = makeFakeElement();
  modalEl.classList.add('hidden');
  const tabsEl = makeFakeElement();
  const noteEl = makeFakeElement();
  const frameWrapEl = makeFakeElement();
  const iframeEl = makeFakeElement();
  const externalLinkEl = makeFakeElement();
  const closeBtnEl = makeFakeElement();

  const manager = new VideoHuongDanChoi([
    {
      gameId: 'codenames',
      title: 'Codenames Anh–Việt',
      icon: '🔤',
      url: 'https://youtube.com/shorts/gF8geqfVZKw?si=qQIxEZnBpRwaZqGw',
      note: 'Shorts note',
    },
    {
      gameId: 'love-letter',
      title: 'Love Letter',
      icon: '💌',
      url: 'https://youtu.be/Q6pdAId_L0I?si=XV_9d1_njUB7q0t_',
      note: 'Wide note',
    },
  ]);

  manager.mount({
    modalEl,
    tabsEl,
    noteEl,
    frameWrapEl,
    iframeEl,
    externalLinkEl,
    closeBtnEl,
  });

  // Open Codenames (Shorts -> is-short)
  assert.equal(manager.open('codenames'), true);
  assert.equal(modalEl.classList.contains('hidden'), false);
  assert.equal(frameWrapEl.classList.contains('is-short'), true);
  assert.equal(frameWrapEl.classList.contains('is-wide'), false);
  assert.equal(iframeEl.src, 'https://www.youtube.com/embed/gF8geqfVZKw?rel=0&modestbranding=1');
  assert.equal(externalLinkEl.href, 'https://www.youtube.com/shorts/gF8geqfVZKw');
  assert.equal(tabsEl.children.length, 2);

  // Switch to Love Letter (16:9 -> is-wide)
  assert.equal(manager.open('love-letter'), true);
  assert.equal(frameWrapEl.classList.contains('is-short'), false);
  assert.equal(frameWrapEl.classList.contains('is-wide'), true);
  assert.equal(iframeEl.src, 'https://www.youtube.com/embed/Q6pdAId_L0I?rel=0&modestbranding=1');
  assert.equal(externalLinkEl.href, 'https://www.youtube.com/watch?v=Q6pdAId_L0I');

  // Open game without video -> fallback to first guide with helpful notice
  assert.equal(manager.open('coup'), true);
  assert.ok(noteEl.textContent.includes('Codenames, Love Letter, BANG! & King of Tokyo'));
  assert.equal(iframeEl.src, 'https://www.youtube.com/embed/gF8geqfVZKw?rel=0&modestbranding=1');

  // Close resets iframe.src to stop playback
  manager.close();
  assert.equal(modalEl.classList.contains('hidden'), true);
  assert.equal(iframeEl.src, '');
});
