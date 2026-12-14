/* ============================================================
   file-receiver.js
   Saves files sent from Unreal's built-in "Send File" node.

   Unreal's Pixel Streaming plugin transfers the file for you and the
   frontend library reassembles it at
       pixelStreaming._webRtcController.file
   ...but nothing triggers a download. That's all this script does:
   watch that object, and when a file finishes arriving, show it and
   save it to the browser's Downloads folder.

   INSTALL
     1. Put this file next to player.js in the frontend folder.
     2. In player.html, add one line after the player.js script tag:
          <script defer="defer" src="file-receiver.js"></script>

   No C++ and no custom protocol required.
   ============================================================ */

(function () {
  'use strict';

  var AUTO_DOWNLOAD = true;   // set false to require a click on Save image
  var POLL_MS       = 400;

  var panel, label, bar, preview, actions;
  var currentUrl = null;
  var currentName = null;

  /* ---------------- panel ---------------- */

  function injectCss() {
    var s = document.createElement('style');
    s.textContent = [
      '#fxPanel{position:fixed;right:16px;bottom:16px;z-index:99999;width:280px;display:none;',
      'background:#16191c;color:#f2f4f5;border:1px solid #2c3236;border-radius:6px;',
      'font-family:Montserrat,system-ui,sans-serif;font-size:13px;',
      'box-shadow:0 8px 24px rgba(0,0,0,.45);overflow:hidden}',
      '#fxPanel .fx-head{display:flex;align-items:center;justify-content:space-between;padding:8px 10px;',
      'border-bottom:1px solid #2c3236;font-size:11px;font-weight:600;letter-spacing:.06em;',
      'text-transform:uppercase;color:#8fa3ab}',
      '#fxPanel .fx-x{cursor:pointer;color:#8fa3ab;font-size:17px;line-height:1}',
      '#fxPanel .fx-x:hover{color:#fff}',
      '#fxPanel .fx-body{padding:10px}',
      '#fxPanel .fx-label{color:#8fa3ab;font-size:11px;margin-bottom:6px;word-break:break-all}',
      '#fxPanel .fx-track{height:4px;background:#0d1012;border-radius:2px;overflow:hidden}',
      '#fxPanel .fx-bar{height:100%;width:0;background:#0e7c86;transition:width .12s linear}',
      '#fxPanel img{display:block;width:100%;background:#0d1012;margin-top:10px}',
      '#fxPanel .fx-actions{display:none;flex-direction:column;gap:6px;margin-top:10px}',
      '#fxPanel button{font:inherit;cursor:pointer;padding:7px 10px;border-radius:4px;',
      'border:1px solid #2c3236;background:#1e2327;color:#f2f4f5;text-align:left}',
      '#fxPanel button:hover{background:#262c31;border-color:#3a4248}',
      '#fxPanel button.fx-primary{background:#0e7c86;border-color:#0e7c86;font-weight:600}',
      '#fxPanel button.fx-primary:hover{background:#13939e}'
    ].join('');
    document.head.appendChild(s);
  }

  function buildPanel() {
    panel = document.createElement('div');
    panel.id = 'fxPanel';
    panel.innerHTML =
      '<div class="fx-head"><span>Screenshot</span><span class="fx-x">&times;</span></div>' +
      '<div class="fx-body">' +
        '<div class="fx-label">Waiting...</div>' +
        '<div class="fx-track"><div class="fx-bar"></div></div>' +
        '<img alt="" style="display:none">' +
        '<div class="fx-actions">' +
          '<button class="fx-primary" data-act="save">Save image</button>' +
          '<button data-act="share">Share</button>' +
        '</div>' +
      '</div>';
    document.body.appendChild(panel);

    label   = panel.querySelector('.fx-label');
    bar     = panel.querySelector('.fx-bar');
    preview = panel.querySelector('img');
    actions = panel.querySelector('.fx-actions');

    panel.querySelector('.fx-x').onclick = function () { panel.style.display = 'none'; };
    panel.querySelector('[data-act="save"]').onclick = download;

    panel.querySelector('[data-act="share"]').onclick = function () {
      if (!currentUrl) { return; }
      if (navigator.share && navigator.canShare) {
        fetch(currentUrl).then(function (r) { return r.blob(); }).then(function (b) {
          var f = new File([b], currentName, { type: b.type });
          if (navigator.canShare({ files: [f] })) {
            navigator.share({ files: [f], title: 'Property view' });
          } else {
            alert('This device cannot share files. Use Save image.');
          }
        });
      } else {
        alert('Sharing is not supported in this browser. Use Save image.');
      }
    };
  }

  function show(text, pct) {
    panel.style.display = 'block';
    label.textContent = text;
    bar.style.width = Math.max(0, Math.min(100, pct)) + '%';
  }

  function download() {
    if (!currentUrl) { console.warn('[capture] nothing to save'); return; }
    var a = document.createElement('a');
    a.href = currentUrl;
    a.download = currentName;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    // Removing the anchor immediately can cancel the download in some
    // Chrome builds, so leave it in the DOM for a moment.
    setTimeout(function () { a.remove(); }, 2000);
    console.log('[capture] saving', currentName);
  }

  /* ---------------- bytes ---------------- */

  /** The library may store data as one array, or as an array of chunks. */
  function toBytes(d) {
    if (!d) { return null; }
    if (d instanceof Uint8Array) { return d; }
    if (d instanceof ArrayBuffer) { return new Uint8Array(d); }
    if (!Array.isArray(d)) { return null; }

    if (d.length && (d[0] instanceof Uint8Array || Array.isArray(d[0]) || d[0] instanceof ArrayBuffer)) {
      var parts = d.map(function (p) { return p instanceof Uint8Array ? p : new Uint8Array(p); });
      var total = parts.reduce(function (a, p) { return a + p.length; }, 0);
      var out = new Uint8Array(total), off = 0;
      parts.forEach(function (p) { out.set(p, off); off += p.length; });
      return out;
    }
    return new Uint8Array(d);
  }

  function timestamp() {
    var d = new Date(), p = function (n) { return (n < 10 ? '0' : '') + n; };
    return d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + '-' +
           p(d.getHours()) + p(d.getMinutes()) + p(d.getSeconds());
  }

  function present(mime, ext, bytes) {
    var blob = new Blob([bytes], { type: mime });

    if (currentUrl) { URL.revokeObjectURL(currentUrl); }
    currentUrl  = URL.createObjectURL(blob);
    currentName = 'capture_' + timestamp() + '.' + ext;

    show(currentName + '  -  ' + (Math.round(blob.size / 104857.6) / 10) + ' MB', 100);

    if (/^image\//.test(mime)) {
      preview.src = currentUrl;
      preview.style.display = 'block';
    } else {
      preview.style.display = 'none';
    }
    actions.style.display = 'flex';

    console.log('[capture] received', currentName, blob.size, 'bytes');
    if (AUTO_DOWNLOAD) { download(); }
  }

  /* ---------------- watch the library's file buffer ---------------- */

  /**
   * Force "hovering mouse" control scheme.
   *
   * In "locked mouse" mode the browser pointer-locks to the video for camera
   * control, so UMG buttons inside the stream never receive clicks. Viewers
   * can change this in the settings cog, but they won't - so set it here.
   *
   * The flag's exact id varies between frontend versions, so this finds it by
   * name rather than hardcoding it.
   */
  function forceHoveringMouse(stream) {
    try {
      var cfg = stream && stream.config;
      if (!cfg || !cfg.flags || typeof cfg.flags.keys !== 'function') {
        console.warn('[capture] cannot reach config.flags - set Control scheme to "hovering mouse" in the cog');
        return;
      }

      var keys = Array.from(cfg.flags.keys());
      var key = keys.filter(function (k) { return /hover/i.test(k); })[0];

      if (!key) {
        console.warn('[capture] no hovering-mouse flag found. Available flags:', keys);
        return;
      }

      if (typeof cfg.setFlagEnabled === 'function') {
        cfg.setFlagEnabled(key, true);
        console.log('%c[capture] control scheme set to hovering mouse (' + key + ')', 'color:#0a0');
      } else {
        console.warn('[capture] setFlagEnabled not available; flag is "' + key + '"');
      }
    } catch (e) {
      console.error('[capture] could not set hovering mouse', e);
    }
  }

  function watch(stream) {
    forceHoveringMouse(stream);

    var c = stream && stream._webRtcController;
    if (!c) { console.error('[capture] no _webRtcController - cannot watch for files'); return; }

    // One-time report so you can confirm this frontend supports Send File.
    try {
      var smc = c.streamMessageController;
      var keys = (smc && smc.fromStreamerHandlers && smc.fromStreamerHandlers.keys)
        ? Array.from(smc.fromStreamerHandlers.keys()) : [];
      var need = ['FileExtension', 'FileMimeType', 'FileContents'];
      var missing = need.filter(function (n) { return keys.indexOf(n) === -1; });
      if (missing.length) {
        console.warn('[capture] this frontend is MISSING handlers for:', missing,
                     '- Send File will not work here');
      } else {
        console.log('%c[capture] frontend supports Send File', 'color:#0a0');
      }
    } catch (e) { /* non-fatal */ }

    var lastLen = -1;
    var armed   = false;   // true once we've seen a transfer start

    setInterval(function () {
      var f = c.file;
      if (!f) { return; }

      var bytes = toBytes(f.data);
      var len = bytes ? bytes.length : 0;

      if (f.receiving === true) {
        armed = true;
        show('Receiving  ' + Math.round(len / 1024) + ' KB', 50);
        return;
      }

      if (len === 0) { return; }

      // Present when a transfer has just finished (armed), or when the size
      // changed. The "armed" case matters for small files sent twice: the
      // byte count is identical, so size alone would look like nothing new.
      if (!armed && len === lastLen) { return; }

      armed   = false;
      lastLen = len;

      present(f.mimetype || 'application/octet-stream',
              String(f.extension || 'bin').replace(/^\.+/, '') || 'bin',
              bytes);
    }, POLL_MS);

    console.log('[capture] watching for files');
  }

  function start() {
    injectCss();
    buildPanel();
    window.attachCaptureReceiver = watch;   // for the StreamPixel Web SDK

    var tries = 0;
    var wait = setInterval(function () {
      if (window.pixelStreaming) {
        clearInterval(wait);
        watch(window.pixelStreaming);
      } else if (++tries > 120) {
        clearInterval(wait);
        console.warn('[capture] window.pixelStreaming never appeared');
      }
    }, 500);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start);
  } else {
    start();
  }
})();
