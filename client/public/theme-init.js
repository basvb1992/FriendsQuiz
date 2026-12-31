// Applies the saved colour mode before the first paint. It is a file rather than an inline script in each page so the
// Content-Security-Policy (server/SecurityHeaders.cs) can keep script-src free of 'unsafe-inline' and of hashes.
(() => {
  let theme = "light";
  try { if (localStorage.getItem("roundmates:color-mode") === "dark") theme = "dark"; }
  catch (error) { console.warn("Could not load appearance preference.", error); }
  document.documentElement.setAttribute("data-theme", theme);
  document.querySelector('meta[name="theme-color"]').content = theme === "dark" ? "#2A1230" : "#FBF3E4";
})();
