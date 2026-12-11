'use strict';

/**
 * BaseGame — Hợp đồng chuẩn cho mọi board game cắm vào hệ thống.
 * Để thêm game mới: kế thừa class này trong `game/games/<tên-game>.js`
 * và đăng ký trong `game/registry.js` + `public/games/<tên-game>.js`.
 */
class BaseGame {
  /**
   * @param {object} meta
   * @param {string} meta.id Mã game duy nhất (vd: 'coup', 'werewolf')
   * @param {string} meta.name Tên hiển thị tiếng Việt
   * @param {string} meta.icon Emoji biểu tượng
   * @param {number} meta.minPlayers Số người tối thiểu
   * @param {number} meta.maxPlayers Số người tối đa
   * @param {string} [meta.description] Mô tả ngắn
   * @param {string[]} [meta.events] Danh sách tên Socket.IO event riêng của game
   */
  constructor({ id, name, icon = '🎲', minPlayers = 2, maxPlayers = 10, description = '', events = [] }) {
    if (!id || !name) {
      throw new Error('BaseGame requires non-empty id and name');
    }
    this.id = id;
    this.name = name;
    this.icon = icon;
    this.minPlayers = minPlayers;
    this.maxPlayers = maxPlayers;
    this.description = description;
    this.events = Array.isArray(events) ? events.slice() : [];
  }

  /** Trả về metadata dùng cho Lobby game selector. */
  getMetadata() {
    return {
      id: this.id,
      name: this.name,
      icon: this.icon,
      minPlayers: this.minPlayers,
      maxPlayers: this.maxPlayers,
      description: this.description,
    };
  }

  /** Khởi tạo cấu hình/trạng thái mặc định của game trên object `room`. */
  initRoom(_room) {}

  /** Dọn timer / tài nguyên khi phòng bị hủy. */
  destroyRoom(_room) {}

  /** Đồng bộ đề xuất cấu hình khi có người vào/ra phòng ở Lobby. */
  syncConfigForPlayerCount(_room) {}

  /** Chủ phòng cập nhật cấu hình ở Lobby. */
  updateConfig(_room, _requesterId, _patch) {
    return { ok: true };
  }

  /** Bắt đầu ván đấu mới. */
  startGame(_room, _requesterId) {
    return { ok: false, error: `Game "${this.name}" chưa cài đặt startGame.` };
  }

  /** Đưa phòng từ GAME_OVER về lại LOBBY. */
  restartToLobby(_room, _requesterId) {
    return { ok: false, error: `Game "${this.name}" chưa cài đặt restartToLobby.` };
  }

  /**
   * Xử lý hành động/sự kiện trong game (cả event riêng lẫn `game:event`).
   * @returns {{ ok: boolean, error?: string }}
   */
  handleEvent(_room, _playerId, eventName, _payload) {
    return { ok: false, error: `Sự kiện "${eventName}" chưa được hỗ trợ trong ${this.name}.` };
  }

  /** Trả về object cấu hình Lobby đã sanitize để gửi client. */
  sanitizeLobbyConfig(_room) {
    return {};
  }

  /** Trả về state trong ván đã lọc thông tin mật cho `viewerPlayerId`. */
  sanitizeStateForPlayer(room, viewerPlayerId) {
    return {
      gameType: this.id,
      code: room.code,
      hostId: room.hostId,
      myPlayerId: viewerPlayerId,
      phase: room.phase,
      players: room.players.map((p) => ({
        id: p.id,
        name: p.name,
        alive: p.alive,
        connected: p.connected,
        isHost: p.id === room.hostId,
        isSelf: p.id === viewerPlayerId,
      })),
      logs: room.logs ? room.logs.slice(0, 30) : [],
      serverNow: Date.now(),
    };
  }
}

module.exports = { BaseGame };
