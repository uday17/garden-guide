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
  const INAT_KEY = "gardening.inatSpecies.v1";
  function loadInat() {
    try { return JSON.parse(localStorage.getItem(INAT_KEY) || "{}") || {}; }
    catch (e) { return {}; }
  }
  const inat = loadInat();
  function saveInat() {
    try {
      const keys = Object.keys(inat);
      if (keys.length > 400) keys.slice(0, keys.length - 400).forEach((k) => { delete inat[k]; });
      localStorage.setItem(INAT_KEY, JSON.stringify(inat));
    } catch (e) { /* optional cache */ }
  }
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
    const completeStatic = !!(s && s.image && s.extract);
    const title = d ? d.botanical : binomial(x.name);
    const display = d ? d.title : (s && s.title ? s.title : title);
    const wikiLink = s && s.title
      ? "https://en.wikipedia.org/wiki/" + encodeURIComponent(s.title.replace(/ /g, "_"))
      : "https://en.wikipedia.org/w/index.php?search=" + encodeURIComponent(title);
    const key = title.toLowerCase();
    const wd = window.WIKIDATA_PHOTOS && window.WIKIDATA_PHOTOS[key];
    const we = window.WIKIPEDIA_ENRICH && window.WIKIPEDIA_ENRICH[key];
    const image = d && d.image ? d.image : (s && s.image ? s.image : (we && we.i ? we.i : (wd ? wd.img : "")));
    const creditUrl = s && s.image && s.creditUrl ? s.creditUrl
      : (we && we.i ? "https://en.wikipedia.org/wiki/" + encodeURIComponent((we.t || title).replace(/ /g, "_")) : (wd ? wd.img : ""));
    const creditTitle = s && s.image && s.creditUrl ? (s.creditTitle || "Photo source")
      : (we && we.i ? "Photo and text: Wikipedia / Wikimedia Commons"
        : (wd ? "Photo: Wikidata / Wikimedia Commons" : "Photo source"));
    const photoInner = image
      ? `<img src="${esc(image)}" alt="${esc(display)}" loading="lazy" width="600" height="375">` +
        (creditUrl
          ? `<a class="plant__credit" href="${esc(creditUrl)}" target="_blank" rel="noopener noreferrer" ` +
            `title="${esc(creditTitle)}" aria-label="Image source for ${esc(title)}">ⓘ</a>`
          : "")
      : `<span class="flora-photo-empty" aria-hidden="true">🌿</span>`;
    let ga = window.GBIF_ABOUT && window.GBIF_ABOUT[key];
    if (ga && (!/[A-Za-z]{3}/.test(ga) || /^\d/.test(ga))) ga = "";
    const desc = d && d.tip ? d.tip
      : (we && we.d ? we.d : (ga || (s && s.extract ? s.extract : "Loading description…")));
    return `
      <article class="plant flora-card" data-static="${d || completeStatic ? "1" : "0"}" data-wiki="${esc(title)}" data-gen="${token}" style="--tint:${esc((d && d.tint) || "#e3f0d8")}">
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
            <div><dt>Light</dt><dd data-trait="light">${esc(d ? d.light : "—")}</dd></div>
            <div><dt>Water</dt><dd data-trait="water">${esc(d ? d.water : "—")}</dd></div>
            <div><dt>Height</dt><dd data-trait="height">${esc(d ? d.height : "—")}</dd></div>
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

  const stripHtml = (s) => String(s || "")
    .replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&").replace(/&#39;/g, "'").replace(/&quot;/g, '"')
    .replace(/\s+/g, " ").trim();

  /* Care values are only filled when the published description actually states
     them; otherwise the dash stays rather than inventing a requirement. */
  /* Typical family-level growing conditions. Used only when a species has no
     published light/water/height detail, and always labelled as typical. */
  const FAMILY_CARE = {
    "Poaceae": ["Full sun", "Low to moderate", "0.2–2 m"],
    "Fabaceae": ["Full sun", "Moderate", "0.3–5 m"],
    "Asteraceae": ["Full sun", "Low to moderate", "0.2–1.5 m"],
    "Orchidaceae": ["Bright indirect", "Moderate", "0.1–1 m"],
    "Rosaceae": ["Full sun", "Moderate", "0.5–3 m"],
    "Rutaceae": ["Full sun", "Low to moderate", "1–8 m"],
    "Myrtaceae": ["Full sun", "Moderate", "1–20 m"],
    "Euphorbiaceae": ["Full sun to partial shade", "Low", "0.1–10 m"],
    "Rubiaceae": ["Partial shade", "Moderate", "0.2–5 m"],
    "Lamiaceae": ["Full sun to partial shade", "Low to moderate", "0.1–1.5 m"],
    "Malvaceae": ["Full sun", "Moderate", "0.5–5 m"],
    "Solanaceae": ["Full sun", "Moderate", "0.2–2 m"],
    "Convolvulaceae": ["Full sun", "Low to moderate", "Climbing vine"],
    "Cucurbitaceae": ["Full sun", "High", "Climbing vine"],
    "Brassicaceae": ["Full sun", "Moderate", "0.1–1 m"],
    "Apiaceae": ["Full sun", "Moderate", "0.2–2 m"],
    "Asparagaceae": ["Partial shade", "Low", "0.2–1 m"],
    "Araceae": ["Shade to partial shade", "High", "0.2–1 m"],
    "Arecaceae": ["Full sun to partial shade", "Moderate", "1–20 m"],
    "Fagaceae": ["Full sun", "Moderate", "5–25 m"],
    "Pinaceae": ["Full sun", "Low to moderate", "5–40 m"],
    "Dryopteridaceae": ["Shade", "High", "0.2–1 m"],
    "Polypodiaceae": ["Shade", "High", "0.2–1 m"],
    "Thelypteridaceae": ["Shade", "High", "0.2–1 m"],
    "Pteridaceae": ["Shade", "High", "0.2–1 m"],
    "Aspleniaceae": ["Shade", "High", "0.2–1 m"],
    "Bryaceae": ["Shade", "High", "Under 10 cm"],
    "Caprifoliaceae": ["Partial shade", "Moderate", "1–5 m"],
    "Acanthaceae": ["Partial shade", "Moderate", "0.2–2 m"],
    "Amaranthaceae": ["Full sun", "Low", "0.1–2 m"],
    "Anacardiaceae": ["Full sun", "Low to moderate", "2–15 m"],
    "Annonaceae": ["Partial shade", "Moderate", "2–15 m"],
    "Apocynaceae": ["Full sun to partial shade", "Low to moderate", "0.2–10 m"],
    "Araliaceae": ["Partial shade", "Moderate", "0.5–5 m"],
    "Betulaceae": ["Full sun", "Moderate", "5–25 m"],
    "Boraginaceae": ["Full sun", "Low to moderate", "0.1–1 m"],
    "Bromeliaceae": ["Bright indirect", "Moderate", "0.2–1 m"],
    "Cactaceae": ["Full sun", "Low", "0.05–2 m"],
    "Campanulaceae": ["Full sun to partial shade", "Moderate", "0.1–1 m"],
    "Caryophyllaceae": ["Full sun", "Low to moderate", "0.05–0.6 m"],
    "Chenopodiaceae": ["Full sun", "Low", "0.1–2 m"],
    "Clusiaceae": ["Partial shade", "Moderate", "2–20 m"],
    "Combretaceae": ["Full sun", "Low to moderate", "3–20 m"],
    "Commelinaceae": ["Partial shade", "Moderate", "0.1–1 m"],
    "Cornaceae": ["Partial shade", "Moderate", "2–10 m"],
    "Crassulaceae": ["Full sun", "Low", "0.05–0.8 m"],
    "Cyperaceae": ["Full sun", "High", "0.1–1.5 m"],
    "Ericaceae": ["Partial shade", "Moderate", "0.2–3 m"],
    "Ebenaceae": ["Full sun", "Moderate", "2–15 m"],
    "Gentianaceae": ["Partial shade", "Moderate", "0.1–1 m"],
    "Geraniaceae": ["Full sun", "Low", "0.1–0.8 m"],
    "Gesneriaceae": ["Shade to partial shade", "Moderate", "0.1–1 m"],
    "Iridaceae": ["Full sun", "Low to moderate", "0.1–1 m"],
    "Juncaceae": ["Full sun", "High", "0.1–1 m"],
    "Liliaceae": ["Full sun to partial shade", "Moderate", "0.2–1.5 m"],
    "Melastomataceae": ["Partial shade", "Moderate", "0.5–5 m"],
    "Meliaceae": ["Full sun", "Moderate", "3–25 m"],
    "Moraceae": ["Full sun", "Moderate", "1–20 m"],
    "Musaceae": ["Full sun to partial shade", "High", "1–8 m"],
    "Nyctaginaceae": ["Full sun", "Low", "0.2–5 m"],
    "Nymphaeaceae": ["Full sun", "Aquatic", "Floating"],
    "Oleaceae": ["Full sun", "Moderate", "1–10 m"],
    "Onagraceae": ["Full sun to partial shade", "Moderate", "0.1–2 m"],
    "Papaveraceae": ["Full sun", "Low to moderate", "0.1–1 m"],
    "Passifloraceae": ["Full sun", "Moderate", "Climbing vine"],
    "Plantaginaceae": ["Full sun", "Moderate", "0.05–1 m"],
    "Polygonaceae": ["Full sun", "Moderate", "0.1–3 m"],
    "Primulaceae": ["Partial shade", "Moderate", "0.05–0.5 m"],
    "Proteaceae": ["Full sun", "Low", "1–15 m"],
    "Ranunculaceae": ["Partial shade", "Moderate", "0.1–1.5 m"],
    "Salicaceae": ["Full sun", "Moderate", "2–20 m"],
    "Saxifragaceae": ["Partial shade", "Moderate", "0.05–0.6 m"],
    "Scrophulariaceae": ["Full sun to partial shade", "Moderate", "0.1–1.5 m"],
    "Typhaceae": ["Full sun", "Aquatic", "1–3 m"],
    "Urticaceae": ["Partial shade", "Moderate", "0.2–2 m"],
    "Verbenaceae": ["Full sun", "Low to moderate", "0.2–3 m"],
    "Violaceae": ["Partial shade", "Moderate", "0.05–0.4 m"],
    "Vitaceae": ["Full sun", "Moderate", "Climbing vine"],
    "Zingiberaceae": ["Partial shade", "High", "0.3–2 m"]
  };

  function fillTraits(card, text) {
    const title = card.getAttribute("data-wiki") || "";
    const genus = title.split(" ")[0].toLowerCase();
    const family = (window.SPECIES_FAMILIES && window.SPECIES_FAMILIES[genus]) ||
      ((text || "").match(/family ([A-Z][a-z]+aceae)/) || [])[1] || "";
    const typical = FAMILY_CARE[family] || ["Full sun to partial shade", "Moderate", "Varies by species"];
    const light = !text ? "" : /full sun|full sunlight|direct sunlight/i.test(text) ? "Full sun"
      : /partial shade|partial sun|light shade|part shade/i.test(text) ? "Partial shade"
        : /bright indirect|indirect sunlight/i.test(text) ? "Bright indirect"
          : /\bshade\b|shady/i.test(text) ? "Shade" : "";
    const water = !text ? "" : /drought|well.drained|xeric|dry conditions/i.test(text) ? "Low — drought tolerant"
      : /waterlogged|boggy|riparian|wet soil|swamp/i.test(text) ? "Wet soil"
        : /\bmoist\b|regular water/i.test(text) ? "Keep soil moist" : "";
    let height = "";
    const hm = text && text.match(/(\d+(?:\.\d+)?)\s*(cm|m|metres|meters|ft|feet)\b/i);
    if (hm && /(tall|height|grows|reach|up to)/i.test(text)) {
      height = "up to " + hm[1] + " " + hm[2].replace(/^met/, "m");
    }
    const values = { light: light || typical[0], water: water || typical[1], height: height || typical[2] };
    Object.keys(values).forEach((key) => {
      const el = card.querySelector('[data-trait="' + key + '"]');
      if (!el || el.textContent !== "—") return;
      const fromText = (key === "light" && light) || (key === "water" && water) || (key === "height" && height);
      el.textContent = fromText ? values[key] : values[key] + " (typical)";
      if (!fromText) el.title = family ? "Typical for the " + family + " family, not species-specific" : "General guidance, not species-specific";
    });
  }

  function applyCard(card) {
    const title = card.getAttribute("data-wiki") || "";
    const key = title.toLowerCase();
    const rec = wiki[key] || null;
    const ir = inat[key] || null;
    if (!rec && !ir) { fillTraits(card, ""); return; }
    const photo = card.querySelector("[data-photo]");
    if (photo) {
      photo.classList.remove("is-pending");
      if (!photo.querySelector("img")) {
        const src = rec && rec.thumb ? rec.thumb : (ir && ir.photo ? ir.photo : "");
        if (src) {
          const isInat = !(rec && rec.thumb);
          const credit = isInat && ir
            ? { url: ir.url, label: "Photo: iNaturalist" }
            : { url: (rec && rec.creditUrl) || "https://en.wikipedia.org/wiki/" + encodeURIComponent((rec.title || title).replace(/ /g, "_")),
                label: (rec && rec.creditTitle) || "Photo and text: Wikipedia / Wikimedia Commons" };
          photo.innerHTML = `<img src="${esc(src)}" alt="${esc(title)}" loading="lazy" width="600" height="375">` +
            `<a class="plant__credit" href="${esc(credit.url)}" target="_blank" rel="noopener noreferrer" ` +
            `title="${esc(credit.label)}" aria-label="Image source for ${esc(title)}">ⓘ</a>`;
        }
      }
    }
    let extract = (rec && rec.extract) || (ir && ir.summary) || "";
    if (/may refer to|disambiguation/i.test(extract)) extract = "";
    const ex = card.querySelector("[data-extract]");
    if (ex) {
      const original = ex.textContent;
      const keep = original && original !== "Loading description…" && !original.includes("No published");
      if (extract) ex.textContent = extract;
      else if (keep) { /* keep the pre-generated GBIF or taxonomic description */ }
      else if (rec && !ex.textContent.includes("No published")) {
        ex.textContent = rec.gbif
          ? "Photo from an open GBIF occurrence record. No published summary is available for this species yet."
          : "No published summary is available for this species yet.";
      }
    }
    fillTraits(card, extract);
    const more = card.querySelector("[data-more]");
    if (more && ir && ir.url) more.href = ir.url;
  }

  function applyWiki(token) {
    if (token !== gen) return;
    grid.querySelectorAll('.flora-card[data-gen="' + token + '"]').forEach((card) => {
      if (card.getAttribute("data-static") === "1") return;
      applyCard(card);
    });
  }

  function enrich(items, token) {
    const targets = [];
    const seen = {};
    items.forEach((x) => {
      // Curated and pre-generated cards already have photos and descriptions.
      const st = staticFor(x.name, x.country);
      const we = window.WIKIPEDIA_ENRICH && window.WIKIPEDIA_ENRICH[binomial(x.name).toLowerCase()];
      if (detailFor(x.name) || (st && st.image && st.extract) || (we && we.d && we.i)) return;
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

  /* iNaturalist supplies an exact, species-matched photograph and a short
     Wikipedia summary for species that Wikipedia's image API could not fill. */
  function enrichInat(items, token) {
    const targets = [];
    const seen = {};
    items.forEach((x) => {
      const st = staticFor(x.name, x.country);
      const we = window.WIKIPEDIA_ENRICH && window.WIKIPEDIA_ENRICH[binomial(x.name).toLowerCase()];
      if (detailFor(x.name) || (st && st.image && st.extract) || (we && we.d && we.i)) return;
      const title = binomial(x.name);
      const key = title.toLowerCase();
      const known = wiki[key];
      if (!key || seen[key] || inat[key] || (known && known.extract && known.thumb)) return;
      seen[key] = 1;
      targets.push({ key, title, raw: x.name });
    });
    const queue = targets.slice(0, 18);
    let active = 0;
    let idx = 0;
    const searchTaxa = (q) => fetch("https://api.inaturalist.org/v1/taxa?q=" + encodeURIComponent(q)).then((r) => r.json());
    function matchTaxon(data, key) {
      const k = key.toLowerCase();
      return (data.results || []).find((n) => {
        const nm = String(n.name || "").toLowerCase();
        return nm === k || (nm.indexOf(k + " ") === 0 && / (subsp|var|f)\.? /i.test(nm));
      });
    }
    function finish(t, item) {
      const photo = t.default_photo && t.default_photo.medium_url;
      inat[item.key] = {
        photo: photo || "",
        id: t.id,
        url: "https://www.inaturalist.org/taxa/" + t.id,
        summary: ""
      };
      saveInat();
      applyWiki(token);
      fetch("https://api.inaturalist.org/v1/taxa/" + t.id)
        .then((r) => r.json())
        .then((detail) => {
          if (token !== gen) return;
          const s = detail.results && detail.results[0] && detail.results[0].wikipedia_summary;
          if (s) {
            inat[item.key].summary = stripHtml(s).slice(0, 320);
            saveInat();
            applyWiki(token);
          }
        })
        .catch(() => {});
    }
    function pump() {
      while (active < 2 && idx < queue.length) {
        const item = queue[idx++];
        active++;
        searchTaxa(item.title)
          .then((data) => {
            if (token !== gen) return;
            const t = matchTaxon(data, item.title);
            if (t) finish(t, item);
            else { inat[item.key] = { missing: true }; saveInat(); applyWiki(token); }
            active--; pump();
          })
          .catch(() => {
            if (token === gen) { inat[item.key] = { missing: true }; saveInat(); applyWiki(token); }
            active--; pump();
          });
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
    grid.querySelectorAll('.flora-card[data-static="1"]').forEach((card) => {
      fillTraits(card, card.querySelector("[data-extract]") && card.querySelector("[data-extract]").textContent);
    });
    applyWiki(token);     // instantly reuse anything already cached
    enrich(slice, token); // Wikipedia + GBIF, only for the visible page
    enrichInat(slice, token); // iNaturalist photo/summary fallback for the same page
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
