import { editorIcon } from "../icons.js";

export function createPythonRunner({ button, panel, output, status, close, getFile }) {
  let worker = null;
  let bytes = 0;

  function append(text) {
    const limit = 20_000;
    if (bytes >= limit) return;
    output.append(document.createTextNode(text.slice(0, limit - bytes)));
    bytes += text.length;
    if (bytes >= limit) output.append("\n[Output truncated]\n");
    output.scrollTop = output.scrollHeight;
  }

  function refresh() {
    const label = worker ? "Stop Python" : "Run Python";
    button.title = label;
    button.setAttribute("aria-label", label);
    const running = Boolean(worker);
    if (button.classList.contains("running") !== running) {
      button.classList.toggle("running", running);
      button.replaceChildren(editorIcon(running ? "Square" : "Play"));
    }
    button.disabled = !worker && !getFile();
  }

  function finish(message) {
    worker?.terminate();
    worker = null;
    status.textContent = message;
    refresh();
  }

  button.addEventListener("click", () => {
    if (worker) {
      finish("Stopped");
      return;
    }
    const file = getFile();
    if (!file) return;
    panel.hidden = false;
    output.textContent = "";
    bytes = 0;
    status.textContent = `Loading Python · ${file.name}`;

    try {
      const current = new Worker(new URL("./python.worker.js", import.meta.url), { type: "module" });
      worker = current;
      current.onmessage = ({ data }) => {
        if (worker !== current) return;
        if (data.type === "ready") status.textContent = `Running · ${file.name}`;
        if (data.type === "output") append(data.text);
        if (data.type === "done") finish(`Finished · ${file.name}`);
        if (data.type === "error") {
          append(data.text);
          finish(`Failed · ${file.name}`);
        }
      };
      current.onerror = () => {
        if (worker !== current) return;
        append("The Python worker could not start.");
        finish("Failed");
      };
      current.postMessage(file);
      refresh();
    } catch (error) {
      append(String(error));
      finish("Failed");
    }
  });

  close.addEventListener("click", () => {
    panel.hidden = true;
    button.focus();
  });
  return { refresh };
}
