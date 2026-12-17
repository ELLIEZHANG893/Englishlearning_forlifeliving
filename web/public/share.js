// 公开分享页：点单词和例句发音
(function () {
  var audio = null;
  function fallback(text) {
    if (!('speechSynthesis' in window)) return;
    var u = new SpeechSynthesisUtterance(text);
    u.lang = 'en-US';
    u.rate = 0.9;
    speechSynthesis.cancel();
    speechSynthesis.speak(u);
  }
  document.addEventListener('click', function (e) {
    var el = e.target.closest('.speak');
    if (!el) return;
    var text = el.getAttribute('data-text');
    if (audio) audio.pause();
    audio = new Audio('https://dict.youdao.com/dictvoice?audio=' + encodeURIComponent(text) + '&type=2');
    audio.onerror = function () { fallback(text); };
    var p = audio.play();
    if (p && p.catch) p.catch(function () { fallback(text); });
  });
})();
