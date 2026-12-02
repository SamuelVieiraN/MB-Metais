/*
 * Plano B para navegadores antigos sem <dialog> (iOS/Safari anterior a 15.4, Firefox anterior a 98).
 * Em navegadores atuais não faz nada.
 */
(function () {
  'use strict';
  var t = document.createElement('dialog');
  if (typeof t.showModal === 'function') return;

  var P = window.HTMLDialogElement ? window.HTMLDialogElement.prototype : window.HTMLElement.prototype;
  var open = function (el) { el.setAttribute('open', ''); };
  var close = function (el) {
    if (!el.hasAttribute('open')) return;
    el.removeAttribute('open');
    el.dispatchEvent(new Event('close'));
  };
  P.showModal = function () { open(this); };
  P.show = function () { open(this); };
  P.close = function () { close(this); };
  if (!('open' in t)) {
    Object.defineProperty(P, 'open', {
      get: function () { return this.hasAttribute('open'); },
      set: function (v) { if (v) open(this); else close(this); },
    });
  }

  var st = document.createElement('style');
  st.textContent =
    'dialog:not([open]){display:none}' +
    'dialog[open]{display:block;position:fixed;top:50%;left:50%;transform:translate(-50%,-50%);max-height:92vh;overflow:auto;z-index:1000;box-shadow:0 0 0 100vmax rgba(0,0,0,.55),0 20px 50px rgba(0,0,0,.4)}';
  document.head.appendChild(st);

  document.addEventListener('submit', function (e) {
    var f = e.target;
    if (f && f.getAttribute && f.getAttribute('method') === 'dialog') {
      e.preventDefault();
      var d = f.closest('dialog');
      if (d) close(d);
    }
  });
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape') return;
    var all = document.querySelectorAll('dialog[open]');
    if (all.length) close(all[all.length - 1]);
  });
})();
