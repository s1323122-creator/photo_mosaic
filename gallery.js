const galleryList = document.getElementById("galleryList");
const galleryStatus = document.getElementById("galleryStatus");
const emptyGallery = document.getElementById("emptyGallery");
const retryGallery = document.getElementById("retryGallery");
const workSheet = document.getElementById("workSheet");
const workSheetContent = document.getElementById("workSheetContent");
let openedWork = null;
function restoreWorkActions() {
  if (openedWork?.card.isConnected) openedWork.details.append(openedWork.actions);
  openedWork = null;
}
workSheet.addEventListener("close", restoreWorkActions);
let galleryUrls = [];
let loading = false;
let deleting = false;

async function showGallery() {
  if (loading || deleting) return;
  loading = true;
  retryGallery.hidden = true;
  emptyGallery.hidden = true;
  galleryStatus.textContent = "作品を読み込んでいます…";
  try {
    const works = await Artworks.list();
    works.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    AppUI.closeSheet(workSheet);
    restoreWorkActions();
    galleryList.replaceChildren();
    galleryUrls.forEach(url => URL.revokeObjectURL(url));
    galleryUrls = [];
    works.forEach(work => {
      const card = document.createElement("article");
      card.className = "work-card";
      const url = URL.createObjectURL(work.blob);
      galleryUrls.push(url);
      const date = new Date(work.createdAt).toLocaleString("ja-JP", {
        year: "numeric", month: "long", day: "numeric", hour: "2-digit", minute: "2-digit"
      });
      const image = document.createElement("img");
      image.src = url;
      image.alt = `${date}のおさんぽコラージュ`;
      image.width = image.height = 1200;
      image.loading = "lazy";
      const open = document.createElement("button");
      open.type = "button";
      open.className = "work-open";
      open.setAttribute("aria-label", `${date}の作品を開く`);
      open.append(image);
      const details = document.createElement("div");
      details.className = "work-details";
      const title = document.createElement("h2");
      title.textContent = "おさんぽの思い出";
      const time = document.createElement("time");
      time.dateTime = work.createdAt;
      time.textContent = new Date(work.createdAt).toLocaleDateString("ja-JP", { year: "numeric", month: "short", day: "numeric" });
      const count = document.createElement("p");
      const shapeName = MosaicShapes.find(shape => shape.id === work.shape)?.name;
      count.textContent = `${shapeName ? `${shapeName} · ` : ""}${work.count}枚の写真`;
      const download = document.createElement("a");
      download.href = url;
      download.download = Artworks.filename(work);
      download.className = "secondary-link";
      download.textContent = "画像を保存";
      download.setAttribute("aria-label", `${date}の作品の画像を保存`);
      const edit = document.createElement("a");
      edit.href = `editor.html?id=${encodeURIComponent(work.id)}`;
      edit.className = "secondary-link";
      edit.textContent = "背景を編集";
      edit.setAttribute("aria-label", `${date}の作品の背景を編集`);
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "secondary-link delete-work";
      remove.textContent = "作品を削除";
      remove.setAttribute("aria-label", `${date}の作品を削除`);
      remove.addEventListener("click", async () => {
        if (loading || deleting) return;
        if (!window.confirm(`${date}の作品を削除しますか？\n削除した作品は元に戻せません。端末に保存した画像は残ります。`)) return;
        deleting = true;
        remove.disabled = true;
        remove.textContent = "削除しています…";
        try {
          await Artworks.remove(work.id);
          const nextFocus = card.nextElementSibling?.querySelector(".work-open")
            || card.previousElementSibling?.querySelector(".work-open");
          card.remove();
          if (openedWork?.card === card) AppUI.closeSheet(workSheet);
          URL.revokeObjectURL(url);
          galleryUrls = galleryUrls.filter(item => item !== url);
          const remaining = galleryList.children.length;
          emptyGallery.hidden = remaining !== 0;
          galleryStatus.textContent = remaining
            ? `作品を削除しました。${remaining}作品の思い出が集まっています。`
            : "作品を削除しました。まだ作品がありません。";
          (nextFocus || emptyGallery.querySelector("a")).focus();
        } catch (error) {
          console.error(error);
          galleryStatus.textContent = "作品を削除できませんでした。もう一度お試しください。";
          const sheetStatus = workSheetContent.querySelector("[role=status]");
          if (sheetStatus) sheetStatus.textContent = galleryStatus.textContent;
          remove.disabled = false;
          remove.textContent = "作品を削除";
        } finally {
          deleting = false;
        }
      });
      const actions = document.createElement("div");
      actions.className = "work-actions";
      actions.append(download, edit, remove);
      details.append(title, time, count, actions);
      open.addEventListener("click", () => {
        if (loading || deleting) return;
        restoreWorkActions();
        const preview = image.cloneNode(); preview.loading = "eager"; preview.className = "work-sheet-preview";
        const stamp = document.createElement("p"); stamp.className = "work-sheet-date"; stamp.textContent = date;
        const sheetStatus = document.createElement("p"); sheetStatus.className = "status"; sheetStatus.setAttribute("role", "status");
        const walk = document.createElement("p"); walk.className = "walk-summary";
        walk.textContent = Journey.walkLabel(work.journey);
        const walkNote = document.createElement("p"); walkNote.className = "walk-note";
        walkNote.textContent = Number.isFinite(work.journey?.estimatedMeters)
          ? "出発地点から撮影順に地点を直線で結んだ概算です。撮り直しも含み、帰り道は含みません。"
          : "撮影地点の記録を始める前の作品は、距離を計算できません。";
        workSheetContent.replaceChildren(preview, stamp, count.cloneNode(true), walk, walkNote, actions, sheetStatus);
        openedWork = { card, details, actions };
        AppUI.openSheet(workSheet);
      });
      card.append(open, details);
      galleryList.append(card);
    });
    emptyGallery.hidden = works.length !== 0;
    galleryStatus.textContent = works.length ? `${works.length}作品の思い出が集まりました。` : "まだ作品がありません。";
  } catch (error) {
    console.error(error);
    galleryStatus.textContent = `作品を読み込めませんでした。${Artworks.storageErrorMessage(error)}`;
    retryGallery.hidden = false;
  } finally {
    loading = false;
  }
}

retryGallery.addEventListener("click", showGallery);
// Refresh on return from another page, including the browser's back cache.
window.addEventListener("pageshow", showGallery);
