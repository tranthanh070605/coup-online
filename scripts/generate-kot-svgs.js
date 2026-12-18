#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');
const { KOT_MONSTER_LIST, KOT_CARD_LIST } = require('../game/kingOfTokyo/rules');

const OUT_DIR = path.join(__dirname, '..', 'public', 'assets', 'king-of-tokyo');
fs.mkdirSync(OUT_DIR, { recursive: true });

function escapeXml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function getMonsterArt(id, color, accent) {
  switch (id) {
    case 'GIGAZAUR':
      return `
        <!-- Tail & spikes -->
        <path d="M-85,48 Q-125,20 -112,-15 Q-86,10 -60,22 Z" fill="#15803d" stroke="#052e16" stroke-width="4"/>
        <polygon points="-40,-85 -22,-112 -8,-82" fill="#facc15" stroke="#052e16" stroke-width="3"/>
        <polygon points="-10,-96 10,-122 22,-92" fill="#facc15" stroke="#052e16" stroke-width="3"/>
        <!-- Body -->
        <path d="M-65,92 L-54,-18 Q-44,-88 18,-88 Q74,-88 86,-36 Q94,-10 56,12 L68,92 Z" fill="${color}" stroke="#052e16" stroke-width="5"/>
        <!-- Belly plates -->
        <path d="M-26,86 L-22,12 Q0,-4 26,12 L30,86 Z" fill="${accent}" opacity="0.9"/>
        <line x1="-18" y1="32" x2="22" y2="32" stroke="#15803d" stroke-width="3"/>
        <line x1="-20" y1="56" x2="24" y2="56" stroke="#15803d" stroke-width="3"/>
        <!-- Jaw & teeth -->
        <path d="M30,-48 L96,-42 L86,-22 L32,-26 Z" fill="#166534" stroke="#052e16" stroke-width="3.5"/>
        <polygon points="48,-42 56,-28 64,-42" fill="#fff"/>
        <polygon points="68,-41 75,-27 82,-40" fill="#fff"/>
        <!-- Eye & Lightning -->
        <circle cx="42" cy="-64" r="10" fill="#fef08a" stroke="#052e16" stroke-width="3"/>
        <circle cx="44" cy="-64" r="4.5" fill="#dc2626"/>
        <polygon points="94,-84 74,-52 90,-52 78,-22 108,-58 92,-58" fill="#fde047" stroke="#713f12" stroke-width="2.5"/>`;

    case 'THE_KING':
      return `
        <!-- Broad Gorilla Shoulders -->
        <path d="M-92,90 Q-108,0 -62,-44 Q0,-78 62,-44 Q108,0 92,90 Z" fill="#92400e" stroke="#271204" stroke-width="5"/>
        <ellipse cx="0" cy="36" rx="46" ry="44" fill="#d97706" opacity="0.72"/>
        <!-- Head -->
        <circle cx="0" cy="-46" r="44" fill="#78350f" stroke="#271204" stroke-width="5"/>
        <ellipse cx="0" cy="-36" rx="30" ry="22" fill="#fbbf24"/>
        <!-- Crown -->
        <polygon points="-32,-80 -22,-114 -6,-92 0,-120 6,-92 22,-114 32,-80" fill="#facc15" stroke="#78350f" stroke-width="3.5"/>
        <!-- Eyes & Roar -->
        <circle cx="-13" cy="-50" r="6" fill="#111827"/>
        <circle cx="13" cy="-50" r="6" fill="#111827"/>
        <circle cx="-11" cy="-52" r="2" fill="#fff"/>
        <circle cx="15" cy="-52" r="2" fill="#fff"/>
        <ellipse cx="0" cy="-28" rx="14" ry="8" fill="#450a0a"/>
        <polygon points="-9,-34 -5,-26 -1,-34" fill="#fff"/>
        <polygon points="1,-34 5,-26 9,-34" fill="#fff"/>
        <!-- Fists -->
        <circle cx="-78" cy="68" r="22" fill="#78350f" stroke="#271204" stroke-width="4"/>
        <circle cx="78" cy="68" r="22" fill="#78350f" stroke="#271204" stroke-width="4"/>`;

    case 'MEKA_DRAGON':
      return `
        <!-- Steel Wings -->
        <polygon points="-34,-18 -118,-78 -102,16 -40,20" fill="#991b1b" stroke="#1e293b" stroke-width="4"/>
        <polygon points="34,-18 118,-78 102,16 40,20" fill="#991b1b" stroke="#1e293b" stroke-width="4"/>
        <!-- Armored Torso -->
        <polygon points="-58,92 -48,-36 0,-72 48,-36 58,92" fill="#dc2626" stroke="#0f172a" stroke-width="5"/>
        <polygon points="-30,78 -24,-10 0,-26 24,-10 30,78" fill="#475569" stroke="#0f172a" stroke-width="3"/>
        <!-- Core Reactor -->
        <circle cx="0" cy="18" r="16" fill="#38bdf8" stroke="#0f172a" stroke-width="3"/>
        <circle cx="0" cy="18" r="8" fill="#e0f2fe"/>
        <!-- Mecha Head -->
        <polygon points="-38,-56 0,-98 38,-56 24,-22 -24,-22" fill="#b91c1c" stroke="#0f172a" stroke-width="4.5"/>
        <polygon points="-24,-96 -46,-122 -14,-74" fill="#cbd5e1" stroke="#0f172a" stroke-width="3"/>
        <polygon points="24,-96 46,-122 14,-74" fill="#cbd5e1" stroke="#0f172a" stroke-width="3"/>
        <!-- Visor -->
        <polygon points="-24,-54 24,-54 16,-42 -16,-42" fill="#fef08a" stroke="#0f172a" stroke-width="2.5"/>`;

    case 'ALIENOID':
      return `
        <!-- Antenna -->
        <line x1="-22" y1="-84" x2="-38" y2="-116" stroke="#67e8f9" stroke-width="4"/>
        <circle cx="-38" cy="-118" r="8" fill="#fde047" stroke="#083344" stroke-width="2.5"/>
        <line x1="22" y1="-84" x2="38" y2="-116" stroke="#67e8f9" stroke-width="4"/>
        <circle cx="38" cy="-118" r="8" fill="#fde047" stroke="#083344" stroke-width="2.5"/>
        <!-- Cyber Suit -->
        <path d="M-64,92 L-50,-10 Q0,-34 50,-10 L64,92 Z" fill="#0e7490" stroke="#083344" stroke-width="5"/>
        <circle cx="0" cy="34" r="22" fill="#22d3ee" opacity="0.35"/>
        <!-- Alien Head -->
        <ellipse cx="0" cy="-46" rx="46" ry="42" fill="${color}" stroke="#083344" stroke-width="5"/>
        <!-- 3 Glowing Eyes -->
        <ellipse cx="-18" cy="-44" rx="11" ry="15" transform="rotate(-14 -18 -44)" fill="#0f172a"/>
        <ellipse cx="18" cy="-44" rx="11" ry="15" transform="rotate(14 18 -44)" fill="#0f172a"/>
        <circle cx="-18" cy="-46" r="4" fill="#a5f3fc"/>
        <circle cx="18" cy="-46" r="4" fill="#a5f3fc"/>
        <circle cx="0" cy="-66" r="8" fill="#fef08a" stroke="#083344" stroke-width="2.5"/>`;

    case 'CYBER_KITTY':
      return `
        <!-- Cat Ears -->
        <polygon points="-50,-56 -56,-116 -14,-82" fill="#db2777" stroke="#500724" stroke-width="4.5"/>
        <polygon points="50,-56 56,-116 14,-82" fill="#db2777" stroke="#500724" stroke-width="4.5"/>
        <polygon points="-46,-68 -48,-98 -24,-78" fill="#fbcfe8"/>
        <polygon points="46,-68 48,-98 24,-78" fill="#fbcfe8"/>
        <!-- Body -->
        <path d="M-56,92 L-48,-8 Q0,-26 48,-8 L56,92 Z" fill="${color}" stroke="#500724" stroke-width="5"/>
        <path d="M-24,90 L-18,12 L18,12 L24,90 Z" fill="#fce7f3" opacity="0.88"/>
        <!-- Head -->
        <ellipse cx="0" cy="-44" rx="48" ry="40" fill="#f472b6" stroke="#500724" stroke-width="5"/>
        <!-- Neon Visor -->
        <rect x="-34" y="-58" width="68" height="22" rx="10" fill="#0f172a" stroke="#67e8f9" stroke-width="3"/>
        <line x1="-22" y1="-47" x2="-6" y2="-47" stroke="#22d3ee" stroke-width="4" stroke-linecap="round"/>
        <line x1="6" y1="-47" x2="22" y2="-47" stroke="#22d3ee" stroke-width="4" stroke-linecap="round"/>
        <!-- Whiskers & Bell -->
        <polygon points="-4,-28 4,-28 0,-22" fill="#500724"/>
        <circle cx="0" cy="4" r="10" fill="#facc15" stroke="#500724" stroke-width="2.5"/>`;

    case 'SPACE_PENGUIN':
      return `
        <!-- Helmet Dome -->
        <circle cx="0" cy="-42" r="56" fill="rgba(186,230,253,0.28)" stroke="#7dd3fc" stroke-width="3.5"/>
        <!-- Body -->
        <ellipse cx="0" cy="30" rx="64" ry="64" fill="#1d4ed8" stroke="#0f172a" stroke-width="5"/>
        <ellipse cx="0" cy="36" rx="40" ry="48" fill="#f8fafc"/>
        <!-- Head -->
        <circle cx="0" cy="-42" r="40" fill="#1e40af" stroke="#0f172a" stroke-width="4.5"/>
        <!-- Beak & Eyes -->
        <circle cx="-14" cy="-50" r="7" fill="#fff"/>
        <circle cx="14" cy="-50" r="7" fill="#fff"/>
        <circle cx="-13" cy="-50" r="3.5" fill="#0f172a"/>
        <circle cx="13" cy="-50" r="3.5" fill="#0f172a"/>
        <polygon points="-14,-36 14,-36 0,-18" fill="#f59e0b" stroke="#78350f" stroke-width="2.5"/>
        <!-- Jetpack Flames -->
        <polygon points="-76,46 -92,84 -62,74" fill="#38bdf8"/>
        <polygon points="76,46 92,84 62,74" fill="#38bdf8"/>`;

    case 'KRAKEN':
      return `
        <!-- Tentacles -->
        <path d="M-40,36 Q-96,54 -102,90 Q-74,94 -52,66 Z" fill="#6d28d9" stroke="#2e1065" stroke-width="4"/>
        <path d="M40,36 Q96,54 102,90 Q74,94 52,66 Z" fill="#6d28d9" stroke="#2e1065" stroke-width="4"/>
        <path d="M-24,46 Q-50,86 -40,98 Q-20,94 -12,56 Z" fill="#7c3aed" stroke="#2e1065" stroke-width="4"/>
        <path d="M24,46 Q50,86 40,98 Q20,94 12,56 Z" fill="#7c3aed" stroke="#2e1065" stroke-width="4"/>
        <!-- Dome Head -->
        <path d="M-54,18 Q-68,-98 0,-112 Q68,-98 54,18 Q0,44 -54,18 Z" fill="${color}" stroke="#2e1065" stroke-width="5"/>
        <ellipse cx="-18" cy="-62" rx="14" ry="22" fill="#c4b5fd" opacity="0.35"/>
        <!-- Glowing Eyes -->
        <ellipse cx="-22" cy="-16" rx="13" ry="10" fill="#fde047" stroke="#2e1065" stroke-width="3"/>
        <ellipse cx="22" cy="-16" rx="13" ry="10" fill="#fde047" stroke="#2e1065" stroke-width="3"/>
        <rect x="-24" y="-22" width="4" height="12" fill="#0f172a"/>
        <rect x="20" y="-22" width="4" height="12" fill="#0f172a"/>`;

    case 'PANDAKAI':
    default:
      return `
        <!-- Panda Ears -->
        <circle cx="-38" cy="-82" r="18" fill="#0f172a"/>
        <circle cx="38" cy="-82" r="18" fill="#0f172a"/>
        <!-- Body -->
        <path d="M-66,92 L-56,-8 Q0,-28 56,-8 L66,92 Z" fill="#0f172a" stroke="#064e3b" stroke-width="5"/>
        <ellipse cx="0" cy="44" rx="38" ry="40" fill="#f8fafc"/>
        <!-- Head -->
        <circle cx="0" cy="-42" r="46" fill="#f8fafc" stroke="#0f172a" stroke-width="5"/>
        <!-- Eye Patches -->
        <ellipse cx="-18" cy="-44" rx="14" ry="11" transform="rotate(-18 -18 -44)" fill="#0f172a"/>
        <ellipse cx="18" cy="-44" rx="14" ry="11" transform="rotate(18 18 -44)" fill="#0f172a"/>
        <circle cx="-17" cy="-44" r="4" fill="#34d399"/>
        <circle cx="17" cy="-44" r="4" fill="#34d399"/>
        <!-- Nose & Headband -->
        <rect x="-46" y="-66" width="92" height="11" rx="4" fill="#10b981" stroke="#064e3b" stroke-width="2"/>
        <polygon points="-6,-28 6,-28 0,-20" fill="#0f172a"/>`;
  }
}

function makeMonsterSvg(monster) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 480" width="360" height="480">
  <defs>
    <linearGradient id="mbg-${monster.id}" x1="0" y1="0" x2="0.2" y2="1">
      <stop offset="0%" stop-color="#0f172a"/>
      <stop offset="55%" stop-color="#1e1b4b"/>
      <stop offset="100%" stop-color="#090d16"/>
    </linearGradient>
    <radialGradient id="mglow-${monster.id}" cx="50%" cy="46%" r="54%">
      <stop offset="0%" stop-color="${monster.color}" stop-opacity="0.45"/>
      <stop offset="100%" stop-color="${monster.color}" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="360" height="480" rx="24" fill="${monster.color}"/>
  <rect x="10" y="10" width="340" height="460" rx="18" fill="url(#mbg-${monster.id})" stroke="#020617" stroke-width="4"/>
  <rect x="18" y="18" width="324" height="444" rx="14" fill="url(#mglow-${monster.id})" stroke="${monster.accent}" stroke-opacity="0.4" stroke-width="2"/>
  <!-- Neon Skyline Silhouette -->
  <path d="M24,360 L24,295 L52,295 L52,250 L84,250 L84,312 L116,312 L116,220 L154,220 L154,284 L208,284 L208,210 L246,210 L246,298 L280,298 L280,248 L314,248 L314,306 L336,306 L336,360 Z" fill="#020617" opacity="0.55"/>
  <!-- Top Badge -->
  <rect x="32" y="30" width="296" height="44" rx="10" fill="rgba(15,23,42,0.9)" stroke="${monster.color}" stroke-width="2.5"/>
  <text x="180" y="59" text-anchor="middle" font-family="Arial, sans-serif" font-weight="900" font-size="21" fill="#f8fafc">${escapeXml(monster.name.toUpperCase())}</text>
  <!-- 2.5D Standee Pedestal & Shadow -->
  <ellipse cx="180" cy="368" rx="112" ry="22" fill="${monster.color}" opacity="0.26"/>
  <ellipse cx="180" cy="364" rx="88" ry="15" fill="#020617" opacity="0.72"/>
  <g transform="translate(180,264)">
    ${getMonsterArt(monster.id, monster.color, monster.accent)}
  </g>
  <!-- Bottom Ribbon -->
  <rect x="32" y="402" width="296" height="44" rx="10" fill="rgba(2,6,23,0.92)" stroke="${monster.accent}" stroke-width="2"/>
  <text x="180" y="430" text-anchor="middle" font-family="Arial, sans-serif" font-weight="800" font-size="16" fill="${monster.accent}">${escapeXml(monster.badge)} • Kaiju 2.5D</text>
</svg>`;
}

function getCardArt(card) {
  const isKeep = card.type === 'KEEP';
  const mainColor = isKeep ? '#22d3ee' : '#fb923c';
  const secColor = isKeep ? '#a7f3d0' : '#fde68a';
  const darkFill = isKeep ? '#0f172a' : '#2c0b0e';

  const emblemMap = {
    ACID_ATTACK: `<path d="M-28,-66 L28,-66 L18,-26 L56,56 Q62,74 42,74 L-42,74 Q-62,74 -56,56 L-18,-26 Z" fill="#16a34a" stroke="#052e16" stroke-width="4"/><circle cx="-14" cy="34" r="10" fill="#bef264"/><circle cx="18" cy="48" r="7" fill="#bef264"/><circle cx="4" cy="14" r="6" fill="#bef264"/>`,
    ARMOR_PLATING: `<path d="M0,-76 L64,-44 L54,28 Q42,68 0,84 Q-42,68 -54,28 L-64,-44 Z" fill="#64748b" stroke="#0f172a" stroke-width="5"/><path d="M0,-54 L42,-32 L34,20 Q26,48 0,60 Q-26,48 -34,20 L-42,-32 Z" fill="#cbd5e1"/><circle cx="0" cy="4" r="14" fill="#0f172a"/>`,
    EXTRA_HEAD: `<circle cx="-36" cy="-14" r="36" fill="#22c55e" stroke="#052e16" stroke-width="4"/><circle cx="36" cy="14" r="36" fill="#16a34a" stroke="#052e16" stroke-width="4"/><circle cx="-24" cy="-22" r="7" fill="#fef08a"/><circle cx="46" cy="6" r="7" fill="#fef08a"/>`,
    GIANT_BRAIN: `<ellipse cx="-22" cy="0" rx="34" ry="48" fill="#f472b6" stroke="#500724" stroke-width="4"/><ellipse cx="22" cy="0" rx="34" ry="48" fill="#ec4899" stroke="#500724" stroke-width="4"/><path d="M-36,-18 Q-14,-28 -10,-8 M12,-22 Q34,-12 28,10 M-26,18 Q-8,26 -14,36" fill="none" stroke="#fbcfe8" stroke-width="4" stroke-linecap="round"/>`,
    EVEN_BIGGER: `<polygon points="-74,64 -26,-52 14,16 38,-22 76,64" fill="#10b981" stroke="#022c22" stroke-width="4"/><polygon points="-26,-52 -10,-16 -36,-12" fill="#d1fae5"/><polygon points="38,-22 50,4 28,4" fill="#d1fae5"/>`,
    REGENERATION: `<path d="M0,62 C-66,22 -72,-34 -34,-54 C-10,-66 0,-40 0,-32 C0,-40 10,-66 34,-54 C72,-34 66,22 0,62 Z" fill="#22c55e" stroke="#052e16" stroke-width="5"/><rect x="-10" y="-24" width="20" height="48" rx="4" fill="#dcfce7"/><rect x="-24" y="-10" width="48" height="20" rx="4" fill="#dcfce7"/>`,
    RAPID_HEALING: `<rect x="-22" y="-66" width="44" height="132" rx="10" fill="#ef4444" stroke="#450a0a" stroke-width="4"/><rect x="-66" y="-22" width="132" height="44" rx="10" fill="#ef4444" stroke="#450a0a" stroke-width="4"/><polygon points="8,-34 -12,4 4,4 -6,34 18,-4 2,-4" fill="#fde047"/>`,
    FRIEND_OF_CHILDREN: `<polygon points="16,-78 -36,4 4,4 -16,78 42,-10 2,-10" fill="#facc15" stroke="#713f12" stroke-width="4"/><circle cx="-42" cy="-36" r="14" fill="#38bdf8"/><circle cx="44" cy="36" r="14" fill="#38bdf8"/>`,
    SOLAR_POWERED: `<circle cx="0" cy="0" r="38" fill="#facc15" stroke="#78350f" stroke-width="4"/><g stroke="#fde047" stroke-width="6" stroke-linecap="round"><line x1="0" y1="-74" x2="0" y2="-52"/><line x1="0" y1="52" x2="0" y2="74"/><line x1="-74" y1="0" x2="-52" y2="0"/><line x1="52" y1="0" x2="74" y2="0"/><line x1="-52" y1="-52" x2="-38" y2="-38"/><line x1="38" y1="38" x2="52" y2="52"/><line x1="52" y1="-52" x2="38" y2="-38"/><line x1="-38" y1="38" x2="-52" y2="52"/></g>`,
    ENERGY_HOARDER: `<rect x="-38" y="-58" width="76" height="122" rx="12" fill="#0f172a" stroke="#22d3ee" stroke-width="4"/><rect x="-18" y="-74" width="36" height="16" rx="4" fill="#94a3b8"/><rect x="-24" y="-40" width="48" height="24" rx="4" fill="#22c55e"/><rect x="-24" y="-10" width="48" height="24" rx="4" fill="#facc15"/><rect x="-24" y="20" width="48" height="24" rx="4" fill="#38bdf8"/>`,
    URBAVORE: `<rect x="-66" y="-16" width="34" height="82" fill="#334155" stroke="#0f172a" stroke-width="3"/><rect x="-20" y="-66" width="42" height="132" fill="#475569" stroke="#0f172a" stroke-width="3"/><rect x="30" y="-34" width="36" height="100" fill="#334155" stroke="#0f172a" stroke-width="3"/><polygon points="-32,-38 36,-38 14,10 -14,10" fill="#ef4444" opacity="0.8"/>`,
    ALPHA_MONSTER: `<polygon points="-58,-18 -46,-68 -16,-36 0,-78 16,-36 46,-68 58,-18" fill="#f59e0b" stroke="#451a03" stroke-width="4"/><rect x="-58" y="-18" width="116" height="28" rx="6" fill="#fbbf24" stroke="#451a03" stroke-width="4"/><path d="M-36,24 L-12,68 M0,20 L0,72 M36,24 L12,68" stroke="#ef4444" stroke-width="8" stroke-linecap="round"/>`,
    HERBIVORE: `<path d="M-56,56 Q-56,-54 56,-56 Q56,54 -56,56 Z" fill="#22c55e" stroke="#052e16" stroke-width="4"/><line x1="-56" y1="56" x2="42" y2="-42" stroke="#dcfce7" stroke-width="4"/>`,
    GOURMET: `<rect x="-64" y="-22" width="128" height="54" rx="22" fill="#f8fafc" stroke="#0f172a" stroke-width="4"/><rect x="-52" y="-36" width="104" height="34" rx="14" fill="#fb7185" stroke="#881337" stroke-width="3"/><rect x="-44" y="-22" width="88" height="10" rx="5" fill="#fff" opacity="0.45"/>`,
    COMPLETE_DESTRUCTION: `<circle cx="0" cy="0" r="64" fill="#0f172a" stroke="#facc15" stroke-width="4"/><polygon points="0,-56 14,-14 58,-14 22,12 36,54 0,28 -36,54 -22,12 -58,-14 -14,-14" fill="#f97316" stroke="#fef08a" stroke-width="2.5"/>`,
    SPIKED_TAIL: `<path d="M-64,62 Q-20,68 24,24 Q58,-12 34,-54 Q18,-72 -6,-56" fill="none" stroke="#a855f7" stroke-width="18" stroke-linecap="round"/><polygon points="-6,-56 -30,-74 -2,-36" fill="#fde047" stroke="#0f172a" stroke-width="3"/>`,
    PLOT_TWIST: `<rect x="-58" y="-58" width="56" height="56" rx="12" fill="#f8fafc" stroke="#0f172a" stroke-width="4"/><rect x="4" y="4" width="56" height="56" rx="12" fill="#22d3ee" stroke="#083344" stroke-width="4"/><circle cx="-30" cy="-30" r="8" fill="#0f172a"/><polygon points="32,16 37,27 49,27 39,34 43,46 32,39 21,46 25,34 15,27 27,27" fill="#0f172a"/>`,
    ALIEN_METABOLISM: `<ellipse cx="0" cy="14" rx="70" ry="22" fill="#38bdf8" stroke="#082f49" stroke-width="4"/><path d="M-36,8 Q-32,-42 0,-42 Q32,-42 36,8 Z" fill="#a5f3fc" stroke="#082f49" stroke-width="3.5"/><polygon points="-24,36 24,36 40,74 -40,74" fill="#22d3ee" opacity="0.35"/>`,
    HEAL: `<path d="M0,62 C-68,20 -72,-36 -34,-54 C-10,-66 0,-40 0,-30 C0,-40 10,-66 34,-54 C72,-36 68,20 0,62 Z" fill="#ef4444" stroke="#450a0a" stroke-width="5"/>`,
    MEGA_HEAL: `<path d="M0,70 C-78,24 -82,-42 -38,-62 C-12,-74 0,-46 0,-34 C0,-46 12,-74 38,-62 C82,-42 78,24 0,70 Z" fill="#ec4899" stroke="#500724" stroke-width="5"/><polygon points="0,-24 8,-6 26,-6 11,5 17,22 0,12 -17,22 -11,5 -26,-6 -8,-6" fill="#fef08a"/>`,
    APARTMENT_BUILDING: `<rect x="-46" y="-68" width="92" height="138" rx="6" fill="#475569" stroke="#0f172a" stroke-width="4"/><rect x="-30" y="-50" width="22" height="22" fill="#fde047"/><rect x="8" y="-50" width="22" height="22" fill="#fde047"/><rect x="-30" y="-14" width="22" height="22" fill="#fde047"/><rect x="8" y="-14" width="22" height="22" fill="#0f172a"/><rect x="-30" y="22" width="22" height="22" fill="#0f172a"/><rect x="8" y="22" width="22" height="22" fill="#fde047"/>`,
    SKYSCRAPER: `<polygon points="0,-84 14,-56 34,-56 34,70 -34,70 -34,-56 -14,-56" fill="#38bdf8" stroke="#0c4a6e" stroke-width="4"/><line x1="0" y1="-56" x2="0" y2="70" stroke="#e0f2fe" stroke-width="3"/><line x1="-34" y1="-18" x2="34" y2="-18" stroke="#0284c7" stroke-width="3"/><line x1="-34" y1="22" x2="34" y2="22" stroke="#0284c7" stroke-width="3"/>`,
    COMMUTER_TRAIN: `<rect x="-64" y="-34" width="128" height="68" rx="14" fill="#f59e0b" stroke="#451a03" stroke-width="4"/><rect x="-48" y="-18" width="38" height="24" rx="4" fill="#e0f2fe"/><rect x="10" y="-18" width="38" height="24" rx="4" fill="#e0f2fe"/><circle cx="-38" cy="42" r="12" fill="#1e293b"/><circle cx="38" cy="42" r="12" fill="#1e293b"/>`,
    CORNER_STORE: `<rect x="-56" y="-20" width="112" height="84" rx="6" fill="#fef3c7" stroke="#78350f" stroke-width="4"/><polygon points="-66,-20 66,-20 56,-54 -56,-54" fill="#ef4444" stroke="#450a0a" stroke-width="4"/><rect x="-24" y="12" width="48" height="52" fill="#38bdf8" stroke="#0c4a6e" stroke-width="3"/>`,
    HIGH_ALTITUDE_BOMBING: `<circle cx="-12" cy="14" r="46" fill="#1e293b" stroke="#0f172a" stroke-width="4"/><rect x="-24" y="-42" width="24" height="18" fill="#475569"/><path d="M-10,-42 Q10,-68 34,-54" fill="none" stroke="#f59e0b" stroke-width="5"/><polygon points="34,-54 44,-68 48,-50 62,-44 44,-38 38,-22 30,-38 14,-44" fill="#fde047"/>`,
    GAS_REFINERY: `<rect x="-58" y="4" width="116" height="62" rx="8" fill="#64748b" stroke="#0f172a" stroke-width="4"/><path d="M-24,4 Q-44,-44 0,-74 Q44,-44 24,4 Z" fill="#f97316" stroke="#7c2d12" stroke-width="3.5"/><path d="M-10,4 Q-20,-24 0,-42 Q20,-24 10,4 Z" fill="#fde047"/>`,
    DEATH_FROM_ABOVE: `<path d="M-74,-34 Q-32,-68 0,-22 Q32,-68 74,-34 Q38,-6 14,10 L26,64 L0,42 L-26,64 L-14,10 Q-38,-6 -74,-34 Z" fill="#f59e0b" stroke="#451a03" stroke-width="4"/>`,
    ENERGIZE: `<polygon points="18,-80 -44,6 -2,6 -24,80 48,-12 6,-12" fill="#22d3ee" stroke="#083344" stroke-width="4"/><circle cx="0" cy="0" r="64" fill="none" stroke="#67e8f9" stroke-width="3" stroke-dasharray="10 8"/>`,
    JET_FIGHTERS: `<polygon points="0,-78 16,-20 74,18 74,36 16,18 12,56 32,74 -32,74 -12,56 -16,18 -74,36 -74,18 -16,-20" fill="#cbd5e1" stroke="#0f172a" stroke-width="4"/>`,
    NATIONAL_GUARD: `<path d="M-56,20 Q-56,-54 0,-54 Q56,-54 56,20 Z" fill="#4d7c0f" stroke="#1a2e05" stroke-width="4.5"/><rect x="-64" y="18" width="128" height="16" rx="8" fill="#365314" stroke="#1a2e05" stroke-width="3"/><polygon points="0,-32 6,-16 22,-16 9,-6 14,10 0,0 -14,10 -9,-6 -22,-16 -6,-16" fill="#fef08a"/>`,
    NUCLEAR_POWER_PLANT: `<circle cx="0" cy="0" r="62" fill="#facc15" stroke="#422006" stroke-width="5"/><circle cx="0" cy="0" r="14" fill="#0f172a"/><path d="M0,0 L-44,-26 A50,50 0 0,1 -44,26 Z" fill="#0f172a" transform="rotate(-30)"/><path d="M0,0 L-44,-26 A50,50 0 0,1 -44,26 Z" fill="#0f172a" transform="rotate(90)"/><path d="M0,0 L-44,-26 A50,50 0 0,1 -44,26 Z" fill="#0f172a" transform="rotate(210)"/>`,
    TANK_BATTALION: `<rect x="-68" y="14" width="136" height="44" rx="22" fill="#334155" stroke="#0f172a" stroke-width="4"/><rect x="-38" y="-24" width="76" height="40" rx="10" fill="#65a30d" stroke="#1a2e05" stroke-width="4"/><rect x="26" y="-14" width="54" height="14" rx="4" fill="#4d7c0f" stroke="#1a2e05" stroke-width="3"/>`,
    VAST_STORM: `<path d="M-54,-46 L54,-46 L34,-18 L-34,-18 Z" fill="#64748b" stroke="#0f172a" stroke-width="3.5"/><path d="M-36,-10 L36,-10 L20,16 L-20,16 Z" fill="#94a3b8" stroke="#0f172a" stroke-width="3.5"/><path d="M-20,24 L20,24 L4,68 L-8,68 Z" fill="#38bdf8" stroke="#0c4a6e" stroke-width="3.5"/>`,
    EVACUATION_ORDERS: `<polygon points="0,-68 68,54 -68,54" fill="#ef4444" stroke="#450a0a" stroke-width="5"/><rect x="-7" y="-26" width="14" height="44" rx="6" fill="#fef08a"/><circle cx="0" cy="34" r="8" fill="#fef08a"/>`,
    SHOCKWAVE: `<circle cx="0" cy="0" r="64" fill="none" stroke="#f97316" stroke-width="7"/><circle cx="0" cy="0" r="40" fill="none" stroke="#facc15" stroke-width="7"/><circle cx="0" cy="0" r="18" fill="#ef4444"/>`,
    ENERGY_SIPHON: `<path d="M-44,-54 L-44,10 A44,44 0 0,0 44,10 L44,-54" fill="none" stroke="#ef4444" stroke-width="22" stroke-linecap="butt"/><rect x="-56" y="-66" width="24" height="20" fill="#cbd5e1"/><rect x="32" y="-66" width="24" height="20" fill="#cbd5e1"/><polygon points="6,-18 -10,8 2,8 -6,34 14,4 2,4" fill="#fde047"/>`,
  };

  return `
    <circle cx="0" cy="0" r="106" fill="${darkFill}" stroke="${mainColor}" stroke-width="3"/>
    <circle cx="0" cy="0" r="94" fill="none" stroke="${secColor}" stroke-opacity="0.35" stroke-width="2" stroke-dasharray="7 5"/>
    ${emblemMap[card.id] || ''}
  `;
}

function makeCardSvg(card) {
  const isKeep = card.type === 'KEEP';
  const frameColor = isKeep ? '#06b6d4' : '#f97316';
  const bgTop = isKeep ? '#0f2942' : '#431407';
  const bgBot = isKeep ? '#09111e' : '#1a0704';
  const ribbonBg = isKeep ? '#082f49' : '#450a0a';
  const ribbonFg = isKeep ? '#67e8f9' : '#fed7aa';
  const typeLabel = isKeep ? 'THẺ GIỮ • KEEP' : 'DÙNG NGAY • DISCARD';

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 480" width="360" height="480">
  <defs>
    <linearGradient id="cbg-${card.id}" x1="0" y1="0" x2="0.2" y2="1">
      <stop offset="0%" stop-color="${bgTop}"/>
      <stop offset="100%" stop-color="${bgBot}"/>
    </linearGradient>
  </defs>
  <rect width="360" height="480" rx="22" fill="${frameColor}"/>
  <rect x="10" y="10" width="340" height="460" rx="16" fill="url(#cbg-${card.id})" stroke="#020617" stroke-width="4"/>
  <!-- Top Title -->
  <rect x="24" y="24" width="242" height="52" rx="10" fill="${ribbonBg}" stroke="${frameColor}" stroke-width="2"/>
  <text x="145" y="56" text-anchor="middle" font-family="Arial, sans-serif" font-weight="900" font-size="16" fill="${ribbonFg}">${escapeXml(card.name)}</text>
  <!-- Cost Pill -->
  <circle cx="306" cy="50" r="28" fill="#0f172a" stroke="#facc15" stroke-width="3"/>
  <text x="306" y="57" text-anchor="middle" font-family="Arial, sans-serif" font-weight="900" font-size="20" fill="#fde047">${escapeXml(`${card.cost}⚡`)}</text>
  <!-- Type Pill -->
  <rect x="76" y="88" width="208" height="26" rx="13" fill="rgba(2,6,23,0.75)" stroke="${frameColor}" stroke-width="1.5"/>
  <text x="180" y="106" text-anchor="middle" font-family="Arial, sans-serif" font-weight="800" font-size="12" fill="${ribbonFg}">${escapeXml(typeLabel)}</text>
  <!-- Artwork -->
  <g transform="translate(180,248)">
    ${getCardArt(card)}
  </g>
  <!-- Bottom Short Effect -->
  <rect x="24" y="394" width="312" height="56" rx="12" fill="rgba(2,6,23,0.9)" stroke="${frameColor}" stroke-width="2"/>
  <text x="180" y="428" text-anchor="middle" font-family="Arial, sans-serif" font-weight="700" font-size="14" fill="#f8fafc">${escapeXml(card.shortDesc)}</text>
</svg>`;
}

let count = 0;
for (const m of KOT_MONSTER_LIST) {
  const filename = path.basename(m.image);
  fs.writeFileSync(path.join(OUT_DIR, filename), makeMonsterSvg(m), 'utf8');
  count += 1;
}

for (const c of KOT_CARD_LIST) {
  const filename = path.basename(c.image);
  fs.writeFileSync(path.join(OUT_DIR, filename), makeCardSvg(c), 'utf8');
  count += 1;
}

console.log(`Generated ${count} King of Tokyo SVGs in ${OUT_DIR}`);
