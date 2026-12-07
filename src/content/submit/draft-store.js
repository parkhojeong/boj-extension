// Saved drafts of this problem's code.
//
// Storage: chrome.storage.local "drafts:<problem id>" = newest-first list of entries
// { session, code, at, kind?, note? }. Two kinds of entries share the list:
//  - autosave: one per page visit (session), replaced as you type (MAX_DRAFTS kept), so
//    typing on a page that opened with other code never overwrites an older draft
//  - run snapshot (kind 'run'): taken on every 예제 실행, never replaced by typing (MAX_RUNS kept)
BOJ.draftStore = (() => {
  const { id } = BOJ.problem;
  const key = `drafts:${id}`;
  const legacyKey = `draft:${id}`; // single draft saved by the first version
  const MAX_DRAFTS = 5;
  const MAX_RUNS = 10;
  const session = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  async function load() {
    const stored = await chrome.storage.local.get([key, legacyKey]);
    let drafts = stored[key] ?? [];
    const legacy = stored[legacyKey];
    if (legacy && !drafts.length) drafts = [{ session: 'legacy', ...legacy }];
    return drafts;
  }

  const listeners = [];
  // fn(count, at) after every save: how many entries are kept, when the last was saved.
  const onSaved = (fn) => listeners.push(fn);

  let saving = Promise.resolve();
  // save({ code }) autosaves this visit's entry; save({ code, kind: 'run', note }) adds a snapshot.
  function save(fields) {
    const entry = { session, at: Date.now(), ...fields };
    // Serialize read-modify-write so an autosave and a snapshot can't clobber each other.
    saving = saving.then(async () => {
      const isRun = entry.kind === 'run';
      let list = (await load()).filter((d) => (isRun
        ? !(d.kind === 'run' && d.code === entry.code)
        : d.kind === 'run' || (d.session !== session && d.code !== entry.code)));
      list.unshift(entry);
      const runs = list.filter((d) => d.kind === 'run').slice(0, MAX_RUNS);
      const autos = list.filter((d) => d.kind !== 'run').slice(0, MAX_DRAFTS);
      list = [...runs, ...autos].sort((a, b) => b.at - a.at);
      await chrome.storage.local.set({ [key]: list });
      await chrome.storage.local.remove(legacyKey);
      for (const fn of listeners) fn(list.length, entry.at);
    });
    return saving;
  }

  return { session, load, save, onSaved };
})();
