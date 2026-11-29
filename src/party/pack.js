// Slice Party picture pack: the pictures for Year mode (the year's president or pop star).
// Real people and in-copyright pictures are for Jon's private party only, so they are never in this repo.
// A pack is a folder with a pack.json and the pictures it names:
//
//   { "2024": { "president": { "name": "Joe Biden", "src": "biden2021_original.jpg" },
//               "popstars": [ { "name": "Kendrick Lamar", "src": "2024-1-kendrick-lamar.png" }, … ] }, … }
//
// A pack can also hold "facts" for the Pick the year mode, one per thing (any year, any topic):
//
//   "facts": [ { "year": 2023, "topic": "sports", "answer": "Chiefs", "category": "Super Bowl winner", "kind": "logo", "src": "nfl-kc.png" }, … ]
//
// "kind" face (a cropped face circle) fills the medallion; anything else (logo, poster, meme) is shown whole.
// Topics used by Slice Party: sports, movies, memes, music, celebs. The same facts live in the shared year-facts.json.
//
// "popstars" is the year's list in rank order (the first is the year's top star); a single "popstar" entry works too.
//
// The page looks for private/pack.json (ignored by git) or ?pack=<folder url>, and "Load picture pack" lets a
// person pick the folder's files. Without a pack, Year mode throws plain silhouettes with the year on them.
// Pictures are only drawn while the "Real people" switch is on.

export function createPack() {
  const people = new Map(); // "2024:president" -> [{ name, image }], "2024:popstar" -> the year's list in rank order
  const facts = []; // { year, topic, name, category, image }
  let source = "";

  function add(json, urlOf) {
    let n = 0;
    for (const f of Array.isArray(json && json.facts) ? json.facts : []) {
      if (!f || !f.year || !f.topic || !f.answer) continue;
      const url = f.src ? urlOf(f.src) : null;
      let image = null;
      if (url) {
        image = new Image();
        image.src = url;
      }
      facts.push({ year: +f.year, topic: f.topic, name: f.answer, category: f.category || "", kind: f.kind || "", image });
      n++;
    }
    for (const [year, kinds] of Object.entries(json || {})) {
      if (!/^\d{4}$/.test(year) || !kinds || typeof kinds !== "object") continue;
      const load = (e) => {
        const url = e && e.src ? urlOf(e.src) : null;
        let image = null;
        if (url) {
          image = new Image();
          image.src = url;
        }
        return { name: (e && e.name) || "", image };
      };
      if (kinds.president) {
        people.set(year + ":president", [load(kinds.president)]);
        n++;
      }
      const stars = Array.isArray(kinds.popstars) ? kinds.popstars : kinds.popstar ? [kinds.popstar] : [];
      if (stars.length) {
        people.set(year + ":popstar", stars.map(load));
        n += stars.length;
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
    // the year's people for a kind, in rank order (one for a president), or [] when the pack has none
    list: (year, kind) => people.get(year + ":" + kind) || [],
    // facts for a topic ("any" for all), from every year
    facts: (topic) => facts.filter((f) => topic === "any" || f.topic === topic),
    get: (year, kind) => (people.get(year + ":" + kind) || [null])[0],
    size: () => [...people.values()].reduce((n, l) => n + l.length, 0) + facts.length,
    source: () => source,
  };
}
