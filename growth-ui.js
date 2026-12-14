(() => {
  const cards = document.querySelectorAll("[data-growth-summary]");
  let openedResetId = null;
  try { openedResetId = Journey.load().resetId || null; } catch (_) { /* render explains the error. */ }
  cards.forEach(card => {
    card.innerHTML = '<div class="growth-heading"><span>おさんぽレベル</span><strong data-growth-level></strong><span data-growth-xp></span></div><progress data-growth-progress max="1" value="0" aria-label="次のレベルまでの経験値"></progress><p data-growth-next></p><p class="growth-unlocks" data-growth-unlocks></p>' + (card.closest("dialog") ? "" : '<button class="growth-open" data-open-sheet="growthSheet" type="button" aria-label="成長と解放した型を詳しく見る">›</button>');
  });
  function render() {
    try {
      const state = Journey.load();
      const info = Journey.summary(state);
      const nextShapes = Object.keys(Journey.SHAPE_LEVEL).filter(shape => Journey.SHAPE_LEVEL[shape] === info.level + 1);
      const names = ids => ids.map(id => MosaicShapes.find(shape => shape.id === id)?.name || id).join("・");
      cards.forEach(card => {
        const compactHome = document.body.classList.contains("home-page") && !card.closest("dialog");
        card.querySelector("[data-growth-level]").textContent = `Lv.${info.level}`;
        card.querySelector("[data-growth-xp]").textContent = `${info.xp} EXP`;
        card.querySelector("[data-growth-progress]").value = info.progress;
        card.querySelector("[data-growth-next]").textContent = compactHome
          ? (info.nextXp === null ? "すべての型を解放しました" : `あと${info.remaining} EXPでレベルアップ`)
          : (info.nextXp === null
            ? "すべての型が使えます。これからも思い出を集めよう。"
            : `あと${info.remaining} EXPでLv.${info.level + 1} · ${names(nextShapes)}解放`);
        card.querySelector("[data-growth-unlocks]").textContent = `使える型：${names(info.unlocked)}`;
      });
    } catch (error) {
      cards.forEach(card => { card.querySelector("[data-growth-next]").textContent = error.message; });
    }
  }
  render();
  window.addEventListener("journeychange", render);
  window.addEventListener("pageshow", render);
  window.addEventListener("storage", event => {
    if (event.key !== Journey.KEY && event.key !== null) return;
    try {
      const resetId = Journey.load().resetId || null;
      if (resetId !== openedResetId && !document.body.classList.contains("home-page")) {
        location.replace("index.html");
        return;
      }
      openedResetId = resetId;
    } catch (_) { /* render explains the error. */ }
    render();
  });
})();
