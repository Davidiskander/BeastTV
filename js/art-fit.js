(function (global) {
  const PLACEHOLDER =
    'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
  const POSTER_RATIO = 1.35;

  function isPosterArt(img) {
    if (!img || !img.naturalWidth || !img.naturalHeight) return false;
    return img.naturalWidth / img.naturalHeight < POSTER_RATIO;
  }

  function setArt(opts) {
    const img = opts && opts.img;
    const fill = opts && opts.fill;
    const host = opts && opts.host;
    const url = String((opts && opts.url) || '').trim();
    if (!img) return;
    img.referrerPolicy = 'no-referrer';
    if (fill) fill.referrerPolicy = 'no-referrer';

    const gen = (img._artGen = (img._artGen || 0) + 1);

    function applyFit() {
      if (img._artGen !== gen) return;
      const poster = isPosterArt(img);
      if (host) host.classList.toggle('is-poster-art', poster);
      if (fill) {
        if (poster && url) {
          fill.hidden = false;
          if (fill.getAttribute('src') !== url) fill.src = url;
        } else {
          fill.hidden = true;
          fill.src = PLACEHOLDER;
        }
      }
    }

    if (!url) {
      img.hidden = true;
      img.removeAttribute('src');
      img.src = PLACEHOLDER;
      if (fill) {
        fill.hidden = true;
        fill.src = PLACEHOLDER;
      }
      if (host) host.classList.remove('is-poster-art');
      return;
    }

    img.hidden = false;
    img.onload = applyFit;
    if (img.getAttribute('src') === url && img.complete && img.naturalWidth) {
      applyFit();
      return;
    }
    img.src = url;
    if (img.complete && img.naturalWidth) applyFit();
  }

  global.CinemaArtFit = {
    PLACEHOLDER: PLACEHOLDER,
    POSTER_RATIO: POSTER_RATIO,
    isPosterArt: isPosterArt,
    setArt: setArt,
  };
})(typeof window !== 'undefined' ? window : globalThis);
