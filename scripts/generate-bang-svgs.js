#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');

const OUT_DIR = path.join(__dirname, '..', 'public', 'assets', 'bang');
fs.mkdirSync(OUT_DIR, { recursive: true });

function starPoints(cx, cy, outerR, innerR, points = 6) {
  const pts = [];
  for (let i = 0; i < points * 2; i += 1) {
    const r = i % 2 === 0 ? outerR : innerR;
    const angle = (Math.PI / points) * i - Math.PI / 2;
    pts.push(`${(cx + r * Math.cos(angle)).toFixed(1)},${(cy + r * Math.sin(angle)).toFixed(1)}`);
  }
  return pts.join(' ');
}

function escapeXml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function wrapCardSvg({
  id,
  bgTop,
  bgBot,
  frameColor,
  bannerText,
  subText,
  ribbonBg = '#2b1608',
  ribbonFg = '#fde68a',
  badgeText = '',
  badgeBg = '#b45309',
  art,
  isPoster = false,
}) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 480" width="360" height="480">
  <defs>
    <linearGradient id="bg-${id}" x1="0" y1="0" x2="0.2" y2="1">
      <stop offset="0%" stop-color="${bgTop}"/>
      <stop offset="100%" stop-color="${bgBot}"/>
    </linearGradient>
    <radialGradient id="glow-${id}" cx="50%" cy="44%" r="55%">
      <stop offset="0%" stop-color="rgba(255,244,214,0.34)"/>
      <stop offset="100%" stop-color="rgba(0,0,0,0)"/>
    </radialGradient>
  </defs>
  <rect width="360" height="480" rx="22" fill="${frameColor}"/>
  <rect x="12" y="12" width="336" height="456" rx="16" fill="url(#bg-${id})" stroke="#2a1508" stroke-width="4"/>
  <rect x="20" y="20" width="320" height="440" rx="12" fill="none" stroke="rgba(42,21,8,0.45)" stroke-width="2" stroke-dasharray="${isPoster ? '8 5' : 'none'}"/>
  <rect x="20" y="20" width="320" height="440" rx="12" fill="url(#glow-${id})"/>
  <!-- Corner rivets -->
  <circle cx="30" cy="30" r="4" fill="#d97706" stroke="#2a1508" stroke-width="1.8"/>
  <circle cx="330" cy="30" r="4" fill="#d97706" stroke="#2a1508" stroke-width="1.8"/>
  <circle cx="30" cy="450" r="4" fill="#d97706" stroke="#2a1508" stroke-width="1.8"/>
  <circle cx="330" cy="450" r="4" fill="#d97706" stroke="#2a1508" stroke-width="1.8"/>
  <!-- Top banner -->
  <rect x="34" y="34" width="292" height="48" rx="10" fill="${ribbonBg}" stroke="#f59e0b" stroke-width="2.2"/>
  <text x="180" y="65" text-anchor="middle" font-family="Georgia, 'Times New Roman', serif" font-weight="900" font-size="22" letter-spacing="1.2" fill="${ribbonFg}">${escapeXml(bannerText)}</text>
  ${badgeText ? `<rect x="250" y="90" width="84" height="28" rx="14" fill="${badgeBg}" stroke="#1f1108" stroke-width="2"/><text x="292" y="109" text-anchor="middle" font-family="Arial, sans-serif" font-weight="800" font-size="13" fill="#fff">${escapeXml(badgeText)}</text>` : ''}
  <!-- Artwork stage -->
  <g transform="translate(180,256)">
    <circle cx="0" cy="-6" r="118" fill="rgba(255,248,231,0.16)" stroke="rgba(42,21,8,0.32)" stroke-width="2.5"/>
    ${art}
  </g>
  <!-- Bottom subtitle ribbon -->
  <rect x="34" y="400" width="292" height="42" rx="10" fill="rgba(30,15,6,0.86)" stroke="#d97706" stroke-width="1.8"/>
  <text x="180" y="426" text-anchor="middle" font-family="Arial, sans-serif" font-weight="700" font-size="15" fill="#fef3c7">${escapeXml(subText)}</text>
</svg>`;
}

function makeCardBack() {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 480" width="360" height="480">
  <defs>
    <linearGradient id="bg-back" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#5c2d16"/>
      <stop offset="50%" stop-color="#3b1b0c"/>
      <stop offset="100%" stop-color="#220e05"/>
    </linearGradient>
    <radialGradient id="med-back" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#fbbf24"/>
      <stop offset="100%" stop-color="#92400e"/>
    </radialGradient>
  </defs>
  <rect width="360" height="480" rx="22" fill="#d97706"/>
  <rect x="10" y="10" width="340" height="460" rx="18" fill="url(#bg-back)" stroke="#231006" stroke-width="4"/>
  <rect x="24" y="24" width="312" height="432" rx="12" fill="none" stroke="#f59e0b" stroke-width="2.5" stroke-dasharray="10 6"/>
  <rect x="34" y="34" width="292" height="412" rx="8" fill="none" stroke="rgba(251,191,36,0.35)" stroke-width="1.5"/>
  <!-- Corner spurs -->
  <circle cx="42" cy="42" r="7" fill="#f59e0b" stroke="#1f0d05" stroke-width="2"/>
  <circle cx="318" cy="42" r="7" fill="#f59e0b" stroke="#1f0d05" stroke-width="2"/>
  <circle cx="42" cy="438" r="7" fill="#f59e0b" stroke="#1f0d05" stroke-width="2"/>
  <circle cx="318" cy="438" r="7" fill="#f59e0b" stroke="#1f0d05" stroke-width="2"/>
  <!-- Center emblem -->
  <g transform="translate(180,240)">
    <circle cx="0" cy="0" r="102" fill="#2a1207" stroke="#f59e0b" stroke-width="5"/>
    <circle cx="0" cy="0" r="88" fill="none" stroke="#fbbf24" stroke-width="2" stroke-dasharray="4 4"/>
    <polygon points="${starPoints(0, 0, 74, 34, 6)}" fill="url(#med-back)" stroke="#231006" stroke-width="4"/>
    <circle cx="0" cy="0" r="30" fill="#3b1b0c" stroke="#fde68a" stroke-width="2.5"/>
    <text x="0" y="10" text-anchor="middle" font-family="Georgia, serif" font-weight="900" font-size="26" fill="#fde68a">!</text>
  </g>
  <text x="180" y="96" text-anchor="middle" font-family="Georgia, serif" font-weight="900" font-size="40" letter-spacing="4" fill="#fbbf24" stroke="#1f0d05" stroke-width="1.5">BANG!</text>
  <text x="180" y="405" text-anchor="middle" font-family="Georgia, serif" font-weight="700" font-size="16" letter-spacing="3" fill="#fde68a">WILD WEST</text>
</svg>`;
}

function revolverSvg(scale = 1, rot = 0, metal = '#cbd5e1', grip = '#78350f') {
  return `<g transform="rotate(${rot}) scale(${scale})">
    <path d="M-76,-14 L46,-14 L52,-4 L-32,-4 L-38,16 L-58,16 L-76,-14 Z" fill="${metal}" stroke="#1c1917" stroke-width="3.5" stroke-linejoin="round"/>
    <rect x="-26" y="-26" width="38" height="22" rx="4" fill="#94a3b8" stroke="#1c1917" stroke-width="3.5"/>
    <circle cx="-7" cy="-15" r="5" fill="#334155"/>
    <path d="M-58,14 Q-78,42 -68,68 L-40,68 Q-36,36 -40,14 Z" fill="${grip}" stroke="#1c1917" stroke-width="3.5" stroke-linejoin="round"/>
    <path d="M-36,4 Q-20,26 -4,14" fill="none" stroke="#1c1917" stroke-width="3.5" stroke-linecap="round"/>
    <rect x="44" y="-17" width="8" height="7" fill="#475569" stroke="#1c1917" stroke-width="2"/>
  </g>`;
}

function hatSvg(color = '#78350f', band = '#d97706', y = -68, scale = 1) {
  return `<g transform="translate(0,${y}) scale(${scale})">
    <path d="M-44,12 L-30,-30 Q0,-40 30,-30 L44,12 Z" fill="${color}" stroke="#1c1917" stroke-width="4" stroke-linejoin="round"/>
    <rect x="-42" y="2" width="84" height="10" rx="3" fill="${band}" stroke="#1c1917" stroke-width="2.5"/>
    <path d="M-76,12 Q0,28 76,12 Q64,26 0,28 Q-64,26 -76,12 Z" fill="${color}" stroke="#1c1917" stroke-width="4" stroke-linejoin="round"/>
  </g>`;
}

function makeCharacterPortrait({
  skin = '#f5cfa0',
  hair = '#3f2314',
  coat = '#7c2d12',
  shirt = '#fef3c7',
  hatColor = '#78350f',
  hatBand = '#f59e0b',
  noHat = false,
  beard = false,
  mustache = false,
  scar = false,
  bandana = '',
  eyepatch = false,
  glasses = false,
  prop = '',
}) {
  return `
    <!-- Coat & shoulders -->
    <path d="M-84,116 Q-80,46 -32,34 L32,34 Q80,46 84,116 Z" fill="${coat}" stroke="#1c1917" stroke-width="4.5" stroke-linejoin="round"/>
    <polygon points="-24,34 0,92 24,34" fill="${shirt}" stroke="#1c1917" stroke-width="3"/>
    <path d="M-24,34 L-34,70 L-8,66 Z" fill="${coat}" stroke="#1c1917" stroke-width="3"/>
    <path d="M24,34 L34,70 L8,66 Z" fill="${coat}" stroke="#1c1917" stroke-width="3"/>
    <!-- Neck & Head -->
    <rect x="-15" y="16" width="30" height="24" rx="8" fill="${skin}" stroke="#1c1917" stroke-width="3"/>
    <ellipse cx="0" cy="-16" rx="44" ry="50" fill="${skin}" stroke="#1c1917" stroke-width="4.5"/>
    <!-- Hair -->
    ${noHat ? `<path d="M-44,-22 Q-46,-68 0,-70 Q46,-68 44,-22 Q24,-46 0,-40 Q-24,-46 -44,-22 Z" fill="${hair}" stroke="#1c1917" stroke-width="3.5"/>` : `<path d="M-42,-36 L-44,-8 L-34,-24 Z M42,-36 L44,-8 L34,-24 Z" fill="${hair}"/>`}
    <!-- Eyes -->
    <ellipse cx="-16" cy="-18" rx="6" ry="5" fill="#1c1917"/>
    <ellipse cx="16" cy="-18" rx="6" ry="5" fill="#1c1917"/>
    <circle cx="-14" cy="-20" r="1.8" fill="#fff"/>
    <circle cx="18" cy="-20" r="1.8" fill="#fff"/>
    <path d="M-27,-29 L-6,-25 M27,-29 L6,-25" stroke="${hair}" stroke-width="4" stroke-linecap="round"/>
    ${eyepatch ? `<path d="M-42,-30 L42,-6" stroke="#1c1917" stroke-width="3"/><ellipse cx="16" cy="-18" rx="11" ry="9" fill="#111827" stroke="#f59e0b" stroke-width="2"/>` : ''}
    ${glasses ? `<circle cx="-16" cy="-18" r="11" fill="rgba(186,230,253,0.35)" stroke="#d97706" stroke-width="2.5"/><circle cx="16" cy="-18" r="11" fill="rgba(186,230,253,0.35)" stroke="#d97706" stroke-width="2.5"/><line x1="-5" y1="-18" x2="5" y2="-18" stroke="#d97706" stroke-width="2.5"/>` : ''}
    ${scar ? `<path d="M12,-34 L24,-6 M15,-22 L22,-24" stroke="#b91c1c" stroke-width="2.8" stroke-linecap="round"/>` : ''}
    <!-- Nose & Mouth -->
    <path d="M0,-14 L-4,-2 L4,-2" fill="none" stroke="#9a5b32" stroke-width="2.5" stroke-linecap="round"/>
    ${beard ? `<path d="M-38,-2 Q-38,42 0,46 Q38,42 38,-2 Q20,16 0,14 Q-20,16 -38,-2 Z" fill="${hair}" stroke="#1c1917" stroke-width="3.5"/>` : ''}
    ${mustache ? `<path d="M-24,8 Q-10,-2 0,6 Q10,-2 24,8 Q10,16 0,10 Q-10,16 -24,8 Z" fill="${hair}" stroke="#1c1917" stroke-width="2.5"/>` : '<path d="M-12,12 Q0,18 12,12" fill="none" stroke="#7c2d12" stroke-width="3" stroke-linecap="round"/>'}
    ${bandana ? `<path d="M-40,-4 Q0,6 40,-4 L32,34 Q0,44 -32,34 Z" fill="${bandana}" stroke="#1c1917" stroke-width="3.5"/>` : ''}
    ${noHat ? '' : hatSvg(hatColor, hatBand, -62, 0.96)}
    ${prop}
  `;
}

const CARDS = [
  // ---- ROLES (4) ----
  {
    file: 'role_sheriff.svg',
    bgTop: '#fef3c7',
    bgBot: '#d97706',
    frameColor: '#92400e',
    bannerText: 'CẢNH SÁT TRƯỞNG',
    subText: 'Tiêu diệt Tội phạm & Kẻ phản bội',
    badgeText: '+1 MÁU',
    badgeBg: '#b45309',
    art: `
      <polygon points="${starPoints(0, -10, 96, 46, 6)}" fill="#fbbf24" stroke="#1c1917" stroke-width="5"/>
      <polygon points="${starPoints(0, -10, 68, 34, 6)}" fill="#fef08a" stroke="#92400e" stroke-width="3"/>
      <circle cx="0" cy="-10" r="24" fill="#92400e" stroke="#1c1917" stroke-width="3"/>
      <text x="0" y="-2" text-anchor="middle" font-family="Georgia, serif" font-weight="900" font-size="22" fill="#fef3c7">★</text>
      ${[-68, 68].map((x, idx) => `<circle cx="${x}" cy="${idx ? 50 : -70}" r="10" fill="#fde68a" stroke="#1c1917" stroke-width="2.5"/>`).join('')}
    `,
  },
  {
    file: 'role_deputy.svg',
    bgTop: '#e0f2fe',
    bgBot: '#0284c7',
    frameColor: '#1e3a8a',
    bannerText: 'CẢNH SÁT PHÓ',
    subText: 'Bảo vệ Cảnh sát trưởng thắng',
    badgeText: 'CHÍNH NGHĨA',
    badgeBg: '#1d4ed8',
    art: `
      <path d="M-74,-52 L74,-52 L74,10 Q74,78 0,104 Q-74,78 -74,10 Z" fill="#1e40af" stroke="#0f172a" stroke-width="5"/>
      <path d="M-56,-34 L56,-34 L56,8 Q56,60 0,82 Q-56,60 -56,8 Z" fill="#38bdf8" stroke="#0f172a" stroke-width="3"/>
      <polygon points="${starPoints(0, 12, 42, 18, 5)}" fill="#f8fafc" stroke="#0f172a" stroke-width="3.5"/>
    `,
  },
  {
    file: 'role_outlaw.svg',
    bgTop: '#fee2e2',
    bgBot: '#b91c1c',
    frameColor: '#7f1d1d',
    bannerText: 'TỘI PHẠM',
    subText: 'Hạ gục Cảnh sát trưởng để thắng',
    badgeText: 'TRUY NÃ',
    badgeBg: '#991b1b',
    isPoster: true,
    art: `
      <g transform="translate(-14,22)">${revolverSvg(0.95, -35, '#cbd5e1', '#451a03')}</g>
      <g transform="translate(14,22) scale(-1,1)">${revolverSvg(0.95, -35, '#cbd5e1', '#451a03')}</g>
      <circle cx="0" cy="-34" r="44" fill="#fef2f2" stroke="#1c1917" stroke-width="4.5"/>
      <circle cx="-15" cy="-38" r="10" fill="#1c1917"/>
      <circle cx="15" cy="-38" r="10" fill="#1c1917"/>
      <polygon points="0,-24 -6,-12 6,-12" fill="#1c1917"/>
      <path d="M-40,-14 Q0,-4 40,-14 L30,22 Q0,30 -30,22 Z" fill="#dc2626" stroke="#1c1917" stroke-width="3.5"/>
      ${hatSvg('#1c1917', '#dc2626', -74, 0.9)}
    `,
  },
  {
    file: 'role_renegade.svg',
    bgTop: '#ede9fe',
    bgBot: '#5b21b6',
    frameColor: '#3b0764',
    bannerText: 'KẺ PHẢN BỘI',
    subText: 'Sống sót cuối cùng một mình',
    badgeText: 'ĐỘC TÔN',
    badgeBg: '#6d28d9',
    art: `
      <path d="M-76,96 L0,-86 L76,96 Z" fill="#1e1b4b" stroke="#0f172a" stroke-width="4.5"/>
      <circle cx="0" cy="-22" r="42" fill="#0f172a" stroke="#a78bfa" stroke-width="3.5"/>
      <path d="M-24,-24 L-8,-18 L-20,-14 Z M24,-24 L8,-18 L20,-14 Z" fill="#fbbf24"/>
      <path d="M-42,-8 Q0,4 42,-8 L36,34 Q0,44 -36,34 Z" fill="#4c1d95" stroke="#0f172a" stroke-width="3.5"/>
      ${hatSvg('#1e1b4b', '#a855f7', -66, 0.92)}
    `,
  },

  // ---- 16 CHARACTERS ----
  {
    file: 'char_bart_cassidy.svg',
    bgTop: '#fde68a', bgBot: '#b45309', frameColor: '#78350f',
    bannerText: 'BART CASSIDY', subText: 'Mất 1 máu → Rút 1 lá bài', badgeText: '4 MÁU', isPoster: true,
    art: makeCharacterPortrait({
      coat: '#9a3412', hatColor: '#78350f', beard: true, hair: '#451a03',
      prop: `<g transform="translate(64,34) rotate(14)"><rect x="-20" y="-28" width="40" height="56" rx="6" fill="#fff" stroke="#1c1917" stroke-width="3"/><text x="0" y="10" text-anchor="middle" font-size="26" fill="#dc2626">♥</text></g>`,
    }),
  },
  {
    file: 'char_black_jack.svg',
    bgTop: '#e2e8f0', bgBot: '#475569', frameColor: '#1e293b',
    bannerText: 'BLACK JACK', subText: 'Lá rút thứ 2 Đỏ → Rút thêm 1 lá', badgeText: '4 MÁU', isPoster: true,
    art: makeCharacterPortrait({
      coat: '#1e293b', hatColor: '#0f172a', hatBand: '#ef4444', mustache: true, hair: '#111827',
      prop: `<g transform="translate(-62,42) rotate(-14)"><rect x="-18" y="-26" width="36" height="52" rx="5" fill="#fff" stroke="#1c1917" stroke-width="3"/><text x="0" y="9" text-anchor="middle" font-size="24" fill="#dc2626">♦</text></g>`,
    }),
  },
  {
    file: 'char_calamity_janet.svg',
    bgTop: '#fee2e2', bgBot: '#be123c', frameColor: '#881337',
    bannerText: 'CALAMITY JANET', subText: 'BANG! ↔ Trượt (Missed!) đổi vai', badgeText: '4 MÁU', isPoster: true,
    art: makeCharacterPortrait({
      coat: '#9f1239', shirt: '#ffe4e6', hatColor: '#78350f', hatBand: '#fb7185', hair: '#92400e',
      prop: `<g transform="translate(68,52)">${revolverSvg(0.65, -25, '#e2e8f0', '#78350f')}</g>`,
    }),
  },
  {
    file: 'char_el_gringo.svg',
    bgTop: '#ffedd5', bgBot: '#c2410c', frameColor: '#7c2d12',
    bannerText: 'EL GRINGO', subText: 'Bị ai bắn trúng → Rút 1 lá từ tay họ', badgeText: '3 MÁU', isPoster: true,
    art: makeCharacterPortrait({
      coat: '#b45309', hatColor: '#eab308', hatBand: '#dc2626', mustache: true, hair: '#1c1917', scar: true,
    }),
  },
  {
    file: 'char_jesse_jones.svg',
    bgTop: '#fef3c7', bgBot: '#a16207', frameColor: '#713f12',
    bannerText: 'JESSE JONES', subText: 'Lá đầu lượt: rút từ tay người khác', badgeText: '4 MÁU', isPoster: true,
    art: makeCharacterPortrait({
      coat: '#3f3f46', hatColor: '#52525b', hatBand: '#fbbf24', bandana: '#166534', hair: '#27272a',
    }),
  },
  {
    file: 'char_jourdonnais.svg',
    bgTop: '#dbeafe', bgBot: '#1d4ed8', frameColor: '#1e3a8a',
    bannerText: 'JOURDONNAIS', subText: 'Luôn có hiệu ứng Thùng Rượu bẩm sinh', badgeText: '4 MÁU', isPoster: true,
    art: makeCharacterPortrait({
      coat: '#1e40af', hatColor: '#334155', hatBand: '#38bdf8', beard: true, hair: '#475569',
      prop: `<g transform="translate(66,54)"><rect x="-20" y="-26" width="40" height="52" rx="8" fill="#92400e" stroke="#1c1917" stroke-width="3"/><line x1="-20" y1="-10" x2="20" y2="-10" stroke="#94a3b8" stroke-width="4"/><line x1="-20" y1="10" x2="20" y2="10" stroke="#94a3b8" stroke-width="4"/></g>`,
    }),
  },
  {
    file: 'char_kit_carlson.svg',
    bgTop: '#ecfccb', bgBot: '#4d7c0f', frameColor: '#365314',
    bannerText: 'KIT CARLSON', subText: 'Xem 3 lá đầu bộ bài, giữ 2 trả 1', badgeText: '4 MÁU', isPoster: true,
    art: makeCharacterPortrait({
      coat: '#3f6212', hatColor: '#713f12', hatBand: '#a3e635', glasses: true, mustache: true, hair: '#78350f',
    }),
  },
  {
    file: 'char_lucky_duke.svg',
    bgTop: '#dcfce7', bgBot: '#15803d', frameColor: '#14532d',
    bannerText: 'LUCKY DUKE', subText: 'Phán xét (Draw!): lật 2 lá chọn 1', badgeText: '4 MÁU', isPoster: true,
    art: makeCharacterPortrait({
      coat: '#166534', hatColor: '#15803d', hatBand: '#fde047', hair: '#451a03',
      prop: `<g transform="translate(-66,46)"><circle cx="0" cy="0" r="22" fill="#facc15" stroke="#1c1917" stroke-width="3"/><text x="0" y="8" text-anchor="middle" font-size="22" font-weight="900" fill="#14532d">🍀</text></g>`,
    }),
  },
  {
    file: 'char_paul_regret.svg',
    bgTop: '#f3e8ff', bgBot: '#7e22ce', frameColor: '#581c87',
    bannerText: 'PAUL REGRET', subText: 'Mọi người nhìn bạn xa thêm +1 khoảng cách', badgeText: '3 MÁU', isPoster: true,
    art: makeCharacterPortrait({
      coat: '#6b21a8', hatColor: '#3b0764', hatBand: '#f59e0b', mustache: true, eyepatch: true, hair: '#1c1917',
    }),
  },
  {
    file: 'char_pedro_ramirez.svg',
    bgTop: '#ffedd5', bgBot: '#9a3412', frameColor: '#431407',
    bannerText: 'PEDRO RAMIREZ', subText: 'Lá đầu lượt: được bốc từ Chồng bỏ', badgeText: '4 MÁU', isPoster: true,
    art: makeCharacterPortrait({
      coat: '#7c2d12', hatColor: '#292524', hatBand: '#f97316', beard: true, hair: '#1c1917',
    }),
  },
  {
    file: 'char_rose_doolan.svg',
    bgTop: '#fce7f3', bgBot: '#be185d', frameColor: '#831843',
    bannerText: 'ROSE DOOLAN', subText: 'Nhìn mọi người gần hơn -1 khoảng cách', badgeText: '4 MÁU', isPoster: true,
    art: makeCharacterPortrait({
      coat: '#9d174d', shirt: '#fbcfe8', hatColor: '#831843', hatBand: '#fde047', hair: '#78350f',
      prop: `<g transform="translate(66,42) rotate(-25)"><rect x="-24" y="-8" width="48" height="16" rx="4" fill="#d97706" stroke="#1c1917" stroke-width="3"/><circle cx="24" cy="0" r="9" fill="#38bdf8" stroke="#1c1917" stroke-width="2.5"/></g>`,
    }),
  },
  {
    file: 'char_sid_ketchum.svg',
    bgTop: '#fef9c3', bgBot: '#ca8a04', frameColor: '#713f12',
    bannerText: 'SID KETCHUM', subText: 'Bỏ 2 lá trên tay → Hồi +1 máu', badgeText: '4 MÁU', isPoster: true,
    art: makeCharacterPortrait({
      coat: '#854d0e', hatColor: '#a16207', hatBand: '#ef4444', beard: true, hair: '#78350f',
      prop: `<g transform="translate(68,48)"><circle cx="0" cy="0" r="22" fill="#fee2e2" stroke="#991b1b" stroke-width="3"/><path d="M-10,0 L10,0 M0,-10 L0,10" stroke="#dc2626" stroke-width="6" stroke-linecap="round"/></g>`,
    }),
  },
  {
    file: 'char_slab_the_killer.svg',
    bgTop: '#fecaca', bgBot: '#7f1d1d', frameColor: '#450a0a',
    bannerText: 'SLAB THE KILLER', subText: 'Địch cần 2 lá Trượt để né BANG! của bạn', badgeText: '4 MÁU', isPoster: true,
    art: makeCharacterPortrait({
      coat: '#450a0a', hatColor: '#1c1917', hatBand: '#dc2626', scar: true, bandana: '#7f1d1d', hair: '#1c1917',
    }),
  },
  {
    file: 'char_suzy_lafayette.svg',
    bgTop: '#e0e7ff', bgBot: '#4338ca', frameColor: '#312e81',
    bannerText: 'SUZY LAFAYETTE', subText: 'Hết sạch bài trên tay → Rút ngay 1 lá', badgeText: '4 MÁU', isPoster: true,
    art: makeCharacterPortrait({
      coat: '#4338ca', shirt: '#e0e7ff', hatColor: '#312e81', hatBand: '#f472b6', hair: '#b45309',
    }),
  },
  {
    file: 'char_vulture_sam.svg',
    bgTop: '#e5e7eb', bgBot: '#374151', frameColor: '#111827',
    bannerText: 'VULTURE SAM', subText: 'Có người bị loại → Cướp toàn bộ bài họ', badgeText: '4 MÁU', isPoster: true,
    art: makeCharacterPortrait({
      coat: '#1f2937', noHat: true, beard: true, hair: '#6b7280', scar: true,
      prop: `<path d="M56,-68 Q78,-84 86,-62 Q68,-54 56,-68 Z" fill="#1f2937" stroke="#111827" stroke-width="2.5"/>`,
    }),
  },
  {
    file: 'char_willy_the_kid.svg',
    bgTop: '#fed7aa', bgBot: '#ea580c', frameColor: '#7c2d12',
    bannerText: 'WILLY THE KID', subText: 'Bắn không giới hạn lá BANG! trong lượt', badgeText: '4 MÁU', isPoster: true,
    art: makeCharacterPortrait({
      coat: '#c2410c', hatColor: '#9a3412', hatBand: '#fde047', hair: '#f59e0b',
      prop: `<g transform="translate(-64,46)">${revolverSvg(0.6, 20)}</g><g transform="translate(64,46) scale(-1,1)">${revolverSvg(0.6, 20)}</g>`,
    }),
  },

  // ---- 12 BROWN INSTANT CARDS ----
  {
    file: 'bang.svg',
    bgTop: '#fef3c7', bgBot: '#f59e0b', frameColor: '#9a3412',
    bannerText: 'BANG!', subText: 'Gây 1 sát thương trong tầm bắn', badgeText: 'NÂU', badgeBg: '#b45309',
    art: `
      <polygon points="${starPoints(18, -10, 96, 54, 10)}" fill="#fde047" stroke="#dc2626" stroke-width="5"/>
      <g transform="translate(-22,12)">${revolverSvg(1.25, -18, '#e2e8f0', '#78350f')}</g>
      <text x="48" y="-34" font-family="Impact, Arial, sans-serif" font-size="30" fill="#dc2626" stroke="#1c1917" stroke-width="1.5">POW!</text>
    `,
  },
  {
    file: 'missed.svg',
    bgTop: '#fef3c7', bgBot: '#d97706', frameColor: '#9a3412',
    bannerText: 'TRƯỢT (MISSED!)', subText: 'Né 1 phát bắn BANG! hoặc Gatling', badgeText: 'NÂU', badgeBg: '#b45309',
    art: `
      <circle cx="0" cy="-6" r="76" fill="none" stroke="#dc2626" stroke-width="10" stroke-dasharray="14 10"/>
      <path d="M-84,-20 Q0,-66 84,-16" fill="none" stroke="#94a3b8" stroke-width="10" stroke-linecap="round"/>
      <polygon points="84,-16 62,-32 68,-4" fill="#cbd5e1" stroke="#1c1917" stroke-width="2.5"/>
      <path d="M-40,42 Q0,-40 40,42" fill="none" stroke="#0284c7" stroke-width="8" stroke-linecap="round"/>
      <text x="0" y="68" text-anchor="middle" font-family="Georgia, serif" font-weight="900" font-size="24" fill="#7f1d1d">WHOOSH!</text>
    `,
  },
  {
    file: 'beer.svg',
    bgTop: '#fef9c3', bgBot: '#ca8a04', frameColor: '#9a3412',
    bannerText: 'BIA (BEER)', subText: 'Hồi +1 Máu (cứu mạng khi 0 máu)', badgeText: 'NÂU', badgeBg: '#b45309',
    art: `
      <path d="M44,-26 L74,-26 Q88,-26 88,-6 L88,42 Q88,60 72,60 L44,60" fill="none" stroke="#d97706" stroke-width="14" stroke-linecap="round"/>
      <rect x="-50" y="-44" width="96" height="122" rx="14" fill="#f59e0b" stroke="#1c1917" stroke-width="5"/>
      <rect x="-36" y="-12" width="16" height="68" rx="8" fill="#fde68a" opacity="0.65"/>
      <rect x="-6" y="-12" width="16" height="68" rx="8" fill="#fde68a" opacity="0.65"/>
      <rect x="24" y="-12" width="16" height="68" rx="8" fill="#fde68a" opacity="0.65"/>
      <path d="M-56,-42 Q-42,-78 -16,-62 Q0,-86 24,-64 Q52,-76 52,-42 Z" fill="#fffbeb" stroke="#1c1917" stroke-width="4.5"/>
      <circle cx="-16" cy="-50" r="8" fill="#fef3c7"/>
    `,
  },
  {
    file: 'panic.svg',
    bgTop: '#ffedd5', bgBot: '#ea580c', frameColor: '#9a3412',
    bannerText: 'HOẢNG LOẠN!', subText: 'Cướp 1 lá bài ở khoảng cách 1', badgeText: 'NÂU', badgeBg: '#b45309',
    art: `
      <g transform="translate(-24,10) rotate(-14)">
        <rect x="-34" y="-48" width="68" height="96" rx="8" fill="#fffbeb" stroke="#1c1917" stroke-width="4"/>
        <text x="0" y="12" text-anchor="middle" font-size="38" font-weight="900" fill="#dc2626">?</text>
      </g>
      <path d="M12,38 L66,-22 M44,-24 L68,-24 L66,0" fill="none" stroke="#16a34a" stroke-width="10" stroke-linecap="round" stroke-linejoin="round"/>
      <circle cx="52" cy="52" r="24" fill="#fef08a" stroke="#1c1917" stroke-width="3.5"/>
      <text x="52" y="61" text-anchor="middle" font-weight="900" font-size="24" fill="#9a3412">1</text>
    `,
  },
  {
    file: 'cat_balou.svg',
    bgTop: '#fee2e2', bgBot: '#b91c1c', frameColor: '#9a3412',
    bannerText: 'CAT BALOU', subText: 'Ép 1 người bất kỳ bỏ 1 lá bài', badgeText: 'NÂU', badgeBg: '#b45309',
    art: `
      <g transform="translate(-14,8) rotate(-12)">
        <rect x="-34" y="-48" width="68" height="96" rx="8" fill="#fff" stroke="#1c1917" stroke-width="4"/>
      </g>
      <path d="M-56,-48 L56,48 M56,-48 L-56,48" stroke="#dc2626" stroke-width="14" stroke-linecap="round"/>
      <path d="M-56,-48 L56,48 M56,-48 L-56,48" stroke="#fef08a" stroke-width="4" stroke-linecap="round"/>
    `,
  },
  {
    file: 'stagecoach.svg',
    bgTop: '#fef3c7', bgBot: '#b45309', frameColor: '#9a3412',
    bannerText: 'XE NGỰA (STAGECOACH)', subText: 'Rút ngay 2 lá bài từ bộ bài', badgeText: 'NÂU', badgeBg: '#b45309',
    art: `
      <rect x="-74" y="-44" width="148" height="72" rx="14" fill="#78350f" stroke="#1c1917" stroke-width="4.5"/>
      <rect x="-54" y="-28" width="44" height="32" rx="4" fill="#bae6fd" stroke="#1c1917" stroke-width="3"/>
      <rect x="10" y="-28" width="44" height="32" rx="4" fill="#bae6fd" stroke="#1c1917" stroke-width="3"/>
      <circle cx="-48" cy="44" r="30" fill="none" stroke="#d97706" stroke-width="8"/>
      <circle cx="48" cy="44" r="30" fill="none" stroke="#d97706" stroke-width="8"/>
      <circle cx="-48" cy="44" r="8" fill="#1c1917"/><circle cx="48" cy="44" r="8" fill="#1c1917"/>
      <text x="0" y="-62" text-anchor="middle" font-weight="900" font-size="28" fill="#fef08a" stroke="#1c1917" stroke-width="1.5">+2 LÁ</text>
    `,
  },
  {
    file: 'wells_fargo.svg',
    bgTop: '#fde68a', bgBot: '#a16207', frameColor: '#9a3412',
    bannerText: 'WELLS FARGO', subText: 'Rút ngay 3 lá bài từ bộ bài', badgeText: 'NÂU', badgeBg: '#b45309',
    art: `
      <rect x="-70" y="-22" width="140" height="82" rx="10" fill="#92400e" stroke="#1c1917" stroke-width="5"/>
      <path d="M-74,-22 Q0,-68 74,-22 Z" fill="#b45309" stroke="#1c1917" stroke-width="5"/>
      <rect x="-16" y="-12" width="32" height="24" rx="4" fill="#fbbf24" stroke="#1c1917" stroke-width="3"/>
      <circle cx="0" cy="-2" r="5" fill="#1c1917"/>
      <text x="0" y="-66" text-anchor="middle" font-weight="900" font-size="30" fill="#fef08a" stroke="#1c1917" stroke-width="1.5">+3 LÁ</text>
    `,
  },
  {
    file: 'gatling.svg',
    bgTop: '#fee2e2', bgBot: '#991b1b', frameColor: '#9a3412',
    bannerText: 'SÚNG MÁY GATLING', subText: 'Bắn tất cả người khác (bỏ qua tầm)', badgeText: 'NÂU', badgeBg: '#b45309',
    art: `
      <rect x="-92" y="-28" width="140" height="32" rx="6" fill="#64748b" stroke="#1c1917" stroke-width="4"/>
      <line x1="-90" y1="-18" x2="44" y2="-18" stroke="#cbd5e1" stroke-width="4"/>
      <line x1="-90" y1="-6" x2="44" y2="-6" stroke="#cbd5e1" stroke-width="4"/>
      <rect x="-26" y="-48" width="44" height="22" rx="4" fill="#d97706" stroke="#1c1917" stroke-width="3.5"/>
      <circle cx="14" cy="34" r="34" fill="none" stroke="#78350f" stroke-width="8"/>
      <line x1="-18" y1="34" x2="46" y2="34" stroke="#78350f" stroke-width="5"/>
      <line x1="14" y1="2" x2="14" y2="66" stroke="#78350f" stroke-width="5"/>
      <polygon points="56,-12 96,-34 84,-12 102,4 58,4" fill="#fde047" stroke="#dc2626" stroke-width="3"/>
    `,
  },
  {
    file: 'indians.svg',
    bgTop: '#ffedd5', bgBot: '#c2410c', frameColor: '#9a3412',
    bannerText: 'TỘC DA ĐỎ (INDIANS!)', subText: 'Mọi người đánh BANG! hoặc mất 1 máu', badgeText: 'NÂU', badgeBg: '#b45309',
    art: `
      <line x1="-76" y1="54" x2="76" y2="-54" stroke="#78350f" stroke-width="8" stroke-linecap="round"/>
      <polygon points="84,-60 54,-56 72,-34" fill="#cbd5e1" stroke="#1c1917" stroke-width="3"/>
      <path d="M-76,54 L-92,42 M-76,54 L-64,70" stroke="#ef4444" stroke-width="6" stroke-linecap="round"/>
      <path d="M-40,-60 Q0,-86 40,-60 L26,28 L-26,28 Z" fill="#f59e0b" stroke="#1c1917" stroke-width="4"/>
      <path d="M-24,-54 L0,-84 L24,-54" fill="#dc2626" stroke="#1c1917" stroke-width="3"/>
    `,
  },
  {
    file: 'duel.svg',
    bgTop: '#fef3c7', bgBot: '#b45309', frameColor: '#9a3412',
    bannerText: 'ĐẤU TAY ĐÔI (DUEL)', subText: 'Đấu BANG! lần lượt, ai hết mất 1 máu', badgeText: 'NÂU', badgeBg: '#b45309',
    art: `
      <g transform="translate(-30,18)">${revolverSvg(0.92, -32, '#e2e8f0', '#78350f')}</g>
      <g transform="translate(30,18) scale(-1,1)">${revolverSvg(0.92, -32, '#cbd5e1', '#451a03')}</g>
      <text x="0" y="-44" text-anchor="middle" font-family="Georgia, serif" font-weight="900" font-size="34" fill="#dc2626" stroke="#1c1917" stroke-width="1.5">VS</text>
    `,
  },
  {
    file: 'general_store.svg',
    bgTop: '#fef9c3', bgBot: '#ca8a04', frameColor: '#9a3412',
    bannerText: 'TIỆM TẠP HÓA', subText: 'Mở bài bằng số người, chia nhau chọn', badgeText: 'NÂU', badgeBg: '#b45309',
    art: `
      <rect x="-78" y="-26" width="156" height="92" rx="6" fill="#92400e" stroke="#1c1917" stroke-width="4.5"/>
      <polygon points="-88,-26 88,-26 74,-64 -74,-64" fill="#dc2626" stroke="#1c1917" stroke-width="4"/>
      <rect x="-56" y="-8" width="44" height="54" rx="4" fill="#fef3c7" stroke="#1c1917" stroke-width="3"/>
      <rect x="12" y="-8" width="44" height="54" rx="4" fill="#bae6fd" stroke="#1c1917" stroke-width="3"/>
      <text x="0" y="-38" text-anchor="middle" font-weight="900" font-size="18" fill="#fef3c7">STORE</text>
    `,
  },
  {
    file: 'saloon.svg',
    bgTop: '#fde68a', bgBot: '#b45309', frameColor: '#9a3412',
    bannerText: 'QUÁN RƯỢU (SALOON)', subText: 'Tất cả người chơi hồi +1 Máu', badgeText: 'NÂU', badgeBg: '#b45309',
    art: `
      <rect x="-82" y="-44" width="76" height="96" rx="8" fill="#78350f" stroke="#1c1917" stroke-width="4.5"/>
      <rect x="6" y="-44" width="76" height="96" rx="8" fill="#78350f" stroke="#1c1917" stroke-width="4.5"/>
      <line x1="-66" y1="-20" x2="-22" y2="-20" stroke="#d97706" stroke-width="5"/>
      <line x1="-66" y1="6" x2="-22" y2="6" stroke="#d97706" stroke-width="5"/>
      <line x1="22" y1="-20" x2="66" y2="-20" stroke="#d97706" stroke-width="5"/>
      <line x1="22" y1="6" x2="66" y2="6" stroke="#d97706" stroke-width="5"/>
      <circle cx="0" cy="-64" r="22" fill="#fee2e2" stroke="#1c1917" stroke-width="3.5"/>
      <text x="0" y="-56" text-anchor="middle" font-weight="900" font-size="24" fill="#dc2626">♥</text>
    `,
  },

  // ---- 10 BLUE EQUIPMENT CARDS ----
  {
    file: 'volcanic.svg',
    bgTop: '#dbeafe', bgBot: '#1d4ed8', frameColor: '#1e3a8a',
    bannerText: 'VOLCANIC (TẦM 1)', subText: 'Bắn không giới hạn BANG!/lượt', badgeText: 'XANH', badgeBg: '#1d4ed8',
    art: `
      ${revolverSvg(1.28, -10, '#f8fafc', '#991b1b')}
      <text x="58" y="-44" text-anchor="middle" font-weight="900" font-size="36" fill="#fde047" stroke="#1c1917" stroke-width="1.5">∞</text>
    `,
  },
  {
    file: 'schofield.svg',
    bgTop: '#e0f2fe', bgBot: '#0284c7', frameColor: '#1e3a8a',
    bannerText: 'SCHOFIELD (TẦM 2)', subText: 'Trang bị súng tầm bắn 2', badgeText: 'XANH', badgeBg: '#1d4ed8',
    art: `
      ${revolverSvg(1.25, -14, '#cbd5e1', '#78350f')}
      <circle cx="62" cy="-48" r="24" fill="#fbbf24" stroke="#1c1917" stroke-width="3.5"/>
      <text x="62" y="-39" text-anchor="middle" font-weight="900" font-size="26" fill="#1c1917">2</text>
    `,
  },
  {
    file: 'remington.svg',
    bgTop: '#dbeafe', bgBot: '#2563eb', frameColor: '#1e3a8a',
    bannerText: 'REMINGTON (TẦM 3)', subText: 'Trang bị súng tầm bắn 3', badgeText: 'XANH', badgeBg: '#1d4ed8',
    art: `
      <rect x="-92" y="-12" width="160" height="14" rx="4" fill="#94a3b8" stroke="#1c1917" stroke-width="3.5"/>
      <path d="M-36,2 L-96,42 L-96,18 L-48,-6 Z" fill="#78350f" stroke="#1c1917" stroke-width="3.5"/>
      <circle cx="62" cy="-48" r="24" fill="#fbbf24" stroke="#1c1917" stroke-width="3.5"/>
      <text x="62" y="-39" text-anchor="middle" font-weight="900" font-size="26" fill="#1c1917">3</text>
    `,
  },
  {
    file: 'rev_carabine.svg',
    bgTop: '#e0e7ff', bgBot: '#3730a3', frameColor: '#1e3a8a',
    bannerText: 'REV. CARABINE (TẦM 4)', subText: 'Trang bị súng tầm bắn 4', badgeText: 'XANH', badgeBg: '#1d4ed8',
    art: `
      <rect x="-86" y="-14" width="174" height="14" rx="4" fill="#cbd5e1" stroke="#1c1917" stroke-width="3.5"/>
      <path d="M-24,0 L-96,38 L-96,14 L-40,-4 Z" fill="#92400e" stroke="#1c1917" stroke-width="3.5"/>
      <circle cx="62" cy="-50" r="24" fill="#fbbf24" stroke="#1c1917" stroke-width="3.5"/>
      <text x="62" y="-41" text-anchor="middle" font-weight="900" font-size="26" fill="#1c1917">4</text>
    `,
  },
  {
    file: 'winchester.svg',
    bgTop: '#dbeafe', bgBot: '#1e40af', frameColor: '#1e3a8a',
    bannerText: 'WINCHESTER (TẦM 5)', subText: 'Súng trường tầm xa nhất: 5', badgeText: 'XANH', badgeBg: '#1d4ed8',
    art: `
      <rect x="-98" y="-16" width="194" height="12" rx="4" fill="#e2e8f0" stroke="#1c1917" stroke-width="3.5"/>
      <rect x="-32" y="-26" width="44" height="10" rx="3" fill="#fbbf24" stroke="#1c1917" stroke-width="2.5"/>
      <path d="M-28,-4 L-100,38 L-100,14 L-44,-8 Z" fill="#78350f" stroke="#1c1917" stroke-width="3.5"/>
      <circle cx="64" cy="-52" r="24" fill="#fbbf24" stroke="#1c1917" stroke-width="3.5"/>
      <text x="64" y="-43" text-anchor="middle" font-weight="900" font-size="26" fill="#1c1917">5</text>
    `,
  },
  {
    file: 'barrel.svg',
    bgTop: '#e0f2fe', bgBot: '#0369a1', frameColor: '#1e3a8a',
    bannerText: 'THÙNG RƯỢU (BARREL)', subText: 'Rút phán xét ra ♥ để né đạn', badgeText: 'XANH', badgeBg: '#1d4ed8',
    art: `
      <ellipse cx="0" cy="0" rx="58" ry="78" fill="#92400e" stroke="#1c1917" stroke-width="5"/>
      <line x1="-54" y1="-34" x2="54" y2="-34" stroke="#94a3b8" stroke-width="10"/>
      <line x1="-54" y1="34" x2="54" y2="34" stroke="#94a3b8" stroke-width="10"/>
      <circle cx="0" cy="0" r="24" fill="#fef2f2" stroke="#1c1917" stroke-width="3"/>
      <text x="0" y="9" text-anchor="middle" font-size="26" fill="#dc2626">♥</text>
    `,
  },
  {
    file: 'mustang.svg',
    bgTop: '#e0f2fe', bgBot: '#0284c7', frameColor: '#1e3a8a',
    bannerText: 'NGỰA MUSTANG', subText: 'Người khác nhìn bạn xa thêm +1', badgeText: 'XANH', badgeBg: '#1d4ed8',
    art: `
      <path d="M-44,64 L-34,-2 L-54,-38 L-24,-54 L-18,-76 L4,-56 L40,-34 L34,-8 L14,-6 L20,64 Z" fill="#78350f" stroke="#1c1917" stroke-width="4.5" stroke-linejoin="round"/>
      <circle cx="8" cy="-34" r="4.5" fill="#fef3c7"/>
      <path d="M-24,-54 Q-52,-20 -46,16" fill="none" stroke="#1c1917" stroke-width="7" stroke-linecap="round"/>
      <circle cx="58" cy="-46" r="26" fill="#10b981" stroke="#1c1917" stroke-width="3.5"/>
      <text x="58" y="-37" text-anchor="middle" font-weight="900" font-size="22" fill="#fff">+1</text>
    `,
  },
  {
    file: 'scope.svg',
    bgTop: '#dbeafe', bgBot: '#1d4ed8', frameColor: '#1e3a8a',
    bannerText: 'ỐNG NHÒM (SCOPE)', subText: 'Nhìn tất cả người khác gần hơn -1', badgeText: 'XANH', badgeBg: '#1d4ed8',
    art: `
      <circle cx="0" cy="-6" r="68" fill="#bae6fd" stroke="#d97706" stroke-width="10"/>
      <circle cx="0" cy="-6" r="52" fill="none" stroke="#1c1917" stroke-width="2.5"/>
      <line x1="-62" y1="-6" x2="62" y2="-6" stroke="#dc2626" stroke-width="3"/>
      <line x1="0" y1="-68" x2="0" y2="56" stroke="#dc2626" stroke-width="3"/>
      <circle cx="0" cy="-6" r="8" fill="#dc2626"/>
      <circle cx="60" cy="-56" r="24" fill="#f59e0b" stroke="#1c1917" stroke-width="3.5"/>
      <text x="60" y="-47" text-anchor="middle" font-weight="900" font-size="22" fill="#1c1917">-1</text>
    `,
  },
  {
    file: 'jail.svg',
    bgTop: '#e2e8f0', bgBot: '#334155', frameColor: '#1e3a8a',
    bannerText: 'NHÀ TÙ (JAIL)', subText: 'Khóa lượt trừ khi rút ♥ (trừ Sheriff)', badgeText: 'XANH', badgeBg: '#1d4ed8',
    art: `
      <rect x="-76" y="-64" width="152" height="128" rx="10" fill="#1e293b" stroke="#0f172a" stroke-width="5"/>
      ${[-48, -16, 16, 48].map((x) => `<rect x="${x - 6}" y="-64" width="12" height="128" fill="#94a3b8" stroke="#0f172a" stroke-width="2.5"/>`).join('')}
      <rect x="-76" y="-12" width="152" height="16" fill="#64748b" stroke="#0f172a" stroke-width="2.5"/>
      <circle cx="0" cy="18" r="20" fill="#fbbf24" stroke="#0f172a" stroke-width="3"/>
      <text x="0" y="25" text-anchor="middle" font-size="20" fill="#dc2626">♥?</text>
    `,
  },
  {
    file: 'dynamite.svg',
    bgTop: '#fee2e2', bgBot: '#991b1b', frameColor: '#1e3a8a',
    bannerText: 'THUỐC NỔ (DYNAMITE)', subText: '2–9 ♠ nổ -3 máu! Không thì chuyền tiếp', badgeText: 'XANH', badgeBg: '#1d4ed8',
    art: `
      <rect x="-46" y="-20" width="28" height="96" rx="8" fill="#dc2626" stroke="#1c1917" stroke-width="4"/>
      <rect x="-14" y="-26" width="28" height="102" rx="8" fill="#ef4444" stroke="#1c1917" stroke-width="4"/>
      <rect x="18" y="-20" width="28" height="96" rx="8" fill="#dc2626" stroke="#1c1917" stroke-width="4"/>
      <rect x="-50" y="14" width="100" height="18" rx="4" fill="#1c1917"/>
      <path d="M0,-26 Q4,-62 34,-68" fill="none" stroke="#fbbf24" stroke-width="5" stroke-linecap="round"/>
      <polygon points="${starPoints(38, -70, 22, 10, 7)}" fill="#fde047" stroke="#f97316" stroke-width="3"/>
    `,
  },
];

let count = 0;
fs.writeFileSync(path.join(OUT_DIR, 'card-back.svg'), makeCardBack(), 'utf8');
count += 1;

for (const c of CARDS) {
  const id = c.file.replace(/\.svg$/, '');
  const svg = wrapCardSvg({ id, ...c });
  fs.writeFileSync(path.join(OUT_DIR, c.file), svg, 'utf8');
  count += 1;
}

console.log(`Generated ${count} BANG! vector SVGs in ${OUT_DIR}`);
