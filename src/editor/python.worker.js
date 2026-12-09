const indexURL = "https://cdn.jsdelivr.net/pyodide/v0.28.3/full/";
const moduleURL = indexURL + "pyodide.mjs";

self.onmessage = async ({ data: { code, name } }) => {
  try {
    const { loadPyodide } = await import(/* @vite-ignore */ moduleURL);
    const python = await loadPyodide({ indexURL });
    let remainingOutput = 20_000;
    function write(line) {
      if (remainingOutput <= 0) return;
      const text = (line + "\n").slice(0, remainingOutput);
      remainingOutput -= text.length;
      self.postMessage({ type: "output", text });
    }
    python.setStdout({ batched: write });
    python.setStderr({ batched: write });
    self.postMessage({ type: "ready" });
    const result = await python.runPythonAsync(code, { filename: name });
    result?.destroy?.();
    self.postMessage({ type: "done" });
  } catch (error) {
    self.postMessage({ type: "error", text: String(error) });
  }
};
