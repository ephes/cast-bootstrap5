(function() {
  var stored;
  try { stored = localStorage.getItem('cast-theme'); } catch (e) { stored = null; }
  var prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
  // 'auto' or no preference: use the system preference
  var theme = stored === 'dark' || stored === 'light' ? stored : (prefersDark ? 'dark' : 'light');
  document.documentElement.setAttribute('data-bs-theme', theme);
})();
