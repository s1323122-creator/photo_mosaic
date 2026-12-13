// Completed works live separately from the current nine-photo draft.
window.Artworks = (() => {
  function resetId() {
    try { return JSON.parse(localStorage.getItem("photoMosaicPhotos"))?.resetId || null; }
    catch (_) { return null; }
  }
  const openedResetId = resetId();
  function assertNotReset() {
    if (resetId() !== openedResetId) throw new Error("アプリが初期化されました。ホームから開き直してください。");
  }
  function transact(mode, operation) {
    return new Promise((resolve, reject) => {
      let db = null;
      let transaction = null;
      let settled = false;
      const finish = (error, value) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        db?.close();
        if (error) reject(error);
        else resolve(value);
      };
      const timer = setTimeout(() => {
        finish(new Error("保存先から応答がありません。ほかのタブを閉じて再度お試しください。"));
        try { transaction?.abort(); } catch (_) { /* Already finished. */ }
      }, 15000);
      let request;
      try {
        if (!window.indexedDB) throw new DOMException("作品の保存先を利用できません。", "NotSupportedError");
        request = indexedDB.open("photoMosaicGallery", 1);
      } catch (error) {
        finish(error);
        return;
      }
      request.onupgradeneeded = () => {
        request.result.createObjectStore("works", { keyPath: "id" });
      };
      request.onerror = () => finish(request.error);
      request.onblocked = () => finish(new Error("保存先を開けませんでした。ほかのタブを閉じて再度お試しください。"));
      request.onsuccess = () => {
        db = request.result;
        if (settled) { db.close(); return; }
        db.onversionchange = () => db.close();
        try {
          transaction = db.transaction("works", mode);
          transaction.onabort = () => finish(transaction.error || new Error("保存処理が中断されました。"));
          transaction.onerror = () => { /* onabort handles the error. */ };
          const result = operation(transaction.objectStore("works"));
          transaction.oncomplete = () => finish(null, result.result);
        } catch (error) {
          finish(error);
          try { transaction?.abort(); } catch (_) { /* Already finished. */ }
        }
      };
    });
  }

  function storageErrorMessage(error) {
    const name = error?.name || "Error";
    if (name === "QuotaExceededError") return "保存容量が不足しています。端末へ画像を保存してから、不要な作品や端末の空き容量を確認してください。（QuotaExceededError）";
    if (["SecurityError", "NotSupportedError", "InvalidStateError"].includes(name)) {
      return `この開き方ではブラウザ内の保存先を利用できません。通常のSafari・Chromeで同じHTTPSのURLから開いてください。（${name}）`;
    }
    return `${error?.message || "作品の保存先にアクセスできませんでした。"}（${name}）`;
  }

  function blobToDataUrl(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    });
  }

  async function save(work) {
    assertNotReset();
    try {
      await transact("readwrite", store => { assertNotReset(); return store.put(work); });
    } catch (error) {
      // Some mobile storage implementations reject Blob values but accept strings.
      if (!["DataCloneError", "UnknownError"].includes(error?.name)) throw error;
      const dataUrl = await blobToDataUrl(work.blob);
      const { blob, heartBlob, backgroundPhotoBlob, ...metadata } = work;
      const heartDataUrl = heartBlob ? await blobToDataUrl(heartBlob) : undefined;
      const backgroundPhotoDataUrl = backgroundPhotoBlob ? await blobToDataUrl(backgroundPhotoBlob) : undefined;
      await transact("readwrite", store => {
        assertNotReset();
        return store.put({ ...metadata, dataUrl, heartDataUrl, backgroundPhotoDataUrl });
      });
    }
  }

  function restoreWork(work) {
    if (!work) return work;
    const decode = dataUrl => {
      const [header, content] = dataUrl.split(",");
      const bytes = Uint8Array.from(atob(content), char => char.charCodeAt(0));
      return new Blob([bytes], { type: header.slice(5, header.indexOf(";")) });
    };
    return {
      ...work,
      blob: work.blob || (work.dataUrl ? decode(work.dataUrl) : undefined),
      heartBlob: work.heartBlob || (work.heartDataUrl ? decode(work.heartDataUrl) : undefined),
      backgroundPhotoBlob: work.backgroundPhotoBlob || (work.backgroundPhotoDataUrl ? decode(work.backgroundPhotoDataUrl) : undefined)
    };
  }

  async function list() {
    const works = await transact("readonly", store => store.getAll());
    return works.map(restoreWork);
  }

  function loadImage(source) {
    return new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error("写真を読み込めませんでした。もう一度お試しください。"));
      image.src = source;
    });
  }

  let shapeMaskPromise = null;
  let cachedShapeId = null;

  async function createShapeMask(shape) {
    // Embed the unchanged guide so file:// pages can safely read its pixels.
    // External local-file images taint the canvas in some browsers.
    const guide = await loadImage(shape.source);
    const mask = document.createElement("canvas");
    // Limit flood-fill memory when a high-resolution guide is supplied.
    // This is also the resolution used for the final exported artwork.
    const scale = Math.min(1, 1200 / Math.max(guide.naturalWidth, guide.naturalHeight));
    const width = mask.width = Math.max(1, Math.round(guide.naturalWidth * scale));
    const height = mask.height = Math.max(1, Math.round(guide.naturalHeight * scale));
    const context = mask.getContext("2d", { willReadFrequently: true });
    if (!context) throw new Error(`${shape.name}の形を読み込めませんでした。`);
    context.drawImage(guide, 0, 0, width, height);
    const outline = context.getImageData(0, 0, width, height).data;
    const pixels = context.createImageData(width, height);
    const visited = new Uint8Array(width * height);
    const queue = new Int32Array(width * height);
    const center = Math.floor(height / 2) * width + Math.floor(width / 2);
    let head = 0;
    let tail = 1;
    queue[0] = center;
    visited[center] = 1;
    if (outline[center * 4 + 3] >= 128) throw new Error(`${shape.name}の内側を判定できませんでした。`);
    // Fill only the transparent region enclosed by the original guide.
    // The guide's outside and its dark border are excluded from the photos.
    while (head < tail) {
      const position = queue[head++];
      const x = position % width;
      const y = Math.floor(position / width);
      if (x === 0 || y === 0 || x === width - 1 || y === height - 1) {
        throw new Error(`${shape.name}の枠が閉じていないため切り抜けませんでした。`);
      }
      pixels.data[position * 4 + 3] = 255 - outline[position * 4 + 3];
      for (const next of [position - 1, position + 1, position - width, position + width]) {
        if (visited[next]) continue;
        visited[next] = 1;
        const alpha = outline[next * 4 + 3];
        if (alpha < 128) queue[tail++] = next;
        else pixels.data[next * 4 + 3] = 255 - alpha;
      }
    }
    context.putImageData(pixels, 0, 0);
    return mask;
  }

  function getShapeMask(shapeId = "heart") {
    const shape = MosaicShapes.find(item => item.id === shapeId);
    if (!shape) return Promise.reject(new Error("選択した形が見つかりません。形を選び直してください。"));
    if (!shapeMaskPromise || cachedShapeId !== shapeId) {
      cachedShapeId = shapeId;
      const promise = createShapeMask(shape).catch(error => {
        if (shapeMaskPromise === promise) shapeMaskPromise = null;
        throw error;
      });
      shapeMaskPromise = promise;
    }
    return shapeMaskPromise;
  }

  async function activeCells(shapeId = "heart") {
    // Measure the exact same mask and 3x3 layout used by compose().
    const mask = await getShapeMask(shapeId);
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 1200;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) throw new Error("撮影するマスを判定できませんでした。");
    context.drawImage(mask, 0, 0, 1200, 1200);
    const pixels = context.getImageData(0, 0, 1200, 1200).data;
    const active = Array(9).fill(false);
    for (let y = 0; y < 1200; y++) {
      for (let x = 0; x < 1200; x++) {
        // Ignore faint antialiasing outside the actual shape.
        if (pixels[(y * 1200 + x) * 4 + 3] >= 128) {
          active[Math.floor(y / 400) * 3 + Math.floor(x / 400)] = true;
        }
      }
    }
    return active;
  }

  async function compose(photos, shapeId = "heart") {
    const mask = await getShapeMask(shapeId);
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 1200;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("画像を作成できませんでした。");
    context.fillStyle = "#f0f5e9";
    context.fillRect(0, 0, 1200, 1200);
    // Decode one photo at a time to avoid holding nine full camera images in memory.
    for (let index = 0; index < photos.length; index++) {
      if (!photos[index]) continue;
      let image;
      try {
        image = await loadImage(photos[index]);
      } catch (error) {
        throw new Error(`${index + 1}マス目の写真を読み込めませんでした。このマスを撮り直してお試しください。`);
      }
      // Match the centered, cover-sized photos shown in the grid.
      const side = Math.min(image.naturalWidth, image.naturalHeight);
      context.drawImage(image,
        (image.naturalWidth - side) / 2, (image.naturalHeight - side) / 2, side, side,
        (index % 3) * 400, Math.floor(index / 3) * 400, 400, 400);
      image.src = "";
    }
    context.globalCompositeOperation = "destination-in";
    context.drawImage(mask, 0, 0, canvas.width, canvas.height);
    context.globalCompositeOperation = "source-over";
    return new Promise((resolve, reject) => canvas.toBlob(
      blob => blob ? resolve(blob) : reject(new Error("画像を作成できませんでした。")),
      "image/png"));
  }

  async function editableShape(work) {
    const url = URL.createObjectURL(work.heartBlob || work.blob);
    try {
      const image = await loadImage(url);
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 1200;
      const context = canvas.getContext("2d");
      if (!context) throw new Error("編集用の画像を作成できませんでした。");
      context.drawImage(image, 0, 0, 1200, 1200);
      // Keep the original transparent heart for subsequent edits, even after
      // a background is baked into the downloadable PNG.
      if (!work.heartBlob && !MosaicShapes.some(item => item.id === work.shape)) {
        context.globalCompositeOperation = "destination-in";
        context.drawImage(await getShapeMask(work.shape || "heart"), 0, 0, 1200, 1200);
        context.globalCompositeOperation = "source-over";
      }
      return canvas;
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  async function photoBackground(blob) {
    const url = URL.createObjectURL(blob);
    try {
      const image = await loadImage(url);
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 1200;
      const context = canvas.getContext("2d");
      if (!context) throw new Error("背景写真を準備できませんでした。");
      const side = Math.min(image.naturalWidth, image.naturalHeight);
      if (!side) throw new Error("背景写真のサイズを確認できませんでした。");
      context.drawImage(image,
        (image.naturalWidth - side) / 2, (image.naturalHeight - side) / 2, side, side,
        0, 0, 1200, 1200);
      return canvas;
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  function renderBackground(heart, color, canvas = document.createElement("canvas"), photo = null) {
    canvas.width = heart.width;
    canvas.height = heart.height;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("背景を描画できませんでした。");
    if (photo) {
      context.drawImage(photo, 0, 0, canvas.width, canvas.height);
    } else if (color !== null) {
      if (!/^#[0-9a-f]{6}$/i.test(color)) throw new Error("背景色を選び直してください。");
      context.fillStyle = color;
      context.fillRect(0, 0, canvas.width, canvas.height);
    }
    context.drawImage(heart, 0, 0);
    return canvas;
  }

  function png(canvas) {
    return new Promise((resolve, reject) => canvas.toBlob(
      blob => blob ? resolve(blob) : reject(new Error("PNG画像を作成できませんでした。")), "image/png"));
  }

  function filename(work) {
    const extension = work.blob.type === "image/png" ? "png" : "jpg";
    return `photo-mosaic-${work.id}.${extension}`;
  }
  return {
    compose,
    activeCells,
    editableShape,
    editableHeart: editableShape,
    renderBackground,
    photoBackground,
    png,
    get: async id => restoreWork(await transact("readonly", store => store.get(id))),
    filename,
    save,
    storageErrorMessage,
    remove: id => transact("readwrite", store => store.delete(id)),
    clearAll: () => transact("readwrite", store => store.clear()),
    list
  };
})();
