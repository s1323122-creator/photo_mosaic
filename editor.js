const editorStatus = document.getElementById("editorStatus");
const editorPanel = document.getElementById("editorPanel");
const editorCanvas = document.getElementById("editorCanvas");
const backgroundControls = document.getElementById("backgroundControls");
const backgroundColor = document.getElementById("backgroundColor");
const colorValue = document.getElementById("colorValue");
const downloadEdited = document.getElementById("downloadEdited");
const saveEdited = document.getElementById("saveEdited");
const modes = document.querySelectorAll('input[name="backgroundMode"]');
const backgroundPhotoControls = document.getElementById("backgroundPhotoControls");
const takeBackgroundPhoto = document.getElementById("takeBackgroundPhoto");
const backgroundPhotoInput = document.getElementById("backgroundPhotoInput");
const backgroundPhotoStatus = document.getElementById("backgroundPhotoStatus");
let sourceWork, heart, heartBlob, editedBlob, downloadUrl, copyId;
let backgroundPhotoCanvas = null;
let backgroundPhotoBlob = null;
let loadingPhoto = false;
let revision = 0;
let renderTimer;
let saving = false;

function selectedMode() {
  return document.querySelector('input[name="backgroundMode"]:checked').value;
}

function selectedBackground() {
  return selectedMode() === "color" ? backgroundColor.value : null;
}

function updatePreview() {
  if (!heart || saving || loadingPhoto) return;
  const version = ++revision;
  const color = selectedBackground();
  const mode = selectedMode();
  window.dispatchEvent(new Event("backgroundmodechange"));
  backgroundPhotoControls.hidden = mode !== "photo";
  const photo = mode === "photo" ? backgroundPhotoCanvas : null;
  editedBlob = null;
  copyId = null;
  downloadEdited.hidden = true;
  downloadEdited.removeAttribute("href");
  saveEdited.disabled = true;
  saveEdited.textContent = "別の作品として一覧に保存";
  colorValue.value = backgroundColor.value;
  Artworks.renderBackground(heart, color, editorCanvas, photo);
  editorCanvas.setAttribute("aria-label", photo ? "撮った写真を背景にした作品プレビュー" : color ? `背景色${color}の作品プレビュー` : "背景が透明な作品プレビュー");
  clearTimeout(renderTimer);
  if (mode === "photo" && !photo) {
    editorStatus.textContent = "「カメラで背景を撮る」から背景の写真を撮影してください。";
    return;
  }
  editorStatus.textContent = "保存用のPNGを準備しています…";
  renderTimer = setTimeout(async () => {
    try {
      const blob = await Artworks.png(editorCanvas);
      if (version !== revision) return;
      if (downloadUrl) URL.revokeObjectURL(downloadUrl);
      downloadUrl = URL.createObjectURL(blob);
      editedBlob = blob;
      downloadEdited.href = downloadUrl;
      downloadEdited.download = `photo-mosaic-${sourceWork.id}-${photo ? "photo" : color ? color.slice(1) : "transparent"}.png`;
      downloadEdited.hidden = false;
      saveEdited.disabled = false;
      editorStatus.textContent = photo ? "撮った写真を背景にしたPNGを保存できます。" : color ? "背景色を付けたPNGを保存できます。" : "背景が透明なPNGを保存できます。";
    } catch (error) {
      if (version === revision) editorStatus.textContent = error.message || "画像を準備できませんでした。背景を選び直してください。";
    }
  }, 150);
}

modes.forEach(mode => mode.addEventListener("change", updatePreview));
backgroundColor.addEventListener("input", () => {
  modes[1].checked = true;
  updatePreview();
});

takeBackgroundPhoto.addEventListener("click", () => {
  if (saving || loadingPhoto) return;
  // Let the phone open its own camera UI. Selecting the same photo again works too.
  backgroundPhotoInput.value = "";
  backgroundPhotoInput.click();
});

backgroundPhotoInput.addEventListener("change", async () => {
  const file = backgroundPhotoInput.files?.[0];
  if (!file || saving || loadingPhoto) return;
  loadingPhoto = true;
  backgroundControls.disabled = true;
  saveEdited.disabled = true;
  downloadEdited.hidden = true;
  editedBlob = null;
  revision++;
  clearTimeout(renderTimer);
  backgroundPhotoStatus.textContent = "背景写真を準備しています…";
  try {
    if (file.type && !file.type.startsWith("image/")) throw new Error("画像ファイルを選んでください。");
    const canvas = await Artworks.photoBackground(file);
    // Keep a bounded-size photo for reopening the editor on a phone.
    const blob = await new Promise((resolve, reject) => canvas.toBlob(
      value => value ? resolve(value) : reject(new Error("背景写真を準備できませんでした。")), "image/jpeg", 0.9));
    backgroundPhotoCanvas = canvas;
    backgroundPhotoBlob = blob;
    modes[2].checked = true;
    takeBackgroundPhoto.textContent = "背景の写真を撮り直す";
    backgroundPhotoStatus.textContent = "写真を背景にしました。取り直すこともできます。";
    window.dispatchEvent(new Event("backgroundphotoready"));
  } catch (error) {
    backgroundPhotoStatus.textContent = `${error.message || "背景写真を読み込めませんでした。"} 撮り直してお試しください。`;
  } finally {
    loadingPhoto = false;
    backgroundControls.disabled = false;
    updatePreview();
  }
});
document.querySelectorAll("[data-color]").forEach(button => button.addEventListener("click", () => {
  backgroundColor.value = button.dataset.color;
  modes[1].checked = true;
  updatePreview();
}));

saveEdited.addEventListener("click", async () => {
  if (saving || loadingPhoto || !editedBlob) return;
  saving = true;
  saveEdited.disabled = true;
  backgroundControls.disabled = true;
  editorStatus.textContent = "編集した作品を保存しています…";
  if (!copyId) copyId = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  try {
    await Artworks.save({
      id: copyId, createdAt: new Date().toISOString(), count: sourceWork.count,
      blob: editedBlob, heartBlob, background: selectedBackground(), shape: sourceWork.shape || "heart",
      backgroundMode: selectedMode(), backgroundPhotoBlob,
      sourceId: sourceWork.id, journey: sourceWork.journey
    });
    saveEdited.textContent = "作品一覧に保存しました";
    editorStatus.textContent = "別の作品として保存しました。作品一覧から確認できます。";
  } catch (error) {
    editorStatus.textContent = `保存できませんでした。${Artworks.storageErrorMessage(error)}`;
    saveEdited.disabled = false;
  } finally {
    saving = false;
    backgroundControls.disabled = false;
  }
});

(async () => {
  try {
    const id = new URLSearchParams(location.search).get("id");
    if (!id) throw new Error("作品一覧の「背景を編集」から作品を選んでください。");
    sourceWork = await Artworks.get(id);
    if (!sourceWork) throw new Error("この作品は見つかりませんでした。作品一覧から選び直してください。");
    heart = await Artworks.editableShape(sourceWork);
    heartBlob = sourceWork.heartBlob || await Artworks.png(heart);
    if (sourceWork.backgroundPhotoBlob) {
      try {
        backgroundPhotoCanvas = await Artworks.photoBackground(sourceWork.backgroundPhotoBlob);
        backgroundPhotoBlob = sourceWork.backgroundPhotoBlob;
        takeBackgroundPhoto.textContent = "背景の写真を撮り直す";
      } catch (error) {
        backgroundPhotoStatus.textContent = "保存した背景写真を読み込めませんでした。撮り直してください。";
      }
    }
    if (/^#[0-9a-f]{6}$/i.test(sourceWork.background || "")) {
      backgroundColor.value = sourceWork.background;
      modes[1].checked = true;
    }
    if (sourceWork.backgroundMode === "photo") modes[2].checked = true;
    editorPanel.hidden = false;
    updatePreview();
  } catch (error) {
    editorStatus.textContent = `${error.message || "作品を開けませんでした。"} 作品一覧に戻って再度お試しください。`;
  }
})();
