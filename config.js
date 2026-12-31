// Refuse to run inside another site's frame (stops click-hijacking; GitHub Pages cannot send the header for this).
if (window.top !== window.self) { document.documentElement.textContent = ''; throw new Error('framed'); }
// The only setting this site needs. No keys or secrets ever go in this repo.
// The address of the Vintage API. The sign-in cookie only works when this is on the same
// domain as this site (api.vintageadvertising.online), so leave it as is until that address is set up.
window.HQ_CONFIG = {
  apiBase: 'https://api.vintageadvertising.online'
};
