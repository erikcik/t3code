let disarmCurrent: (() => void) | null = null;

/** Drops a pending Enter-to-rename, such as when the rename starts another way. */
export function disarmRenameOnEnter() {
  disarmCurrent?.();
}

/**
 * Finder-style rename: Enter pressed right after clicking a sidebar row renames it. Opening the
 * thread moves focus to the composer, so the row cannot listen for the key itself. Any other
 * key, press, or text entry in between, or leaving the window, means the user moved on.
 */
export function armRenameOnEnter(rowKey: string, onRename: () => void) {
  disarmRenameOnEnter();
  const controller = new AbortController();
  const disarm = () => {
    controller.abort();
    if (disarmCurrent === disarm) disarmCurrent = null;
  };
  disarmCurrent = disarm;
  const options = { capture: true, signal: controller.signal };
  window.addEventListener(
    "keydown",
    (event) => {
      disarm();
      if (event.key !== "Enter" || event.defaultPrevented || event.repeat) return;
      if (event.isComposing || event.keyCode === 229) return;
      if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
      const row = document.querySelector(`[data-sidebar-row="${CSS.escape(rowKey)}"]`);
      const { target } = event;
      if (!row || !(target instanceof Element)) return;
      // A terminal, dialog, or button that took focus keeps its Enter.
      if (
        target !== document.body &&
        target !== row &&
        !target.closest('[data-testid="composer-editor"]')
      ) {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      onRename();
    },
    options,
  );
  for (const type of ["pointerdown", "input", "paste", "compositionstart"]) {
    window.addEventListener(type, disarm, options);
  }
  // Not captured: focus moving between elements also dispatches blur through window.
  window.addEventListener("blur", disarm, { signal: controller.signal });
}

/** The rename input keeps focus when a slow thread finishes opening behind it. */
export function isRenamingThread() {
  return document.activeElement?.matches("[data-thread-rename]") ?? false;
}
