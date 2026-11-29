// Fliken följer sidans tema: ljust läge = vit ikon (favicon-light*),
// mörkt läge = den mörkgröna. Temat står i <html data-theme> (theme-init.js,
// App.jsx, MarketingLayout); saknas det ("system") gäller OS-inställningen.
// Google och Bing läser bara HTML:en och får alltid den mörkgröna.
// Extern fil, inte inline, av samma CSP-skäl som theme-init.js.
(function () {
  var LIGHT = {
    '/favicon.svg': ['/favicon-light.svg', 'image/svg+xml'],
    '/favicon-480x480-v4.png': ['/favicon-light-96x96.png', 'image/png'],
    '/favicon-96x96-v4.png': ['/favicon-light-96x96.png', 'image/png'],
    '/favicon-48x48-v4.png': ['/favicon-light-48x48.png', 'image/png'],
    '/favicon-32x32-v4.png': ['/favicon-light-32x32.png', 'image/png'],
    '/favicon-16x16-v4.png': ['/favicon-light-16x16.png', 'image/png'],
    '/favicon-v5.ico': ['/favicon-light-48x48.png', 'image/png'],
  };
  var root = document.documentElement;
  var media = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
  var current = null;

  function isLight() {
    var t = root.getAttribute('data-theme');
    if (t === 'light') return true;
    if (t === 'dark') return false;
    return media ? !media.matches : false;
  }

  function apply() {
    var light = isLight();
    if (light === current) return;
    current = light;
    var links = document.querySelectorAll('link[rel="icon"]');
    for (var i = 0; i < links.length; i++) {
      var link = links[i];
      if (!link.dataset.darkHref) {
        link.dataset.darkHref = link.getAttribute('href');
        link.dataset.darkType = link.getAttribute('type') || '';
      }
      var swap = light && LIGHT[link.dataset.darkHref];
      var href = swap ? swap[0] : link.dataset.darkHref;
      var type = swap ? swap[1] : link.dataset.darkType;
      if (link.getAttribute('href') !== href) link.setAttribute('href', href);
      if (type) link.setAttribute('type', type);
    }
  }

  apply();
  new MutationObserver(apply).observe(root, { attributes: true, attributeFilter: ['data-theme'] });
  if (media) {
    if (media.addEventListener) media.addEventListener('change', apply);
    else if (media.addListener) media.addListener(apply);
  }
})();
