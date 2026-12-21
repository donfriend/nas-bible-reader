// Desktop stand-in for the website's main.js: the shared modules only need go(), and here every
// page is its own address, so going somewhere just loads it.
export function go(path, { replace = false } = {}) {
  if (replace) location.replace(path); else location.assign(path);
}
