import { expect, it, vi } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";

import { armRenameOnEnter, disarmRenameOnEnter } from "./renameOnEnter";

function setup() {
  const host = document.createElement("div");
  host.innerHTML = `
    <div data-sidebar-row="env:thread" tabindex="0">Thread</div>
    <div data-testid="composer-editor" contenteditable="true"></div>
    <textarea aria-label="Terminal"></textarea>`;
  document.body.append(host);
  const composer = host.querySelector<HTMLElement>('[data-testid="composer-editor"]')!;
  const terminal = host.querySelector("textarea")!;
  const onSend = vi.fn();
  composer.addEventListener("keydown", (event) => {
    if (event.key === "Enter") onSend();
  });
  return {
    composer,
    terminal,
    onSend,
    onRename: vi.fn(),
    [Symbol.dispose]() {
      disarmRenameOnEnter();
      host.remove();
    },
  };
}

it("renames on the first Enter after a click, then gives Enter back to the composer", async () => {
  using page = setup();
  page.composer.focus();
  armRenameOnEnter("env:thread", page.onRename);
  await userEvent.keyboard("{Enter}");
  expect(page.onRename).toHaveBeenCalledOnce();
  expect(page.onSend).not.toHaveBeenCalled();

  await userEvent.keyboard("{Enter}");
  expect(page.onRename).toHaveBeenCalledOnce();
  expect(page.onSend).toHaveBeenCalledOnce();
});

it.each<[string, (page: ReturnType<typeof setup>) => unknown]>([
  ["typing", () => userEvent.keyboard("a")],
  ["a paste", (page) => page.composer.dispatchEvent(new Event("paste", { bubbles: true }))],
  ["inserted text", (page) => page.composer.dispatchEvent(new Event("input", { bubbles: true }))],
  ["another click", (page) => userEvent.click(page.composer)],
  ["leaving the window", () => window.dispatchEvent(new Event("blur"))],
])("leaves Enter to the composer after %s", async (_, act) => {
  using page = setup();
  page.composer.focus();
  armRenameOnEnter("env:thread", page.onRename);
  await act(page);
  await userEvent.keyboard("{Enter}");
  expect(page.onRename).not.toHaveBeenCalled();
  expect(page.onSend).toHaveBeenCalledOnce();
});

it("leaves Enter to a focused terminal and leaves Shift+Enter alone", async () => {
  using page = setup();
  page.terminal.focus();
  armRenameOnEnter("env:thread", page.onRename);
  await userEvent.keyboard("{Enter}");
  expect(page.terminal.value).toBe("\n");

  page.composer.focus();
  armRenameOnEnter("env:thread", page.onRename);
  await userEvent.keyboard("{Shift>}{Enter}{/Shift}");
  expect(page.onRename).not.toHaveBeenCalled();
});
