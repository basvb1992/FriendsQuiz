// The receiver follows the sender's theme (?scoutTheme=) or else the TV's colour scheme. An external file keeps script-src
// free of 'unsafe-inline' (see server/SecurityHeaders.cs).
(() => {
  const param = new URLSearchParams(window.location.search).get("scoutTheme");
  const theme =
    param || (window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
  document.documentElement.setAttribute("data-theme", theme);
})();
