// Loaded before the page paints. 'system' follows the device setting.
(() => {
  const apply = (choice) => {
    const dark = choice === 'dark' || (choice !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches);
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  };
  const read = () => { try { return localStorage.getItem('theme') || 'system'; } catch { return 'system'; } };
  window.theme = {
    get: read,
    set(choice) { try { localStorage.setItem('theme', choice); } catch { /* private mode */ } apply(choice); },
  };
  apply(read());
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => apply(read()));
})();
