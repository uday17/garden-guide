/* ==========================================================================
   Plant Lens — local photo matcher for the home page
   Compares an uploaded photo's colour signature with the site's plant photos,
   then suggests the closest plants with their care details.
   This is an offline demo, not a trained plant-identification model.
   ========================================================================== */
(function () {
  "use strict";

  const CATALOG = [
    { id:"monstera",      name:"Monstera",       image:"assets/images/monstera.jpg",        type:"Indoor houseplant", water:"Weekly",           light:"Bright indirect", note:"Big split leaves; loves humidity and a moss pole.", r:117,g:132,b:110,green:62,pink:0,yellow:0 },
    { id:"snake",         name:"Snake plant",    image:"assets/images/snake-plant.jpg",      type:"Indoor houseplant", water:"Every 2-3 weeks",  light:"Low to bright",   note:"Nearly unkillable, but hates wet feet.", r:76,g:95,b:51,green:75,pink:0,yellow:7 },
    { id:"aloe",          name:"Aloe vera",      image:"assets/images/aloe-vera.png",        type:"Succulent",         water:"Every 3 weeks",    light:"Full sun",        note:"Medicinal gel inside thick, spiky leaves.", r:100,g:100,b:86,green:28,pink:9,yellow:2 },
    { id:"mint",          name:"Mint",           image:"assets/images/mint.jpg",             type:"Herb",              water:"Weekly",           light:"Sun to part shade", note:"Fast, fragrant and best kept in a pot.", r:121,g:156,b:68,green:76,pink:0,yellow:9 },
    { id:"basil",         name:"Basil",          image:"assets/images/basil.jpg",            type:"Herb",              water:"Every 2-3 days",   light:"Full sun",        note:"Loves warmth and regular picking.", r:124,g:147,b:75,green:73,pink:3,yellow:16 },
    { id:"tomato",        name:"Tomato",         image:"assets/images/tomato.jpg",           type:"Vegetable",         water:"Deeply, 2-3 days", light:"6-8 h sun",       note:"Needs sun, a stake and steady water.", r:227,g:175,b:171,green:0,pink:36,yellow:0 },
    { id:"lavender",      name:"Lavender",       image:"assets/images/lavender.jpg",         type:"Flowering plant",   water:"Weekly",           light:"Full sun",        note:"Lean, sharp soil; dislikes wet roots.", r:214,g:215,b:205,green:11,pink:2,yellow:1 },
    { id:"marigold",      name:"Marigold",       image:"assets/images/marigold.jpg",         type:"Flowering plant",   water:"Every 2-3 days",   light:"Full sun",        note:"Non-stop colour that helps deter pests.", r:123,g:139,b:66,green:65,pink:5,yellow:17 },
    { id:"bougainvillea", name:"Bougainvillea",  image:"assets/images/bougainvillea.jpg",   type:"Climber",           water:"Every 3 days",     light:"Full sun",        note:"Loves sun and lean, sharp-draining soil.", r:95,g:88,b:84,green:18,pink:25,yellow:5 },
    { id:"rose",          name:"Rose",           image:"assets/images/rose.jpg",             type:"Flowering plant",   water:"Deeply weekly",    light:"Full sun",        note:"Rich soil, regular feed and deadheading.", r:105,g:80,b:73,green:45,pink:33,yellow:2 },
    { id:"peace-lily",    name:"Peace lily",     image:"assets/images/peace-lily.jpg",       type:"Indoor houseplant", water:"Weekly",           light:"Low to bright",   note:"Wilts dramatically when it needs water.", r:134,g:137,b:137,green:2,pink:0,yellow:1 },
    { id:"fern",          name:"Boston fern",    image:"assets/images/boston-fern.png",      type:"Indoor houseplant", water:"Check daily",       light:"Indirect",        note:"Loves humidity and steady moisture.", r:94,g:117,b:67,green:62,pink:11,yellow:4 },
    { id:"sunflower",     name:"Sunflower",      image:"assets/images/sunflower.jpg",        type:"Flowering plant",   water:"Deeply weekly",    light:"Full sun",        note:"Tall, sunny and rather hungry.", r:83,g:107,b:130,green:7,pink:25,yellow:10 },
    { id:"jade",          name:"Jade plant",     image:"assets/images/jade-plant.jpg",       type:"Succulent",         water:"Every 2 weeks",    light:"Bright sun",      note:"Thick leaves store water for dry spells.", r:117,g:117,b:84,green:17,pink:11,yellow:1 },
    { id:"spider",        name:"Spider plant",   image:"assets/images/spider-plant.jpg",     type:"Indoor houseplant", water:"Weekly",           light:"Bright indirect", note:"Easy, airy and very forgiving.", r:92,g:100,b:77,green:50,pink:12,yellow:0 },
    { id:"philodendron",  name:"Philodendron",   image:"assets/images/philodendron.jpg",     type:"Indoor houseplant", water:"Weekly",           light:"Indirect",        note:"Heart-shaped leaves that climb or trail.", r:68,g:92,b:59,green:74,pink:4,yellow:0 },
    { id:"ivy",           name:"English ivy",    image:"assets/images/english-ivy.jpg",      type:"Climber",           water:"Weekly",           light:"Indirect",        note:"Trails or climbs and copes with shade.", r:113,g:117,b:89,green:39,pink:15,yellow:4 },
    { id:"chrysanthemum", name:"Chrysanthemum",  image:"assets/images/chrysanthemum.jpg",    type:"Flowering plant",   water:"Regular",          light:"Full sun",        note:"Autumn colour; pinch tips for bushiness.", r:120,g:109,b:12,green:5,pink:13,yellow:48 },
    { id:"dahlia",        name:"Dahlia",         image:"assets/images/dahlia.jpg",           type:"Flowering plant",   water:"Deeply weekly",    light:"Full sun",        note:"Tuberous roots; tall stems appreciate staking.", r:119,g:125,b:86,green:63,pink:14,yellow:2 },
    { id:"hibiscus",      name:"Hibiscus",       image:"assets/images/hibiscus.jpg",         type:"Flowering plant",   water:"Daily in heat",    light:"Full sun",        note:"Bold blooms; loves warmth and water.", r:137,g:90,b:52,green:41,pink:34,yellow:5 }
  ];

  const $ = (sel) => document.querySelector(sel);
  const input = $("#plantScanInput");
  const drop = $("#scanDrop");
  const dropText = $("#scanDropText");
  const preview = $("#scanPreview");
  const result = $("#scanResult");

  if (!input || !drop || !result) return;

  function esc(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, (c) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    }[c]));
  }

  function analyze(dataUrl) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = function () {
        const canvas = document.createElement("canvas");
        canvas.width = 64;
        canvas.height = 64;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, 64, 64);
        let pixels;
        try { pixels = ctx.getImageData(0, 0, 64, 64).data; }
        catch (e) { reject(e); return; }

        let sr = 0, sg = 0, sb = 0, count = 0, green = 0, pink = 0, yellow = 0;
        for (let i = 0; i < pixels.length; i += 4) {
          if (pixels[i + 3] < 200) continue;
          const r = pixels[i], g = pixels[i + 1], b = pixels[i + 2];
          sr += r; sg += g; sb += b; count++;
          if (g > r * 1.1 && g > b * 1.1) green++;
          if (r > g * 1.2 && r > b * 1.1) pink++;
          if (r > 150 && g > 130 && b < 110) yellow++;
        }
        if (!count) { reject(new Error("empty image")); return; }
        resolve({
          r: Math.round(sr / count), g: Math.round(sg / count), b: Math.round(sb / count),
          green: Math.round(100 * green / count),
          pink: Math.round(100 * pink / count),
          yellow: Math.round(100 * yellow / count)
        });
      };
      img.onerror = reject;
      img.src = dataUrl;
    });
  }

  function distance(a, b) {
    const colour = Math.sqrt((((a.r - b.r) ** 2) + ((a.g - b.g) ** 2) + ((a.b - b.b) ** 2)) / 3) / 255 * 100;
    return colour * .45 + Math.abs(a.green - b.green) * .3 + Math.abs(a.pink - b.pink) * .15 + Math.abs(a.yellow - b.yellow) * .1;
  }

  function showMatches(metrics) {
    const ranked = CATALOG
      .map((p) => ({ plant: p, score: distance(metrics, p) }))
      .sort((a, b) => a.score - b.score)
      .slice(0, 3);

    const best = ranked[0].score;
    const label = best < 12 ? "Closest match" : best < 25 ? "Possible match" : "Closest colour match";

    result.innerHTML = `<p class="scan-empty">${label} from our library:</p>` + ranked.map((item, i) => `
      <a class="scan-match" href="plants.html" title="Open the plant library">
        <img src="${item.plant.image}" alt="" loading="lazy">
        <span class="scan-match__body">
          <b>${esc(item.plant.name)}</b>
          <small>${esc(item.plant.type)} · 💧 ${esc(item.plant.water)} · ☀️ ${esc(item.plant.light)}</small>
          <small>${esc(item.plant.note)}</small>
        </span>
        <span class="scan-score">${i === 0 ? "★ best" : "also"}</span>
      </a>`).join("");
  }

  function handleFile(file) {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      result.innerHTML = '<p class="scan-empty">Please choose an image file.</p>';
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      result.innerHTML = '<p class="scan-empty">That photo is too large — please choose one under 8 MB.</p>';
      return;
    }
    dropText.innerHTML = "Reading your photo…";
    result.innerHTML = '<p class="scan-loading">Comparing colours with the plant library…</p>';

    const reader = new FileReader();
    reader.onload = function () {
      preview.src = reader.result;
      preview.hidden = false;
      dropText.innerHTML = "<b>Photo ready.</b> Choose another to scan again.";
      analyze(reader.result)
        .then(showMatches)
        .catch(() => { result.innerHTML = '<p class="scan-empty">Sorry, that photo could not be read. Try another one.</p>'; });
    };
    reader.readAsDataURL(file);
  }

  input.addEventListener("change", (e) => handleFile(e.target.files && e.target.files[0]));

  ["dragenter", "dragover"].forEach((type) => {
    drop.addEventListener(type, (e) => { e.preventDefault(); drop.classList.add("is-dragging"); });
  });
  ["dragleave", "drop"].forEach((type) => {
    drop.addEventListener(type, (e) => { e.preventDefault(); drop.classList.remove("is-dragging"); });
  });
  drop.addEventListener("drop", (e) => {
    const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    handleFile(file);
  });
})();
