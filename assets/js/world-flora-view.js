/* Render the global species directory as photo-and-detail cards, like the plant library.
   Curated plants use their own photos and care data; other species are enriched
   from Wikipedia/Wikimedia Commons, but only for the currently visible page. */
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
  const difficultySel = document.getElementById("floraDifficulty");
  const waterSel = document.getElementById("floraWater");
  const whereChips = Array.prototype.slice.call(document.querySelectorAll("[data-flora-where]"));
  const catChips = Array.prototype.slice.call(document.querySelectorAll("[data-flora-cat]"));
  let activeWhere = "all";
  let activeCat = "All";
  const PAGE = 100;
  const BATCH = 50;
  const CACHE_KEY = "gardening.wikiSpecies.v1";
  const WIKI_API = "https://en.wikipedia.org/w/api.php";
  let page = 0;
  let list = [];
  let gen = 0;

  grid.classList.add("plant-grid");

  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[c]);

  const norm = (s) => String(s == null ? "" : s).toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const cleanName = (s) => String(s == null ? "" : s).replace(/Ã—/g, "×").trim();

  /* Species names in the dataset often carry an author citation ("Oryza sativa L.").
     Wikipedia is usually titled with just the binomial, so trim it down. */
  function binomial(raw) {
    const parts = String(raw || "").replace(/Ã/g, "").replace(/[?×—]/g, " ").split(/\s+/).filter(Boolean);
    if (!parts.length) return String(raw || "").trim();
    const genus = parts[0].replace(/[.,]/g, "");
    if (parts.length < 2) return genus;
    if (/^[A-Z(]/.test(parts[1])) return genus; // author abbreviation, not an epithet
    let out = genus + " " + parts[1].replace(/[.,()]/g, "");
    for (let i = 2; i < Math.min(parts.length, 5); i++) {
      const t = parts[i];
      if (/^(subsp|ssp|var|f)\.?$/i.test(t)) {
        out += " " + t.replace(/\.$/, "") + (parts[i + 1] ? " " + parts[i + 1].replace(/[.,]/g, "") : "");
        break;
      }
      if (/^[A-Z]\.$/.test(t)) continue;
      break;
    }
    return out.replace(/\.$/, "");
  }

  function loadCache() {
    try { return JSON.parse(localStorage.getItem(CACHE_KEY) || "{}") || {}; }
    catch (e) { return {}; }
  }
  const wiki = loadCache();
  function saveCache() {
    try {
      const keys = Object.keys(wiki);
      if (keys.length > 600) keys.slice(0, keys.length - 600).forEach((k) => { delete wiki[k]; });
      localStorage.setItem(CACHE_KEY, JSON.stringify(wiki));
    } catch (e) { /* storage full or blocked — cache is optional */ }
  }

  /* Map both the curated library and the India-native collection by scientific
     and common name, so directory hits can reuse the full care data. */
  const curated = {};
  (window.PLANTS || []).forEach((p) => {
    curated[norm(p.botanical)] = p;
    curated[norm(binomial(p.botanical))] = p;
    curated[norm(p.name)] = p;
  });
  (window.INDIA_NATIVE || []).forEach((p) => {
    curated[norm(p.botanical)] = p;
    curated[norm(binomial(p.botanical))] = p;
    curated[norm(p.name)] = p;
  });

  function curatedFor(name) {
    return curated[norm(binomial(name))] || curated[norm(name)] || null;
  }

  function waterBucket(w) {
    const s = String(w || "").toLowerCase();
    if (/daily|every day|keep .*moist|twice weekly/.test(s)) return "daily";
    if (/2.?3|3.?4|every 3 days|every 2 days/.test(s)) return "2-4";
    if (/weekly|7.?10|10.?14/.test(s)) return "weekly";
    return "low";
  }

  function careType(c) {
    if (c.category) return c.category;
    const use = String(c.use || "").toLowerCase();
    if (/fruit/.test(use)) return "Fruit";
    if (/vegetable|food crop/.test(use)) return "Vegetables";
    if (/spice|herb|medicin/.test(use)) return "Herbs";
    if (/flower|ornamental/.test(use)) return "Flowers";
    if (/tree|timber|shade/.test(use)) return "Trees & Shrubs";
    return "Herbs";
  }

  function careWhere(c) {
    if (c.where) return c.where;
    const s = String((c.category || c.use || "") + " " + (c.botanical || "")).toLowerCase();
    return /indoor|houseplant/.test(s) ? "indoor" : "outdoor";
  }

  function detailFor(name) {
    const c = curatedFor(name);
    if (!c) return null;
    const img = window.PLANT_IMAGES && window.PLANT_IMAGES[c.name];
    const benefit = window.PLANT_BENEFITS && window.PLANT_BENEFITS[c.name];
    return {
      title: c.name,
      botanical: c.botanical,
      category: c.category || c.use || "Plant",
      light: c.light || "—",
      water: c.water || "—",
      height: c.height || "—",
      level: c.difficulty
        ? ["", "Easy", "Moderate", "Demanding"][c.difficulty] || "Easy"
        : "Reference only",
      tip: c.tip || c.benefit || "",
      benefit: benefit || (c.tip && c.benefit ? c.benefit : ""),
      origin: (window.PLANT_ORIGINS && window.PLANT_ORIGINS[c.name]) || "",
      image: img ? img.file : (c.image || ""),
      glyph: c.glyph || "🌿",
      tint: c.tint || "#e3f0d8"
    };
  }

  /* Static enrichment is generated at build time for the first species of every
     country, so those cards render instantly without any API call. */
  const staticData = window.SPECIES_ENRICH || {};
  const familyMap = window.SPECIES_FAMILIES || {};

  function staticFor(name, country) {
    const title = binomial(name);
    const key = title.toLowerCase();
    const genus = key.split(" ")[0];
    const rec = staticData[key] || null;
    const family = familyMap[genus] || "";
    if (!rec && !family) return null;
    let extract = rec && rec.d ? rec.d : "";
    if (!extract && family) {
      const genusName = genus.charAt(0).toUpperCase() + genus.slice(1);
      extract = "A species of " + genusName + " in the " + family +
        " family, recorded in " + country + " in open GBIF occurrence data.";
    }
    return {
      title: rec && rec.t ? rec.t : title,
      image: rec && rec.i ? rec.i : "",
      extract: extract,
      creditUrl: rec && rec.cu ? rec.cu : "",
      creditTitle: rec && rec.cl ? rec.cl : ""
    };
  }

  function cardHTML(x, token) {
    const d = detailFor(x.name);
    const s = d ? null : staticFor(x.name, x.country);
    const title = d ? d.botanical : binomial(x.name);
    const display = d ? d.title : (s && s.title ? s.title : title);
    const wikiLink = s && s.title
      ? "https://en.wikipedia.org/wiki/" + encodeURIComponent(s.title.replace(/ /g, "_"))
      : "https://en.wikipedia.org/w/index.php?search=" + encodeURIComponent(title);
    const image = d && d.image ? d.image : (s && s.image ? s.image : "");
    const photoInner = image
      ? `<img src="${esc(image)}" alt="${esc(display)}" loading="lazy" width="600" height="375">` +
        (s && s.image && s.creditUrl
          ? `<a class="plant__credit" href="${esc(s.creditUrl)}" target="_blank" rel="noopener noreferrer" ` +
            `title="${esc(s.creditTitle || "Photo source")}" aria-label="Image source for ${esc(title)}">ⓘ</a>`
          : "")
      : `<span class="flora-photo-empty" aria-hidden="true">🌿</span>`;
    const desc = d && d.tip ? d.tip : (s && s.extract ? s.extract : "Loading description…");
    return `
      <article class="plant flora-card" data-static="${d || s ? "1" : "0"}" data-wiki="${esc(title)}" data-gen="${token}" style="--tint:${esc((d && d.tint) || "#e3f0d8")}">
        <div class="plant__photo ${image ? "" : "is-pending"}" data-photo>${photoInner}</div>
        <div class="plant__top">
          <div class="plant__title">
            <h3>${esc(display)}</h3>
            <p class="plant__bot">${esc(d ? d.botanical : cleanName(x.name))}</p>
          </div>
          <span class="plant__glyph" aria-hidden="true">${esc((d && d.glyph) || "🌿")}</span>
        </div>
        <div class="plant__body">
          <span class="pill pill--muted">${esc(x.country)}</span>
          ${x.native ? '<span class="pill">✓ Native record</span>' : ""}
          ${d && d.origin ? `<span class="pill pill--sky">🌍 ${esc(d.origin)}</span>` : ""}
          <dl class="plant__specs">
            <div><dt>Light</dt><dd>${esc(d ? d.light : "—")}</dd></div>
            <div><dt>Water</dt><dd>${esc(d ? d.water : "—")}</dd></div>
            <div><dt>Height</dt><dd>${esc(d ? d.height : "—")}</dd></div>
            <div><dt>Level</dt><dd>${esc(d ? d.level : "Reference only")}</dd></div>
          </dl>
          <details class="plant__about">
            <summary>About this species</summary>
            <p data-extract>${esc(desc)}</p>
          </details>
          ${d && d.benefit && d.benefit !== d.tip
            ? `<details class="plant__benefit"><summary>✨ Benefits &amp; uses</summary><p>${esc(d.benefit)}</p></details>`
            : ""}
          <div class="plant__foot">
            <a class="plant__more" data-more href="${esc(wikiLink)}" target="_blank" rel="noopener noreferrer">Read more ↗</a>
          </div>
        </div>
      </article>`;
  }

  function applyWiki(token) {
    if (token !== gen) return;
    grid.querySelectorAll('.flora-card[data-gen="' + token + '"]').forEach((card) => {
      if (card.getAttribute("data-static") === "1") return;
      const title = card.getAttribute("data-wiki") || "";
      const rec = wiki[title.toLowerCase()];
      if (!rec) return;
      const photo = card.querySelector("[data-photo]");
      if (photo) {
        photo.classList.remove("is-pending");
        if (rec.thumb) {
          const wikiPage = "https://en.wikipedia.org/wiki/" + encodeURIComponent((rec.title || title).replace(/ /g, "_"));
          photo.innerHTML = `<img src="${esc(rec.thumb)}" alt="${esc(title)}" loading="lazy" width="600" height="375">` +
            `<a class="plant__credit" href="${esc(rec.creditUrl || wikiPage)}" ` +
            `target="_blank" rel="noopener noreferrer" title="${esc(rec.creditTitle || "Photo and text: Wikipedia / Wikimedia Commons")}" ` +
            `aria-label="Image source for ${esc(title)}">ⓘ</a>`;
        }
      }
      const ex = card.querySelector("[data-extract]");
      if (ex) ex.textContent = rec.extract
        ? rec.extract
        : (rec.gbif
          ? "Photo from an open GBIF occurrence record. No Wikipedia summary is available for this species yet."
          : "No Wikipedia description is available for this species yet.");
      const more = card.querySelector("[data-more]");
      if (more && rec.title) {
        more.href = "https://en.wikipedia.org/wiki/" + encodeURIComponent(rec.title.replace(/ /g, "_"));
      }
    });
  }

  function enrich(items, token) {
    const targets = [];
    const seen = {};
    items.forEach((x) => {
      // Curated and pre-generated cards already have photos and descriptions.
      if (detailFor(x.name) || staticFor(x.name, x.country)) return;
      const title = binomial(x.name);
      const key = title.toLowerCase();
      if (key && !wiki[key] && !seen[key]) { seen[key] = 1; targets.push({ key, title }); }
    });
    if (!targets.length) return;

    for (let i = 0; i < targets.length; i += BATCH) {
      const batch = targets.slice(i, i + BATCH);
      const url = WIKI_API + "?action=query&format=json&origin=*&prop=pageimages%7Cextracts" +
        "&exintro=1&explaintext=1&pithumbsize=400&titles=" +
        encodeURIComponent(batch.map((b) => b.title).join("|"));
      fetch(url)
        .then((r) => r.json())
        .then((data) => {
          if (token !== gen) return;
          const byTitle = {};
          const pages = (data.query && data.query.pages) || {};
          Object.keys(pages).forEach((id) => {
            const p = pages[id];
            if (!p.missing) byTitle[norm(p.title)] = p;
          });
          const aliases = [].concat(data.query && data.query.normalized || [], data.query && data.query.redirects || []);
          aliases.forEach((a) => {
            if (byTitle[norm(a.to)]) byTitle[norm(a.from)] = byTitle[norm(a.to)];
          });
          batch.forEach((b) => {
            const p = byTitle[norm(b.title)];
            wiki[b.key] = p
              ? { thumb: (p.thumbnail && p.thumbnail.source) || "", extract: p.extract || "", title: p.title }
              : { missing: true };
          });
          saveCache();
          applyWiki(token);
          enqueueGbif(batch.filter((b) => !wiki[b.key].thumb), token);
        })
        .catch(() => {
          if (token !== gen) return;
          batch.forEach((b) => { if (!wiki[b.key]) wiki[b.key] = { missing: true }; });
          applyWiki(token);
          enqueueGbif(batch, token);
        });
    }
  }

  /* Wikipedia has no article for many obscure species. GBIF occurrence records
     often carry openly licensed photographs for those, so use them as a fallback. */
  function gbifPhoto(item, token) {
    const url = "https://api.gbif.org/v1/occurrence/search?scientificName=" +
      encodeURIComponent(item.title) + "&mediaType=StillImage&limit=5";
    return fetch(url)
      .then((r) => r.json())
      .then((data) => {
        if (token !== gen) return;
        let photo = null;
        let photoOcc = null;
        (data.results || []).forEach((occ) => {
          if (photo) return;
          (occ.media || []).forEach((m) => {
            if (photo || m.type !== "StillImage" || !/^https?:/.test(m.identifier || "")) return;
            const license = m.license || "";
            if (license && !/creativecommons|public.?domain|cc0/i.test(license)) return;
            photo = m;
            photoOcc = occ;
          });
        });
        const old = wiki[item.key] || {};
        if (photo) {
          const license = (photo.license || "").replace(/^https?:\/\//, "").replace(/\/$/, "");
          wiki[item.key] = {
            thumb: photo.identifier.replace("/original.", "/medium.").replace("/large.", "/medium."),
            extract: old.extract || "",
            title: old.title || "",
            gbif: !old.extract,
            creditUrl: photo.references || (photoOcc ? "https://www.gbif.org/occurrence/" + photoOcc.key : "https://www.gbif.org/"),
            creditTitle: "Photo: " + (photo.creator || "GBIF contributor") + " · " + (license || "see source")
          };
        } else if (!old.extract && !old.thumb) {
          wiki[item.key] = { missing: true };
        }
        saveCache();
        applyWiki(token);
      })
      .catch(() => {
        if (token !== gen) return;
        if (!wiki[item.key] || !wiki[item.key].extract) wiki[item.key] = { missing: true };
      });
  }

  function enqueueGbif(items, token) {
    const queue = items.slice(0, 10);
    let active = 0;
    let idx = 0;
    function pump() {
      while (active < 2 && idx < queue.length) {
        const item = queue[idx++];
        active++;
        gbifPhoto(item, token).then(() => { active--; pump(); });
      }
    }
    pump();
  }

  countrySel.innerHTML = '<option value="all">All countries</option>' +
    Object.keys(window.WORLD_FLORA).sort().map((c) =>
      `<option value="${esc(c)}">${esc(c)} (${window.WORLD_FLORA[c].length.toLocaleString()})</option>`
    ).join("");

  function render() {
    const token = ++gen;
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
    const level = difficultySel ? difficultySel.value : "all";
    const water = waterSel ? waterSel.value : "all";
    const careActive = level !== "all" || water !== "all" || activeWhere !== "all" || activeCat !== "All";
    list = [].concat.apply([], pools).filter((x) => {
      const c = curatedFor(x.name);
      const hay = x.name + " " + x.country + (c
        ? " " + c.name + " " + c.botanical + " " + (c.category || c.use || "") + " " + (c.tip || c.benefit || "")
        : "");
      const matchesQuery = !q || hay.toLowerCase().indexOf(q) !== -1;
      const matchesNative = !nativeOnly || !nativeOnly.checked || nativeSets[x.country].has(x.name);
      if (!matchesQuery || !matchesNative) return false;
      if (!careActive) return true;
      // The refined care filters only apply to species with full care data.
      if (!c) return false;
      const inLevel = level === "all" || String(c.difficulty) === level;
      const inWater = water === "all" || waterBucket(c.water) === water;
      const inWhere = activeWhere === "all" || careWhere(c) === activeWhere;
      const inCat = activeCat === "All" || careType(c) === activeCat;
      return inLevel && inWater && inWhere && inCat;
    });
    const pages = Math.max(1, Math.ceil(list.length / PAGE));
    if (page >= pages) page = 0;
    const slice = list.slice(page * PAGE, (page + 1) * PAGE).map((x) => ({
      name: x.name, country: x.country, native: nativeSets[x.country].has(x.name)
    }));
    grid.innerHTML = slice.map((x) => cardHTML(x, token)).join("");
    if (countEl) countEl.textContent = list.length.toLocaleString() + " species";
    if (pageEl) pageEl.textContent = `Page ${page + 1} of ${pages}`;
    if (prev) prev.disabled = page === 0;
    if (next) next.disabled = page + 1 >= pages;
    applyWiki(token);   // instantly reuse anything already cached
    enrich(slice, token); // fetch only the visible page
  }

  countrySel.addEventListener("change", () => { page = 0; render(); });
  search.addEventListener("input", () => { page = 0; render(); });
  if (nativeOnly) nativeOnly.addEventListener("change", () => { page = 0; render(); });
  if (difficultySel) difficultySel.addEventListener("change", () => { page = 0; render(); });
  if (waterSel) waterSel.addEventListener("change", () => { page = 0; render(); });
  whereChips.forEach((chip) => chip.addEventListener("click", () => {
    activeWhere = chip.getAttribute("data-flora-where");
    whereChips.forEach((c) => c.setAttribute("aria-pressed", String(c === chip)));
    page = 0; render();
  }));
  catChips.forEach((chip) => chip.addEventListener("click", () => {
    activeCat = chip.getAttribute("data-flora-cat");
    catChips.forEach((c) => c.setAttribute("aria-pressed", String(c === chip)));
    page = 0; render();
  }));
  if (prev) prev.addEventListener("click", () => { if (page > 0) { page--; render(); } });
  if (next) next.addEventListener("click", () => { page++; render(); });
  render();
})();
