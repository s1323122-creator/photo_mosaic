(() => {
  const icons = {
    home: '<path d="m3 10 9-7 9 7v10H3Z"/><path d="M9 20v-7h6v7"/>',
    camera: '<path d="M3 7h5l2-3h4l2 3h5v13H3Z"/><circle cx="12" cy="13" r="4"/>',
    gallery: '<rect x="3" y="3" width="18" height="18" rx="3"/><path d="m3 17 6-6 5 5 3-3 4 4"/><circle cx="16" cy="8" r="1"/>',
    settings: '<path d="m9 3-1 3-3 1 1 4-2 2 2 3 3-1 3 3 3-1 1-3 3-1-1-4 2-2-2-3-3 1-3-3Z"/><circle cx="11.5" cy="10.5" r="3"/>',
    help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 1 1 4 2c-1 .6-1.5 1-1.5 3M12 17h.01"/>',
    back: '<path d="m14 5-7 7 7 7M7 12h14"/>'
  };
  const icon = name => `<svg viewBox="0 0 24 24" width="23" height="23" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name]}</svg>`;
  const isHome = document.body.classList.contains("home-page");
  const isMosaic = document.body.classList.contains("mosaic-page");
  const isEditor = document.body.classList.contains("editor-page");
  const active = isHome ? "home" : isMosaic ? "camera" : "gallery";

  const growthSheet = document.createElement("dialog");
  growthSheet.id = "growthSheet"; growthSheet.className = "app-sheet";
  growthSheet.setAttribute("aria-labelledby", "growthSheetTitle");
  growthSheet.innerHTML = '<div class="sheet-head"><h2 id="growthSheetTitle">おさんぽの成長記録</h2><button class="icon-button sheet-close" data-close-sheet type="button" aria-label="閉じる">×</button></div><div class="sheet-body"><section class="growth-card growth-detail" data-growth-summary aria-label="レベルと経験値"></section><h3>型のコレクション</h3><ul class="unlock-timeline"></ul></div>';
  document.body.append(growthSheet);
  ["circle", "triangle", "diamond", "heart", "star", "flower", "clover"].forEach(id => {
    const shape = MosaicShapes.find(item => item.id === id); if (!shape) return;
    const item = document.createElement("li"); item.dataset.unlockShape = id;
    const image = document.createElement("img"); image.src = shape.guide; image.alt = ""; image.width = image.height = 32;
    const name = document.createElement("span"); name.textContent = shape.name;
    const level = document.createElement("small"); level.textContent = `Lv.${Journey.SHAPE_LEVEL[id]}`;
    item.append(image, name, level); growthSheet.querySelector("ul").append(item);
  });

  const header = document.querySelector(".site-header");
  header.querySelector(".header-note")?.remove();
  const headerActions = document.createElement("div"); headerActions.className = "header-actions";
  const action = (sheet, name, label) => {
    const button = document.createElement("button"); button.type = "button"; button.className = "icon-button";
    button.dataset.openSheet = sheet; button.setAttribute("aria-label", label); button.innerHTML = icon(name); headerActions.append(button);
  };
  if (isHome) { action("helpSheet", "help", "使い方"); action("settingsSheet", "settings", "設定・データの管理"); }
  else if (isMosaic) action("rulesSheet", "help", "撮影と経験値のルール");
  else action("growthSheet", "help", "レベルと型の解放を見る");
  header.append(headerActions);
  const badge = document.getElementById("photoCountBadge");
  const shapeLabel = document.querySelector(".shape-sheet-button > span");
  if (badge && shapeLabel) { shapeLabel.querySelector("small")?.remove(); shapeLabel.append(badge); }
  Object.entries({ pageTitle: "作品をつくる", galleryTitle: "作品集", editorTitle: "背景を編集" }).forEach(([id, text]) => {
    const title = document.getElementById(id); if (title) title.textContent = text;
  });
  if (isEditor) {
    const back = header.querySelector(".brand-icon"); back.href = "gallery.html"; back.className = "icon-button";
    back.setAttribute("aria-label", "作品一覧へ戻る"); back.innerHTML = icon("back");
  }

  const navigation = document.createElement("nav"); navigation.className = "app-tabbar"; navigation.setAttribute("aria-label", "メインメニュー");
  [["home", "ホーム", "index.html"], ["camera", "つくる", "mosaic.html"], ["gallery", "作品集", "gallery.html"], ["settings", "設定", "index.html?panel=settings"]].forEach(([name, label, href]) => {
    const element = document.createElement(name === "settings" && isHome ? "button" : "a");
    if (element.tagName === "A") element.href = href;
    else { element.type = "button"; element.dataset.openSheet = "settingsSheet"; }
    element.className = "app-tab"; element.dataset.nav = name;
    if (name === active) element.setAttribute("aria-current", "page");
    element.innerHTML = icon(name);
    const text = document.createElement("span"); text.textContent = label; element.append(text); navigation.append(element);
  });
  document.body.append(navigation);

  function syncModalState() { document.body.classList.toggle("sheet-open", !!document.querySelector("dialog[open]")); }
  function closeSheet(target) {
    const dialog = typeof target === "string" ? document.getElementById(target) : target;
    if (dialog?.open) dialog.close(); syncModalState();
  }
  function openSheet(target) {
    const dialog = typeof target === "string" ? document.getElementById(target) : target;
    if (!dialog || dialog.open) return;
    document.querySelectorAll("dialog[open]").forEach(open => open.close());
    dialog.showModal(); syncModalState();
  }
  document.querySelectorAll("dialog").forEach(dialog => {
    dialog.addEventListener("close", () => {
      syncModalState();
      if (dialog.id === "settingsSheet" && new URLSearchParams(location.search).get("panel") === "settings") {
        const url = new URL(location.href); url.searchParams.delete("panel"); history.replaceState(null, "", url);
      }
    });
    dialog.addEventListener("click", event => { if (event.target === dialog) closeSheet(dialog); });
  });
  document.addEventListener("click", event => {
    const open = event.target.closest("[data-open-sheet]");
    if (open) { event.preventDefault(); openSheet(open.dataset.openSheet); }
    if (event.target.closest("[data-close-sheet]")) closeSheet(event.target.closest("dialog"));
    if (event.target.closest("[data-color]")) closeSheet("backgroundSheet");
  });
  document.addEventListener("change", event => {
    if (event.target.id === "backgroundColor" || (event.target.name === "backgroundMode" && event.target.value === "transparent")) closeSheet("backgroundSheet");
    renderBackgroundLabel();
  });
  document.addEventListener("input", renderBackgroundLabel);
  window.addEventListener("backgroundmodechange", renderBackgroundLabel);
  window.addEventListener("backgroundphotoready", () => { renderBackgroundLabel(); closeSheet("backgroundSheet"); });

  let previousShape = null, previousOrigin = null;
  function renderJourney() {
    try {
      const state = Journey.load();
      const shape = MosaicShapes.find(item => item.id === state.draft.shape);
      const image = document.getElementById("activeShapeIcon"); if (image && shape) image.src = shape.guide;
      const name = document.getElementById("activeShapeName"); if (name && shape) name.textContent = shape.name;
      const chip = document.getElementById("originChip"); if (chip) chip.textContent = state.draft.origin ? "出発地点・距離" : "出発地点を登録";
      document.getElementById("originSheetButton")?.classList.toggle("needs-origin", !state.draft.origin);
      const unlocked = Journey.summary(state).unlocked;
      document.querySelectorAll("[data-unlock-shape]").forEach(item => {
        const available = unlocked.includes(item.dataset.unlockShape); item.classList.toggle("unlocked", available);
        item.querySelector("small").textContent = available ? "解放済み" : `Lv.${Journey.SHAPE_LEVEL[item.dataset.unlockShape]}で解放`;
      });
      if (previousShape && previousShape !== state.draft.shape) closeSheet("shapeSheet");
      if (previousOrigin === false && state.draft.origin) closeSheet("originSheet");
      previousShape = state.draft.shape; previousOrigin = !!state.draft.origin;
    } catch (_) { /* Other modules display storage errors. */ }
  }
  function renderBackgroundLabel() {
    const button = document.getElementById("backgroundSheetButton"); if (!button) return;
    const mode = document.querySelector('input[name="backgroundMode"]:checked')?.value;
    const color = document.getElementById("backgroundColor")?.value;
    button.textContent = `${mode === "photo" ? "写真の背景" : mode === "color" ? `背景色 ${color}` : "透明の背景"}　⌄`;
  }
  renderJourney(); renderBackgroundLabel();
  window.addEventListener("journeychange", renderJourney);
  window.addEventListener("storage", event => { if (event.key === Journey.KEY || event.key === null) renderJourney(); });
  window.addEventListener("pageshow", () => { renderJourney(); renderBackgroundLabel(); });
  const camera = document.getElementById("cameraModal"), session = document.getElementById("cameraSessionNotice");
  if (camera || session) {
    const update = () => {
      document.body.classList.toggle("camera-open", !!camera && !camera.hidden);
      document.body.classList.toggle("camera-connected", !!session && !session.hidden);
    };
    const observer = new MutationObserver(update);
    [camera, session].filter(Boolean).forEach(element => observer.observe(element, { attributes: true, attributeFilter: ["hidden"] })); update();
  }
  window.AppUI = { openSheet, closeSheet };
  if (isHome && new URLSearchParams(location.search).get("panel") === "settings") openSheet("settingsSheet");
})();
