// Growth and the current photo draft share one atomic localStorage record.
// This prevents a saved reward from becoming detached from its photo/claim flag.
window.Journey = (() => {
  const KEY = "photoMosaicPhotos";
  const LEVEL_XP = [0, 100, 250, 450, 700];
  const SHAPE_LEVEL = { circle: 1, triangle: 1, diamond: 1, heart: 2, star: 3, flower: 4, clover: 5 };
  const MAX_ACCURACY = 100;
  const ORIGIN_MAX_ACCURACY = 25;
  const RADIUS = 6371000;

  function id() {
    return globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  }

  function newDraft() {
    return { id: id(), shape: "circle", origin: null, route: [], routeComplete: true, photos: Array(9).fill(null), shots: Array(9).fill(null), claimed: Array(9).fill(false), legacyShape: null };
  }

  function level(xp) {
    let result = 1;
    LEVEL_XP.forEach((threshold, index) => { if (xp >= threshold) result = index + 1; });
    return result;
  }

  function summary(state = load()) {
    const currentLevel = level(state.xp);
    const next = LEVEL_XP[currentLevel];
    const floor = LEVEL_XP[currentLevel - 1];
    return {
      xp: state.xp, level: currentLevel,
      nextXp: next ?? null,
      remaining: next == null ? 0 : next - state.xp,
      progress: next == null ? 1 : (state.xp - floor) / (next - floor),
      unlocked: Object.keys(SHAPE_LEVEL).filter(shape => SHAPE_LEVEL[shape] <= currentLevel)
    };
  }

  function canUseShape(state, shape) {
    return (SHAPE_LEVEL[shape] || Infinity) <= level(state.xp) || state.draft.legacyShape === shape;
  }

  function emit() { window.dispatchEvent(new Event("journeychange")); }

  function write(state) {
    // setItem either succeeds in full or leaves the previous record intact.
    localStorage.setItem(KEY, JSON.stringify(state));
    emit();
    return state;
  }

  function load() {
    let parsed;
    try {
      const stored = localStorage.getItem(KEY);
      parsed = stored ? JSON.parse(stored) : null;
    } catch (error) {
      throw new Error("保存データを読み込めませんでした。ブラウザの保存設定を確認してください。");
    }
    if (parsed?.version === 2) {
      const draft = parsed.draft;
      if (!Number.isSafeInteger(parsed.xp) || parsed.xp < 0 || !draft?.id ||
          !Array.isArray(draft.photos) || draft.photos.length !== 9 ||
          !Array.isArray(draft.claimed) || draft.claimed.length !== 9 ||
          !Array.isArray(draft.shots) || draft.shots.length !== 9 ||
          !MosaicShapes.some(shape => shape.id === draft.shape)) {
        throw new Error("保存データの形式を確認できませんでした。データは消さずに保持しています。");
      }
      return parsed;
    }
    const state = { version: 2, xp: 0, draft: newDraft() };
    const oldPhotos = Array.isArray(parsed) ? parsed : parsed?.photos;
    if (Array.isArray(oldPhotos) && oldPhotos.length === 9) {
      state.draft.photos = oldPhotos.map(photo => typeof photo === "string" && photo.startsWith("data:image/") ? photo : null);
      // Existing photos can still be finished/edited, but earn no retroactive XP.
      state.draft.claimed = state.draft.photos.map(Boolean);
      if (MosaicShapes.some(shape => shape.id === parsed?.shape)) state.draft.shape = parsed.shape;
      else if (Array.isArray(parsed)) state.draft.shape = "heart";
      if (state.draft.photos.some(Boolean)) {
        state.draft.legacyShape = state.draft.shape;
        state.draft.routeComplete = false;
      }
      else if (!canUseShape(state, state.draft.shape)) state.draft.shape = "circle";
    } else if (parsed !== null) {
      throw new Error("保存データの形式を確認できませんでした。データは消さずに保持しています。");
    }
    // Migration is written back to the same key, without duplicating old photos.
    localStorage.setItem(KEY, JSON.stringify(state));
    return state;
  }

  async function mutate(expectedId, operation) {
    const commit = () => {
      const state = load();
      if (state.draft.id !== expectedId) throw new Error("別の画面で作品が切り替わりました。ページを再読み込みしてください。");
      const result = operation(state);
      write(state);
      return { state, ...result };
    };
    // Serialize writes from multiple tabs when supported; there are no awaits
    // between read and write in the fallback path.
    return navigator.locks?.request ? navigator.locks.request("photo-mosaic-journey", commit) : commit();
  }

  async function resetApp(clearWorks) {
    const reset = async () => {
      // Do not touch unrelated website data. A fresh draft ID invalidates any
      // pending capture, and resetId prevents old editors from saving again.
      const previous = localStorage.getItem(KEY);
      const state = { version: 2, xp: 0, resetId: id(), draft: newDraft() };
      localStorage.setItem(KEY, JSON.stringify(state));
      try {
        await clearWorks();
      } catch (error) {
        try {
          if (previous === null) localStorage.removeItem(KEY);
          else localStorage.setItem(KEY, previous);
        } catch (restoreError) {
          emit();
          throw new Error("初期化を完了できず、成長データの復元にも失敗しました。作品一覧と成長データの状態を確認してください。");
        }
        emit();
        throw error;
      }
      emit();
      return state;
    };
    return navigator.locks?.request ? navigator.locks.request("photo-mosaic-journey", reset) : reset();
  }

  function validPoint(point) {
    return point && Number.isFinite(point.latitude) && Math.abs(point.latitude) <= 90 &&
      Number.isFinite(point.longitude) && Math.abs(point.longitude) <= 180 &&
      Number.isFinite(point.accuracy) && point.accuracy >= 0;
  }

  function checkPosition(position, fresh = true, maxAccuracy = MAX_ACCURACY) {
    if (!validPoint(position)) throw new Error("現在地を確認できませんでした。もう一度お試しください。");
    if (position.accuracy > maxAccuracy) throw new Error("現在地を正確に確認できませんでした。窓際や屋外など、位置を確認しやすい場所で再度お試しください。");
    if (fresh && (!Number.isFinite(position.timestamp) || Date.now() - position.timestamp > 20000 || position.timestamp - Date.now() > 5000)) {
      throw new Error("位置情報が古いため、現在地をもう一度確認してください。");
    }
    return position;
  }

  function distance(a, b) {
    if (!validPoint(a) || !validPoint(b)) throw new Error("出発地点または現在地を確認できませんでした。");
    const rad = degrees => degrees * Math.PI / 180;
    const lat = rad(b.latitude - a.latitude), lon = rad(b.longitude - a.longitude);
    const h = Math.sin(lat / 2) ** 2 + Math.cos(rad(a.latitude)) * Math.cos(rad(b.latitude)) * Math.sin(lon / 2) ** 2;
    return 2 * RADIUS * Math.asin(Math.sqrt(Math.min(1, Math.max(0, h))));
  }

  function reward(meters) {
    if (meters < 50) return 0;
    if (meters < 100) return 10;
    if (meters < 200) return 15;
    if (meters < 500) return 20;
    return 30;
  }

  // Record successful captures in commit order, including retakes. No GPS
  // tracking between captures: this is a straight-line estimate, not a route log.
  function estimatedWalk(draft) {
    if (!draft.routeComplete || !validPoint(draft.origin) || !draft.route?.length) return null;
    let previous = draft.origin, meters = 0;
    for (const point of draft.route) {
      if (!validPoint(point)) return null;
      meters += distance(previous, point);
      previous = point;
    }
    return meters;
  }

  function walkLabel(journey) {
    const meters = journey?.estimatedMeters;
    if (!Number.isFinite(meters) || meters < 0) return "推定おさんぽ距離：記録なし";
    const rounded = Math.round(meters / 10) * 10;
    return `推定おさんぽ距離：約${rounded < 1000 ? `${rounded}m` : `${(rounded / 1000).toFixed(1)}km`}`;
  }

  function assess(origin, position) {
    if (!origin) throw new Error("この作品の出発地点を先に登録してください。");
    checkPosition(position);
    const meters = distance(origin, position);
    return { distance: meters, allowed: meters >= 50, xp: reward(meters) };
  }

  function locate() {
    return new Promise((resolve, reject) => {
      if (!navigator.geolocation) return reject(new Error("このブラウザでは位置情報を取得できません。HTTPSのURLから開いてください。"));
      navigator.geolocation.getCurrentPosition(result => {
        try {
          const point = { latitude: result.coords.latitude, longitude: result.coords.longitude, accuracy: result.coords.accuracy, timestamp: result.timestamp };
          resolve(checkPosition(point));
        } catch (error) { reject(error); }
      }, error => {
        const messages = {
          1: "位置情報が許可されていません。ブラウザと端末の設定で位置情報を許可してください。",
          2: "現在地を正確に確認できませんでした。窓際や屋外など、位置を確認しやすい場所で再度お試しください。",
          3: "現在地の取得に時間がかかっています。もう一度お試しください。"
        };
        reject(new Error(messages[error.code] || "現在地を取得できませんでした。"));
      }, { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 });
    });
  }

  return {
    KEY, LEVEL_XP, SHAPE_LEVEL, MAX_ACCURACY, ORIGIN_MAX_ACCURACY, load, summary, canUseShape, distance, reward, assess, locate, resetApp, estimatedWalk, walkLabel,
    setShape: (draftId, shape) => mutate(draftId, state => {
      if (!MosaicShapes.some(item => item.id === shape) || !canUseShape(state, shape)) throw new Error("この型はまだ解放されていません。");
      state.draft.shape = shape;
    }),
    registerOrigin: (draftId, position) => mutate(draftId, state => {
      if (state.draft.origin) throw new Error("この作品の出発地点は登録済みです。新しい作品を始めるときに登録し直せます。");
      state.draft.origin = checkPosition(position, true, ORIGIN_MAX_ACCURACY);
    }),
    capture: ({ draftId, shape, index, photo, position }) => mutate(draftId, state => {
      if (!Number.isInteger(index) || index < 0 || index > 8 || typeof photo !== "string" || !photo.startsWith("data:image/")) throw new Error("撮影した写真を確認できませんでした。");
      if (shape !== state.draft.shape || !canUseShape(state, shape)) throw new Error("作品の型が変わりました。マスを選び直してください。");
      const result = assess(state.draft.origin, position);
      if (!result.allowed) throw new Error(`出発地点から約${Math.floor(result.distance)}mです。あと約${Math.ceil(50 - result.distance)}m離れてから撮影してください。`);
      const before = summary(state);
      const xp = state.draft.claimed[index] ? 0 : result.xp;
      if (!Array.isArray(state.draft.route)) {
        state.draft.route = [];
        state.draft.routeComplete = !state.draft.photos.some(Boolean);
      }
      const point = { latitude: position.latitude, longitude: position.longitude, accuracy: position.accuracy, timestamp: position.timestamp };
      state.draft.route.push(point);
      state.draft.photos[index] = photo;
      state.draft.claimed[index] = true;
      state.draft.shots[index] = { position: point, distance: result.distance, accuracy: position.accuracy, takenAt: position.timestamp,
        xp: (state.draft.shots[index]?.xp || 0) + xp };
      state.xp += xp;
      const after = summary(state);
      return { xp, distance: result.distance, level: after.level, unlocked: after.unlocked.filter(shapeId => !before.unlocked.includes(shapeId)) };
    }),
    reset: draftId => mutate(draftId, state => { state.draft = newDraft(); })
  };
})();
