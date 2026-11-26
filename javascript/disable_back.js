// Keep the user on this page if they press Back, without reloading.
(function () {
  history.pushState(null, document.title, location.href);

  window.addEventListener('popstate', function () {
    history.pushState(null, document.title, location.href);
  });
})();
