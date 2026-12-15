'use strict';

const WW_LIMITS = {
  MIN: 5,
  MAX: 10,
};

const WW_PLAY_MODES = {
  ONLINE: 'online',
  IN_PERSON: 'in_person',
};

const WW_TEAMS = {
  WOLF: 'WOLF',
  VILLAGE: 'VILLAGE',
  FOOL: 'FOOL',
  LOVERS: 'LOVERS',
  SERIAL_KILLER: 'SERIAL_KILLER',
  ARSONIST: 'ARSONIST',
  NEUTRAL: 'NEUTRAL',
};

const WW_ROLES = {
  WEREWOLF: {
    id: 'WEREWOLF',
    name: 'Ma Sói',
    icon: '🐺',
    team: WW_TEAMS.WOLF,
    seerResult: WW_TEAMS.WOLF,
    canBite: true,
    power: -6,
    shortDesc: 'Cùng bầy chọn 1 người để cắn mỗi đêm.',
    detailDesc:
      'Thuộc Phe Sói. Mỗi đêm cùng đồng đội chọn 1 người không thuộc phe Sói để cắn. Nếu các Sói chọn khác nhau và hòa phiếu, có thêm 30 giây quyết định; hết 30s vẫn hòa thì đêm đó không cắn được ai.',
  },
  WOLF_SEER: {
    id: 'WOLF_SEER',
    name: 'Sói Tiên Tri',
    icon: '👁️',
    team: WW_TEAMS.WOLF,
    seerResult: WW_TEAMS.WOLF,
    canBite: true,
    power: -8,
    shortDesc: 'Cắn cùng bầy & soi chính xác chức năng 1 người mỗi đêm.',
    detailDesc:
      'Thuộc Phe Sói. Ngoài việc đi săn cùng bầy Sói, Sói Tiên Tri có lượt riêng mỗi đêm để soi 1 người và biết chính xác vai trò thật của họ (VD: Tiên tri, Phù thủy, Bảo vệ...).',
  },
  CURSED_WOLF: {
    id: 'CURSED_WOLF',
    name: 'Sói Nguyền',
    icon: '🩸',
    team: WW_TEAMS.WOLF,
    seerResult: WW_TEAMS.WOLF,
    canBite: true,
    power: -9,
    shortDesc: '1 lần/trận nguyền nạn nhân bị Sói cắn biến thành Ma Sói.',
    detailDesc:
      'Thuộc Phe Sói. Một lần duy nhất trong cả trận, ở lượt riêng sau pha Sói cắn, có thể chọn nguyền nạn nhân vừa bị cắn (nếu chưa bị Bảo vệ chặn) để biến họ thành Ma Sói thay vì giết chết.',
  },
  STEALTH_WOLF: {
    id: 'STEALTH_WOLF',
    name: 'Sói Ẩn Mình',
    icon: '🌫️',
    team: WW_TEAMS.WOLF,
    seerResult: WW_TEAMS.VILLAGE,
    canBite: true,
    power: -8,
    shortDesc: 'Cắn cùng bầy; bị Tiên tri soi sẽ hiện kết quả là Phe Dân.',
    detailDesc:
      'Thuộc Phe Sói. Đi săn cùng bầy Sói vào ban đêm, nhưng sở hữu nội tại ẩn thân: khi Tiên tri soi sẽ nhận được kết quả là Phe Dân.',
  },
  SHAMAN_WOLF: {
    id: 'SHAMAN_WOLF',
    name: 'Sói Tà Thuật',
    icon: '🎭',
    team: WW_TEAMS.WOLF,
    seerResult: WW_TEAMS.WOLF,
    canBite: true,
    power: -7,
    shortDesc: 'Cắn cùng bầy & ếm 1 người khiến Tiên tri soi ra Phe Sói đêm đó.',
    detailDesc:
      'Thuộc Phe Sói. Trước khi Sói đi săn, Sói Tà Thuật chọn ếm bùa 1 người không thuộc phe Sói: trong đêm đó, nếu Tiên tri soi trúng người này sẽ nhận kết quả là Phe Sói.',
  },
  WOLF_CUB: {
    id: 'WOLF_CUB',
    name: 'Sói Con',
    icon: '🐾',
    team: WW_TEAMS.WOLF,
    seerResult: WW_TEAMS.WOLF,
    canBite: true,
    power: -8,
    shortDesc: 'Cắn cùng bầy; nếu bị treo cổ ban ngày, đêm sau Sói cắn 2 người.',
    detailDesc:
      'Thuộc Phe Sói. Đi săn cùng bầy Sói. Nếu Sói Con bị dân làng bỏ phiếu treo cổ vào ban ngày, bầy Sói phẫn nộ và đêm kế tiếp được chọn cắn 2 người khác nhau.',
  },
  TRAITOR: {
    id: 'TRAITOR',
    name: 'Kẻ Phản Bội',
    icon: '🐍',
    team: WW_TEAMS.WOLF,
    seerResult: WW_TEAMS.VILLAGE,
    canBite: false,
    power: -4,
    shortDesc: 'Biết bầy Sói & chat Sói, không đi cắn; Tiên tri soi ra Phe Dân.',
    detailDesc:
      'Thuộc Phe Sói nhưng không tham gia cắn đêm. Biết danh tính bầy Sói và dùng được Chat Sói để phối hợp đánh lạc hướng. Tiên tri soi ra Phe Dân. Nếu toàn bộ Sói biết cắn chết hết, Phe Dân vẫn thắng.',
  },
  VILLAGER: {
    id: 'VILLAGER',
    name: 'Dân làng',
    icon: '🧑‍🌾',
    team: WW_TEAMS.VILLAGE,
    seerResult: WW_TEAMS.VILLAGE,
    power: 1,
    shortDesc: 'Không có kỹ năng đêm; suy luận và bỏ phiếu ban ngày.',
    detailDesc:
      'Thuộc Phe Dân. Không thức dậy vào ban đêm. Dùng khả năng quan sát, lập luận ban ngày và lá phiếu treo cổ để tìm ra bầy Sói.',
  },
  GUARD: {
    id: 'GUARD',
    name: 'Bảo vệ',
    icon: '🛡️',
    team: WW_TEAMS.VILLAGE,
    seerResult: WW_TEAMS.VILLAGE,
    power: 3,
    shortDesc: 'Bảo vệ 1 người khỏi Sói & Sát Nhân (không 2 đêm liên tiếp).',
    detailDesc:
      'Thuộc Phe Dân. Mỗi đêm chọn 1 người để che chắn khỏi nanh Sói, Sói Nguyền và Sát Nhân Hàng Loạt (không chặn được Bình Độc hay Kẻ Phóng Hỏa). Không được bảo vệ cùng 1 người 2 đêm liên tiếp.',
  },
  SEER: {
    id: 'SEER',
    name: 'Tiên tri',
    icon: '🔮',
    team: WW_TEAMS.VILLAGE,
    seerResult: WW_TEAMS.VILLAGE,
    power: 7,
    shortDesc: 'Soi 1 người mỗi đêm, chỉ biết Phe Dân hay Phe Sói.',
    detailDesc:
      'Thuộc Phe Dân. Mỗi đêm chọn 1 người để soi, Quản trò chỉ báo họ thuộc Phe Sói hay Phe Dân (không biết chức năng cụ thể). Lưu ý: Sói Ẩn Mình, Kẻ Phản Bội và phe thứ 3 soi ra Phe Dân; người bị Sói Tà Thuật ếm sẽ soi ra Phe Sói trong đêm đó.',
  },
  WITCH: {
    id: 'WITCH',
    name: 'Phù thủy',
    icon: '🧪',
    team: WW_TEAMS.VILLAGE,
    seerResult: WW_TEAMS.VILLAGE,
    power: 5,
    shortDesc: 'Có 1 bình Cứu & 1 bình Độc (được dùng cả 2 trong cùng 1 đêm).',
    detailDesc:
      'Thuộc Phe Dân. Sở hữu 1 bình Cứu (thấy ai đang bị Sói cắn để cứu — kể cả khi Bảo vệ đã che chắn người đó, được tự cứu mình) và 1 bình Độc (giết 1 người bất kỳ). Phù thủy được phép dùng cả 2 bình trong cùng một đêm.',
  },
  HUNTER: {
    id: 'HUNTER',
    name: 'Thợ săn',
    icon: '🎯',
    team: WW_TEAMS.VILLAGE,
    seerResult: WW_TEAMS.VILLAGE,
    power: 3,
    shortDesc: 'Khi chết được mở pha nổ súng kéo theo 1 người.',
    detailDesc:
      'Thuộc Phe Dân. Dù chết vào ban đêm hay bị treo cổ ban ngày, Thợ săn lập tức có 30 giây để chọn 1 người còn sống chết cùng mình.',
  },
  MUTE_WITCH: {
    id: 'MUTE_WITCH',
    name: 'Phù thủy câm',
    icon: '🤐',
    team: WW_TEAMS.VILLAGE,
    seerResult: WW_TEAMS.VILLAGE,
    power: 2,
    shortDesc: 'Khóa miệng 1 người suốt ngày hôm sau (không 2 đêm liên tiếp).',
    detailDesc:
      'Thuộc Phe Dân. Mỗi đêm chọn 1 người bị câm suốt ngày hôm sau: bị khóa Chat Làng + biểu cảm và gắn nhãn Câm (vẫn được bỏ phiếu). Không được chọn cùng 1 người 2 đêm liên tiếp.',
  },
  CUPID: {
    id: 'CUPID',
    name: 'Thần Tình Yêu',
    icon: '💘',
    team: WW_TEAMS.VILLAGE,
    seerResult: WW_TEAMS.VILLAGE,
    power: 1,
    shortDesc: 'Đêm 1 ghép 2 người thành Cặp Đôi (1 chết người kia chết theo).',
    detailDesc:
      'Thuộc Phe Dân. Duy nhất Đêm 1 chọn 2 người (có thể tự ghép mình) làm Cặp Đôi. Nếu 1 người chết, người kia lập tức chết theo. Nếu ghép 2 người khác phe (VD: Dân + Sói), cả hai thành Phe Cặp Đôi và thắng nếu là 2 người sống sót cuối cùng.',
  },
  DETECTIVE: {
    id: 'DETECTIVE',
    name: 'Thám Tử',
    icon: '🕵️',
    team: WW_TEAMS.VILLAGE,
    seerResult: WW_TEAMS.VILLAGE,
    power: 5,
    shortDesc: 'Mỗi đêm chọn 2 người khác để kiểm tra: Cùng phe hay Khác phe.',
    detailDesc:
      'Thuộc Phe Dân. Mỗi đêm chọn 2 người chơi khác trên bàn, Quản trò sẽ báo họ thuộc Cùng phe hay Khác phe (Phe Dân / Phe Sói / mỗi Phe thứ 3 được tính riêng).',
  },
  MEDIUM: {
    id: 'MEDIUM',
    name: 'Đồng Bóng',
    icon: '🧙‍♀️',
    team: WW_TEAMS.VILLAGE,
    seerResult: WW_TEAMS.VILLAGE,
    power: 3,
    shortDesc: 'Từ đêm 2, mỗi đêm soi chính xác vai trò 1 người đã chết.',
    detailDesc:
      'Thuộc Phe Dân. Từ đêm thứ 2 trở đi (khi đã có người chết), mỗi đêm chọn 1 người đã chết để biết chính xác chức năng thật của họ — cực mạnh trong chế độ Ẩn vai khi chết.',
  },
  MAYOR: {
    id: 'MAYOR',
    name: 'Trưởng Làng',
    icon: '👑',
    team: WW_TEAMS.VILLAGE,
    seerResult: WW_TEAMS.VILLAGE,
    power: 4,
    shortDesc: '1 lần/trận công khai ban ngày để phiếu treo cổ tính x2.',
    detailDesc:
      'Thuộc Phe Dân. Bất cứ lúc nào trong pha Thảo luận hoặc Bỏ phiếu ban ngày, có thể bấm Công khai Trưởng Làng: vai trò lộ ra cho cả bàn và lá phiếu treo cổ của bạn từ đó về sau được tính 2 phiếu.',
  },
  ELDER: {
    id: 'ELDER',
    name: 'Già Làng',
    icon: '🧙‍♂️',
    team: WW_TEAMS.VILLAGE,
    seerResult: WW_TEAMS.VILLAGE,
    power: 3,
    shortDesc: 'Chịu được 1 lần Sói cắn không chết (2 mạng trước Sói).',
    detailDesc:
      'Thuộc Phe Dân. Sở hữu 1 lớp giáp sinh mạng giúp sống sót qua lần đầu tiên bị Bầy Sói cắn (không chống được Bình Độc, Sát Nhân, Phóng Hỏa hay treo cổ).',
  },
  CURSED_VILLAGER: {
    id: 'CURSED_VILLAGER',
    name: 'Bán Sói',
    icon: '🌗',
    team: WW_TEAMS.VILLAGE,
    seerResult: WW_TEAMS.VILLAGE,
    power: -2,
    shortDesc: 'Là Phe Dân nhưng bị Sói cắn sẽ không chết mà hóa Ma Sói.',
    detailDesc:
      'Ban đầu thuộc Phe Dân (Tiên tri soi ra Phe Dân). Nếu bị Bầy Sói cắn trúng (và không có Bảo vệ chắn), Bán Sói không chết mà biến thành Ma Sói từ sáng hôm sau (Phù thủy không thấy chết).',
  },
  FOOL: {
    id: 'FOOL',
    name: 'Thằng Ngố',
    icon: '🤡',
    team: WW_TEAMS.FOOL,
    seerResult: WW_TEAMS.VILLAGE,
    power: 0,
    shortDesc: 'Phe thứ 3: thắng ngay lập tức nếu bị treo cổ ban ngày.',
    detailDesc:
      'Thuộc Phe thứ 3 (độc lập). Nếu bị cả làng bỏ phiếu treo cổ vào ban ngày, Thằng Ngố thắng ngay lập tức. Nếu chết ban đêm thì thua. Tiên tri soi Thằng Ngố ra Phe Dân.',
  },
  SERIAL_KILLER: {
    id: 'SERIAL_KILLER',
    name: 'Sát Nhân Hàng Loạt',
    icon: '🔪',
    team: WW_TEAMS.SERIAL_KILLER,
    seerResult: WW_TEAMS.VILLAGE,
    power: -4,
    shortDesc: 'Phe thứ 3: mỗi đêm giết 1 người; thắng khi sống sót cuối cùng.',
    detailDesc:
      'Thuộc Phe thứ 3 (độc lập). Mỗi đêm tự chọn giết 1 người bất kỳ (bị Bảo vệ chặn nếu đỡ trúng). Thắng độc lập nếu tiêu diệt hết các phe khác hoặc đối đầu 1v1 với Dân thường vào cuối ván.',
  },
  ARSONIST: {
    id: 'ARSONIST',
    name: 'Kẻ Phóng Hỏa',
    icon: '🔥',
    team: WW_TEAMS.ARSONIST,
    seerResult: WW_TEAMS.VILLAGE,
    power: -4,
    shortDesc: 'Phe thứ 3: tưới xăng từng người rồi châm lửa thiêu sạch cùng lúc.',
    detailDesc:
      'Thuộc Phe thứ 3 (độc lập). Mỗi đêm chọn Tưới xăng 1 người hoặc Châm lửa thiêu chết tất cả người đang dính xăng (xuyên Bảo vệ & Già Làng). Thắng độc lập khi sống sót cuối cùng.',
  },
  DOPPELGANGER: {
    id: 'DOPPELGANGER',
    name: 'Nhân Bản',
    icon: '🪞',
    team: WW_TEAMS.NEUTRAL,
    seerResult: WW_TEAMS.VILLAGE,
    power: 0,
    shortDesc: 'Đêm 1 chọn 1 người; khi họ chết lập tức biến thành vai của họ.',
    detailDesc:
      'Ban đầu trung lập. Đêm 1 chọn 1 mục tiêu trên bàn: ngay khi người đó chết, Nhân Bản lập tức sao chép toàn bộ vai trò, kỹ năng và phe thắng của họ. Nếu đến hết ván mục tiêu vẫn sống, Nhân Bản thắng cùng Phe Dân.',
  },
};

const WW_ROLE_LIST = [
  'WEREWOLF',
  'WOLF_SEER',
  'CURSED_WOLF',
  'STEALTH_WOLF',
  'SHAMAN_WOLF',
  'WOLF_CUB',
  'TRAITOR',
  'VILLAGER',
  'GUARD',
  'SEER',
  'WITCH',
  'HUNTER',
  'MUTE_WITCH',
  'CUPID',
  'DETECTIVE',
  'MEDIUM',
  'MAYOR',
  'ELDER',
  'CURSED_VILLAGER',
  'FOOL',
  'SERIAL_KILLER',
  'ARSONIST',
  'DOPPELGANGER',
];

const WW_PHASES = {
  LOBBY: 'LOBBY',
  WW_ROLE_REVEAL: 'WW_ROLE_REVEAL',
  WW_NIGHT_SLEEP_INTRO: 'WW_NIGHT_SLEEP_INTRO',
  WW_NIGHT_SLEEP_GAP: 'WW_NIGHT_SLEEP_GAP',
  WW_NIGHT_CUPID: 'WW_NIGHT_CUPID',
  WW_NIGHT_DOPPELGANGER: 'WW_NIGHT_DOPPELGANGER',
  WW_NIGHT_GUARD: 'WW_NIGHT_GUARD',
  WW_NIGHT_SHAMAN_WOLF: 'WW_NIGHT_SHAMAN_WOLF',
  WW_NIGHT_WOLVES: 'WW_NIGHT_WOLVES',
  WW_NIGHT_WOLVES_TIEBREAK: 'WW_NIGHT_WOLVES_TIEBREAK',
  WW_NIGHT_CURSED_WOLF: 'WW_NIGHT_CURSED_WOLF',
  WW_NIGHT_WOLF_SEER: 'WW_NIGHT_WOLF_SEER',
  WW_NIGHT_SEER: 'WW_NIGHT_SEER',
  WW_NIGHT_DETECTIVE: 'WW_NIGHT_DETECTIVE',
  WW_NIGHT_MEDIUM: 'WW_NIGHT_MEDIUM',
  WW_NIGHT_WITCH: 'WW_NIGHT_WITCH',
  WW_NIGHT_SERIAL_KILLER: 'WW_NIGHT_SERIAL_KILLER',
  WW_NIGHT_ARSONIST: 'WW_NIGHT_ARSONIST',
  WW_NIGHT_MUTE_WITCH: 'WW_NIGHT_MUTE_WITCH',
  WW_HUNTER_SHOT: 'WW_HUNTER_SHOT',
  WW_DAY_DISCUSSION: 'WW_DAY_DISCUSSION',
  WW_DAY_VOTE: 'WW_DAY_VOTE',
  GAME_OVER: 'GAME_OVER',
};

const WW_NIGHT_STEPS = [
  'CUPID',
  'DOPPELGANGER',
  'GUARD',
  'SHAMAN_WOLF',
  'WOLVES',
  'CURSED_WOLF',
  'WOLF_SEER',
  'SEER',
  'DETECTIVE',
  'MEDIUM',
  'WITCH',
  'SERIAL_KILLER',
  'ARSONIST',
  'MUTE_WITCH',
];

const WW_DEFAULT_TIMERS_MS = {
  ROLE_REVEAL: 10000,
  ROLE_REVEAL_IN_PERSON: 20000,
  NIGHT_SLEEP_INTRO: 8500,
  NIGHT_SLEEP_GAP: 5500,
  NIGHT_TURN: 45000,
  WOLF_TIEBREAK: 30000,
  HUNTER_SHOT: 30000,
  DAY_DISCUSSION: 300000,
  DAY_VOTE: 45000,
  FAKE_STEP_MIN: 8000,
  FAKE_STEP_MAX: 14000,
  MIN_MASK: 8000,
  INSPECT_READ_MS: 3500,
};

const WW_VOICE_SCRIPTS = {
  CUPID: {
    wake: 'Thần Tình Yêu thức dậy, hãy chọn hai người để ghép đôi.',
    sleep: 'Thần Tình Yêu đi ngủ.',
  },
  DOPPELGANGER: {
    wake: 'Nhân Bản thức dậy, hãy chọn một người để sao chép vai trò.',
    sleep: 'Nhân Bản đi ngủ.',
  },
  GUARD: {
    wake: 'Bảo vệ thức dậy, hãy chọn một người để bảo vệ đêm nay.',
    sleep: 'Bảo vệ đi ngủ.',
  },
  SHAMAN_WOLF: {
    wake: 'Sói Tà Thuật thức dậy, hãy chọn một người để ếm bùa.',
    sleep: 'Sói Tà Thuật đi ngủ.',
  },
  WOLVES: {
    wake: 'Bầy Sói thức dậy, hãy nhận mặt nhau và chọn mục tiêu đêm nay.',
    wakeDouble: 'Bầy Sói thức dậy! Sói Con đã hy sinh, đêm nay các bạn được chọn tối đa hai mục tiêu.',
    sleep: 'Bầy Sói đi ngủ.',
  },
  CURSED_WOLF: {
    wake: 'Sói Nguyền thức dậy, hãy quyết định có nguyền nạn nhân hay không.',
    sleep: 'Sói Nguyền đi ngủ.',
  },
  WOLF_SEER: {
    wake: 'Sói Tiên Tri thức dậy, hãy soi vai trò thật của một người.',
    sleep: 'Sói Tiên Tri đi ngủ.',
  },
  SEER: {
    wake: 'Tiên tri thức dậy, hãy chọn một người để soi phe.',
    sleep: 'Tiên tri đi ngủ.',
  },
  DETECTIVE: {
    wake: 'Thám Tử thức dậy, hãy chọn hai người để kiểm tra cùng phe hay khác phe.',
    sleep: 'Thám Tử đi ngủ.',
  },
  MEDIUM: {
    wake: 'Đồng Bóng thức dậy, hãy gọi hồn một người đã chết.',
    sleep: 'Đồng Bóng đi ngủ.',
  },
  WITCH: {
    wake: 'Phù thủy thức dậy, hãy dùng bình cứu hoặc bình độc nếu muốn.',
    sleep: 'Phù thủy đi ngủ.',
  },
  SERIAL_KILLER: {
    wake: 'Sát Nhân Hàng Loạt thức dậy, hãy chọn một người để hạ sát.',
    sleep: 'Sát Nhân Hàng Loạt đi ngủ.',
  },
  ARSONIST: {
    wake: 'Kẻ Phóng Hỏa thức dậy, hãy tưới xăng hoặc châm lửa.',
    sleep: 'Kẻ Phóng Hỏa đi ngủ.',
  },
  MUTE_WITCH: {
    wake: 'Phù thủy câm thức dậy, hãy chọn một người bị khóa miệng vào ngày mai.',
    sleep: 'Phù thủy câm đi ngủ.',
  },
};

function getNightWakeText(stepKey, nightData = null) {
  const script = WW_VOICE_SCRIPTS[stepKey];
  if (!script) return '';
  if (stepKey === 'WOLVES' && nightData && nightData.wolfKillLimit > 1 && script.wakeDouble) {
    return script.wakeDouble;
  }
  return script.wake;
}

function getNightSleepText(stepKey) {
  const script = WW_VOICE_SCRIPTS[stepKey];
  return script ? script.sleep : '';
}

function stripEmojiForSpeech(text) {
  return String(text || '')
    .replace(/[\p{Extended_Pictographic}\uFE0F\u200D]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const WW_REACTIONS = {
  TRUST: 'TRUST',
  SUSPECT: 'SUSPECT',
  LYNCH: 'LYNCH',
};

const WW_REACTION_COOLDOWN_MS = 2000;

const WW_PRESET_PACKS = {
  classic: {
    id: 'classic',
    name: '⚖️ Truyền thống',
    desc: 'Bộ vai kinh điển, dễ làm quen cho mọi nhóm.',
    presets: {
      5: { WEREWOLF: 1, SEER: 1, GUARD: 1, VILLAGER: 2 },
      6: { WEREWOLF: 2, SEER: 1, GUARD: 1, WITCH: 1, VILLAGER: 1 },
      7: { WEREWOLF: 1, WOLF_SEER: 1, SEER: 1, GUARD: 1, WITCH: 1, HUNTER: 1, VILLAGER: 1 },
      8: { WEREWOLF: 1, WOLF_SEER: 1, SEER: 1, GUARD: 1, WITCH: 1, HUNTER: 1, MUTE_WITCH: 1, VILLAGER: 1 },
      9: { WEREWOLF: 1, WOLF_SEER: 1, STEALTH_WOLF: 1, SEER: 1, GUARD: 1, WITCH: 1, HUNTER: 1, MUTE_WITCH: 1, VILLAGER: 1 },
      10: { WEREWOLF: 1, WOLF_SEER: 1, CURSED_WOLF: 1, SEER: 1, GUARD: 1, WITCH: 1, HUNTER: 1, MUTE_WITCH: 1, FOOL: 1, VILLAGER: 1 },
    },
  },
  mindgames: {
    id: 'mindgames',
    name: '🧠 Đấu trí & Nhiễu tin',
    desc: 'Thám Tử + Đồng Bóng + Sói Tà Thuật + Trưởng Làng đấu lập luận.',
    presets: {
      5: { SHAMAN_WOLF: 1, DETECTIVE: 1, GUARD: 1, MEDIUM: 1, CURSED_VILLAGER: 1 },
      6: { SHAMAN_WOLF: 1, WOLF_SEER: 1, SEER: 1, DETECTIVE: 1, GUARD: 1, MEDIUM: 1 },
      7: { SHAMAN_WOLF: 1, WOLF_CUB: 1, SEER: 1, DETECTIVE: 1, GUARD: 1, MEDIUM: 1, CURSED_VILLAGER: 1 },
      8: { SHAMAN_WOLF: 1, WOLF_SEER: 1, TRAITOR: 1, SEER: 1, DETECTIVE: 1, WITCH: 1, GUARD: 1, MEDIUM: 1 },
      9: { SHAMAN_WOLF: 1, WOLF_CUB: 1, STEALTH_WOLF: 1, SEER: 1, DETECTIVE: 1, WITCH: 1, GUARD: 1, MAYOR: 1, MEDIUM: 1 },
      10: { SHAMAN_WOLF: 1, WOLF_SEER: 1, CURSED_WOLF: 1, SEER: 1, DETECTIVE: 1, WITCH: 1, GUARD: 1, MAYOR: 1, MEDIUM: 1, DOPPELGANGER: 1 },
    },
  },
  chaos: {
    id: 'chaos',
    name: '🔥 Drama & Phe Thứ 3',
    desc: 'Cupid ghép đôi, Sát Nhân / Phóng Hỏa, Sói Con & Nhân Bản cực căng.',
    presets: {
      5: { WOLF_CUB: 1, CUPID: 1, GUARD: 1, WITCH: 1, DOPPELGANGER: 1 },
      6: { WEREWOLF: 1, SERIAL_KILLER: 1, CUPID: 1, GUARD: 1, WITCH: 1, HUNTER: 1 },
      7: { WEREWOLF: 1, WOLF_CUB: 1, SERIAL_KILLER: 1, CUPID: 1, SEER: 1, GUARD: 1, WITCH: 1 },
      8: { WEREWOLF: 1, WOLF_CUB: 1, ARSONIST: 1, CUPID: 1, SEER: 1, GUARD: 1, WITCH: 1, MAYOR: 1 },
      9: { WOLF_CUB: 1, CURSED_WOLF: 1, SERIAL_KILLER: 1, CUPID: 1, SEER: 1, GUARD: 1, WITCH: 1, HUNTER: 1, ELDER: 1 },
      10: { WOLF_CUB: 1, SHAMAN_WOLF: 1, TRAITOR: 1, ARSONIST: 1, CUPID: 1, SEER: 1, DETECTIVE: 1, GUARD: 1, WITCH: 1, DOPPELGANGER: 1 },
    },
  },
};

const WW_RECOMMENDATION_GUIDES = {
  5: {
    ratio: '1 Sói • 3–4 Dân • tối đa 0–1 Phe 3 nhẹ',
    summary: 'Bàn 5 người ván nhanh: nên dùng 1 Sói (Ma Sói / Sói Tà Thuật / Sói Con) + Bảo vệ + 1 vai soi (Tiên tri hoặc Thám Tử). Tránh Sát Nhân hay Phóng Hỏa vì dễ hết người sau 2 đêm.',
    spotlightRoles: ['GUARD', 'SEER', 'DETECTIVE', 'CUPID', 'SHAMAN_WOLF', 'WOLF_CUB', 'DOPPELGANGER'],
  },
  6: {
    ratio: '2 Sói (hoặc 1 Sói + 1 Sát Nhân) • 4 Dân',
    summary: 'Bàn 6 người đã đủ ghép Phù thủy + Bảo vệ + vai soi. Có thể thử 1 Sói + 1 Sát Nhân Hàng Loạt để mỗi đêm có 2 hướng sát thương cân bằng.',
    spotlightRoles: ['WITCH', 'GUARD', 'SEER', 'DETECTIVE', 'MEDIUM', 'WOLF_SEER', 'SERIAL_KILLER', 'CUPID'],
  },
  7: {
    ratio: '2 Sói • 4–5 Dân • (tùy chọn 1 Phe 3)',
    summary: 'Sĩ số đẹp để thêm Sói Con hoặc Bán Sói tạo đột biến giữa ván, kết hợp Thợ săn / Đồng Bóng / Thám Tử để đối trọng.',
    spotlightRoles: ['WOLF_CUB', 'SHAMAN_WOLF', 'CURSED_VILLAGER', 'DETECTIVE', 'MEDIUM', 'HUNTER', 'SERIAL_KILLER'],
  },
  8: {
    ratio: '2 Sói + (0–1 Phản Bội / Phe 3) • 5 Dân',
    summary: '8 người rất hợp cho Kẻ Phản Bội, Trưởng Làng (x2 phiếu tạo áp lực treo cổ) hoặc Kẻ Phóng Hỏa tích xăng cuối game.',
    spotlightRoles: ['TRAITOR', 'MAYOR', 'ARSONIST', 'CUPID', 'MUTE_WITCH', 'MEDIUM', 'DETECTIVE'],
  },
  9: {
    ratio: '3 Sói (hoặc 2 Sói + 1 Phe 3) • 6 Dân',
    summary: 'Bàn đông đủ chỗ cho Già Làng (2 mạng) hoặc Sói Nguyền + Sói Ẩn Mình. Kết hợp cả Tiên tri lẫn Thám Tử / Đồng Bóng để phá nhiễu.',
    spotlightRoles: ['ELDER', 'CURSED_WOLF', 'STEALTH_WOLF', 'MAYOR', 'SERIAL_KILLER', 'CUPID', 'DETECTIVE'],
  },
  10: {
    ratio: '3 Sói (có thể kẹp Phản Bội) • 5–6 Dân • 1–2 Phe 3',
    summary: 'Bàn full 10 người chơi hết bài: nên có Cupid hoặc Nhân Bản, 1 Phe 3 sát thương (Sát Nhân / Phóng Hỏa) hoặc Thằng Ngố, cùng Trưởng Làng + Phù thủy + Đồng Bóng.',
    spotlightRoles: ['CUPID', 'DOPPELGANGER', 'ARSONIST', 'TRAITOR', 'CURSED_WOLF', 'MAYOR', 'FOOL', 'MEDIUM'],
  },
};

function isWolfRole(roleId) {
  return Boolean(WW_ROLES[roleId] && WW_ROLES[roleId].team === WW_TEAMS.WOLF);
}

function isBitingWolfRole(roleId) {
  return Boolean(WW_ROLES[roleId] && WW_ROLES[roleId].team === WW_TEAMS.WOLF && WW_ROLES[roleId].canBite !== false);
}

function normalizeRoleCounts(rawCounts = {}) {
  const out = {};
  for (const roleId of WW_ROLE_LIST) {
    const val = Number(rawCounts[roleId]);
    out[roleId] = Number.isInteger(val) && val > 0 ? val : 0;
  }
  return out;
}

function getRecommendedRoleCounts(playerCount, presetPack = 'classic') {
  const n = Math.max(WW_LIMITS.MIN, Math.min(WW_LIMITS.MAX, Number(playerCount) || WW_LIMITS.MIN));
  const pack = WW_PRESET_PACKS[presetPack] || WW_PRESET_PACKS.classic;
  return normalizeRoleCounts(pack.presets[n]);
}

function createDefaultWWConfig(playerCount = WW_LIMITS.MIN) {
  return {
    playMode: WW_PLAY_MODES.ONLINE,
    mode: 'recommended',
    presetPack: 'classic',
    roleCounts: getRecommendedRoleCounts(playerCount, 'classic'),
    revealRoleOnDeath: false,
    guardSelfProtect: true,
  };
}

function computeBalance(rawCounts = {}) {
  const counts = normalizeRoleCounts(rawCounts);
  let score = 0;
  for (const roleId of WW_ROLE_LIST) {
    score += counts[roleId] * WW_ROLES[roleId].power;
  }
  if (Math.abs(score) <= 4) {
    return { score, level: 'balanced', label: 'Cân bằng tốt' };
  }
  if (score > 4) {
    return { score, level: 'village', label: 'Nghiêng về Phe Dân' };
  }
  return { score, level: 'wolf', label: 'Nghiêng về Phe Sói' };
}

function validateWWConfig(playerCount, wwConfig = {}) {
  const counts = normalizeRoleCounts(wwConfig.roleCounts);
  let totalRoles = 0;
  let wolfCount = 0;
  let bitingWolfCount = 0;
  let nonWolfCount = 0;

  for (const roleId of WW_ROLE_LIST) {
    const c = counts[roleId];
    totalRoles += c;
    if (isWolfRole(roleId)) {
      wolfCount += c;
      if (isBitingWolfRole(roleId)) {
        bitingWolfCount += c;
      }
    } else {
      nonWolfCount += c;
    }
  }

  if (playerCount < WW_LIMITS.MIN) {
    return {
      ok: false,
      error: `Ma Sói cần tối thiểu ${WW_LIMITS.MIN} người chơi (hiện có ${playerCount}).`,
      totalRoles,
      wolfCount,
      bitingWolfCount,
      nonWolfCount,
    };
  }
  if (playerCount > WW_LIMITS.MAX) {
    return {
      ok: false,
      error: `Ma Sói hỗ trợ tối đa ${WW_LIMITS.MAX} người chơi (hiện có ${playerCount}).`,
      totalRoles,
      wolfCount,
      bitingWolfCount,
      nonWolfCount,
    };
  }
  if (totalRoles !== playerCount) {
    return {
      ok: false,
      error: `Tổng số vai đã chọn (${totalRoles}) phải bằng số người chơi (${playerCount}).`,
      totalRoles,
      wolfCount,
      bitingWolfCount,
      nonWolfCount,
    };
  }
  if (wolfCount < 1) {
    return {
      ok: false,
      error: 'Ván Ma Sói phải có ít nhất 1 nhân vật thuộc Phe Sói.',
      totalRoles,
      wolfCount,
      bitingWolfCount,
      nonWolfCount,
    };
  }
  if (bitingWolfCount < 1) {
    return {
      ok: false,
      error: 'Ván Ma Sói phải có ít nhất 1 Sói có khả năng cắn (không thể chỉ có Kẻ Phản Bội).',
      totalRoles,
      wolfCount,
      bitingWolfCount,
      nonWolfCount,
    };
  }
  if (wolfCount >= nonWolfCount) {
    return {
      ok: false,
      error: `Số Sói (${wolfCount}) phải ít hơn số người không phải Sói (${nonWolfCount}).`,
      totalRoles,
      wolfCount,
      bitingWolfCount,
      nonWolfCount,
    };
  }

  return {
    ok: true,
    totalRoles,
    wolfCount,
    bitingWolfCount,
    nonWolfCount,
  };
}

module.exports = {
  WW_LIMITS,
  WW_PLAY_MODES,
  WW_TEAMS,
  WW_ROLES,
  WW_ROLE_LIST,
  WW_PHASES,
  WW_NIGHT_STEPS,
  WW_DEFAULT_TIMERS_MS,
  WW_VOICE_SCRIPTS,
  WW_REACTIONS,
  WW_REACTION_COOLDOWN_MS,
  WW_PRESET_PACKS,
  WW_RECOMMENDATION_GUIDES,
  isWolfRole,
  isBitingWolfRole,
  getNightWakeText,
  getNightSleepText,
  stripEmojiForSpeech,
  normalizeRoleCounts,
  getRecommendedRoleCounts,
  createDefaultWWConfig,
  computeBalance,
  validateWWConfig,
};
