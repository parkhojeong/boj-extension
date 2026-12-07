// 📚 문제집 window (every BOJ page): per group, a live view of that group's workbooks.
// This file: its chrome.storage.local access. Keys used by the workbook modules:
//   "groups"            = { [gid]: { gid, name, addedAt } }                       (groups.js)
//   "groupCache"        = { [gid]: { at, workbooks: [{ href, title }], groupName } } (sources.js)
//   "workbookCache"     = { [href]: { at, problems, children } }                  (sources.js)
//   "myResults"         = { at, user, ac: [], partial: [], wa: [] }               (results.js)
//   "collapsed"         = { [section key]: true }                                 (widgets.js)
//   "expandedWorkbooks" = { [href]: true }                                        (workbook-row.js)
BOJ.workbook = {
  get: async (key, fallback) => (await chrome.storage.local.get(key))[key] ?? fallback,
  set: (key, value) => chrome.storage.local.set({ [key]: value }),
};
