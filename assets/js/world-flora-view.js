/* Render the global species directory from world-flora.js */
(function () {
  "use strict";
  const grid = document.getElementById("floraResults");
  if (!grid || !window.WORLD_FLORA) return;
  const countrySel = document.getElementById("floraCountry");
  const search = document.getElementById("floraSearch");
  const countEl = document.getElementById("floraCount");
  const prev = document.getElementById("floraPrev");
  const next = document.getElementById("floraNext");
  const pageEl = document.getElementById("floraPage");
  const nativeOnly = document.getElementById("floraNativeOnly");
  const PAGE = 100;
  let page = 0;
  let list = [];

  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[c]);

  countrySel.innerHTML = '<option value="all">All countries</option>' +
    Object.keys(window.WORLD_FLORA).sort().map((c) =>
      `<option value="${esc(c)}">${esc(c)} (${window.WORLD_FLORA[c].length.toLocaleString()})</option>`
    ).join("");

  function render() {
    const country = countrySel.value;
    const q = (search.value || "").trim().toLowerCase();
    const pools = country === "all"
      ? Object.keys(window.WORLD_FLORA).map((c) => window.WORLD_FLORA[c].map((n) => ({ name: n, country: c })))
      : (window.WORLD_FLORA[country] ? window.WORLD_FLORA[country].map((n) => ({ name: n, country })) : []);
    const nativeFor = (c) => new Set((window.NATIVE_STATUS && window.NATIVE_STATUS[c]) || []);
    const nativeSets = {};
    if (country === "all") {
      Object.keys(window.WORLD_FLORA).forEach((c) => { nativeSets[c] = nativeFor(c); });
    } else {
      nativeSets[country] = nativeFor(country);
    }
    list = [].concat.apply([], pools).filter((x) => {
      const matchesQuery = !q || x.name.toLowerCase().indexOf(q) !== -1 || x.country.toLowerCase().indexOf(q) !== -1;
      const matchesNative = !nativeOnly || !nativeOnly.checked || nativeSets[x.country].has(x.name);
      return matchesQuery && matchesNative;
    });
    const pages = Math.max(1, Math.ceil(list.length / PAGE));
    if (page >= pages) page = 0;
    const slice = list.slice(page * PAGE, (page + 1) * PAGE);
    grid.innerHTML = slice.map((x) => `
      <li>
        <span class="flora__name">${esc(x.name)}</span>
        ${nativeSets[x.country].has(x.name) ? '<span class="pill">✓ Native record</span>' : ""}
        <span class="pill pill--muted">${esc(x.country)}</span>
        <a href="https://www.gbif.org/species/search?q=${encodeURIComponent(x.name)}" target="_blank" rel="noopener noreferrer"
           aria-label="Look up ${esc(x.name)} on GBIF">GBIF ↗</a>
      </li>`).join("");
    if (countEl) countEl.textContent = list.length.toLocaleString() + " species";
    if (pageEl) pageEl.textContent = `Page ${page + 1} of ${pages}`;
    if (prev) prev.disabled = page === 0;
    if (next) next.disabled = page + 1 >= pages;
  }

  countrySel.addEventListener("change", () => { page = 0; render(); });
  search.addEventListener("input", () => { page = 0; render(); });
  if (nativeOnly) nativeOnly.addEventListener("change", () => { page = 0; render(); });
  if (prev) prev.addEventListener("click", () => { if (page > 0) { page--; render(); } });
  if (next) next.addEventListener("click", () => { page++; render(); });
  render();
})();
