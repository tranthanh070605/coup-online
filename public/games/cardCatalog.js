(function (root) {
  'use strict';

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function normalizeText(str) {
    return String(str ?? '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/đ/g, 'd')
      .trim();
  }

  const EK_AI_WEBP_IDS = new Set([
    'exploding_kitten',
    'cat_taco',
    'cat_melon',
    'imploding_kitten',
    'reverse',
    'streaking_kitten',
    'super_skip',
    'swap_top_bottom',
    'barking_kitten',
    'zombie_kitten',
    'attack_of_the_dead',
    'armageddon',
    'timebomb_kitten',
  ]);

  function ekImage(id) {
    const slug = String(id).toLowerCase();
    const ext = EK_AI_WEBP_IDS.has(slug) ? 'webp' : 'svg';
    return `/assets/exploding-kittens/${slug}.${ext}`;
  }

  function llImage(id) {
    return `/assets/love-letter/${String(id).toLowerCase()}.webp`;
  }

  function formatCountLabel(count) {
    if (count === 0) return 'Theo số người';
    if (typeof count === 'number') return `×${count} lá`;
    return String(count || '');
  }

  // ---- 1. COUP (6 nhân vật) ----
  const COUP_CATALOG = {
    gameId: 'coup',
    title: 'Coup',
    icon: '🃏',
    description: '6 nhân vật quyền lực trong đấu trí lừa gạt & thách thức.',
    groups: [
      { id: 'classic', label: 'Cơ bản (5 NV)' },
      { id: 'expansion', label: 'Mở rộng (6 NV)' },
    ],
    cards: [
      {
        id: 'DUKE',
        name: 'Công tước',
        badge: 'Duke',
        group: 'classic',
        groupLabel: 'Cơ bản',
        copies: 3,
        image: '/assets/coup/duke.webp',
        shortDesc: 'Thu thuế +3 xu; Chặn Viện trợ (+2 xu).',
        effect:
          '• Hành động (Thu thuế): Nhận ngay 3 xu từ ngân hàng (có thể bị Thách thức).\n• Phản đòn: Chặn người khác dùng Viện trợ (+2 xu).\n• Chế độ Phe phái: Khi Tham nhũng (lấy hết Quỹ dự trữ), bạn khai "KHÔNG có Công tước" — nếu bị bắt bài có Công tước thật, phải tự lật Công tước.',
        tips: 'Khai Công tước ở lượt đầu là chiêu phổ biến nhất, nhưng dễ bị người liều lĩnh Thách thức sớm.',
      },
      {
        id: 'ASSASSIN',
        name: 'Sát thủ',
        badge: 'Assassin',
        group: 'classic',
        groupLabel: 'Cơ bản',
        copies: 3,
        image: '/assets/coup/assassin.webp',
        shortDesc: 'Trả 3 xu để ám sát 1 lá bài của đối thủ.',
        effect:
          '• Hành động (Ám sát): Trả 3 xu để chọn 1 đối thủ mất 1 lá ảnh hưởng.\n• Nếu bị Bá tước (Contessa) chặn thành công → mất luôn 3 xu.\n• Nếu bị Thách thức và bạn nói dối → được hoàn lại 3 xu (nhưng mất 1 lá).',
        tips: 'Cảnh giác: Nếu mục tiêu còn 2 lá mà Thách thức nhầm Sát thủ thật (hoặc bị bắt bài chặn láo Bá tước), họ mất ngay cả 2 lá và bị loại luôn!',
      },
      {
        id: 'CAPTAIN',
        name: 'Đại úy',
        badge: 'Captain',
        group: 'classic',
        groupLabel: 'Cơ bản',
        copies: 3,
        image: '/assets/coup/captain.webp',
        shortDesc: 'Cướp tối đa 2 xu của đối thủ; Chặn Cướp xu.',
        effect:
          '• Hành động (Cướp xu): Lấy tối đa 2 xu từ 1 người chơi khác (có ≥ 1 xu).\n• Phản đòn: Chặn hành động Cướp xu nhắm vào mình.',
        tips: 'Đại úy bị chặn bởi Đại úy, Đại sứ hoặc Thanh tra — nhớ xem ai đã từng khai các vai này trước khi ra tay.',
      },
      {
        id: 'AMBASSADOR',
        name: 'Đại sứ',
        badge: 'Ambassador',
        group: 'classic',
        groupLabel: 'Cơ bản',
        copies: 3,
        image: '/assets/coup/ambassador.webp',
        shortDesc: 'Rút 2 lá từ chồng bài để đổi bài; Chặn Cướp xu.',
        effect:
          '• Hành động (Đổi bài): Rút 2 lá từ chồng bài chung, chọn giữ lại đúng số lá úp hiện có và trả phần dư về chồng bài rồi xáo lại.\n• Phản đòn: Chặn hành động Cướp xu nhắm vào mình.',
        tips: 'Rất mạnh để đổi lấy lá bài bạn đang cần hoặc tẩy sạch lá bài mà đối thủ vừa soi thấy.',
      },
      {
        id: 'CONTESSA',
        name: 'Bá tước',
        badge: 'Contessa',
        group: 'classic',
        groupLabel: 'Cơ bản',
        copies: 3,
        image: '/assets/coup/contessa.webp',
        shortDesc: 'Chặn Ám sát nhắm vào bản thân.',
        effect:
          '• Phản đòn duy nhất: Khi bị người khác Ám sát, bạn có thể tuyên bố có Bá tước để vô hiệu hóa đòn Ám sát (kẻ Ám sát vẫn mất 3 xu).\n• Không có hành động chủ động trong lượt của mình.',
        tips: 'Khi còn 1 lá và bị Ám sát, nhiều người chọn "chặn láo Bá tước" vì không chặn cũng chết — nhưng nếu còn 2 lá, chặn láo bị bắt bài sẽ mất cả 2 lá!',
      },
      {
        id: 'INQUISITOR',
        name: 'Thanh tra',
        badge: 'Inquisitor',
        group: 'expansion',
        groupLabel: 'Mở rộng 6 NV',
        copies: 3,
        image: '/assets/coup/inquisitor.webp',
        shortDesc: 'Đổi 1 lá hoặc Kiểm tra bài đối thủ; Chặn Cướp xu.',
        effect:
          '• Hành động 1 (Đổi bài): Rút 1 lá từ chồng bài, chọn giữ số lá úp hiện có và trả lại lá dư.\n• Hành động 2 (Kiểm tra): Soi bí mật 1 lá úp của đối thủ rồi chọn: GIỮ nguyên, ÉP họ đổi lá mới từ chồng bài, hoặc TRÁO lá đó với 1 lá của bạn.\n• Phản đòn: Chặn hành động Cướp xu.',
        tips: 'Chỉ xuất hiện khi phòng bật chế độ 6 nhân vật. Rất mạnh để bóc trần người đang nói dối.',
      },
    ],
    resolveRoomContext(state) {
      const cfg = (state && (state.config || state.lobbyConfigs?.coup)) || {};
      const roleMode = Number(cfg.roleMode || 6);
      const copies = Number(cfg.copiesPerRole || 3);
      const allIds = ['DUKE', 'ASSASSIN', 'CAPTAIN', 'AMBASSADOR', 'CONTESSA'];
      if (roleMode === 6) allIds.push('INQUISITOR');
      const copiesById = {};
      ['DUKE', 'ASSASSIN', 'CAPTAIN', 'AMBASSADOR', 'CONTESSA', 'INQUISITOR'].forEach((id) => {
        copiesById[id] = id === 'INQUISITOR' && roleMode !== 6 ? '0 lá (đang tắt)' : `×${copies} lá`;
      });
      return {
        activeIds: new Set(allIds),
        copiesById,
        summary: `Đang dùng ${allIds.length} nhân vật (${copies} lá/nhân vật)${cfg.reformation ? ' • Có Phe phái' : ''}`,
      };
    },
  };

  // ---- 2. LOVE LETTER PREMIUM (17 nhân vật) ----
  const LOVE_LETTER_CARDS = [
    {
      id: 'ASSASSIN',
      name: '[0] Sát Thủ',
      badge: 'Số 0',
      group: 'premium',
      groupLabel: 'Mở rộng 32 lá',
      copies16: 0,
      copies32: 1,
      image: llImage('ASSASSIN'),
      shortDesc: 'Bị Lính Canh nhắm → kẻ đánh Lính Canh bị loại; bạn bỏ Sát Thủ & rút lá mới.',
      effect:
        '• Bị động (không tự kích hoạt khi bạn tự đánh ra): Nếu trên tay bạn đang cầm Sát Thủ (0) và bị đối thủ dùng Lính Canh (1) nhắm vào bạn (dù đoán số nào), bạn tự động lật Sát Thủ để LOẠI kẻ đánh Lính Canh đó, bỏ Sát Thủ và rút 1 lá mới.\n• Nếu buộc phải tự đánh Sát Thủ, nó không có hiệu ứng đặc biệt.',
      tips: 'Giữ Sát Thủ trên tay là cái bẫy chí mạng cho bất kỳ ai dùng Lính Canh nhắm vào bạn.',
    },
    {
      id: 'JESTER',
      name: '[0] Chú Hề',
      badge: 'Số 0',
      group: 'premium',
      groupLabel: 'Mở rộng 32 lá',
      copies16: 0,
      copies32: 1,
      image: llImage('JESTER'),
      shortDesc: 'Đặt Dấu Chú Hề lên 1 người khác; nếu họ thắng vòng, bạn nhận +1 ❤️.',
      effect:
        '• Chọn 1 người chơi khác (không bị Hầu Gái bảo vệ) để đặt Dấu Chú Hề lên họ.\n• Nếu người đó thắng vòng đấu này (dù bạn còn sống hay đã bị loại), bạn nhận ngay +1 Trái Tim!',
      tips: 'Đặt dấu lên người đang cầm bài cao hoặc chơi chắc tay để ăn ké Trái Tim.',
    },
    {
      id: 'GUARD',
      name: '[1] Lính Canh',
      badge: 'Số 1',
      group: 'classic',
      groupLabel: 'Cơ bản',
      copies16: 5,
      copies32: 8,
      image: llImage('GUARD'),
      shortDesc: 'Đoán số (≠ 1) trên tay 1 người khác. Đoán đúng → loại họ.',
      effect:
        '• Chọn 1 người chơi khác và đoán một con số bất kỳ từ 0 hoặc 2–9 (không được đoán số 1).\n• Nếu người đó đang cầm đúng lá có số bạn đoán → họ bị loại khỏi vòng ngay lập tức!\n• Ngoại lệ: Nếu mục tiêu đang cầm Sát Thủ (0), bạn bị loại ngược lại.',
      tips: 'Quan sát bảng đếm bài đã lộ để đoán chính xác các lá còn lại.',
    },
    {
      id: 'PRIEST',
      name: '[2] Linh Mục',
      badge: 'Số 2',
      group: 'classic',
      groupLabel: 'Cơ bản',
      copies16: 2,
      copies32: 2,
      image: llImage('PRIEST'),
      shortDesc: 'Bí mật xem lá bài trên tay 1 người khác.',
      effect:
        '• Chọn 1 người chơi khác để bí mật nhìn thấy lá bài hiện tại trên tay họ.\n• Thông tin này chỉ hiển thị riêng tư cho bạn.',
      tips: 'Nhớ giữ kín thông tin vừa soi để kết hợp với Lính Canh (1) hoặc Nam Tước (3) ở lượt sau.',
    },
    {
      id: 'CARDINAL',
      name: '[2] Hồng Y',
      badge: 'Số 2',
      group: 'premium',
      groupLabel: 'Mở rộng 32 lá',
      copies16: 0,
      copies32: 2,
      image: llImage('CARDINAL'),
      shortDesc: 'Chọn 2 người tráo bài, rồi xem bài mới của 1 trong 2 người.',
      effect:
        '• Chọn 2 người chơi còn sống (có thể gồm chính bạn) để buộc họ tráo đổi lá bài trên tay cho nhau.\n• Sau đó bạn được chọn bí mật xem lá bài mới trên tay 1 trong 2 người đó.',
      tips: 'Vừa phá kế hoạch giữ bài cao của đối thủ, vừa nắm chắc 1 lá bài trên bàn.',
    },
    {
      id: 'BARON',
      name: '[3] Nam Tước',
      badge: 'Số 3',
      group: 'classic',
      groupLabel: 'Cơ bản',
      copies16: 2,
      copies32: 2,
      image: llImage('BARON'),
      shortDesc: 'Bí mật so bài với 1 người khác; số nhỏ hơn bị loại.',
      effect:
        '• Chọn 1 người chơi khác để bí mật so sánh giá trị lá bài còn lại trên tay bạn và tay họ.\n• Người có số nhỏ hơn bị loại khỏi vòng ngay lập tức. Nếu bằng nhau thì không ai bị loại.',
      tips: 'Chỉ nên dùng Nam Tước khi lá còn lại trên tay bạn có giá trị từ 5 trở lên.',
    },
    {
      id: 'BARONESS',
      name: '[3] Nữ Nam Tước',
      badge: 'Số 3',
      group: 'premium',
      groupLabel: 'Mở rộng 32 lá',
      copies16: 0,
      copies32: 2,
      image: llImage('BARONESS'),
      shortDesc: 'Chọn 1 hoặc 2 người chơi khác và bí mật xem bài họ.',
      effect:
        '• Chọn 1 hoặc tối đa 2 người chơi khác (không bị bảo vệ) để bí mật xem lá bài trên tay họ.\n• Cho bạn lượng thông tin gấp đôi Linh Mục.',
      tips: 'Soi được 2 người giúp bạn loại trừ gần hết các ẩn số trên bàn.',
    },
    {
      id: 'HANDMAID',
      name: '[4] Hầu Gái',
      badge: 'Số 4',
      group: 'classic',
      groupLabel: 'Cơ bản',
      copies16: 2,
      copies32: 2,
      image: llImage('HANDMAID'),
      shortDesc: 'Miễn nhiễm mục tiêu cho đến đầu lượt tiếp theo của bạn.',
      effect:
        '• Cho đến đầu lượt tiếp theo của bạn, mọi hiệu ứng lá bài của người chơi khác không thể nhắm mục tiêu vào bạn.\n• Lưu ý: Nếu toàn bộ đối thủ đều được bảo vệ, lá nhắm mục tiêu bạn đánh vẫn có thể tự nhắm vào mình (như Hoàng Tử) hoặc mất hiệu lực.',
      tips: 'Lá phòng thủ cực kỳ an toàn khi bạn đang giữ lá số cao ở cuối vòng.',
    },
    {
      id: 'SYCOPHANT',
      name: '[4] Kẻ Nịnh Bợ',
      badge: 'Số 4',
      group: 'premium',
      groupLabel: 'Mở rộng 32 lá',
      copies16: 0,
      copies32: 2,
      image: llImage('SYCOPHANT'),
      shortDesc: 'Lá kế tiếp có chọn mục tiêu bắt buộc phải nhắm vào người này.',
      effect:
        '• Chọn 1 người chơi bất kỳ (có thể là chính mình).\n• Người tiếp theo đánh ra một lá bài có chọn mục tiêu BẮT BUỘC phải nhắm vào người bạn vừa chỉ định (nếu hợp lệ).',
      tips: 'Dùng để ép cả bàn dồn hỏa lực vào đối thủ đang dẫn điểm hoặc ép họ tự soi mình.',
    },
    {
      id: 'PRINCE',
      name: '[5] Hoàng Tử',
      badge: 'Số 5',
      group: 'classic',
      groupLabel: 'Cơ bản',
      copies16: 2,
      copies32: 2,
      image: llImage('PRINCE'),
      shortDesc: 'Chọn 1 người (có thể là mình) bỏ bài và rút lá mới.',
      effect:
        '• Chọn 1 người chơi còn sống (có thể chọn chính bạn) buộc họ bỏ lá bài hiện tại trên tay (không kích hoạt hiệu ứng của lá bị bỏ, TRỪ Công Chúa) và rút 1 lá mới.\n• Nếu người bị bỏ cầm Công Chúa (8) → họ bị loại ngay!\n• Nếu hết chồng rút, họ rút lá đã bỏ úp từ đầu vòng.',
      tips: 'Nếu bạn cầm Hoàng Tử + Nữ Bá Tước (7), bạn bắt buộc phải đánh Nữ Bá Tước!',
    },
    {
      id: 'COUNT',
      name: '[5] Bá Tước',
      badge: 'Số 5',
      group: 'premium',
      groupLabel: 'Mở rộng 32 lá',
      copies16: 0,
      copies32: 2,
      image: llImage('COUNT'),
      shortDesc: 'Mỗi lá trong chồng bỏ cộng +1 điểm khi so bài cuối vòng.',
      effect:
        '• Khi đánh ra không có hiệu ứng tức thì, nhưng mỗi lá Bá Tước (5) nằm trong chồng bài bỏ của bạn sẽ cộng +1 điểm vào giá trị lá trên tay khi so bài hết chồng rút cuối vòng.',
      tips: 'Rất lợi nếu trận đấu kéo dài tới lúc hết chồng bài rút.',
    },
    {
      id: 'KING',
      name: '[6] Nhà Vua',
      badge: 'Số 6',
      group: 'classic',
      groupLabel: 'Cơ bản',
      copies16: 1,
      copies32: 1,
      image: llImage('KING'),
      shortDesc: 'Đổi lá bài trên tay với 1 người chơi khác.',
      effect:
        '• Chọn 1 người chơi khác để hoán đổi lá bài còn lại trên tay bạn với lá bài trên tay họ.\n• Cẩn thận: nếu trên tay bạn có Nhà Vua + Nữ Bá Tước (7), bạn bắt buộc phải đánh Nữ Bá Tước.',
      tips: 'Sau khi đổi xong, bạn biết chắc chắn đối thủ đang cầm lá nào để lượt sau dùng Lính Canh hạ gục họ!',
    },
    {
      id: 'CONSTABLE',
      name: '[6] Cảnh Sát Trưởng',
      badge: 'Số 6',
      group: 'premium',
      groupLabel: 'Mở rộng 32 lá',
      copies16: 0,
      copies32: 1,
      image: llImage('CONSTABLE'),
      shortDesc: 'Nếu đã nằm trong chồng bỏ khi bạn bị loại → nhận +1 ❤️.',
      effect:
        '• Đánh ra bình thường để nằm vào chồng bài bỏ trước mặt bạn.\n• Nếu về sau trong vòng này bạn bị loại khỏi vòng đấu, Cảnh Sát Trưởng kích hoạt giúp bạn nhận ngay +1 Trái Tim an ủi!',
      tips: 'Đánh càng sớm càng tốt nếu bạn thấy mình dễ bị hội đồng hoặc sắp bị đoán trúng.',
    },
    {
      id: 'COUNTESS',
      name: '[7] Nữ Bá Tước',
      badge: 'Số 7',
      group: 'classic',
      groupLabel: 'Cơ bản',
      copies16: 1,
      copies32: 1,
      image: llImage('COUNTESS'),
      shortDesc: 'Bắt buộc đánh nếu cầm cùng Nhà Vua (6) hoặc Hoàng Tử (5).',
      effect:
        '• Khi đánh ra không gây hiệu ứng lên người khác.\n• Luật bắt buộc: Nếu trên tay bạn có Nữ Bá Tước (7) CÙNG VỚI Nhà Vua (6) hoặc Hoàng Tử (5), bạn BẮT BUỘC phải đánh Nữ Bá Tước.',
      tips: 'Bạn vẫn có thể chủ động đánh Nữ Bá Tước để tung hỏa mù giả vờ như mình đang cầm Vua/Hoàng Tử.',
    },
    {
      id: 'DOWAGER_QUEEN',
      name: '[7] Thái Hậu',
      badge: 'Số 7',
      group: 'premium',
      groupLabel: 'Mở rộng 32 lá',
      copies16: 0,
      copies32: 1,
      image: llImage('DOWAGER_QUEEN'),
      shortDesc: 'Bí mật so bài với 1 người khác; số cao hơn bị loại.',
      effect:
        '• Ngược với Nam Tước (3): Bí mật so sánh lá bài còn lại với 1 người chơi khác — người nào có số CAO HƠN sẽ bị loại khỏi vòng!\n• Nếu bằng nhau thì không ai bị loại.',
      tips: 'Cực mạnh khi trên tay bạn đang giữ lá số nhỏ (0, 1, 2) để hạ đối thủ cầm bài to.',
    },
    {
      id: 'PRINCESS',
      name: '[8] Công Chúa',
      badge: 'Số 8',
      group: 'classic',
      groupLabel: 'Cơ bản',
      copies16: 1,
      copies32: 1,
      image: llImage('PRINCESS'),
      shortDesc: 'Đánh hoặc bị ép bỏ lá này → bị loại ngay. Thắng Giám Mục (9).',
      effect:
        '• Nếu bạn tự đánh ra hoặc bị Hoàng Tử ép bỏ lá Công Chúa, bạn bị LOẠI ngay lập tức khỏi vòng!\n• Giá trị 8 rất cao khi so bài cuối vòng.\n• Đặc biệt: Ở cuối vòng, Công Chúa (8) thắng trực tiếp Giám Mục (9) khi so bài!',
      tips: 'Giữ chặt tới cuối vòng hoặc dùng Kẻ Nịnh Bợ / Hầu Gái để bảo vệ bản thân.',
    },
    {
      id: 'BISHOP',
      name: '[9] Giám Mục',
      badge: 'Số 9',
      group: 'premium',
      groupLabel: 'Mở rộng 32 lá',
      copies16: 0,
      copies32: 1,
      image: llImage('BISHOP'),
      shortDesc: 'Đoán số (≠ 1). Đúng: +1 ❤️, mục tiêu chọn giữ hoặc đổi bài.',
      effect:
        '• Chọn 1 người chơi khác và đoán số trên tay họ (≠ 1).\n• Nếu đoán đúng: Bạn nhận ngay +1 Trái Tim (không loại mục tiêu), và mục tiêu được quyền chọn giữ bài cũ hoặc bỏ bài rút lá mới!\n• Điểm số 9 là cao nhất bàn, nhưng cuối vòng lại thua Công Chúa (8) nếu cùng so bài.',
      tips: 'Lá duy nhất vừa mang lại Trái Tim trực tiếp vừa sở hữu điểm 9 áp đảo.',
    },
  ];

  const LOVE_LETTER_CATALOG = {
    gameId: 'love-letter',
    title: 'Love Letter',
    icon: '💌',
    description: '17 nhân vật Hoàng gia từ số 0 đến 9 — suy luận, giữ bài cao hoặc loại hết đối thủ.',
    groups: [
      { id: 'classic', label: '📜 Cơ bản (8 NV)' },
      { id: 'premium', label: '👑 Mở rộng 32 lá (9 NV)' },
    ],
    cards: LOVE_LETTER_CARDS.map((c) => ({
      ...c,
      copies: c.copies16 > 0 ? `${c.copies16} / ${c.copies32} lá` : `${c.copies32} lá (32-lá)`,
    })),
    resolveRoomContext(state) {
      const cfg = (state && ((state.lobbyConfigs && state.lobbyConfigs['love-letter']) || state.gameConfig)) || {};
      const playerCount = state && Array.isArray(state.players) ? state.players.length : 2;
      const is32 =
        Number(state && state.deckSize) === 32 ||
        Number(cfg.effectiveDeckSize) === 32 ||
        playerCount >= 5 ||
        cfg.deckMode === 'PREMIUM_32';

      const activeIds = new Set();
      const copiesById = {};
      LOVE_LETTER_CARDS.forEach((c) => {
        const count = is32 ? c.copies32 : c.copies16;
        if (count > 0) activeIds.add(c.id);
        copiesById[c.id] = count > 0 ? `×${count} lá` : 'Không có trong bộ 16 lá';
      });
      return {
        activeIds,
        copiesById,
        summary: is32
          ? 'Đang bật Bộ Premium 32 lá (đủ 17 nhân vật)'
          : 'Đang dùng Bộ Cơ Bản 16 lá (8 nhân vật)',
      };
    },
  };

  // ---- 3. EXPLODING KITTENS (54 loại lá từ Bộ Gốc + 7 bản mở rộng) ----
  const EK_EXPANSION_GROUP_META = [
    { id: 'core', label: '💣 Bộ Gốc' },
    { id: 'imploding', label: '🌀 Imploding' },
    { id: 'streaking', label: '🍑 Streaking' },
    { id: 'barking', label: '🐶 Barking' },
    { id: 'zombie', label: '🧟 Zombie' },
    { id: 'good_vs_evil', label: '😇 Thiện–Ác' },
    { id: 'timebomb', label: '⏱️ Timebomb' },
    { id: 'attack_defend', label: '🥊 Công–Thủ' },
  ];

  const EK_GROUP_LABEL_MAP = Object.fromEntries(EK_EXPANSION_GROUP_META.map((g) => [g.id, g.label]));

  const EK_RAW_CARDS = [
    // CORE
    ['EXPLODING_KITTEN', 'Mèo Nổ', 'core', 0, 'Bom', 'Rút trúng phải Gỡ Bom ngay lập tức, nếu không sẽ phát nổ!', 'Khi rút trúng Mèo Nổ:\n• Nếu có Gỡ Bom (hoặc Mèo Xác Sống / Mèo Chúa): vô hiệu hóa và bí mật nhét lại Mèo Nổ vào bất kỳ vị trí nào trong chồng rút.\n• Nếu có Mèo Thả Rong (Streaking Kitten) trên tay: bạn được giữ bí mật 1 Mèo Nổ trên tay.\n• Ngược lại: BÙM! Bạn bị loại (hoặc hóa Xác Sống nếu bật bản Zombie).', 'Không thể bị chặn bởi NOPE!'],
    ['DEFUSE', 'Gỡ Bom', 'core', 6, 'Phòng thủ', 'Vô hiệu hóa Mèo Nổ hoặc Bom Hẹn Giờ rồi giấu bí mật vào chồng rút.', 'Dùng tự động hoặc thủ công để gỡ Mèo Nổ / Mèo Quỷ / Bom Hẹn Giờ.\nSau khi gỡ Mèo Nổ, bạn được chọn chính xác vị trí (đỉnh, giữa hoặc đáy chồng rút) để gài bẫy đối thủ!', 'Không thể bị chặn bởi NOPE! Hãy giữ ít nhất 1 lá phòng thân.'],
    ['NOPE', 'NOPE!', 'core', 5, 'Đánh ngoài lượt', 'Chặn đứng lá/combo vừa đánh (trừ Bom & Gỡ Bom). Đánh 2 Nope thành Yep!', 'Có thể đánh BẤT CỨ LÚC NÀO trong cửa sổ phản ứng (kể cả khi chưa tới lượt bạn hoặc khi đã hóa Xác Sống) để hủy lá bài/combo vừa đánh.\n• Nếu có người khác đánh tiếp 1 NOPE nữa → 2 NOPE triệt tiêu thành YEP! (hiệu ứng gốc hoạt động lại).', 'Không chặn được Mèo Nổ, Gỡ Bom hay Mèo Chúa.'],
    ['ATTACK', 'Tấn Công', 'core', 4, 'Hành động', 'Kết thúc lượt không cần rút bài và ép người kế tiếp đi 2 lượt (hoặc +2 nếu đang bị dồn).', 'Kết thúc ngay lượt của bạn mà KHÔNG phải rút bài, đồng thời cộng dồn +2 lượt cho người chơi kế tiếp.\n• Ví dụ: Nếu bạn đang bị dồn 2 lượt và đánh Tấn Công → người kế tiếp phải đi 4 lượt!', 'Lá thoát hiểm và đẩy áp lực hiệu quả nhất.'],
    ['SKIP', 'Bỏ Qua', 'core', 4, 'Hành động', 'Kết thúc ngay 1 lượt hiện tại mà không phải rút bài.', 'Kết thúc ngay 1 lượt hiện tại mà không cần rút bài.\n• Lưu ý: Nếu bạn đang bị dồn 2 lượt, đánh 1 Bỏ Qua chỉ giảm xuống còn 1 lượt.', ''],
    ['FAVOR', 'Xin Xỏ', 'core', 4, 'Hành động', 'Ép 1 đối thủ phải tự chọn và đưa cho bạn 1 lá bài trên tay họ.', 'Chọn 1 người chơi khác còn bài trên tay. Họ bắt buộc phải tự chọn 1 lá bài để đưa cho bạn.', 'Đối thủ sẽ đưa lá họ ít cần nhất — muốn cướp lá ngon hãy dùng Combo 2 lá!'],
    ['SHUFFLE', 'Xáo Bài', 'core', 4, 'Hành động', 'Xáo trộn hoàn toàn chồng bài rút cho đến khi bạn hài lòng.', 'Xáo ngẫu nhiên toàn bộ chồng bài rút. Bạn có thể bấm xáo thêm nhiều lần rồi chốt xong.', 'Dùng ngay khi nghi ngờ người trước vừa gài Mèo Nổ ngay trên đỉnh!'],
    ['SEE_THE_FUTURE', 'Nhìn Tương Lai', 'core', 5, 'Hành động', 'Bí mật xem trước 3 lá bài trên cùng của chồng bài rút.', 'Cho phép riêng bạn xem thứ tự 3 lá bài trên cùng của chồng rút (từ lá sắp rút đầu tiên trở xuống).', 'Không làm thay đổi thứ tự bài.'],
    ['CAT_TACO', 'Mèo Taco', 'core', 4, 'Mèo Thường', 'Lá Mèo Thường: ghép đôi cướp ngẫu nhiên, bộ 3 đoán tên lá, hoặc bộ 5 khác nhau.', 'Lá Mèo Thường không có tác dụng khi đánh lẻ 1 lá:\n• Ghép 2 lá giống nhau: Cướp 1 lá ngẫu nhiên trên tay đối thủ.\n• Ghép 3 lá giống nhau: Chỉ định tên 1 loại lá — nếu đối thủ có, phải giao cho bạn.\n• Ghép 5 lá khác nhau: Lấy 1 lá bất kỳ từ chồng bỏ.', 'Có thể ghép cùng Mèo Hoang (Feral Cat).'],
    ['CAT_MELON', 'Mèo Dưa Hấu', 'core', 4, 'Mèo Thường', 'Lá Mèo Thường: ghép đôi cướp ngẫu nhiên, bộ 3 đoán tên lá, hoặc bộ 5 khác nhau.', 'Lá Mèo Thường không có tác dụng khi đánh lẻ 1 lá:\n• Ghép 2 lá giống nhau: Cướp 1 lá ngẫu nhiên trên tay đối thủ.\n• Ghép 3 lá giống nhau: Chỉ định tên 1 loại lá — nếu đối thủ có, phải giao cho bạn.\n• Ghép 5 lá khác nhau: Lấy 1 lá bất kỳ từ chồng bỏ.', 'Có thể ghép cùng Mèo Hoang (Feral Cat).'],
    ['CAT_POTATO', 'Mèo Khoai Tây', 'core', 4, 'Mèo Thường', 'Lá Mèo Thường: ghép đôi cướp ngẫu nhiên, bộ 3 đoán tên lá, hoặc bộ 5 khác nhau.', 'Lá Mèo Thường không có tác dụng khi đánh lẻ 1 lá:\n• Ghép 2 lá giống nhau: Cướp 1 lá ngẫu nhiên trên tay đối thủ.\n• Ghép 3 lá giống nhau: Chỉ định tên 1 loại lá — nếu đối thủ có, phải giao cho bạn.\n• Ghép 5 lá khác nhau: Lấy 1 lá bất kỳ từ chồng bỏ.', 'Có thể ghép cùng Mèo Hoang (Feral Cat).'],
    ['CAT_BEARD', 'Mèo Râu Rậm', 'core', 4, 'Mèo Thường', 'Lá Mèo Thường: ghép đôi cướp ngẫu nhiên, bộ 3 đoán tên lá, hoặc bộ 5 khác nhau.', 'Lá Mèo Thường không có tác dụng khi đánh lẻ 1 lá:\n• Ghép 2 lá giống nhau: Cướp 1 lá ngẫu nhiên trên tay đối thủ.\n• Ghép 3 lá giống nhau: Chỉ định tên 1 loại lá — nếu đối thủ có, phải giao cho bạn.\n• Ghép 5 lá khác nhau: Lấy 1 lá bất kỳ từ chồng bỏ.', 'Có thể ghép cùng Mèo Hoang (Feral Cat).'],
    ['CAT_RAINBOW', 'Mèo Cầu Vồng', 'core', 4, 'Mèo Thường', 'Lá Mèo Thường: ghép đôi cướp ngẫu nhiên, bộ 3 đoán tên lá, hoặc bộ 5 khác nhau.', 'Lá Mèo Thường không có tác dụng khi đánh lẻ 1 lá:\n• Ghép 2 lá giống nhau: Cướp 1 lá ngẫu nhiên trên tay đối thủ.\n• Ghép 3 lá giống nhau: Chỉ định tên 1 loại lá — nếu đối thủ có, phải giao cho bạn.\n• Ghép 5 lá khác nhau: Lấy 1 lá bất kỳ từ chồng bỏ.', 'Có thể ghép cùng Mèo Hoang (Feral Cat).'],

    // IMPLODING
    ['IMPLODING_KITTEN', 'Mèo Nổ Sập', 'imploding', 1, 'Bom Đặc Biệt', 'Úp: lật ngửa và nhét lại vào chồng rút. Ngửa: NỔ NGAY LẬP TỨC (không thể Gỡ Bom)!', '• Lần 1 (đang úp): Rút trúng không bị nổ, bạn phải lật ngửa nó lên cho cả bàn thấy và nhét lại vào vị trí bất kỳ trong chồng rút.\n• Lần 2 (đang ngửa): Ai rút trúng sẽ NỔ NGAY LẬP TỨC — KHÔNG THỂ GỠ BOM!', 'Chỉ thoát được bằng Bỏ Qua, Tấn Công, Rút Đáy hoặc Đổi Tương Lai.'],
    ['REVERSE', 'Đảo Chiều', 'imploding', 4, 'Hành động', 'Đảo ngược chiều vòng chơi và kết thúc 1 lượt hiện tại không cần rút bài.', 'Đảo chiều đánh (thuận ↔ ngược kim đồng hồ) và kết thúc 1 lượt hiện tại mà không cần rút bài.', ''],
    ['DRAW_FROM_BOTTOM', 'Rút Từ Đáy', 'imploding', 4, 'Hành động', 'Kết thúc 1 lượt bằng cách rút lá bài ở dưới đáy chồng rút thay vì trên cùng.', 'Thay vì rút lá trên cùng, bạn rút lá dưới đáy chồng rút và kết thúc 1 lượt.', 'Cực hữu ích khi đỉnh chồng bài đang có Mèo Nổ hoặc Mèo Nổ Sập ngửa!'],
    ['TARGETED_ATTACK', 'Tấn Công Chỉ Định', 'imploding', 3, 'Hành động', 'Kết thúc lượt và chỉ định bất kỳ ai phải nhận ngay 2 lượt (cộng dồn nếu đang bị dồn).', 'Chọn bất kỳ đối thủ nào còn sống để ép họ nhận 2 lượt (hoặc +2 nếu bạn đang bị dồn). Vòng chơi sau đó tiếp tục từ người đó.', ''],
    ['ALTER_THE_FUTURE', 'Đổi Tương Lai', 'imploding', 4, 'Hành động', 'Bí mật xem và sắp xếp lại thứ tự 3 lá trên cùng của chồng bài rút.', 'Xem 3 lá trên cùng và tự kéo/chọn thứ tự mới theo ý muốn.', 'Có thể đẩy Mèo Nổ xuống vị trí thứ 2 hoặc 3 để gài bẫy người kế tiếp.'],
    ['FERAL_CAT', 'Mèo Hoang', 'imploding', 4, 'Mèo Vạn Năng', 'Lá Mèo Vạn Năng: thay thế bất kỳ lá Mèo Thường nào để ghép combo 2 hoặc 3 lá!', 'Đóng vai trò như bất kỳ lá Mèo Thường nào để ghép thành bộ 2 hoặc 3 lá. (Khi ghép bộ 5 lá khác nhau vẫn tính là 1 loại riêng).', ''],

    // STREAKING
    ['STREAKING_KITTEN', 'Mèo Thả Rong', 'streaking', 1, 'Nội tại', 'Nội tại trên tay: cho phép giữ bí mật 1 lá Mèo Nổ mà không nổ! Mất lá này là nổ ngay.', 'Miễn là lá này còn trên tay bạn, bạn có thể giữ bí mật 1 lá Mèo Nổ trên tay mà không phải Gỡ Bom.\n• Nếu mất Mèo Thả Rong (bị cướp hoặc bỏ) khi đang ôm Mèo Nổ → BÙM! Bạn nổ ngay lập tức!', 'Không tự đánh lá này ra trừ khi muốn đổi lấy lá khác.'],
    ['SUPER_SKIP', 'Siêu Bỏ Qua', 'streaking', 1, 'Hành động', 'Bỏ qua TOÀN BỘ số lượt bạn đang phải đi (kể cả khi bị dồn 2x, 4x, 6x)!', 'Xóa sạch toàn bộ số lượt đang bị cộng dồn trên bạn trong lượt này và kết thúc lượt không rút bài.', ''],
    ['SWAP_TOP_BOTTOM', 'Đổi Đỉnh & Đáy', 'streaking', 2, 'Hành động', 'Hoán đổi lá trên cùng và lá dưới đáy của chồng bài rút (không được xem).', 'Tráo chỗ trực tiếp lá trên cùng với lá dưới cùng của chồng rút mà không ai được xem trước.', ''],
    ['CATOMIC_BOMB', 'Bom Nguyên Tử', 'streaking', 1, 'Hành động', 'Gom tất cả Mèo Nổ trong chồng rút đặt lên ĐỈNH, xáo phần còn lại, và kết thúc lượt!', 'Tìm toàn bộ Mèo Nổ đang có trong chồng rút, đẩy hết lên ĐỈNH chồng bài, xáo phần còn lại rồi kết thúc toàn bộ lượt của bạn.', 'Cẩn thận lá Cấm Xáo Bài (Anti-Shuffle)!'],
    ['MARK', 'Đánh Dấu', 'streaking', 3, 'Hành động', 'Chọn 1 đối thủ và lật ngửa công khai 1 lá ngẫu nhiên trên tay họ cho cả bàn thấy.', 'Chọn 1 người chơi khác: 1 lá ngẫu nhiên trên tay họ bị đánh dấu lật ngửa cho cả bàn thấy (họ vẫn cầm lá đó và có thể đánh).', ''],
    ['CURSE_CAT_BUTT', 'Lời Nguyền Mù Bài', 'streaking', 2, 'Hành động', 'Nguyền đối thủ khiến họ không nhìn thấy bài trên tay đến khi rút được 1 lá an toàn.', 'Đối thủ bị nguyền sẽ thấy toàn bộ bài trên tay úp mặt (không đọc được tên lá) cho đến khi họ rút thành công 1 lá không phải bom.', ''],
    ['GARBAGE_COLLECTION', 'Thu Gom Rác', 'streaking', 2, 'Hành động', 'Mọi người còn bài phải nhét bí mật 1 lá vào lại chồng rút, rồi xáo trộn chồng rút!', 'Tất cả người chơi còn bài trên tay đều phải chọn 1 lá đưa trả về chồng rút, sau đó cả chồng rút được xáo đều.', ''],
    ['SEE_THE_FUTURE_5X', 'Tiên Tri 5 Lá', 'streaking', 3, 'Hành động', 'Bí mật xem trước tới 5 lá bài trên cùng của chồng bài rút.', 'Xem trước riêng tư thứ tự 5 lá trên cùng chồng rút.', ''],

    // BARKING
    ['BARKING_KITTEN', 'Mèo Sủa', 'barking', 2, 'Hành động', 'Đặt Mèo Sủa lên bàn; nếu ai đó cũng cầm Mèo Sủa, người kia mất nửa tay rồi bạn trả lại đúng số lá!', '• Đánh ra đặt công khai trước mặt bạn để khiêu chiến.\n• Nếu người khác cũng đang cầm Mèo Sủa (hoặc đánh khớp đôi): đối thủ phải đưa một nửa số bài trên tay cho bạn, rồi bạn chọn trả lại đúng số lá đó cho họ!', ''],
    ['TOWER_OF_POWER', 'Tháp Quyền Lực', 'barking', 1, 'Bảo vệ', 'Nhận 4 lá kho báu an toàn vào Vương Miện: ai cướp bài bạn sẽ bị chặn vào kho báu này trước!', 'Tạo kho báu 4 lá trên Vương Miện. Bạn dùng kho báu như tay bài phụ, và bất kỳ ai cướp/xin bài bạn sẽ rút trúng kho báu thay vì rút bài thật trên tay!', ''],
    ['PERSONAL_ATTACK', 'Tự Hủy ×3', 'barking', 4, 'Hành động', 'Tự nhận thêm +2 lượt liên tiếp cho chính bản thân (tổng 3 lượt)!', 'Bạn tự nhận thêm +2 lượt liên tiếp cho chính mình. Thường dùng để tự xả bài hoặc kích hoạt chiến thuật đặc biệt.', ''],
    ['ILL_TAKE_THAT', 'Ta Lấy Cái Này', 'barking', 4, 'Đặt bẫy', 'Đặt bẫy trước mặt 1 đối thủ: lá tiếp theo họ rút sẽ bay thẳng vào tay bạn (kể cả Bom)!', 'Gắn bẫy lên 1 đối thủ: lá bài đầu tiên họ rút từ chồng rút sẽ bay thẳng sang tay bạn thay vì họ giữ.\n• Cẩn thận: nếu họ rút trúng Mèo Nổ, bạn sẽ là người phải Gỡ Bom!', ''],
    ['BURY', 'Chôn Vùi', 'barking', 2, 'Hành động', 'Xem lá trên cùng chồng rút rồi tự chọn vị trí chôn nó xuống (không kích nổ) & kết thúc lượt!', 'Xem lá trên cùng rồi tự chọn vị trí bất kỳ để chôn lại vào chồng rút và kết thúc 1 lượt (kể cả khi lá đó là Bom cũng không nổ bạn).', ''],
    ['SHARE_THE_FUTURE', 'Chia Sẻ Tương Lai', 'barking', 2, 'Hành động', 'Xem và đổi thứ tự 3 lá trên cùng, sau đó cho người kế tiếp xem kết quả!', 'Bạn sắp xếp lại 3 lá trên cùng chồng rút, rồi hệ thống tự động cho người đi kế tiếp xem kết quả cuối cùng.', ''],
    ['POTLUCK', 'Tiệc Chung', 'barking', 2, 'Hành động', 'Tất cả người chơi còn bài phải chọn 1 lá đặt bí mật lên đỉnh chồng rút theo thứ tự vòng.', 'Mỗi người chơi còn bài lần lượt chọn 1 lá trên tay đặt úp lên đỉnh chồng rút.', ''],
    ['ALTER_THE_FUTURE_NOW', 'Đổi Tương Lai NGAY', 'barking', 3, 'Đánh ngoài lượt', 'Đánh BẤT CỨ LÚC NÀO (kể cả ngoài lượt / khi là Zombie) để xem & đổi thứ tự 3 lá đầu!', 'Đánh ngay lập tức bất kỳ lúc nào (kể cả ngoài lượt hoặc đang là Xác Sống) để xem và sắp xếp 3 lá trên cùng chồng rút.', ''],

    // ZOMBIE
    ['ZOMBIE_KITTEN', 'Mèo Xác Sống', 'zombie', 5, 'Gỡ & Hồi sinh', 'Dùng như Gỡ Bom; nếu có người chơi đang là Xác Sống, hồi sinh 1 người trở lại cuộc chơi!', 'Hoạt động giống hệt Gỡ Bom để cứu bạn khỏi Mèo Nổ và nhét lại bom vào chồng rút.\n• Nếu trên bàn đang có người bị nổ biến thành Xác Sống, bạn chọn 1 người để HỒI SINH trở lại cuộc chơi!', 'Không thể bị chặn bởi NOPE!'],
    ['ATTACK_OF_THE_DEAD', 'Đội Quân Xác Sống', 'zombie', 3, 'Hành động', 'Kết thúc lượt & ép 1 đối thủ nhận số lượt bằng (Số người đã nổ × 2, tối thiểu 2 lượt)!', 'Chỉ định 1 đối thủ còn sống nhận (Số người đã nổ × 2, tối thiểu 2) lượt liên tiếp và kết thúc lượt của bạn.', 'Càng về cuối game, lá này càng hủy diệt!'],
    ['FEED_THE_DEAD', 'Hiến Tế Xác Sống', 'zombie', 3, 'Hành động', 'Chọn 1 Xác Sống (hoặc khi chưa có ai chết thì mất hiệu lực): mọi người còn sống phải đưa 1 lá cho họ!', 'Chọn 1 người đang là Xác Sống — tất cả người chơi còn sống phải đưa 1 lá trên tay cho Xác Sống đó.', ''],
    ['GRAVE_ROBBER', 'Đào Mộ', 'zombie', 2, 'Hành động', 'Mỗi Xác Sống phải chọn 1 lá trên tay mình để xáo vào lại chồng bài rút.', 'Tất cả người chơi đang là Xác Sống phải nộp 1 lá trên tay để xáo ngược lại vào chồng rút.', ''],
    ['DIG_DEEPER', 'Đào Sâu Hơn', 'zombie', 3, 'Hành động', 'Xem lá trên cùng: chọn lấy luôn HOẶC bỏ qua để rút lá thứ 2 (kết thúc 1 lượt)!', 'Xem bí mật lá trên cùng: bạn được chọn lấy lá này vào tay hoặc chôn nó xuống đáy/bỏ qua và rút lá thứ 2 thay thế để kết thúc lượt.', ''],
    ['CLAIRVOYANCE', 'Thấu Thị Bom', 'zombie', 2, 'Đánh ngoài lượt', 'Đánh NGAY sau khi ai đó vừa nhét bom để xem chính xác vị trí bom vừa được giấu!', 'Đánh ngoài lượt ngay khi có người vừa gỡ bom và giấu lại vào chồng rút để biết chính xác bom đang nằm cách đỉnh bao nhiêu lá.', ''],

    // GOOD VS EVIL
    ['ARMAGEDDON', 'Armageddon', 'good_vs_evil', 3, 'Đấu trí', 'Bạn giấu bí mật Mèo Chúa & Mèo Quỷ vào 2 ô A/B, rồi ép đối thủ chọn 1 ô!', 'Kích hoạt trò chơi tâm lý với 1 đối thủ: bạn giấu Mèo Chúa (thần thánh) và Mèo Quỷ (bom nổ) vào 2 ô A và B trên Thảm Thiện–Ác.\n• Đối thủ chọn 1 ô nhận lá đó (nếu trúng Mèo Quỷ phải Gỡ Bom ngay), bạn lấy lá ở ô còn lại!', ''],
    ['GODCAT', 'Mèo Chúa', 'good_vs_evil', 1, 'Thần thánh', 'Lá Thần Thánh (không thể bị NOPE): dùng làm Gỡ Bom, làm NOPE, hoặc biến thành lá bất kỳ!', 'Lá bài mạnh nhất game và KHÔNG THỂ BỊ NOPE:\n• Tự động cứu bạn như Gỡ Bom.\n• Đánh ngoài lượt như NOPE.\n• Trong lượt có thể biến hình thành bất kỳ lá chức năng phổ thông nào!', ''],
    ['DEVILCAT', 'Mèo Quỷ', 'good_vs_evil', 1, 'Bom Đặc Biệt', 'Nằm trên Thảm Thiện–Ác: rút trúng trong Armageddon là NỔ NGAY nếu không có Gỡ Bom!', 'Lá bom đặc biệt chỉ xuất hiện qua Thảm Thiện–Ác (Armageddon). Rút trúng sẽ phát nổ ngay nếu không có Gỡ Bom hoặc Mèo Chúa.', ''],
    ['RAISING_HECK', 'Khuấy Đảo Địa Ngục', 'good_vs_evil', 3, 'Hành động', 'Lật ngửa 2 lá trên cùng cho cả bàn xem rồi đặt lại theo thứ tự ngược nhau!', 'Công khai 2 lá trên cùng chồng rút cho tất cả thấy rồi đảo ngược vị trí 2 lá đó lại.', ''],
    ['REVEAL_THE_FUTURE', 'Hé Lộ Tương Lai', 'good_vs_evil', 4, 'Hành động', 'Công khai 3 lá trên cùng chồng bài rút cho tất cả người chơi cùng xem!', 'Lật mở 3 lá trên cùng chồng rút cho toàn bộ bàn chơi cùng nhìn thấy.', ''],

    // TIMEBOMB
    ['TIMEBOMB_KITTEN', 'Bom Hẹn Giờ', 'timebomb', 2, 'Bom Đếm Ngược', 'Rút trúng sẽ gắn đồng hồ đếm ngược 3 lượt trước mặt bạn — về 0 là phát nổ!', 'Khi rút trúng, đồng hồ đếm ngược 3 lượt sẽ gắn công khai trước mặt bạn (giảm 1 mỗi khi bạn kết thúc lượt).\n• Về 0 sẽ phát nổ (phải có Gỡ Bom để sống sót)!', 'Có thể tháo gỡ bằng Kìm Cắt Dây hoặc đá sang người khác bằng Chuyền Bom Nóng.'],
    ['HOT_POTATO', 'Chuyền Bom Nóng', 'timebomb', 4, 'Hành động', 'Chuyển 1 Bom Hẹn Giờ đang đếm ngược trên người bạn sang 1 đối thủ khác!', 'Nếu trên người bạn đang dính Bom Hẹn Giờ, lá này chuyển quả bom (giữ nguyên số lượt đếm ngược hiện tại) sang 1 đối thủ khác.', ''],
    ['WIRE_CUTTER', 'Kìm Cắt Dây', 'timebomb', 4, 'Hành động', 'Phá hủy 1 Bom Hẹn Giờ đang gắn trên bạn hoặc kéo dài thêm +2 lượt cho đồng hồ.', 'Cắt dây phá hủy hoàn toàn Bom Hẹn Giờ đang đếm trên bạn (hoặc kéo dài thời gian đếm ngược).', ''],
    ['DETONATOR', 'Kích Nổ Sớm', 'timebomb', 4, 'Hành động', 'Giảm ngay -2 lượt trên Bom Hẹn Giờ của 1 đối thủ (về ≤ 0 sẽ ép Gỡ Bom ngay)!', 'Nhắm vào đối thủ đang dính Bom Hẹn Giờ để rút ngắn đồng hồ của họ đi 2 lượt (nếu tụt về ≤ 0 sẽ kích nổ ngay lập tức)!', ''],

    // ATTACK & DEFEND
    ['SLAP', 'Tát Cộng Dồn', 'attack_defend', 4, 'Hành động', 'Kết thúc lượt & tát 1 đối thủ bất kỳ nhận +2 lượt cộng dồn (hoặc +1 nếu dùng tự vệ).', 'Kết thúc lượt của bạn và chỉ định 1 đối thủ bất kỳ nhận +2 lượt (cộng dồn nếu đang bị dồn).', ''],
    ['ANNOY', 'Khóa Bài', 'attack_defend', 4, 'Hành động', 'Khóa đối thủ: trong lượt kế tiếp họ không thể đánh lá Chức năng (trừ Gỡ Bom / Nope)!', 'Khóa tay 1 đối thủ trong lượt tiếp theo của họ: họ không thể đánh bất kỳ lá Chức năng nào (chỉ được rút hoặc dùng Gỡ Bom / NOPE).', ''],
    ['ANTI_SHUFFLE', 'Cấm Xáo Bài', 'attack_defend', 4, 'Đánh ngoài lượt', 'Đánh NGAY khi ai đó Xáo Bài/Bom Nguyên Tử để hủy xáo bài và rút an toàn 1 lá từ đáy!', 'Phản công tức thì khi có người đánh Xáo Bài hoặc Bom Nguyên Tử: hủy hiệu ứng xáo bài đó và giúp bạn rút ngay 1 lá an toàn ở đáy.', ''],
    ['BLIND_STEAL', 'Móc Túi Chớp Nhoáng', 'attack_defend', 4, 'Hành động', 'Đánh 1 lá đơn lẻ để cướp ngay 1 lá bài ngẫu nhiên từ tay 1 đối thủ!', 'Không cần ghép 2 lá Mèo: đánh thẳng lá này để rút ngẫu nhiên 1 lá trên tay đối thủ.', ''],
  ];

  const EXPLODING_KITTENS_CATALOG = {
    gameId: 'exploding-kittens',
    title: 'Mèo Nổ',
    icon: '💣',
    description: 'Đầy đủ 54 loại lá từ Bộ Gốc + 7 bản mở rộng (lọc theo cấu hình phòng).',
    groups: EK_EXPANSION_GROUP_META,
    cards: EK_RAW_CARDS.map(([id, name, group, copies, badge, shortDesc, effect, tips]) => ({
      id,
      name,
      badge,
      group,
      groupLabel: EK_GROUP_LABEL_MAP[group] || group,
      copies,
      image: ekImage(id),
      shortDesc,
      effect,
      tips,
    })),
    resolveRoomContext(state) {
      const cfg = (state && (state.lobbyConfigs?.['exploding-kittens'] || state.gameConfig)) || {};
      const activeExps = Array.isArray(cfg.expansions)
        ? cfg.expansions
        : Array.isArray(state && state.activeExpansions)
          ? state.activeExpansions
          : ['imploding'];
      const expSet = new Set(['core', ...activeExps]);
      const activeIds =
        state && Array.isArray(state.activeCardIds)
          ? new Set(state.activeCardIds)
          : new Set(
              EK_RAW_CARDS.filter(([, , exp]) => expSet.has(exp)).map(([id]) => id),
            );
      const activeExpCount = Math.max(0, expSet.size - 1);
      return {
        activeIds,
        summary: `Bộ Gốc + ${activeExpCount} bản mở rộng đang bật (${activeIds.size}/54 loại lá)`,
      };
    },
  };

  // ---- 4. CODENAMES ANH-VIỆT (4 nhóm thẻ / 9 hình nhân vật) ----
  const CODENAMES_CARDS = [
    {
      id: 'RED_AGENT',
      name: 'Điệp viên Đỏ',
      badge: 'Đội Đỏ',
      group: 'agents',
      groupLabel: 'Điệp viên 2 đội',
      copies: '8 hoặc 9 thẻ',
      image: '/assets/codenames/red-agent-1.webp',
      variants: [
        { label: 'Điệp viên Đỏ #1', image: '/assets/codenames/red-agent-1.webp' },
        { label: 'Điệp viên Đỏ #2', image: '/assets/codenames/red-agent-2.webp' },
        { label: 'Điệp viên Đỏ #3', image: '/assets/codenames/red-agent-3.webp' },
      ],
      shortDesc: 'Mục tiêu cần tìm của Đội Đỏ (9 thẻ nếu đi trước, 8 thẻ nếu đi sau).',
      effect:
        '• Khi Đội Đỏ lật trúng thẻ Điệp viên Đỏ: được giữ lượt và tiếp tục đoán ô khác (tối đa Số gợi ý + 1).\n• Nếu Đội Xanh lật nhầm vào thẻ Đỏ: Đội Xanh mất lượt ngay và giúp Đội Đỏ tiến gần chiến thắng!\n• Đội nào lật hết toàn bộ thẻ Điệp viên của mình trước sẽ thắng ngay.',
      tips: 'Có 3 chân dung Điệp viên Đỏ khác nhau xuất hiện ngẫu nhiên trên bảng 5×5.',
    },
    {
      id: 'BLUE_AGENT',
      name: 'Điệp viên Xanh',
      badge: 'Đội Xanh',
      group: 'agents',
      groupLabel: 'Điệp viên 2 đội',
      copies: '8 hoặc 9 thẻ',
      image: '/assets/codenames/blue-agent-1.webp',
      variants: [
        { label: 'Điệp viên Xanh #1', image: '/assets/codenames/blue-agent-1.webp' },
        { label: 'Điệp viên Xanh #2', image: '/assets/codenames/blue-agent-2.webp' },
        { label: 'Điệp viên Xanh #3', image: '/assets/codenames/blue-agent-3.webp' },
      ],
      shortDesc: 'Mục tiêu cần tìm của Đội Xanh (9 thẻ nếu đi trước, 8 thẻ nếu đi sau).',
      effect:
        '• Khi Đội Xanh lật trúng thẻ Điệp viên Xanh: được giữ lượt và tiếp tục đoán ô khác (tối đa Số gợi ý + 1).\n• Nếu Đội Đỏ lật nhầm vào thẻ Xanh: Đội Đỏ mất lượt ngay và vô tình mở hộ cho Đội Xanh!\n• Đội nào mở đủ số thẻ của mình trước sẽ chiến thắng.',
      tips: 'Có 3 chân dung Điệp viên Xanh khác nhau xuất hiện ngẫu nhiên trên bảng 5×5.',
    },
    {
      id: 'NEUTRAL_BYSTANDER',
      name: 'Dân thường',
      badge: 'Trung lập',
      group: 'hazards',
      groupLabel: 'Dân thường & Sát thủ',
      copies: '7 thẻ',
      image: '/assets/codenames/bystander-1.webp',
      variants: [
        { label: 'Dân thường #1', image: '/assets/codenames/bystander-1.webp' },
        { label: 'Dân thường #2', image: '/assets/codenames/bystander-2.webp' },
      ],
      shortDesc: 'Ô vô thưởng vô phạt — lật trúng sẽ mất lượt ngay lập tức.',
      effect:
        '• Không thuộc về đội nào (7 ô trên bàn 5×5).\n• Nếu Điệp viên lật trúng Dân thường, lượt đoán của đội đó kết thúc ngay lập tức và chuyển sang đội đối thủ.',
      tips: 'Hãy đánh dấu nháp thảo luận với đồng đội trước khi bấm Lật để tránh dính Dân thường oan.',
    },
    {
      id: 'ASSASSIN',
      name: 'Sát thủ',
      badge: 'Nguy hiểm tối đa',
      group: 'hazards',
      groupLabel: 'Dân thường & Sát thủ',
      copies: '1 thẻ',
      image: '/assets/codenames/assassin.webp',
      variants: [{ label: 'Sát thủ', image: '/assets/codenames/assassin.webp' }],
      shortDesc: 'Ô cấm tuyệt đối — lật trúng là THUA NGAY LẬP TỨC!',
      effect:
        '• Chỉ có duy nhất 1 thẻ Sát thủ ẩn trong 25 ô từ vựng.\n• Bất kỳ đội nào lật trúng Sát thủ sẽ THUA NGAY LẬP TỨC, bất kể đội đó đang dẫn trước bao nhiêu thẻ!',
      tips: 'Đội trưởng cần kiểm tra kỹ gợi ý của mình để không bao giờ liên tưởng nhầm tới từ mang thẻ Sát thủ.',
    },
  ];

  const CODENAMES_CATALOG = {
    gameId: 'codenames',
    title: 'Codenames',
    icon: '🔤',
    description: '4 nhóm thẻ nhân vật (9 ảnh minh họa) trên bảng 25 từ Song ngữ Anh–Việt.',
    groups: [
      { id: 'agents', label: '🕵️ Điệp viên 2 đội' },
      { id: 'hazards', label: '⚠️ Dân thường & Sát thủ' },
    ],
    cards: CODENAMES_CARDS,
    resolveRoomContext() {
      return {
        activeIds: new Set(CODENAMES_CARDS.map((c) => c.id)),
        summary: 'Bảng 5×5: 9 thẻ đội đi trước • 8 thẻ đội đi sau • 7 Dân thường • 1 Sát thủ',
      };
    },
  };

  // ---- 5. BANG! (42 lá: 4 Vai trò + 16 Nhân vật + 12 Nâu + 10 Xanh) ----
  const BANG_CATALOG_CARDS = [
    // 4 Roles
    {
      id: 'SHERIFF',
      name: 'Cảnh sát trưởng',
      group: 'role',
      groupLabel: 'Vai trò',
      badge: '⭐ Công khai • +1 Máu',
      copies: 1,
      image: '/assets/bang/role_sheriff.svg',
      shortDesc: 'Công khai danh tính đầu ván, đi lượt đầu tiên và được +1 Máu tối đa.',
      effect: 'Thắng khi tiêu diệt hết Tội phạm và Kẻ phản bội.\nCẩn thận: nếu bắn nhầm Cảnh sát phó sẽ bị tước toàn bộ bài trên tay & trang bị.',
    },
    {
      id: 'DEPUTY',
      name: 'Cảnh sát phó',
      group: 'role',
      groupLabel: 'Vai trò',
      badge: '🛡️ Phe Chính nghĩa',
      copies: 2,
      image: '/assets/bang/role_deputy.svg',
      shortDesc: 'Âm thầm bảo vệ Cảnh sát trưởng và tiêu diệt phe Tội phạm.',
      effect: 'Có ở phòng 5–7 người.\nThắng cùng Cảnh sát trưởng ngay cả khi bạn đã bị hạ gục trước đó.',
    },
    {
      id: 'OUTLAW',
      name: 'Tội phạm',
      group: 'role',
      groupLabel: 'Vai trò',
      badge: '💀 Phe Tội phạm',
      copies: 3,
      image: '/assets/bang/role_outlaw.svg',
      shortDesc: 'Mục tiêu duy nhất: hạ gục Cảnh sát trưởng.',
      effect: 'Ai hạ gục Tội phạm được thưởng ngay +3 lá bài (Luật Nhà thưởng thêm +1 Máu).\nThắng ngay khi Cảnh sát trưởng chết (trừ khi chỉ còn Kẻ phản bội sống sót).',
    },
    {
      id: 'RENEGADE',
      name: 'Kẻ phản bội',
      group: 'role',
      groupLabel: 'Vai trò',
      badge: '🎭 Phe Độc tôn',
      copies: 1,
      image: '/assets/bang/role_renegade.svg',
      shortDesc: 'Đứng giữa hai làn đạn để trở thành người sống sót duy nhất cuối cùng.',
      effect: 'Phải giữ Cảnh sát trưởng sống tới cuối cùng, dọn sạch Tội phạm & Cảnh sát phó rồi mới đấu 1v1 hạ Cảnh sát trưởng.',
    },
    // 16 Characters
    {
      id: 'BART_CASSIDY',
      name: 'Bart Cassidy',
      group: 'character',
      groupLabel: 'Nhân vật',
      badge: '❤️ 4 Máu',
      copies: 1,
      image: '/assets/bang/char_bart_cassidy.svg',
      shortDesc: 'Mỗi khi mất 1 Máu (từ bất kỳ nguồn nào), rút ngay 1 lá bài.',
      effect: 'Mỗi điểm sát thương bạn chịu giúp bạn rút bù 1 lá bài từ bộ bài (sau khi sống sót).',
    },
    {
      id: 'BLACK_JACK',
      name: 'Black Jack',
      group: 'character',
      groupLabel: 'Nhân vật',
      badge: '❤️ 4 Máu',
      copies: 1,
      image: '/assets/bang/char_black_jack.svg',
      shortDesc: 'Lật lá thứ 2 khi rút đầu lượt: nếu là ♥ hoặc ♦, rút thêm 1 lá nữa.',
      effect: 'Tăng tốc độ tích lũy bài đầu lượt với 50% xác suất lật trúng lá Đỏ.',
    },
    {
      id: 'CALAMITY_JANET',
      name: 'Calamity Janet',
      group: 'character',
      groupLabel: 'Nhân vật',
      badge: '❤️ 4 Máu',
      copies: 1,
      image: '/assets/bang/char_calamity_janet.svg',
      shortDesc: 'Được dùng BANG! thay cho Trượt (Missed!) và ngược lại.',
      effect: 'Linh hoạt tuyệt đối trong cả tấn công, né đạn, Đấu Tay Đôi và Tộc Da Đỏ.',
    },
    {
      id: 'EL_GRINGO',
      name: 'El Gringo',
      group: 'character',
      groupLabel: 'Nhân vật',
      badge: '❤️ 3 Máu',
      copies: 1,
      image: '/assets/bang/char_el_gringo.svg',
      shortDesc: 'Bị người khác gây sát thương → rút ngẫu nhiên 1 lá trên tay họ.',
      effect: 'Khiến kẻ địch phải dè chừng khi xả súng hay mở Gatling vào bạn.',
    },
    {
      id: 'JESSE_JONES',
      name: 'Jesse Jones',
      group: 'character',
      groupLabel: 'Nhân vật',
      badge: '❤️ 4 Máu',
      copies: 1,
      image: '/assets/bang/char_jesse_jones.svg',
      shortDesc: 'Đầu lượt được rút lá đầu tiên từ tay 1 người khác thay vì bộ bài.',
      effect: 'Vừa tăng bài cho mình vừa làm suy yếu tay bài của đối thủ bất kỳ.',
    },
    {
      id: 'JOURDONNAIS',
      name: 'Jourdonnais',
      group: 'character',
      groupLabel: 'Nhân vật',
      badge: '❤️ 4 Máu',
      copies: 1,
      image: '/assets/bang/char_jourdonnais.svg',
      shortDesc: 'Luôn có hiệu ứng Thùng Rượu bẩm sinh (cộng dồn với Thùng Rượu trang bị).',
      effect: 'Khi lắp thêm Thùng Rượu trước mặt, bạn được lật tối đa 2 lần phán xét ♥ để né đạn.',
    },
    {
      id: 'KIT_CARLSON',
      name: 'Kit Carlson',
      group: 'character',
      groupLabel: 'Nhân vật',
      badge: '❤️ 4 Máu',
      copies: 1,
      image: '/assets/bang/char_kit_carlson.svg',
      shortDesc: 'Đầu lượt xem nhiều hơn 1 lá, chọn giữ phần của mình và trả 1 lá lên đầu bộ bài.',
      effect: 'Chủ động lọc bài mạnh và gài lá xấu lên đầu bộ bài cho người kế tiếp.',
    },
    {
      id: 'LUCKY_DUKE',
      name: 'Lucky Duke',
      group: 'character',
      groupLabel: 'Nhân vật',
      badge: '❤️ 4 Máu',
      copies: 1,
      image: '/assets/bang/char_lucky_duke.svg',
      shortDesc: 'Mỗi lần rút Phán xét (Thùng Rượu, Nhà Tù, Thuốc Nổ), lật 2 lá và chọn 1.',
      effect: 'Tăng gấp đôi cơ hội thoát Nhà Tù, né bằng Thùng Rượu và tránh nổ Thuốc Nổ.',
    },
    {
      id: 'PAUL_REGRET',
      name: 'Paul Regret',
      group: 'character',
      groupLabel: 'Nhân vật',
      badge: '❤️ 3 Máu',
      copies: 1,
      image: '/assets/bang/char_paul_regret.svg',
      shortDesc: 'Mọi người nhìn bạn xa thêm +1 khoảng cách (cộng dồn với Ngựa Mustang).',
      effect: 'Rất khó bị bắn tầm 1 hoặc bị Hoảng loạn (Panic!) sờ tới.',
    },
    {
      id: 'PEDRO_RAMIREZ',
      name: 'Pedro Ramirez',
      group: 'character',
      groupLabel: 'Nhân vật',
      badge: '❤️ 4 Máu',
      copies: 1,
      image: '/assets/bang/char_pedro_ramirez.svg',
      shortDesc: 'Đầu lượt được chọn lấy lá đầu tiên từ Chồng bỏ thay vì bộ bài.',
      effect: 'Tái sử dụng những lá mạnh vừa bị bỏ như BANG!, Trượt, Bia hoặc súng tầm xa.',
    },
    {
      id: 'ROSE_DOOLAN',
      name: 'Rose Doolan',
      group: 'character',
      groupLabel: 'Nhân vật',
      badge: '❤️ 4 Máu',
      copies: 1,
      image: '/assets/bang/char_rose_doolan.svg',
      shortDesc: 'Nhìn mọi người chơi khác gần hơn -1 khoảng cách (cộng dồn với Ống nhòm).',
      effect: 'Dễ dàng bắn tới và dùng Hoảng loạn (Panic!) lên nhiều đối thủ hơn.',
    },
    {
      id: 'SID_KETCHUM',
      name: 'Sid Ketchum',
      group: 'character',
      groupLabel: 'Nhân vật',
      badge: '❤️ 4 Máu',
      copies: 1,
      image: '/assets/bang/char_sid_ketchum.svg',
      shortDesc: 'Trong lượt của mình, bỏ 2 lá trên tay để hồi +1 Máu.',
      effect: 'Biến mọi lá dư thừa thành máu giúp trụ vững cuối ván.',
    },
    {
      id: 'SLAB_THE_KILLER',
      name: 'Slab the Killer',
      group: 'character',
      groupLabel: 'Nhân vật',
      badge: '❤️ 4 Máu',
      copies: 1,
      image: '/assets/bang/char_slab_the_killer.svg',
      shortDesc: 'Mục tiêu cần tới 2 lá Trượt (hoặc 2 lần ♥) để né 1 phát BANG! của bạn.',
      effect: 'Biến mọi phát súng BANG! thành mối đe dọa khó đỡ nhất bàn.',
    },
    {
      id: 'SUZY_LAFAYETTE',
      name: 'Suzy Lafayette',
      group: 'character',
      groupLabel: 'Nhân vật',
      badge: '❤️ 4 Máu',
      copies: 1,
      image: '/assets/bang/char_suzy_lafayette.svg',
      shortDesc: 'Ngay khi trên tay hết sạch bài, lập tức rút thêm 1 lá.',
      effect: 'Giúp bạn luôn có ít nhất 1 lá trong tay sau khi xả hết bài tấn công.',
    },
    {
      id: 'VULTURE_SAM',
      name: 'Vulture Sam',
      group: 'character',
      groupLabel: 'Nhân vật',
      badge: '❤️ 4 Máu',
      copies: 1,
      image: '/assets/bang/char_vulture_sam.svg',
      shortDesc: 'Có người bị loại → thu toàn bộ bài trên tay & trang bị của họ.',
      effect: 'Càng nhiều cao bồi gục ngã, kho bài của bạn càng khổng lồ.',
    },
    {
      id: 'WILLY_THE_KID',
      name: 'Willy the Kid',
      group: 'character',
      groupLabel: 'Nhân vật',
      badge: '❤️ 4 Máu',
      copies: 1,
      image: '/assets/bang/char_willy_the_kid.svg',
      shortDesc: 'Được bắn không giới hạn số lá BANG! trong mỗi lượt.',
      effect: 'Kết hợp cực mạnh với súng tầm xa như Winchester hoặc Remington.',
    },
    // 12 Brown Cards
    {
      id: 'BANG',
      name: 'BANG!',
      group: 'brown',
      groupLabel: 'Bài Nâu (Hành động)',
      badge: '🔫 Tấn công',
      copies: 25,
      image: '/assets/bang/bang.svg',
      shortDesc: 'Bắn 1 người chơi trong tầm súng, gây 1 sát thương nếu không né được.',
      effect: 'Luật Chuẩn: tối đa 1 lá/lượt. Luật Nhà: tối đa 2 lá/lượt (vô hạn nếu có Volcanic hoặc Willy the Kid).',
    },
    {
      id: 'MISSED',
      name: 'Trượt (Missed!)',
      group: 'brown',
      groupLabel: 'Bài Nâu (Hành động)',
      badge: '💨 Phòng thủ',
      copies: 12,
      image: '/assets/bang/missed.svg',
      shortDesc: 'Đánh ra ngay khi bị bắn BANG! hoặc Gatling để né 1 phát đạn.',
      effect: 'Không thể dùng để né Tộc Da Đỏ (Indians!) hoặc Đấu Tay Đôi (trừ Calamity Janet).',
    },
    {
      id: 'BEER',
      name: 'Bia (Beer)',
      group: 'brown',
      groupLabel: 'Bài Nâu (Hành động)',
      badge: '🍺 Hồi máu',
      copies: 6,
      image: '/assets/bang/beer.svg',
      shortDesc: 'Hồi +1 Máu (không vượt máu tối đa) hoặc tự cứu khi tụt về 0 Máu.',
      effect: 'Luật Chuẩn: vô hiệu khi bàn chỉ còn 2 người. Luật Nhà: vẫn hồi & cứu được khi còn 2 người.',
    },
    {
      id: 'PANIC',
      name: 'Hoảng loạn (Panic!)',
      group: 'brown',
      groupLabel: 'Bài Nâu (Hành động)',
      badge: '🤏 Tầm ≤ 1',
      copies: 4,
      image: '/assets/bang/panic.svg',
      shortDesc: 'Cướp 1 lá trên tay (ngẫu nhiên) hoặc 1 trang bị trước mặt ở khoảng cách ≤ 1.',
      effect: 'Phụ thuộc khoảng cách (có ảnh hưởng bởi Mustang, Ống nhòm, Paul Regret, Rose Doolan), không phụ thuộc tầm súng.',
    },
    {
      id: 'CAT_BALOU',
      name: 'Cat Balou',
      group: 'brown',
      groupLabel: 'Bài Nâu (Hành động)',
      badge: '💨 Phá bài',
      copies: 4,
      image: '/assets/bang/cat_balou.svg',
      shortDesc: 'Ép 1 người bất kỳ (không kể khoảng cách) bỏ 1 lá trên tay hoặc trang bị.',
      effect: 'Cực hiệu quả để phá Thùng Rượu, Ngựa Mustang hoặc giải Nhà Tù cho đồng đội.',
    },
    {
      id: 'STAGECOACH',
      name: 'Xe Ngựa (Stagecoach)',
      group: 'brown',
      groupLabel: 'Bài Nâu (Hành động)',
      badge: '🐎 +2 Lá',
      copies: 2,
      image: '/assets/bang/stagecoach.svg',
      shortDesc: 'Rút ngay 2 lá bài từ bộ bài.',
      effect: 'Tăng tài nguyên ngay lập tức trong lượt của bạn.',
    },
    {
      id: 'WELLS_FARGO',
      name: 'Wells Fargo',
      group: 'brown',
      groupLabel: 'Bài Nâu (Hành động)',
      badge: '💰 +3 Lá',
      copies: 1,
      image: '/assets/bang/wells_fargo.svg',
      shortDesc: 'Rút ngay 3 lá bài từ bộ bài.',
      effect: 'Lá rút bài mạnh nhất trong bộ bài gốc.',
    },
    {
      id: 'GATLING',
      name: 'Súng máy Gatling',
      group: 'brown',
      groupLabel: 'Bài Nâu (Hành động)',
      badge: '🔥 Toàn bàn',
      copies: 1,
      image: '/assets/bang/gatling.svg',
      shortDesc: 'Bắn tất cả người chơi khác (bỏ qua khoảng cách & giới hạn BANG!/lượt).',
      effect: 'Mỗi người phải dùng Trượt (Missed!) hoặc Thùng Rượu để né.',
    },
    {
      id: 'INDIANS',
      name: 'Tộc Da Đỏ (Indians!)',
      group: 'brown',
      groupLabel: 'Bài Nâu (Hành động)',
      badge: '🏹 Toàn bàn',
      copies: 2,
      image: '/assets/bang/indians.svg',
      shortDesc: 'Mọi người chơi khác phải đánh 1 lá BANG! hoặc mất 1 Máu.',
      effect: 'Không thể dùng Trượt (Missed!) hay Thùng Rượu để né (trừ Calamity Janet).',
    },
    {
      id: 'DUEL',
      name: 'Đấu Tay Đôi (Duel)',
      group: 'brown',
      groupLabel: 'Bài Nâu (Hành động)',
      badge: '⚔️ 1v1',
      copies: 3,
      image: '/assets/bang/duel.svg',
      shortDesc: 'Thách đấu 1 người bất kỳ: hai bên lần lượt đánh BANG!, ai hết mất 1 Máu.',
      effect: 'Không giới hạn khoảng cách. Người bị thách đấu phải đánh BANG! trước.',
    },
    {
      id: 'GENERAL_STORE',
      name: 'Tiệm Tạp Hóa (General Store)',
      group: 'brown',
      groupLabel: 'Bài Nâu (Hành động)',
      badge: '🏪 Chia bài',
      copies: 2,
      image: '/assets/bang/general_store.svg',
      shortDesc: 'Lật số lá bằng số người còn sống, bắt đầu từ bạn theo chiều kim đồng hồ mỗi người chọn 1 lá.',
      effect: 'Bạn được ưu tiên chọn lá ngon nhất trước.',
    },
    {
      id: 'SALOON',
      name: 'Quán Rượu (Saloon)',
      group: 'brown',
      groupLabel: 'Bài Nâu (Hành động)',
      badge: '🍻 Hồi máu bàn',
      copies: 1,
      image: '/assets/bang/saloon.svg',
      shortDesc: 'Tất cả người chơi còn sống (kể cả bạn) hồi +1 Máu.',
      effect: 'Vẫn hoạt động ngay cả khi chỉ còn 2 người.',
    },
    // 10 Blue Equipment Cards
    {
      id: 'VOLCANIC',
      name: 'Volcanic (Tầm 1 • ∞)',
      group: 'blue',
      groupLabel: 'Bài Xanh (Trang bị)',
      badge: '🔫 Tầm 1 • ∞ BANG!',
      copies: 2,
      image: '/assets/bang/volcanic.svg',
      shortDesc: 'Súng tầm bắn 1, cho phép bắn không giới hạn lá BANG! mỗi lượt.',
      effect: 'Thay thế súng cũ nếu bạn đang cầm 1 khẩu súng khác.',
    },
    {
      id: 'SCHOFIELD',
      name: 'Schofield (Tầm 2)',
      group: 'blue',
      groupLabel: 'Bài Xanh (Trang bị)',
      badge: '🔫 Tầm 2',
      copies: 3,
      image: '/assets/bang/schofield.svg',
      shortDesc: 'Súng lục nâng tầm bắn lên 2.',
      effect: 'Thay thế súng cũ nếu bạn đang cầm 1 khẩu súng khác.',
    },
    {
      id: 'REMINGTON',
      name: 'Remington (Tầm 3)',
      group: 'blue',
      groupLabel: 'Bài Xanh (Trang bị)',
      badge: '🔫 Tầm 3',
      copies: 1,
      image: '/assets/bang/remington.svg',
      shortDesc: 'Súng trường nâng tầm bắn lên 3.',
      effect: 'Thay thế súng cũ nếu bạn đang cầm 1 khẩu súng khác.',
    },
    {
      id: 'REV_CARABINE',
      name: 'Rev. Carabine (Tầm 4)',
      group: 'blue',
      groupLabel: 'Bài Xanh (Trang bị)',
      badge: '🔫 Tầm 4',
      copies: 1,
      image: '/assets/bang/rev_carabine.svg',
      shortDesc: 'Súng trường nâng tầm bắn lên 4.',
      effect: 'Thay thế súng cũ nếu bạn đang cầm 1 khẩu súng khác.',
    },
    {
      id: 'WINCHESTER',
      name: 'Winchester (Tầm 5)',
      group: 'blue',
      groupLabel: 'Bài Xanh (Trang bị)',
      badge: '🔫 Tầm 5',
      copies: 1,
      image: '/assets/bang/winchester.svg',
      shortDesc: 'Súng trường tầm bắn xa nhất: 5.',
      effect: 'Ở bàn 4–7 người, tầm 5 gần như bắn được toàn bộ bàn.',
    },
    {
      id: 'BARREL',
      name: 'Thùng Rượu (Barrel)',
      group: 'blue',
      groupLabel: 'Bài Xanh (Trang bị)',
      badge: '🛢️ Phòng thủ',
      copies: 2,
      image: '/assets/bang/barrel.svg',
      shortDesc: 'Khi bị bắn BANG!/Gatling, rút phán xét 1 lá: ra ♥ thì né được 1 phát đạn.',
      effect: 'Dùng được nhiều lần qua các lượt cho tới khi bị phá bằng Cat Balou / Panic!.',
    },
    {
      id: 'MUSTANG',
      name: 'Ngựa Mustang',
      group: 'blue',
      groupLabel: 'Bài Xanh (Trang bị)',
      badge: '🐎 +1 Khoảng cách',
      copies: 2,
      image: '/assets/bang/mustang.svg',
      shortDesc: 'Mọi người khác nhìn bạn ở khoảng cách xa thêm +1.',
      effect: 'Không ảnh hưởng đến khoảng cách từ bạn nhìn người khác.',
    },
    {
      id: 'SCOPE',
      name: 'Ống Nhòm (Scope)',
      group: 'blue',
      groupLabel: 'Bài Xanh (Trang bị)',
      badge: '🔭 -1 Khoảng cách',
      copies: 1,
      image: '/assets/bang/scope.svg',
      shortDesc: 'Bạn nhìn mọi người chơi khác gần hơn -1 khoảng cách (tối thiểu 1).',
      effect: 'Hỗ trợ cực tốt cho cả BANG! lẫn Hoảng loạn (Panic!).',
    },
    {
      id: 'JAIL',
      name: 'Nhà Tù (Jail)',
      group: 'blue',
      groupLabel: 'Bài Xanh (Trang bị)',
      badge: '⛓️ Khống chế',
      copies: 3,
      image: '/assets/bang/jail.svg',
      shortDesc: 'Đặt trước mặt 1 người (trừ Cảnh sát trưởng). Đầu lượt rút ra ♥ mới thoát, không thì mất lượt.',
      effect: 'Dù thoát hay bị khóa lượt, lá Nhà Tù vẫn được đưa vào Chồng bỏ sau khi kiểm tra.',
    },
    {
      id: 'DYNAMITE',
      name: 'Thuốc Nổ (Dynamite)',
      group: 'blue',
      groupLabel: 'Bài Xanh (Trang bị)',
      badge: '🧨 2–9 ♠ = -3 Máu',
      copies: 1,
      image: '/assets/bang/dynamite.svg',
      shortDesc: 'Đặt trước mặt mình; đầu lượt rút ra 2–9 ♠ thì nổ -3 Máu! Nếu không nổ thì chuyền theo chiều kim đồng hồ.',
      effect: 'Kiểm tra trước Nhà Tù vào đầu lượt.',
    },
  ];

  const BANG_CATALOG = {
    gameId: 'bang',
    title: 'BANG!',
    icon: '🤠',
    description: '42 lá vector Miền Tây: 4 Vai trò, 16 Nhân vật, 12 Bài Nâu & 10 Bài Xanh (tổng 80 lá chơi).',
    groups: [
      { id: 'role', label: 'Vai trò (4)' },
      { id: 'character', label: 'Nhân vật (16)' },
      { id: 'brown', label: 'Bài Nâu (12)' },
      { id: 'blue', label: 'Bài Xanh (10)' },
    ],
    cards: BANG_CATALOG_CARDS,
    resolveRoomContext(state) {
      const cfg = state?.lobbyConfigs?.bang || state?.config || {};
      const useChars = cfg.useCharacters !== undefined ? Boolean(cfg.useCharacters) : true;
      const ruleMode = cfg.ruleMode === 'house' ? 'Luật Nhà (Cao Bồi Máu Lửa)' : 'Chuẩn (Truyền thống)';
      const activeIds = new Set(
        BANG_CATALOG_CARDS.filter((c) => useChars || c.group !== 'character').map((c) => c.id),
      );
      return {
        activeIds,
        summary: `Chế độ: ${ruleMode} • ${useChars ? '16 Nhân vật Đang BẬT' : 'Tắt Nhân vật (Cao bồi 4 máu)'}`,
      };
    },
  };

  const KOT_CATALOG_CARDS = [
    // 8 Quái thú
    { id: 'GIGAZAUR', name: 'Khủng Long Điện', badge: 'Gigazaur', group: 'monster', groupLabel: 'Quái thú', copies: 1, image: '/assets/king-of-tokyo/monster_gigazaur.svg', shortDesc: 'Kỹ năng tùy chọn: Kết thúc lượt với 0⚡ → +1⚡.', effect: 'Chỉ số mặc định cân bằng tuyệt đối. Khi bật Kỹ năng Quái thú ở Lobby: kết thúc lượt với đúng 0⚡ sẽ nhận +1⚡.' },
    { id: 'THE_KING', name: 'Đại Đế Khỉ Đột', badge: 'The King', group: 'monster', groupLabel: 'Quái thú', copies: 1, image: '/assets/king-of-tokyo/monster_the_king.svg', shortDesc: 'Kỹ năng tùy chọn: Vào Tokyo lần đầu mỗi vòng → +1⚡.', effect: 'Chỉ số mặc định cân bằng tuyệt đối. Khi bật Kỹ năng Quái thú ở Lobby: lần đầu tiến vào Tokyo mỗi vòng nhận thêm +1⚡.' },
    { id: 'MEKA_DRAGON', name: 'Rồng Cơ Khí', badge: 'Meka Dragon', group: 'monster', groupLabel: 'Quái thú', copies: 1, image: '/assets/king-of-tokyo/monster_meka_dragon.svg', shortDesc: 'Kỹ năng tùy chọn: Đòn ≥ 3 dmg → giảm 1 dmg (1 lần/vòng).', effect: 'Chỉ số mặc định cân bằng tuyệt đối. Khi bật Kỹ năng Quái thú ở Lobby: chịu đòn ≥ 3 sát thương được giảm 1 sát thương (tối đa 1 lần/vòng).' },
    { id: 'ALIENOID', name: 'Chiến Binh Vũ Trụ', badge: 'Alienoid', group: 'monster', groupLabel: 'Quái thú', copies: 1, image: '/assets/king-of-tokyo/monster_alienoid.svg', shortDesc: 'Kỹ năng tùy chọn: Thẻ gốc ≥ 5⚡ được giảm 1⚡.', effect: 'Chỉ số mặc định cân bằng tuyệt đối. Khi bật Kỹ năng Quái thú ở Lobby: mọi thẻ Power có giá gốc ≥ 5⚡ được giảm 1⚡ khi mua.' },
    { id: 'CYBER_KITTY', name: 'Mèo Máy Chiến', badge: 'Cyber Kitty', group: 'monster', groupLabel: 'Quái thú', copies: 1, image: '/assets/king-of-tokyo/monster_cyber_kitty.svg', shortDesc: 'Kỹ năng tùy chọn: Rút lui khỏi Tokyo → +1⚡.', effect: 'Chỉ số mặc định cân bằng tuyệt đối. Khi bật Kỹ năng Quái thú ở Lobby: mỗi khi chọn Rút lui khỏi Tokyo nhận ngay +1⚡.' },
    { id: 'SPACE_PENGUIN', name: 'Cánh Cụt Vũ Trụ', badge: 'Space Penguin', group: 'monster', groupLabel: 'Quái thú', copies: 1, image: '/assets/king-of-tokyo/monster_space_penguin.svg', shortDesc: 'Kỹ năng tùy chọn: Tung ≥ 2❤️ ngoài Tokyo → +1❤️ thêm.', effect: 'Chỉ số mặc định cân bằng tuyệt đối. Khi bật Kỹ năng Quái thú ở Lobby: tung ra ≥ 2 mặt ❤️ ở ngoài Tokyo hồi thêm +1❤️.' },
    { id: 'KRAKEN', name: 'Bạch Tuộc Biển Sâu', badge: 'Kraken', group: 'monster', groupLabel: 'Quái thú', copies: 1, image: '/assets/king-of-tokyo/monster_kraken.svg', shortDesc: 'Kỹ năng tùy chọn: Ăn bộ ba số (1/2/3) → +1⚡.', effect: 'Chỉ số mặc định cân bằng tuyệt đối. Khi bật Kỹ năng Quái thú ở Lobby: chốt xúc xắc ghi điểm từ bộ ba số (1/2/3) nhận thêm +1⚡.' },
    { id: 'PANDAKAI', name: 'Gấu Trúc Chiến Thần', badge: 'Pandakai', group: 'monster', groupLabel: 'Quái thú', copies: 1, image: '/assets/king-of-tokyo/monster_pandakai.svg', shortDesc: 'Kỹ năng tùy chọn: Tung ≥ 3⚡ → +1⭐ (1 lần/lượt).', effect: 'Chỉ số mặc định cân bằng tuyệt đối. Khi bật Kỹ năng Quái thú ở Lobby: tung ≥ 3 mặt ⚡ trong lượt nhận thêm +1⭐.' },
    // 18 Thẻ Giữ (KEEP)
    { id: 'ACID_ATTACK', name: 'Axit Ăn Mòn', badge: '6⚡ • Giữ', group: 'keep', groupLabel: 'Thẻ Giữ', copies: 1, image: '/assets/king-of-tokyo/card_acid_attack.svg', shortDesc: 'Có ≥ 1🐾 → +1 sát thương.', effect: 'Khi tung ra ít nhất 1 mặt Móng vuốt 🐾, tổng sát thương đòn đánh của bạn tăng thêm +1.' },
    { id: 'ARMOR_PLATING', name: 'Giáp Thép Dày', badge: '4⚡ • Giữ', group: 'keep', groupLabel: 'Thẻ Giữ', copies: 1, image: '/assets/king-of-tokyo/card_armor_plating.svg', shortDesc: 'Chặn đòn gây đúng 1 sát thương.', effect: 'Miễn nhiễm hoàn toàn với mọi đòn tấn công chỉ gây đúng 1 sát thương.' },
    { id: 'EXTRA_HEAD', name: 'Thêm Đầu Thứ Hai', badge: '7⚡ • Giữ', group: 'keep', groupLabel: 'Thẻ Giữ', copies: 1, image: '/assets/king-of-tokyo/card_extra_head.svg', shortDesc: 'Tung 7 viên xúc xắc thay vì 6.', effect: 'Từ lượt sau, bạn được tung 7 viên xúc xắc mỗi lượt thay vì 6 viên.' },
    { id: 'GIANT_BRAIN', name: 'Não Khổng Lồ', badge: '5⚡ • Giữ', group: 'keep', groupLabel: 'Thẻ Giữ', copies: 1, image: '/assets/king-of-tokyo/card_giant_brain.svg', shortDesc: 'Có 4 lần tung xúc xắc mỗi lượt.', effect: 'Từ lượt sau, bạn có tối đa 4 lần tung xúc xắc mỗi lượt thay vì 3 lần.' },
    { id: 'EVEN_BIGGER', name: 'Khổng Lồ Hóa', badge: '4⚡ • Giữ', group: 'keep', groupLabel: 'Thẻ Giữ', copies: 1, image: '/assets/king-of-tokyo/card_even_bigger.svg', shortDesc: 'Tăng trần máu +2❤️ & hồi ngay +2❤️.', effect: 'Ngay khi mua, tăng máu tối đa thêm +2❤️ và hồi ngay +2❤️ (hiệu lực cả trong Tokyo).' },
    { id: 'REGENERATION', name: 'Tái Tạo Tức Thì', badge: '4⚡ • Giữ', group: 'keep', groupLabel: 'Thẻ Giữ', copies: 1, image: '/assets/king-of-tokyo/card_regeneration.svg', shortDesc: 'Hồi máu bằng ❤️ → hồi thêm +1❤️.', effect: 'Khi đứng ngoài Tokyo và hồi được ≥ 1❤️ bằng xúc xắc, bạn hồi thêm +1❤️.' },
    { id: 'RAPID_HEALING', name: 'Cấp Cứu Nhanh', badge: '3⚡ • Giữ', group: 'keep', groupLabel: 'Thẻ Giữ', copies: 1, image: '/assets/king-of-tokyo/card_rapid_healing.svg', shortDesc: 'Pha Mua thẻ: trả 2⚡ để hồi +1❤️.', effect: 'Trong pha Mua thẻ của bạn, có thể bấm kích hoạt trả 2⚡ để hồi +1❤️ (dùng được cả trong Tokyo).' },
    { id: 'FRIEND_OF_CHILDREN', name: 'Bạn Của Trẻ Nhỏ', badge: '3⚡ • Giữ', group: 'keep', groupLabel: 'Thẻ Giữ', copies: 1, image: '/assets/king-of-tokyo/card_friend_of_children.svg', shortDesc: 'Tung được ≥ 1⚡ → nhận thêm +1⚡.', effect: 'Mỗi khi bạn chốt xúc xắc có ít nhất 1 mặt ⚡, nhận thêm +1⚡.' },
    { id: 'SOLAR_POWERED', name: 'Năng Lượng Mặt Trời', badge: '2⚡ • Giữ', group: 'keep', groupLabel: 'Thẻ Giữ', copies: 1, image: '/assets/king-of-tokyo/card_solar_powered.svg', shortDesc: 'Cuối lượt còn 0⚡ → nhận +1⚡.', effect: 'Nếu bạn kết thúc lượt với đúng 0⚡, lập tức nhận +1⚡.' },
    { id: 'ENERGY_HOARDER', name: 'Tích Trữ Năng Lượng', badge: '3⚡ • Giữ', group: 'keep', groupLabel: 'Thẻ Giữ', copies: 1, image: '/assets/king-of-tokyo/card_energy_hoarder.svg', shortDesc: 'Cuối lượt: mỗi 6⚡ đang giữ cho +1⭐.', effect: 'Khi kết thúc lượt của bạn, mỗi 6⚡ bạn đang tích trữ mang về +1⭐.' },
    { id: 'URBAVORE', name: 'Kẻ Thôn Tính Đô Thị', badge: '4⚡ • Giữ', group: 'keep', groupLabel: 'Thẻ Giữ', copies: 1, image: '/assets/king-of-tokyo/card_urbavore.svg', shortDesc: '+1 dmg từ Tokyo & thưởng thêm khi giữ thành.', effect: 'Đứng trong Tokyo gây +1 sát thương. Ở 4–5 người: +1⭐ đầu lượt trong Tokyo; ở 6–8 người: +1⚡ mỗi lần nhận Tick VP.' },
    { id: 'ALPHA_MONSTER', name: 'Quái Thú Đầu Đàn', badge: '5⚡ • Giữ', group: 'keep', groupLabel: 'Thẻ Giữ', copies: 1, image: '/assets/king-of-tokyo/card_alpha_monster.svg', shortDesc: 'Tung ≥ 1🐾 → nhận thêm +1⭐.', effect: 'Mỗi khi bạn chốt xúc xắc có ít nhất 1 mặt 🐾, nhận ngay +1⭐.' },
    { id: 'HERBIVORE', name: 'Quái Thú Ăn Cỏ', badge: '5⚡ • Giữ', group: 'keep', groupLabel: 'Thẻ Giữ', copies: 1, image: '/assets/king-of-tokyo/card_herbivore.svg', shortDesc: 'Cuối lượt không đánh ai → +1⭐.', effect: 'Nếu trong lượt bạn không gây sát thương lên Quái thú nào, cuối lượt nhận +1⭐.' },
    { id: 'GOURMET', name: 'Sành Ăn Tokyo', badge: '4⚡ • Giữ', group: 'keep', groupLabel: 'Thẻ Giữ', copies: 1, image: '/assets/king-of-tokyo/card_gourmet.svg', shortDesc: 'Ăn bộ ba 1-1-1 → thêm +2⭐.', effect: 'Mỗi khi bạn ghi điểm từ bộ ba số 1 (1-1-1 trở lên), nhận thêm +2⭐.' },
    { id: 'COMPLETE_DESTRUCTION', name: 'Hủy Diệt Toàn Phần', badge: '3⚡ • Giữ', group: 'keep', groupLabel: 'Thẻ Giữ', copies: 1, image: '/assets/king-of-tokyo/card_complete_destruction.svg', shortDesc: 'Xúc xắc đủ cả 6 mặt → +9⭐.', effect: 'Nếu kết quả chốt xúc xắc có đủ 6 mặt khác nhau (1, 2, 3, ❤️, ⚡, 🐾), nhận ngay +9⭐!' },
    { id: 'SPIKED_TAIL', name: 'Đuôi Gai Phản Đòn', badge: '5⚡ • Giữ', group: 'keep', groupLabel: 'Thẻ Giữ', copies: 1, image: '/assets/king-of-tokyo/card_spiked_tail.svg', shortDesc: 'Bị đánh mất máu → phản 1 sát thương.', effect: 'Mỗi khi đối thủ gây mất máu cho bạn, kẻ tấn công phải chịu lại 1 sát thương.' },
    { id: 'PLOT_TWIST', name: 'Lật Kèo Xúc Xắc', badge: '3⚡ • Giữ', group: 'keep', groupLabel: 'Thẻ Giữ', copies: 1, image: '/assets/king-of-tokyo/card_plot_twist.svg', shortDesc: '1 lần/lượt: đổi 1 viên xúc xắc tùy ý.', effect: 'Trong pha Tung xúc xắc (sau lần tung đầu), được đổi 1 viên bất kỳ sang mặt bạn muốn (1 lần/lượt).' },
    { id: 'ALIEN_METABOLISM', name: 'Chuyển Hóa Ngoài Hành Tinh', badge: '3⚡ • Giữ', group: 'keep', groupLabel: 'Thẻ Giữ', copies: 1, image: '/assets/king-of-tokyo/card_alien_metabolism.svg', shortDesc: 'Giảm 1⚡ giá mua mọi thẻ Power.', effect: 'Mọi thẻ Power khác trong chợ được giảm 1⚡ khi bạn mua (giá tối thiểu 1⚡).' },
    // 18 Thẻ Dùng Ngay (DISCARD)
    { id: 'HEAL', name: 'Hồi Phục', badge: '3⚡ • Dùng ngay', group: 'discard', groupLabel: 'Dùng ngay', copies: 1, image: '/assets/king-of-tokyo/card_heal.svg', shortDesc: '+2❤️ ngay lập tức.', effect: 'Hồi ngay +2❤️ (dùng được cả khi đang đứng trong Tokyo).' },
    { id: 'MEGA_HEAL', name: 'Siêu Hồi Phục', badge: '5⚡ • Dùng ngay', group: 'discard', groupLabel: 'Dùng ngay', copies: 1, image: '/assets/king-of-tokyo/card_mega_heal.svg', shortDesc: '+4❤️ ngay lập tức.', effect: 'Hồi ngay +4❤️ (dùng được cả khi đang đứng trong Tokyo).' },
    { id: 'APARTMENT_BUILDING', name: 'Phá Chung Cư', badge: '5⚡ • Dùng ngay', group: 'discard', groupLabel: 'Dùng ngay', copies: 1, image: '/assets/king-of-tokyo/card_apartment_building.svg', shortDesc: '+3⭐ ngay lập tức.', effect: 'Nhận ngay +3⭐.' },
    { id: 'SKYSCRAPER', name: 'Đập Tòa Chọc Trời', badge: '6⚡ • Dùng ngay', group: 'discard', groupLabel: 'Dùng ngay', copies: 1, image: '/assets/king-of-tokyo/card_skyscraper.svg', shortDesc: '+4⭐ ngay lập tức.', effect: 'Nhận ngay +4⭐.' },
    { id: 'COMMUTER_TRAIN', name: 'Cắn Tàu Điện', badge: '4⚡ • Dùng ngay', group: 'discard', groupLabel: 'Dùng ngay', copies: 1, image: '/assets/king-of-tokyo/card_commuter_train.svg', shortDesc: '+2⭐ ngay lập tức.', effect: 'Nhận ngay +2⭐.' },
    { id: 'CORNER_STORE', name: 'Cửa Hàng Góc Phố', badge: '3⚡ • Dùng ngay', group: 'discard', groupLabel: 'Dùng ngay', copies: 1, image: '/assets/king-of-tokyo/card_corner_store.svg', shortDesc: '+1⭐ và +1❤️.', effect: 'Nhận ngay +1⭐ và hồi +1❤️ (dùng được cả trong Tokyo).' },
    { id: 'HIGH_ALTITUDE_BOMBING', name: 'Rải Bom Tầm Cao', badge: '4⚡ • Dùng ngay', group: 'discard', groupLabel: 'Dùng ngay', copies: 1, image: '/assets/king-of-tokyo/card_high_altitude_bombing.svg', shortDesc: '2 sát thương TẤT CẢ (kể cả bạn).', effect: 'Gây 2 sát thương lên mọi Quái thú trên bàn, bao gồm cả chính bạn!' },
    { id: 'GAS_REFINERY', name: 'Nổ Nhà Máy Lọc Dầu', badge: '6⚡ • Dùng ngay', group: 'discard', groupLabel: 'Dùng ngay', copies: 1, image: '/assets/king-of-tokyo/card_gas_refinery.svg', shortDesc: '+2⭐ & 2 sát thương mọi đối thủ.', effect: 'Nhận +2⭐ và gây 2 sát thương lên toàn bộ đối thủ.' },
    { id: 'DEATH_FROM_ABOVE', name: 'Đổ Bộ Từ Trên Cao', badge: '5⚡ • Dùng ngay', group: 'discard', groupLabel: 'Dùng ngay', copies: 1, image: '/assets/king-of-tokyo/card_death_from_above.svg', shortDesc: '+2⭐ & chiếm ngay Tokyo City.', effect: 'Nhận +2⭐ và nhảy vào chiếm Tokyo City (đẩy người giữ City cũ ra ngoài an toàn).' },
    { id: 'ENERGIZE', name: 'Nạp Điện Cực Đại', badge: '8⚡ • Dùng ngay', group: 'discard', groupLabel: 'Dùng ngay', copies: 1, image: '/assets/king-of-tokyo/card_energize.svg', shortDesc: 'Nhận ngay +9⚡.', effect: 'Thu về ngay +9⚡ để bứt phá mua thẻ ở lượt kế.' },
    { id: 'JET_FIGHTERS', name: 'Không Kích Phản Lực', badge: '5⚡ • Dùng ngay', group: 'discard', groupLabel: 'Dùng ngay', copies: 1, image: '/assets/king-of-tokyo/card_jet_fighters.svg', shortDesc: '+5⭐ nhưng tự chịu 4 sát thương.', effect: 'Nhận +5⭐ nhưng bạn phải tự chịu 4 sát thương.' },
    { id: 'NATIONAL_GUARD', name: 'Vệ Binh Quốc Gia', badge: '3⚡ • Dùng ngay', group: 'discard', groupLabel: 'Dùng ngay', copies: 1, image: '/assets/king-of-tokyo/card_national_guard.svg', shortDesc: '+2⭐ nhưng tự chịu 2 sát thương.', effect: 'Nhận +2⭐ nhưng bạn phải tự chịu 2 sát thương.' },
    { id: 'NUCLEAR_POWER_PLANT', name: 'Nhà Máy Hạt Nhân', badge: '6⚡ • Dùng ngay', group: 'discard', groupLabel: 'Dùng ngay', copies: 1, image: '/assets/king-of-tokyo/card_nuclear_power_plant.svg', shortDesc: '+2⭐ và hồi +3❤️.', effect: 'Nhận +2⭐ và hồi ngay +3❤️ (dùng được cả trong Tokyo).' },
    { id: 'TANK_BATTALION', name: 'Tiểu Đoàn Xe Tăng', badge: '4⚡ • Dùng ngay', group: 'discard', groupLabel: 'Dùng ngay', copies: 1, image: '/assets/king-of-tokyo/card_tank_battalion.svg', shortDesc: '+4⭐ nhưng tự chịu 3 sát thương.', effect: 'Nhận +4⭐ nhưng bạn phải tự chịu 3 sát thương.' },
    { id: 'VAST_STORM', name: 'Siêu Bão Điện Từ', badge: '6⚡ • Dùng ngay', group: 'discard', groupLabel: 'Dùng ngay', copies: 1, image: '/assets/king-of-tokyo/card_vast_storm.svg', shortDesc: '+2⭐; đối thủ mất nửa số ⚡.', effect: 'Nhận +2⭐; mọi đối thủ mất một nửa số ⚡ hiện có (làm tròn xuống).' },
    { id: 'EVACUATION_ORDERS', name: 'Lệnh Di Tản Khẩn', badge: '7⚡ • Dùng ngay', group: 'discard', groupLabel: 'Dùng ngay', copies: 1, image: '/assets/king-of-tokyo/card_evacuation_orders.svg', shortDesc: 'Mọi đối thủ mất -2⭐.', effect: 'Toàn bộ đối thủ bị trừ 2⭐ (tối thiểu về 0⭐).' },
    { id: 'SHOCKWAVE', name: 'Sóng Xung Kích', badge: '4⚡ • Dùng ngay', group: 'discard', groupLabel: 'Dùng ngay', copies: 1, image: '/assets/king-of-tokyo/card_shockwave.svg', shortDesc: '1 dmg người trong Tokyo (hoặc +2⭐).', effect: 'Gây 1 sát thương cho mọi Quái thú đang đứng trong Tokyo; nếu Tokyo trống, nhận +2⭐.' },
    { id: 'ENERGY_SIPHON', name: 'Hút Điện Diện Rộng', badge: '4⚡ • Dùng ngay', group: 'discard', groupLabel: 'Dùng ngay', copies: 1, image: '/assets/king-of-tokyo/card_energy_siphon.svg', shortDesc: 'Hút 1⚡ mỗi đối thủ (tối đa 4⚡).', effect: 'Lấy 1⚡ từ mỗi đối thủ đang có ≥ 1⚡ (tổng hút tối đa 4⚡).' },
  ];

  const KOT_CATALOG = {
    gameId: 'king-of-tokyo',
    title: 'King of Tokyo',
    icon: '🦖',
    description: '44 hình vẽ vector 2.5D: 8 Quái thú Kaiju & 36 Thẻ Power (18 Thẻ Giữ + 18 Dùng Ngay).',
    groups: [
      { id: 'monster', label: 'Quái thú (8)' },
      { id: 'keep', label: 'Thẻ Giữ (18)' },
      { id: 'discard', label: 'Dùng Ngay (18)' },
    ],
    cards: KOT_CATALOG_CARDS,
    resolveRoomContext(state) {
      const cfg = state?.lobbyConfigs?.['king-of-tokyo'] || state?.config || {};
      const modeLabel = cfg.gameMode === 'respawn' ? '♻️ Hồi sinh Đua điểm' : '⚔️ Sinh tồn chuẩn';
      const powersLabel = cfg.monsterPowers ? 'BẬT kỹ năng riêng' : 'Chỉ số đồng đều';
      return {
        activeIds: new Set(KOT_CATALOG_CARDS.map((c) => c.id)),
        summary: `Chế độ: ${modeLabel} • Quái thú: ${powersLabel}`,
      };
    },
  };

  const DEFAULT_CARD_CATALOGS = [
    COUP_CATALOG,
    LOVE_LETTER_CATALOG,
    EXPLODING_KITTENS_CATALOG,
    CODENAMES_CATALOG,
    BANG_CATALOG,
    KOT_CATALOG,
  ];

  class CardCatalog {
    constructor(initialCatalogs = []) {
      this._catalogs = new Map();
      this._ui = null;
      this._activeGameId = null;
      this._activeGroup = 'all';
      this._onlyActive = false;
      this._query = '';
      this._selectedCardId = null;
      this._selectedVariantIdx = 0;

      if (Array.isArray(initialCatalogs)) {
        for (const item of initialCatalogs) {
          if (item && item.gameId) {
            this.register(item.gameId, item);
          }
        }
      }
    }

    static normalizeText(str) {
      return normalizeText(str);
    }

    register(gameId, def) {
      if (!gameId || typeof gameId !== 'string') {
        throw new Error('CardCatalog.register requires a string gameId');
      }
      if (!def || !def.title || !Array.isArray(def.cards) || def.cards.length === 0) {
        throw new Error(`CardCatalog.register("${gameId}") requires title and non-empty cards`);
      }
      for (const c of def.cards) {
        if (!c || !c.id || !c.name || !c.image || !c.effect) {
          throw new Error(`Invalid card entry in "${gameId}": missing id, name, image, or effect`);
        }
      }
      const entry = {
        gameId: String(gameId),
        title: String(def.title),
        icon: String(def.icon || '🃏'),
        description: String(def.description || ''),
        groups: Array.isArray(def.groups) ? def.groups.slice() : [],
        cards: def.cards.map((c) => ({ ...c })),
        resolveRoomContext:
          typeof def.resolveRoomContext === 'function' ? def.resolveRoomContext : null,
      };
      this._catalogs.set(entry.gameId, entry);
      return entry;
    }

    has(gameId) {
      return this._catalogs.has(gameId);
    }

    get(gameId) {
      return this._catalogs.get(gameId) || null;
    }

    list() {
      return Array.from(this._catalogs.values());
    }

    getCards(gameId, { state = null, onlyActive = false, group = 'all', query = '' } = {}) {
      const catalog = this.get(gameId);
      if (!catalog) {
        return {
          catalog: null,
          cards: [],
          allCardsCount: 0,
          activeCount: 0,
          summary: '',
          hasInactive: false,
        };
      }

      const ctxInfo = catalog.resolveRoomContext ? catalog.resolveRoomContext(state) || {} : {};
      const activeIds = ctxInfo.activeIds instanceof Set ? ctxInfo.activeIds : null;
      const copiesById = ctxInfo.copiesById || null;

      let activeCount = 0;
      const enriched = catalog.cards.map((card) => {
        const isActive = activeIds ? activeIds.has(card.id) : true;
        if (isActive) activeCount += 1;
        const displayCopies =
          copiesById && copiesById[card.id] !== undefined
            ? copiesById[card.id]
            : formatCountLabel(card.copies);
        return {
          ...card,
          isActive,
          displayCopies,
        };
      });

      const normQuery = normalizeText(query);
      const filtered = enriched.filter((card) => {
        if (onlyActive && !card.isActive) return false;
        if (group && group !== 'all' && card.group !== group) return false;
        if (normQuery) {
          const haystack = normalizeText(
            `${card.name} ${card.badge || ''} ${card.groupLabel || ''} ${card.shortDesc || ''} ${card.effect || ''}`,
          );
          if (!haystack.includes(normQuery)) return false;
        }
        return true;
      });

      return {
        catalog,
        cards: filtered,
        allCardsCount: enriched.length,
        activeCount,
        summary: ctxInfo.summary || catalog.description || '',
        hasInactive: activeCount < enriched.length,
      };
    }

    _getState() {
      return this._ui && typeof this._ui.getState === 'function' ? this._ui.getState() : null;
    }

    mount(ui = {}) {
      this._ui = {
        modalEl: ui.modalEl || null,
        titleEl: ui.titleEl || null,
        subtitleEl: ui.subtitleEl || null,
        tabsEl: ui.tabsEl || null,
        filtersEl: ui.filtersEl || null,
        searchWrapEl: ui.searchWrapEl || null,
        searchInputEl: ui.searchInputEl || null,
        onlyActiveBtnEl: ui.onlyActiveBtnEl || null,
        countEl: ui.countEl || null,
        bodyEl: ui.bodyEl || null,
        gridEl: ui.gridEl || null,
        detailEl: ui.detailEl || null,
        closeBtnEl: ui.closeBtnEl || null,
        lobbyBtnEl: ui.lobbyBtnEl || null,
        lobbyStripEl: ui.lobbyStripEl || null,
        getState: typeof ui.getState === 'function' ? ui.getState : null,
      };

      const {
        modalEl,
        tabsEl,
        filtersEl,
        searchInputEl,
        onlyActiveBtnEl,
        gridEl,
        detailEl,
        closeBtnEl,
        lobbyStripEl,
      } = this._ui;

      if (tabsEl) {
        tabsEl.addEventListener('click', (e) => {
          const btn = e.target && e.target.closest ? e.target.closest('button[data-catalog-game]') : null;
          if (!btn) return;
          this.selectGame(btn.dataset.catalogGame);
        });
      }

      if (filtersEl) {
        filtersEl.addEventListener('click', (e) => {
          const btn = e.target && e.target.closest ? e.target.closest('button[data-catalog-group]') : null;
          if (!btn) return;
          this._activeGroup = btn.dataset.catalogGroup || 'all';
          this._renderFilters();
          this._renderGridAndSelect();
        });
      }

      if (onlyActiveBtnEl) {
        onlyActiveBtnEl.addEventListener('click', () => {
          this._onlyActive = !this._onlyActive;
          this._renderOnlyActiveBtn();
          this._renderGridAndSelect();
        });
      }

      if (searchInputEl) {
        searchInputEl.addEventListener('input', () => {
          this._query = searchInputEl.value || '';
          this._renderGridAndSelect();
        });
      }

      if (gridEl) {
        gridEl.addEventListener('click', (e) => {
          const btn = e.target && e.target.closest ? e.target.closest('[data-catalog-card]') : null;
          if (!btn) return;
          this.selectCard(btn.dataset.catalogCard, { openMobileDetail: true });
        });
      }

      if (detailEl) {
        detailEl.addEventListener('click', (e) => {
          const target = e.target;
          if (!target || !target.closest) return;
          const backBtn = target.closest('[data-catalog-back]');
          if (backBtn) {
            if (this._ui?.bodyEl) this._ui.bodyEl.classList.remove('mobile-detail-open');
            return;
          }
          const variantBtn = target.closest('[data-catalog-variant]');
          if (variantBtn) {
            this._selectedVariantIdx = Number(variantBtn.dataset.catalogVariant) || 0;
            this._renderDetail();
            return;
          }
          const navBtn = target.closest('[data-catalog-nav]');
          if (navBtn) {
            const dir = navBtn.dataset.catalogNav === 'prev' ? -1 : 1;
            const info = this._getCurrentCardsInfo();
            if (!info.cards.length) return;
            const curIdx = Math.max(
              0,
              info.cards.findIndex((c) => c.id === this._selectedCardId),
            );
            const nextIdx = (curIdx + dir + info.cards.length) % info.cards.length;
            this.selectCard(info.cards[nextIdx].id);
          }
        });
      }

      if (lobbyStripEl) {
        const openFromStrip = () => {
          const st = this._getState();
          const gid = st && st.gameType && this.has(st.gameType) ? st.gameType : null;
          if (gid) this.open(gid);
        };
        lobbyStripEl.addEventListener('click', openFromStrip);
        lobbyStripEl.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            openFromStrip();
          }
        });
      }

      if (closeBtnEl) {
        closeBtnEl.addEventListener('click', () => this.close());
      }

      if (modalEl) {
        modalEl.addEventListener('click', (e) => {
          if (e.target === modalEl) this.close();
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

    syncLobby(state) {
      if (!this._ui) return false;
      const gameType = state && state.gameType;
      const supported = Boolean(gameType && this.has(gameType));

      if (this._ui.lobbyBtnEl) {
        this._ui.lobbyBtnEl.classList.toggle('hidden', !supported);
      }
      if (this._ui.lobbyStripEl) {
        this._ui.lobbyStripEl.classList.toggle('hidden', !supported);
        if (supported) {
          const info = this.getCards(gameType, { state, onlyActive: true });
          const previewCards = info.cards.slice(0, 5);
          const thumbsHtml = previewCards
            .map(
              (c, i) =>
                `<img class="card-preview-thumb" style="--thumb-idx:${i}" src="${escapeHtml(c.image)}" alt="${escapeHtml(c.name)}" loading="lazy" />`,
            )
            .join('');
          const countLabel = info.hasInactive
            ? `${info.activeCount}/${info.allCardsCount} lá đang dùng`
            : `${info.allCardsCount} ${gameType === 'codenames' ? 'nhóm thẻ' : 'loại lá'}`;
          this._ui.lobbyStripEl.innerHTML = `
            <div class="card-preview-thumbs">${thumbsHtml}</div>
            <div class="card-preview-meta">
              <div class="card-preview-title">${escapeHtml(info.catalog.icon)} Xem trước ${escapeHtml(countLabel)} ${escapeHtml(info.catalog.title)}</div>
              <div class="card-preview-sub">${escapeHtml(info.summary)}</div>
            </div>
            <span class="card-preview-cta">Xem tác dụng →</span>
          `;
        } else {
          this._ui.lobbyStripEl.innerHTML = '';
        }
      }
      return supported;
    }

    _getCurrentCardsInfo() {
      return this.getCards(this._activeGameId, {
        state: this._getState(),
        onlyActive: this._onlyActive,
        group: this._activeGroup,
        query: this._query,
      });
    }

    _renderTabs() {
      if (!this._ui || !this._ui.tabsEl) return;
      const tabsEl = this._ui.tabsEl;
      const html = this.list()
        .map(
          (c) =>
            `<button type="button" class="seg-btn${c.gameId === this._activeGameId ? ' active' : ''}" data-catalog-game="${escapeHtml(c.gameId)}">${escapeHtml(c.icon)} ${escapeHtml(c.title)} (${c.cards.length})</button>`,
        )
        .join('');
      tabsEl.innerHTML = html;
    }

    _renderFilters() {
      if (!this._ui || !this._ui.filtersEl) return;
      const catalog = this.get(this._activeGameId);
      if (!catalog || !catalog.groups.length) {
        this._ui.filtersEl.innerHTML = '';
        return;
      }
      const allBtn = `<button type="button" class="card-filter-pill${this._activeGroup === 'all' ? ' active' : ''}" data-catalog-group="all">Tất cả (${catalog.cards.length})</button>`;
      const groupBtns = catalog.groups
        .map((g) => {
          const count = catalog.cards.filter((c) => c.group === g.id).length;
          return `<button type="button" class="card-filter-pill${this._activeGroup === g.id ? ' active' : ''}" data-catalog-group="${escapeHtml(g.id)}">${escapeHtml(g.label)} (${count})</button>`;
        })
        .join('');
      this._ui.filtersEl.innerHTML = allBtn + groupBtns;
    }

    _renderOnlyActiveBtn() {
      if (!this._ui || !this._ui.onlyActiveBtnEl) return;
      const st = this._getState();
      const info = this.getCards(this._activeGameId, { state: st });
      const showBtn = Boolean(st && st.gameType === this._activeGameId && info.hasInactive);
      this._ui.onlyActiveBtnEl.classList.toggle('hidden', !showBtn);
      this._ui.onlyActiveBtnEl.classList.toggle('active', this._onlyActive);
      this._ui.onlyActiveBtnEl.textContent = this._onlyActive
        ? `✓ Chỉ xem bài đang bật (${info.activeCount})`
        : `Lọc bài đang dùng (${info.activeCount}/${info.allCardsCount})`;
    }

    _renderGridAndSelect(preferredCardId = null) {
      if (!this._ui) return;
      const info = this._getCurrentCardsInfo();
      const catalog = info.catalog;
      if (!catalog) return;

      if (this._ui.titleEl) {
        this._ui.titleEl.textContent = `${catalog.icon} Thư viện lá bài ${catalog.title}`;
      }
      if (this._ui.subtitleEl) {
        const st = this._getState();
        const isCurrentRoomGame = st && st.gameType === this._activeGameId;
        this._ui.subtitleEl.textContent = isCurrentRoomGame ? info.summary : catalog.description;
      }
      if (this._ui.searchWrapEl) {
        this._ui.searchWrapEl.classList.toggle('hidden', catalog.cards.length < 10);
      }
      if (this._ui.countEl) {
        this._ui.countEl.textContent = `Hiển thị ${info.cards.length} / ${info.allCardsCount} lá`;
      }

      if (preferredCardId && info.cards.some((c) => c.id === preferredCardId)) {
        this._selectedCardId = preferredCardId;
        this._selectedVariantIdx = 0;
      } else if (!info.cards.some((c) => c.id === this._selectedCardId)) {
        this._selectedCardId = info.cards[0] ? info.cards[0].id : null;
        this._selectedVariantIdx = 0;
      }

      if (this._ui.gridEl) {
        if (!info.cards.length) {
          this._ui.gridEl.innerHTML =
            '<div class="card-catalog-empty">Không tìm thấy lá bài nào phù hợp với bộ lọc hiện tại.</div>';
        } else {
          this._ui.gridEl.innerHTML = info.cards
            .map((c) => {
              const selected = c.id === this._selectedCardId;
              const cls = [
                'card-catalog-item',
                selected ? 'is-selected' : '',
                !c.isActive ? 'is-inactive' : '',
              ]
                .filter(Boolean)
                .join(' ');
              return `
                <button type="button" class="${cls}" data-catalog-card="${escapeHtml(c.id)}">
                  <div class="card-catalog-thumb-wrap">
                    <img src="${escapeHtml(c.image)}" alt="${escapeHtml(c.name)}" loading="lazy" />
                    ${!c.isActive ? '<span class="card-catalog-off-tag">Đang tắt</span>' : ''}
                  </div>
                  <div class="card-catalog-item-name">${escapeHtml(c.name)}</div>
                  <div class="card-catalog-item-sub">${escapeHtml(c.displayCopies || c.badge || '')}</div>
                </button>
              `;
            })
            .join('');
        }
      }

      this._renderDetail(info);
    }

    _renderDetail(precomputedInfo = null) {
      if (!this._ui || !this._ui.detailEl) return;
      const info = precomputedInfo || this._getCurrentCardsInfo();
      const card = info.cards.find((c) => c.id === this._selectedCardId) || null;
      if (!card) {
        this._ui.detailEl.innerHTML =
          '<div class="card-catalog-empty">Chọn 1 lá bài ở danh sách bên trái để xem hình lớn và tác dụng chi tiết.</div>';
        return;
      }

      const variants = Array.isArray(card.variants) && card.variants.length ? card.variants : null;
      const safeVarIdx = variants ? Math.min(this._selectedVariantIdx, variants.length - 1) : 0;
      const activeImage = variants ? variants[safeVarIdx].image : card.image;
      const activeAlt = variants ? variants[safeVarIdx].label : card.name;

      const variantsHtml =
        variants && variants.length > 1
          ? `<div class="card-detail-variants">${variants
              .map(
                (v, idx) =>
                  `<button type="button" class="card-detail-variant-btn${idx === safeVarIdx ? ' active' : ''}" data-catalog-variant="${idx}" title="${escapeHtml(v.label)}"><img src="${escapeHtml(v.image)}" alt="${escapeHtml(v.label)}" /></button>`,
              )
              .join('')}</div>`
          : '';

      const effectParagraphs = String(card.effect || '')
        .split('\n')
        .filter(Boolean)
        .map((line) => `<p>${escapeHtml(line)}</p>`)
        .join('');

      const tipsHtml = card.tips
        ? `<div class="card-detail-tips"><strong>💡 Mẹo:</strong> ${escapeHtml(card.tips)}</div>`
        : '';

      const st = this._getState();
      const showRoomStatus = Boolean(st && st.gameType === this._activeGameId);
      const statusBadge = showRoomStatus
        ? card.isActive
          ? '<span class="card-detail-pill is-on">✓ Có trong ván này</span>'
          : '<span class="card-detail-pill is-off">Ngoài cấu hình phòng</span>'
        : '';

      this._ui.detailEl.innerHTML = `
        <button type="button" class="btn btn-xs btn-ghost card-detail-mobile-back" data-catalog-back>← Quay lại danh sách lá</button>
        <div class="card-detail-hero">
          <div class="card-detail-art-frame">
            <img src="${escapeHtml(activeImage)}" alt="${escapeHtml(activeAlt)}" />
          </div>
          ${variantsHtml}
        </div>
        <div class="card-detail-info">
          <div class="card-detail-title-row">
            <h4>${escapeHtml(card.name)}</h4>
            ${card.badge ? `<span class="card-detail-pill">${escapeHtml(card.badge)}</span>` : ''}
          </div>
          <div class="card-detail-meta">
            <span class="card-detail-pill">${escapeHtml(card.groupLabel || '')}</span>
            ${card.displayCopies ? `<span class="card-detail-pill">${escapeHtml(card.displayCopies)}</span>` : ''}
            ${statusBadge}
          </div>
          <div class="card-detail-short">${escapeHtml(card.shortDesc || '')}</div>
          <div class="card-detail-effect">${effectParagraphs}</div>
          ${tipsHtml}
          ${
            info.cards.length > 1
              ? `<div class="card-detail-nav">
                  <button type="button" class="btn btn-xs btn-secondary" data-catalog-nav="prev">← Lá trước</button>
                  <button type="button" class="btn btn-xs btn-secondary" data-catalog-nav="next">Lá sau →</button>
                </div>`
              : ''
          }
        </div>
      `;
    }

    selectGame(gameId, initialCardId = null) {
      const catalog = this.get(gameId) || this.list()[0] || null;
      if (!catalog) return false;
      this._activeGameId = catalog.gameId;
      this._activeGroup = 'all';
      this._onlyActive = false;
      this._query = '';
      this._selectedCardId = initialCardId;
      this._selectedVariantIdx = 0;

      if (this._ui) {
        if (this._ui.searchInputEl) this._ui.searchInputEl.value = '';
        if (this._ui.bodyEl) this._ui.bodyEl.classList.remove('mobile-detail-open');
        this._renderTabs();
        this._renderFilters();
        this._renderOnlyActiveBtn();
        this._renderGridAndSelect(initialCardId);
      }
      return true;
    }

    selectCard(cardId, { openMobileDetail = false } = {}) {
      if (!cardId) return false;
      this._selectedCardId = cardId;
      this._selectedVariantIdx = 0;

      if (this._ui && this._ui.gridEl && typeof this._ui.gridEl.querySelectorAll === 'function') {
        this._ui.gridEl.querySelectorAll('[data-catalog-card]').forEach((btn) => {
          btn.classList.toggle('is-selected', btn.dataset.catalogCard === cardId);
        });
      }
      this._renderDetail();
      if (openMobileDetail && this._ui && this._ui.bodyEl) {
        this._ui.bodyEl.classList.add('mobile-detail-open');
      }
      return true;
    }

    open(preferredGameId = null, initialCardId = null) {
      if (!this._ui || !this._ui.modalEl) return false;
      const st = this._getState();
      const candidate = preferredGameId || (st && st.gameType) || null;
      const targetId = candidate && this.has(candidate) ? candidate : this.list()[0]?.gameId;
      if (!targetId) return false;

      this.selectGame(targetId, initialCardId);
      this._ui.modalEl.classList.remove('hidden');
      return true;
    }

    close() {
      if (!this._ui) return;
      if (this._ui.bodyEl) {
        this._ui.bodyEl.classList.remove('mobile-detail-open');
      }
      if (this._ui.modalEl) {
        this._ui.modalEl.classList.add('hidden');
      }
    }
  }

  const cardCatalog = new CardCatalog(DEFAULT_CARD_CATALOGS);

  function openCardCatalog(gameId = null, cardId = null) {
    return cardCatalog.open(gameId, cardId);
  }

  if (root && typeof root === 'object') {
    root.CardCatalog = CardCatalog;
    root.cardCatalog = cardCatalog;
    root.openCardCatalog = openCardCatalog;
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
      CardCatalog,
      DEFAULT_CARD_CATALOGS,
      cardCatalog,
      openCardCatalog,
    };
  }
})(typeof window !== 'undefined' ? window : globalThis);
