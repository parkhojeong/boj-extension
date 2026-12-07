// The problem this submit page is for: its id (from /submit/<id>) and its problem page.
BOJ.problem = (() => {
  const id = location.pathname.split('/')[2];
  const valid = /^\d+$/.test(id);

  // The problem page, fetched once and shared by the side panel and the example runner.
  // Resolves to { ok, status, doc }; a failed fetch is retried on the next call.
  let page = null;
  function load() {
    page ??= fetch(`/problem/${id}`, { credentials: 'include' }).then(async (res) => ({
      ok: res.ok,
      status: res.status,
      doc: new DOMParser().parseFromString(await res.text(), 'text/html'),
    })).catch((e) => {
      page = null;
      throw e;
    });
    return page;
  }

  // The problem's examples: [{ input, output }].
  async function samples() {
    const { doc } = await load();
    const list = [];
    for (let i = 1; ; i++) {
      const input = doc.getElementById(`sample-input-${i}`);
      const output = doc.getElementById(`sample-output-${i}`);
      if (!input || !output) break;
      list.push({ input: input.textContent, output: output.textContent });
    }
    return list;
  }

  return { id, valid, load, samples };
})();
