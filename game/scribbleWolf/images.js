'use strict';

const crypto = require('node:crypto');
const { SW_LIMITS } = require('./rules');

const PNG_SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const IHDR_TYPE = Buffer.from('IHDR', 'ascii');

function toBuffer(raw) {
  if (Buffer.isBuffer(raw)) return raw;
  if (raw instanceof ArrayBuffer) return Buffer.from(raw);
  if (ArrayBuffer.isView(raw)) {
    return Buffer.from(raw.buffer, raw.byteOffset, raw.byteLength);
  }
  return null;
}

/**
 * Validate PNG binary strictly against signature, IHDR header, dimensions & byte cap.
 * kind: 'avatar' | 'skin' | 'decal' | 'chat'
 */
function validatePng(raw, kind = 'avatar') {
  const buf = toBuffer(raw);
  if (!buf) {
    return { ok: false, error: 'Dữ liệu ảnh phải là định dạng nhị phân (PNG).' };
  }

  const isChat = kind === 'chat';
  const isSummon = kind === 'summon';
  const maxBytes = isChat
    ? SW_LIMITS.CHAT_IMAGE_MAX_BYTES
    : (isSummon ? SW_LIMITS.SUMMON_MAX_BYTES : SW_LIMITS.IMAGE_MAX_BYTES);
  if (buf.length < SW_LIMITS.IMAGE_MIN_BYTES) {
    return { ok: false, error: 'File ảnh PNG quá nhỏ hoặc bị hỏng.' };
  }
  if (buf.length > maxBytes) {
    const kb = Math.round(maxBytes / 1024);
    return { ok: false, error: `Ảnh vượt quá giới hạn ${kb} KB.` };
  }

  if (!buf.subarray(0, 8).equals(PNG_SIG)) {
    return { ok: false, error: 'Chữ ký file không phải PNG hợp lệ.' };
  }
  // First chunk length should be 13 bytes for IHDR and type must be 'IHDR'
  const ihdrLen = buf.readUInt32BE(8);
  if (ihdrLen !== 13 || !buf.subarray(12, 16).equals(IHDR_TYPE)) {
    return { ok: false, error: 'Cấu trúc IHDR của PNG không hợp lệ.' };
  }

  const width = buf.readUInt32BE(16);
  const height = buf.readUInt32BE(20);

  if (isChat) {
    const ok256 = width === SW_LIMITS.CHAT_CANVAS_W && height === SW_LIMITS.CHAT_CANVAS_H;
    const ok128 = width === SW_LIMITS.CHAT_FALLBACK_W && height === SW_LIMITS.CHAT_FALLBACK_H;
    if (!ok256 && !ok128) {
      return {
        ok: false,
        error: `Ảnh chat phải có kích thước ${SW_LIMITS.CHAT_CANVAS_W}×${SW_LIMITS.CHAT_CANVAS_H} hoặc ${SW_LIMITS.CHAT_FALLBACK_W}×${SW_LIMITS.CHAT_FALLBACK_H}.`,
      };
    }
  } else {
    const ok256 = width === SW_LIMITS.CANVAS_SIZE && height === SW_LIMITS.CANVAS_SIZE;
    const ok128 = width === SW_LIMITS.CANVAS_FALLBACK_SIZE && height === SW_LIMITS.CANVAS_FALLBACK_SIZE;
    if (!ok256 && !ok128) {
      return {
        ok: false,
        error: `Ảnh vẽ phải có kích thước ${SW_LIMITS.CANVAS_SIZE}×${SW_LIMITS.CANVAS_SIZE} hoặc ${SW_LIMITS.CANVAS_FALLBACK_SIZE}×${SW_LIMITS.CANVAS_FALLBACK_SIZE}.`,
      };
    }
  }

  const hash = crypto.createHash('sha1').update(buf).digest('hex').slice(0, 12);
  const ref = `i:${hash}`;
  return { ok: true, ref, hash, buffer: buf, width, height };
}

function collectReferencedHashes(sw) {
  const used = new Set();
  if (!sw) return used;
  const addRef = (ref) => {
    if (typeof ref === 'string' && ref.startsWith('i:')) {
      used.add(ref.slice(2));
    }
  };
  for (const p of Object.values(sw.players || {})) {
    addRef(p.avatarRef);
    addRef(p.skinRef);
    addRef(p.bubbleRef);
  }
  for (const d of sw.decals || []) {
    addRef(d.ref);
  }
  for (const sm of sw.summons || []) {
    addRef(sm.ref);
  }
  for (const b of sw.bodies || []) {
    addRef(b.decalRef);
  }
  if (sw.meeting) {
    addRef(sw.meeting.crimeSceneRef);
    if (Array.isArray(sw.meeting.messages)) {
      const recent = sw.meeting.messages.slice(-SW_LIMITS.MAX_MEETING_MESSAGES);
      for (const msg of recent) {
        if (msg && msg.imageRef) addRef(msg.imageRef);
      }
    }
  }
  return used;
}

function storeImage(sw, validated) {
  if (!sw.images) sw.images = new Map();
  if (sw.images.has(validated.hash)) {
    return { ok: true, ref: validated.ref };
  }
  if (sw.images.size >= SW_LIMITS.MAX_ROOM_IMAGES) {
    const used = collectReferencedHashes(sw);
    // Prune unreferenced images first (oldest inserted first)
    for (const key of Array.from(sw.images.keys())) {
      if (!used.has(key)) {
        sw.images.delete(key);
        if (sw.images.size < SW_LIMITS.MAX_ROOM_IMAGES) break;
      }
    }
    if (sw.images.size >= SW_LIMITS.MAX_ROOM_IMAGES) {
      return { ok: false, error: 'Kho ảnh phòng đã đầy.' };
    }
  }
  sw.images.set(validated.hash, Buffer.from(validated.buffer));
  return { ok: true, ref: validated.ref };
}

function fetchImages(sw, refs) {
  if (!sw || !sw.images) return {};
  const list = Array.isArray(refs) ? refs.slice(0, SW_LIMITS.MAX_FETCH_REFS) : [];
  const out = {};
  for (const ref of list) {
    if (typeof ref !== 'string' || !ref.startsWith('i:')) continue;
    const hash = ref.slice(2);
    const buf = sw.images.get(hash);
    if (buf) {
      out[ref] = buf;
    }
  }
  return out;
}

function pruneImagesOnRestart(sw) {
  if (!sw || !sw.images) return;
  const keep = new Set();
  for (const p of Object.values(sw.players || {})) {
    if (!p.isBot && typeof p.avatarRef === 'string' && p.avatarRef.startsWith('i:')) {
      keep.add(p.avatarRef.slice(2));
    }
  }
  for (const key of Array.from(sw.images.keys())) {
    if (!keep.has(key)) {
      sw.images.delete(key);
    }
  }
}

function replaceImageRef(sw, targetRef, fallbackRef = 'p:1') {
  if (!sw || typeof targetRef !== 'string' || !targetRef.startsWith('i:')) return 0;
  let replaced = 0;
  for (const p of Object.values(sw.players || {})) {
    if (p.avatarRef === targetRef) {
      p.avatarRef = fallbackRef;
      replaced += 1;
    }
    if (p.skinRef === targetRef) {
      p.skinRef = null;
      p.disguised = false;
      replaced += 1;
    }
    if (p.bubbleRef === targetRef) {
      p.bubbleRef = null;
      p.bubbleUntil = 0;
      replaced += 1;
    }
  }
  for (const d of sw.decals || []) {
    if (d.ref === targetRef) {
      d.ref = 'd:1';
      replaced += 1;
    }
  }
  if (Array.isArray(sw.summons)) {
    const before = sw.summons.length;
    sw.summons = sw.summons.filter((sm) => sm.ref !== targetRef);
    replaced += before - sw.summons.length;
  }
  for (const b of sw.bodies || []) {
    if (b.decalRef === targetRef) {
      b.decalRef = 'd:1';
      replaced += 1;
    }
  }
  if (sw.meeting) {
    if (sw.meeting.crimeSceneRef === targetRef) {
      sw.meeting.crimeSceneRef = 'd:1';
      replaced += 1;
    }
    if (Array.isArray(sw.meeting.messages)) {
      for (const msg of sw.meeting.messages) {
        if (msg && msg.imageRef === targetRef) {
          msg.imageRef = null;
          msg.hiddenByHost = true;
          msg.text = '[Ảnh đã bị chủ phòng ẩn]';
          replaced += 1;
        }
      }
    }
  }
  if (sw.images) {
    sw.images.delete(targetRef.slice(2));
  }
  return replaced;
}

module.exports = {
  validatePng,
  storeImage,
  fetchImages,
  pruneImagesOnRestart,
  replaceImageRef,
  collectReferencedHashes,
  toBuffer,
};
