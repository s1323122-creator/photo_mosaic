(() => {
  const button = document.getElementById("resetAppBtn");
  const status = document.getElementById("resetAppStatus");
  let resetting = false;
  button.addEventListener("click", async () => {
    if (resetting) return;
    const accepted = window.confirm(
      "アプリを初期化しますか？\n\n" +
      "保存したすべての作品・背景写真・撮影途中の写真・出発地点を削除します。\n" +
      "経験値は0、レベルは1に戻り、解放した型もリセットされます。\n" +
      "最初に使える型は丸・三角・ダイヤモンドのみになります。\n\n" +
      "この操作は元に戻せません。\n端末にダウンロードした画像は残ります。\n\n" +
      "初期化してもよろしいですか？"
    );
    if (!accepted) return;
    resetting = true;
    button.disabled = true;
    button.textContent = "初期化しています…";
    status.textContent = "保存データを初期化しています。完了するまでお待ちください。";
    try {
      await Journey.resetApp(() => Artworks.clearAll());
      status.textContent = "初期化しました。経験値0・レベル1から、新しいおさんぽを始められます。";
    } catch (error) {
      status.textContent = `初期化できませんでした。${error.message || "もう一度お試しください。"}`;
    } finally {
      resetting = false;
      button.disabled = false;
      button.textContent = "アプリを初期化";
    }
  });
})();
