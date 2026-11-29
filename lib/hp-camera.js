// Copied from jonashw/jons-house-party apps/web/public/toys/hp-camera.js. Change it there first, then copy it here.
// ---------- HPCamera: one shared camera source for the Wall Controller and every toy ----------
// Picks any camera by name (built-in, USB webcam, phone front/back), remembers the choice,
// mirrors, asks for 720p by default, and tells you when the camera goes away (unplugged).
// Nothing is recorded or sent anywhere. Needs a secure page (https or localhost):
// the House Party app works, the claude.ai artifact frame refuses cameras.
//
//   HPCamera.supported()                 -> true if this page may ask for a camera at all
//   await HPCamera.list()                -> [{ id, label, facing }]  (labels appear after the first grant)
//   await HPCamera.start(opts)           -> { video, stream, id, label, mirror }
//        opts: { video, id, facing: 'user'|'environment', width: 1280, height: 720, fps: 30 }
//        no id/facing -> the remembered camera, else the first one the browser offers
//   HPCamera.stop()                      -> stops the tracks, keeps the remembered choice
//   HPCamera.current()                   -> { id, label, mirror } or null
//   HPCamera.setMirror(bool) / mirror()  -> remembered; default on, off for back cameras
//   HPCamera.onChange(fn)                -> fn({ kind: 'started'|'stopped'|'lost'|'devices', ... }); returns an unsubscribe
//   HPCamera.message(err)                -> a plain sentence for a failed start
(function () {
  const KEY = "hp-camera";
  const md = navigator.mediaDevices;
  let stream = null,
    cur = null,
    vid = null;
  const subs = new Set();
  const emit = (e) =>
    subs.forEach((f) => {
      try {
        f(e);
      } catch {
        // a listener failing must not stop the others
      }
    });

  const load = () => {
    try {
      return JSON.parse(localStorage.getItem(KEY)) || {};
    } catch {
      return {};
    }
  };
  const save = (s) => {
    try {
      localStorage.setItem(KEY, JSON.stringify(Object.assign(load(), s)));
    } catch {
      // storage can be unavailable (private window); the camera still works
    }
  };

  const guessFacing = (label) =>
    /back|rear|environment/i.test(label) ? "environment" : /front|user|facetime|built-in|integrated/i.test(label) ? "user" : "";

  function supported() {
    return !!(md && md.getUserMedia) && window.isSecureContext !== false;
  }

  async function list() {
    if (!md || !md.enumerateDevices) return [];
    const all = await md.enumerateDevices();
    return all
      .filter((d) => d.kind === "videoinput")
      .map((d, i) => ({ id: d.deviceId, label: d.label || "Camera " + (i + 1), facing: guessFacing(d.label) }));
  }

  function stop() {
    if (stream) {
      stream.getTracks().forEach((t) => {
        t.onended = null;
        t.stop();
      });
      stream = null;
    }
    if (vid) vid.srcObject = null;
    if (cur) {
      cur = null;
      emit({ kind: "stopped" });
    }
  }

  async function start(opts) {
    opts = opts || {};
    if (!supported()) throw Object.assign(new Error("insecure"), { name: "NotAllowedError", hpInsecure: true });
    const mem = load();
    const id = opts.id || (!opts.facing && mem.id) || "";
    const size = { width: { ideal: opts.width || 1280 }, height: { ideal: opts.height || 720 }, frameRate: { ideal: opts.fps || 30 } };
    const want = id ? Object.assign({ deviceId: { exact: id } }, size) : Object.assign({ facingMode: opts.facing || "user" }, size);
    stop();
    let s;
    try {
      s = await md.getUserMedia({ video: want, audio: false });
    } catch (err) {
      // The remembered camera is gone (unplugged): fall back to any camera rather than failing.
      if (id && !opts.id && (err.name === "OverconstrainedError" || err.name === "NotFoundError"))
        s = await md.getUserMedia({ video: size, audio: false });
      else throw err;
    }
    stream = s;
    const track = s.getVideoTracks()[0],
      st = track.getSettings ? track.getSettings() : {};
    const label = track.label || "Camera";
    const facing = st.facingMode || guessFacing(label);
    const realId = st.deviceId || id;
    const mirrors = mem.mirrors || {};
    const mirror = realId in mirrors ? mirrors[realId] : facing !== "environment";
    cur = { id: realId, label, mirror, width: st.width, height: st.height };
    save({ id: realId });
    track.onended = () => {
      const was = cur;
      stream = null;
      cur = null;
      emit({ kind: "lost", was });
    };
    vid = opts.video || vid || Object.assign(document.createElement("video"), { muted: true, playsInline: true });
    vid.muted = true;
    vid.playsInline = true;
    vid.setAttribute("playsinline", "");
    vid.removeAttribute("src");
    vid.srcObject = s;
    await vid.play().catch(() => {});
    emit(Object.assign({ kind: "started" }, cur));
    return Object.assign({ video: vid, stream: s }, cur);
  }

  function setMirror(on) {
    if (!cur) return;
    cur.mirror = !!on;
    const m = load().mirrors || {};
    m[cur.id] = cur.mirror;
    save({ mirrors: m });
    emit(Object.assign({ kind: "started" }, cur));
  }

  function message(err) {
    if (!err) return "";
    if (err.hpInsecure || !supported()) return "This page can't use a camera. Open it from the House Party app instead.";
    if (err.name === "NotAllowedError") return "Camera permission was turned down. Allow it in the browser's site settings.";
    if (err.name === "NotFoundError" || err.name === "OverconstrainedError") return "No camera found. Plug in the webcam and try again.";
    if (err.name === "NotReadableError") return "Another app is using that camera.";
    return "The camera could not start: " + (err.message || err.name);
  }

  if (md && md.addEventListener) md.addEventListener("devicechange", () => emit({ kind: "devices" }));

  window.HPCamera = {
    supported,
    list,
    start,
    stop,
    setMirror,
    message,
    current: () => cur && Object.assign({}, cur),
    mirror: () => !!(cur && cur.mirror),
    onChange: (fn) => {
      subs.add(fn);
      return () => subs.delete(fn);
    },
  };
})();
