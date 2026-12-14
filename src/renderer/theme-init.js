(function () {
  try {
    const saved = localStorage.getItem("ryuudm-theme");
    if (saved === "dark" || saved === "light") {
      document.documentElement.dataset.theme = saved;
    }
  } catch {}
})();
