// Slice Party picture pack: the pictures for Year mode (the year's president or pop star).
// Real people and in-copyright pictures are for Jon's private party only, so they are never in this repo.
// A pack is a folder with a pack.json and the pictures it names:
//
//   { "2024": { "president": { "name": "Joe Biden", "src": "biden2021_original.jpg" },
//               "popstar":   { "name": "…", "src": "…" } }, … }
//
// The page looks for private/pack.json (ignored by git) or ?pack=<folder url>, and "Load picture pack" lets a
// person pick the folder's files. Without a pack, Year mode throws plain silhouettes with the year on them.
// Pictures are only drawn while the "Real people" switch is on.

export function createPack() {
  const people = new Map(); // "2024:president" -> { name, image }
  let source = "";

  function add(json, urlOf) {
    let n = 0;
    for (const [year, kinds] of Object.entries(json || {})) {
      if (!/^\d{4}$/.test(year) || !kinds || typeof kinds !== "object") continue;
      for (const kind of ["president", "popstar"]) {
        const e = kinds[kind];
        if (!e) continue;
        const url = e.src ? urlOf(e.src) : null;
        let image = null;
        if (url) {
          image = new Image();
          image.src = url;
        }
        people.set(year + ":" + kind, { name: e.name || "", image });
        n++;
      }
    }
    return n;
  }

  return {
    async loadFrom(base) {
      const root = base.endsWith("/") ? base : base + "/";
      const res = await fetch(root + "pack.json", { cache: "no-cache" });
      if (!res.ok) throw new Error("no pack at " + root);
      const n = add(await res.json(), (s) => root + s);
      source = root;
      return n;
    },
    // files: a FileList or array from <input type=file multiple>
    async loadFiles(files) {
      const list = [...files];
      const byName = new Map(list.map((f) => [f.name, f]));
      const pj = byName.get("pack.json");
      if (!pj) throw new Error("pack.json is not among the files");
      const urls = new Map();
      const n = add(JSON.parse(await pj.text()), (s) => {
        const f = byName.get(s.split("/").pop());
        if (!f) return null;
        if (!urls.has(f)) urls.set(f, URL.createObjectURL(f));
        return urls.get(f);
      });
      source = "your files";
      return n;
    },
    get: (year, kind) => people.get(year + ":" + kind) || null,
    size: () => people.size,
    source: () => source,
  };
}
