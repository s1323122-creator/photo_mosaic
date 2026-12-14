const cells = document.querySelectorAll(".cell");
const completeBtn = document.getElementById("completeBtn");
const resetBtn = document.getElementById("resetBtn");
const status = document.getElementById("status");
const cameraModal = document.getElementById("cameraModal");
const cameraPreview = document.getElementById("cameraPreview");
const cameraMessage = document.getElementById("cameraMessage");
const takePhotoBtn = document.getElementById("takePhotoBtn");
const cancelCameraBtn = document.getElementById("cancelCameraBtn");
const photoCanvas = document.getElementById("photoCanvas");
const cameraGuide = document.getElementById("cameraGuide");
const completedActions = document.getElementById("completedActions");
const downloadWork = document.getElementById("downloadWork");
const completedPreview = document.getElementById("completedPreview");
const completedWalk = document.getElementById("completedWalk");
const shapeControls = document.getElementById("shapeControls");
const shapeOptions = document.getElementById("shapeOptions");
const shapeInstruction = document.getElementById("shapeInstruction");
const photoCountBadge = document.getElementById("photoCountBadge");
const cameraSessionNotice = document.getElementById("cameraSessionNotice");
const endCameraBtn = document.getElementById("endCameraBtn");
const registerOriginBtn = document.getElementById("registerOriginBtn");
const checkLocationBtn = document.getElementById("checkLocationBtn");
const originStatus = document.getElementById("originStatus");
const locationStatus = document.getElementById("locationStatus");

let game = null;
try { game = Journey.load(); } catch (error) { status.textContent = error.message; }
let photos = game?.draft.photos || Array(9).fill(null);
let selectedShape = game?.draft.shape || "circle";
let activeCells = Array(9).fill(false);
let shapeReady = false, shapeRevision = 0;
let workUrl = null, pendingWork = null;
let completed = false, savingWork = false, capturing = false, changingShape = false, locating = false;
let locationRevision = 0;
let selectedCell = null, cameraStream = null, cameraRequest = null;
let cameraSession = 0, cameraView = 0, cameraReady = false;

function busy() { return savingWork || capturing || changingShape || locating; }
function hasLiveCamera() { return cameraStream?.getVideoTracks().some(track => track.readyState === "live"); }
function shapeName(id) { return MosaicShapes.find(shape => shape.id === id)?.name || id; }

function celebrateLevelUp(result) {
  if (!result.unlocked.length) return;
  document.getElementById("levelUpNumber").textContent = `Lv.${result.level}`;
  const list = document.getElementById("levelUpShapes");
  list.replaceChildren();
  result.unlocked.forEach(id => {
    const shape = MosaicShapes.find(item => item.id === id);
    if (!shape) return;
    const item = document.createElement("li");
    const image = document.createElement("img"); image.src = shape.guide; image.alt = ""; image.width = image.height = 72;
    const name = document.createElement("strong"); name.textContent = shape.name;
    item.append(image, name); list.append(item);
  });
  AppUI.openSheet("levelUpSheet");
}

function updateCellAvailability() {
  cells.forEach((cell, index) => {
    const outside = shapeReady && !activeCells[index];
    cell.disabled = !game || !shapeReady || outside || completed || busy() || !game.draft.origin;
    cell.classList.toggle("outside-shape", outside);
    cell.setAttribute("aria-label", outside ? `${index + 1}マス目：枠外のため撮影不要` : `${index + 1}マス目：${photos[index] ? "写真を撮り直す" : "写真を撮る"}`);
  });
}

function updateControls() {
  shapeControls.disabled = !game || completed || busy();
  resetBtn.disabled = !game || busy();
  completeBtn.disabled = !game || !shapeReady || busy() || (completed && !pendingWork);
  registerOriginBtn.disabled = !game || !!game.draft.origin || completed || busy();
  checkLocationBtn.disabled = !game || !game.draft.origin || completed || busy();
  takePhotoBtn.disabled = !cameraReady || !hasLiveCamera() || cameraModal.hidden || busy() || !game?.draft.origin;
  updateCellAvailability();
}

function displaySavedPhotos() {
  cells.forEach((cell, index) => {
    cell.style.backgroundImage = photos[index] && (!shapeReady || activeCells[index]) ? `url("${photos[index]}")` : "";
  });
}

function refreshShapeOptions() {
  shapeOptions.querySelectorAll("input").forEach(radio => {
    const allowed = game && Journey.canUseShape(game, radio.value);
    radio.disabled = !allowed;
    radio.checked = radio.value === selectedShape;
    radio.closest("label").classList.toggle("locked", !allowed);
    radio.closest("label").querySelector("small").textContent = allowed
      ? (game.draft.legacyShape === radio.value && !Journey.summary(game).unlocked.includes(radio.value) ? "作りかけの作品" : "使用できます")
      : `Lv.${Journey.SHAPE_LEVEL[radio.value]}で解放`;
  });
}

function refreshOrigin() {
  originStatus.textContent = game?.draft.origin
    ? "出発地点は登録済みです。"
    : "まず、この作品の出発地点で位置を登録してください。";
  registerOriginBtn.textContent = game?.draft.origin ? "出発地点を登録済み" : "ここを出発地点に登録";
}

function adopt(state) {
  game = state;
  photos = state.draft.photos;
  selectedShape = state.draft.shape;
  refreshOrigin(); refreshShapeOptions(); displaySavedPhotos(); updateControls();
}

async function applyShape() {
  const revision = ++shapeRevision;
  shapeReady = false;
  closeCamera(); updateControls();
  const shape = MosaicShapes.find(item => item.id === selectedShape);
  document.body.style.setProperty("--shape-guide", `url("${shape.guide}")`);
  shapeInstruction.textContent = "撮影するマスを確認しています…";
  photoCountBadge.textContent = "撮影するマスを確認中";
  completedPreview.alt = `${shape.name}の形に切り抜いたおさんぽコラージュ`;
  try {
    const available = await Artworks.activeCells(shape.id);
    if (revision !== shapeRevision) return;
    activeCells = available; shapeReady = true;
    const total = activeCells.filter(Boolean).length;
    photoCountBadge.textContent = `${total}枚で完成`;
    shapeInstruction.textContent = `${total}マスから、好きなマスをタップ。`;
    displaySavedPhotos();
  } catch (error) {
    if (revision !== shapeRevision) return;
    status.textContent = `${error.message || "撮影するマスを確認できませんでした。"} 型を選び直してください。`;
    photoCountBadge.textContent = "型を選び直してください";
  } finally { if (revision === shapeRevision) updateControls(); }
}

const shapeOrder = ["circle", "triangle", "diamond", "heart", "star", "flower", "clover"];
MosaicShapes.slice().sort((a, b) => shapeOrder.indexOf(a.id) - shapeOrder.indexOf(b.id)).forEach(shape => {
  const label = document.createElement("label"); label.className = "shape-option";
  const radio = document.createElement("input");
  radio.type = "radio"; radio.name = "mosaicShape"; radio.value = shape.id;
  const image = document.createElement("img");
  image.src = shape.guide; image.alt = ""; image.width = image.height = 44;
  const name = document.createElement("span"); name.textContent = shape.name;
  label.append(radio, image, name, document.createElement("small"));
  shapeOptions.append(label);
  radio.addEventListener("change", async () => {
    if (!game || completed || busy()) return;
    changingShape = true; updateControls();
    try {
      const result = await Journey.setShape(game.draft.id, shape.id);
      adopt(result.state); await applyShape();
      status.textContent = `${shape.name}を選びました。写真と獲得済みの経験値はそのままです。`;
    } catch (error) { status.textContent = error.message; refreshShapeOptions(); }
    finally { changingShape = false; updateControls(); }
  });
});

function locationMessage(position, assessment) {
  const text = `出発地点から約${Math.floor(assessment.distance)}mです。`;
  return assessment.allowed ? `${text} 撮影できます。未獲得のマスなら${assessment.xp} EXP。`
    : `${text} あと約${Math.ceil(50 - assessment.distance)}m離れると撮影できます。`;
}

registerOriginBtn.addEventListener("click", async () => {
  if (!game || game.draft.origin || completed || busy()) return;
  const request = ++locationRevision, draftId = game.draft.id;
  locating = true; updateControls();
  locationStatus.textContent = "出発地点の位置を確認しています…";
  try {
    const position = await Journey.locate();
    if (request !== locationRevision || document.hidden) return;
    adopt((await Journey.registerOrigin(draftId, position)).state);
    locationStatus.textContent = "出発地点を登録しました。ここから50m以上離れると撮影できます。";
    status.textContent = "出発地点を登録しました。50m以上離れて撮影しよう。";
  } catch (error) { if (request === locationRevision) locationStatus.textContent = error.message; }
  finally { locating = false; updateControls(); }
});

checkLocationBtn.addEventListener("click", async () => {
  if (!game?.draft.origin || completed || busy()) return;
  const request = ++locationRevision;
  locating = true; updateControls(); locationStatus.textContent = "現在地を確認しています…";
  try {
    const position = await Journey.locate();
    if (request !== locationRevision || document.hidden) return;
    locationStatus.textContent = locationMessage(position, Journey.assess(game.draft.origin, position));
  } catch (error) { if (request === locationRevision) locationStatus.textContent = error.message; }
  finally { locating = false; updateControls(); }
});

async function getCameraStream() {
  if (hasLiveCamera()) return cameraStream;
  if (cameraRequest) return cameraRequest;
  cameraStream?.getTracks().forEach(track => track.stop()); cameraStream = null;
  const session = cameraSession;
  const request = navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false }).then(stream => {
    if (session !== cameraSession || document.hidden) { stream.getTracks().forEach(track => track.stop()); return null; }
    cameraStream = stream; cameraSessionNotice.hidden = false; return stream;
  });
  cameraRequest = request;
  try { return await request; } finally { if (cameraRequest === request) cameraRequest = null; }
}

async function openCamera(cell) {
  if (!game?.draft.origin || completed || busy() || document.hidden || cell.disabled || !shapeReady || !activeCells[Number(cell.dataset.index)]) return;
  const view = ++cameraView;
  selectedCell = cell;
  const index = Number(cell.dataset.index);
  cameraGuide.style.backgroundPosition = `${(index % 3) * 50}% ${Math.floor(index / 3) * 50}%`;
  cameraModal.hidden = false; cameraReady = false;
  cameraMessage.textContent = "カメラを準備しています…"; updateControls();
  try {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error("カメラを利用できません。HTTPSまたはlocalhostで開いてください。");
    const stream = await getCameraStream();
    if (!stream || view !== cameraView || cameraModal.hidden) return;
    cameraPreview.srcObject = stream; await cameraPreview.play();
    if (view !== cameraView || cameraModal.hidden) return;
    cameraReady = true;
    cameraMessage.textContent = "撮影ボタンを押すと現在地を確認します。出発地点から50m以上で撮影できます。";
    updateControls();
  } catch (error) {
    if (view !== cameraView || cameraModal.hidden) return;
    cameraMessage.textContent = error.name === "NotAllowedError" ? "ブラウザの設定でカメラを許可してください。" : error.message;
  }
}

function closeCamera() {
  cameraView++; cameraReady = false; cameraPreview.pause(); cameraPreview.srcObject = null;
  cameraModal.hidden = true; selectedCell = null; takePhotoBtn.disabled = true;
}
function stopCamera() {
  cameraSession++; cameraRequest = null; closeCamera();
  cameraStream?.getTracks().forEach(track => track.stop()); cameraStream = null;
  cameraSessionNotice.hidden = true;
}
cells.forEach(cell => cell.addEventListener("click", () => openCamera(cell)));
cancelCameraBtn.addEventListener("click", closeCamera);
endCameraBtn.addEventListener("click", stopCamera);

takePhotoBtn.addEventListener("click", async () => {
  if (!game || busy() || !hasLiveCamera() || !selectedCell || takePhotoBtn.disabled || !shapeReady) return;
  const index = Number(selectedCell.dataset.index);
  if (!activeCells[index]) return;
  const view = cameraView, draftId = game.draft.id, shape = selectedShape;
  capturing = true; updateControls(); cameraMessage.textContent = "撮影地点を確認しています…";
  try {
    const position = await Journey.locate();
    if (view !== cameraView || cameraModal.hidden || document.hidden) return;
    const assessment = Journey.assess(game.draft.origin, position);
    locationStatus.textContent = locationMessage(position, assessment);
    if (!assessment.allowed) throw new Error(`出発地点からあと約${Math.ceil(50 - assessment.distance)}m離れてから撮影してください。`);
    const width = cameraPreview.videoWidth, height = cameraPreview.videoHeight;
    if (!width || !height) throw new Error("カメラの準備ができるまでお待ちください。");
    const side = Math.min(width, height);
    photoCanvas.width = photoCanvas.height = Math.min(900, side);
    const context = photoCanvas.getContext("2d");
    if (!context) throw new Error("写真を作成できませんでした。");
    context.drawImage(cameraPreview, (width - side) / 2, (height - side) / 2, side, side, 0, 0, photoCanvas.width, photoCanvas.height);
    const photo = photoCanvas.toDataURL("image/jpeg", 0.82);
    const result = await Journey.capture({ draftId, shape, index, photo, position });
    adopt(result.state);
    const unlocked = result.unlocked.length ? ` Lv.${result.level}！${result.unlocked.map(shapeName).join("・")}を解放しました。` : "";
    status.textContent = `${index + 1}マス目に写真を保存しました。${result.xp ? `＋${result.xp} EXP！` : "このマスは獲得済みのため、追加の経験値はありません。"}${unlocked}`;
    closeCamera();
    celebrateLevelUp(result);
  } catch (error) {
    if (view !== cameraView || cameraModal.hidden) return;
    const message = error.name === "QuotaExceededError" ? "保存容量が不足しています。写真と経験値は追加していません。" : error.message;
    cameraMessage.textContent = status.textContent = message;
  } finally { capturing = false; updateControls(); }
});

completeBtn.addEventListener("click", async () => {
  if (!game || !shapeReady || busy() || (completed && !pendingWork)) return;
  const count = photos.filter((photo, index) => activeCells[index] && photo !== null).length;
  const total = activeCells.filter(Boolean).length;
  if (count === 0) { status.textContent = "まずは写真を1枚撮ってみましょう。"; return; }
  const snapshot = JSON.parse(JSON.stringify(game.draft));
  const visiblePhotos = photos.map((photo, index) => activeCells[index] ? photo : null);
  savingWork = completed = true; stopCamera(); updateControls();
  status.textContent = "作品を1枚の画像にして保存しています…";
  try {
    if (!pendingWork) {
      const blob = await Artworks.compose(visiblePhotos, snapshot.shape);
      pendingWork = { id: snapshot.id, createdAt: new Date().toISOString(), count, blob, shape: snapshot.shape,
        journey: { origin: snapshot.origin, shots: snapshot.shots, route: snapshot.route,
          estimatedMeters: Journey.estimatedWalk(snapshot),
          earnedXp: snapshot.shots.reduce((sum, shot) => sum + (shot?.xp || 0), 0) } };
      completedWalk.textContent = Journey.walkLabel(pendingWork.journey);
      completedWalk.title = "出発地点から撮影順に地点を直線で結んだ概算です。撮り直しも含み、帰り道は含みません。";
      completedWalk.hidden = false;
      if (workUrl) URL.revokeObjectURL(workUrl);
      workUrl = URL.createObjectURL(blob);
      downloadWork.href = completedPreview.src = workUrl; completedPreview.hidden = false;
      downloadWork.download = Artworks.filename(pendingWork); completedActions.hidden = false;
      document.body.classList.add("completed");
    }
    await Artworks.save(pendingWork); pendingWork = null;
    status.textContent = `作品を一覧に保存しました！ ${count} / ${total} マスの思い出です。経験値は次の作品にも引き継がれます。`;
    completeBtn.textContent = "作品を保存しました"; resetBtn.textContent = "新しい作品を作る";
  } catch (error) {
    status.textContent = pendingWork ? `作品一覧に保存できませんでした。${Artworks.storageErrorMessage(error)} 画像は端末に保存できます。` : error.message || "画像を作成できませんでした。";
    completeBtn.textContent = "もう一度保存する";
    if (!pendingWork) completed = false;
  } finally { savingWork = false; updateControls(); }
});

function clearFinishedPreview() {
  completed = false; pendingWork = null;
  completedWalk.hidden = true;
  if (workUrl) URL.revokeObjectURL(workUrl);
  workUrl = null; completedActions.hidden = completedPreview.hidden = true;
  downloadWork.removeAttribute("href"); completedPreview.removeAttribute("src");
  completeBtn.textContent = "作品を完成させる ↗"; resetBtn.textContent = "初めから";
  document.body.classList.remove("completed");
}

resetBtn.addEventListener("click", async () => {
  if (!game || busy()) return;
  const message = completed && !pendingWork
    ? "新しい作品を始めますか？\n保存済みの作品と経験値・レベル・解放した型は残ります。"
    : "初めからやり直しますか？\n撮影途中の写真と出発地点は削除され、元に戻せません。\n保存済みの作品と経験値・レベル・解放した型は残ります。";
  if (!window.confirm(message)) return;
  changingShape = true; stopCamera(); locationRevision++; updateControls();
  try {
    const result = await Journey.reset(game.draft.id);
    clearFinishedPreview(); adopt(result.state);
    locationStatus.textContent = "新しい作品の出発地点を登録してください。";
    await applyShape();
    status.textContent = "新しい作品を始めます。経験値・レベル・解放した型は引き継ぎました。";
  } catch (error) { status.textContent = error.message; }
  finally { changingShape = false; updateControls(); }
});

window.addEventListener("storage", event => {
  if (event.key !== Journey.KEY && event.key !== null) return;
  locationRevision++; stopCamera();
  try {
    const fresh = Journey.load();
    const changed = !game || fresh.draft.id !== game.draft.id || fresh.draft.shape !== selectedShape;
    if (changed) clearFinishedPreview();
    adopt(fresh); if (changed) applyShape();
  } catch (error) { game = null; updateControls(); status.textContent = error.message; }
});
window.addEventListener("beforeunload", stopCamera);
window.addEventListener("pagehide", () => { locationRevision++; stopCamera(); });
document.addEventListener("visibilitychange", () => { if (document.hidden) { locationRevision++; stopCamera(); } });
window.addEventListener("pageshow", event => {
  if (!event.persisted) return;
  try {
    const state = Journey.load();
    if (!game || state.draft.id !== game.draft.id || state.draft.shape !== selectedShape) clearFinishedPreview();
    adopt(state); applyShape();
  } catch (error) { status.textContent = error.message; }
});

refreshOrigin(); refreshShapeOptions(); updateControls(); displaySavedPhotos();
if (game) applyShape();
