(() => {
  'use strict';

  const plugins = new Map();

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function register(plugin) {
    if (!plugin || !plugin.id) {
      throw new Error('Game plugin must have an id');
    }
    plugins.set(plugin.id, plugin);
  }

  function get(id) {
    return plugins.get(id) || null;
  }

  function list() {
    return Array.from(plugins.values());
  }

  window.GameRegistry = {
    register,
    get,
    list,
    escapeHtml,
  };
})();
