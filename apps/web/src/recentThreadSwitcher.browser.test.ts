import { EnvironmentId, ThreadId } from "@t3tools/contracts";
import { describe, expect, it, vi } from "vite-plus/test";

import { makeThreadFixture } from "./test-fixtures";

const environmentId = EnvironmentId.make("environment-switch");
const shells = ["a", "b", "c"].map((id) =>
  makeThreadFixture({ id: ThreadId.make(id), environmentId }),
);

vi.mock(import("./state/server"), async (original) => {
  const { Atom } = await import("effect/reactivity");
  const { compileResolvedKeybindingsConfig } = await import("@t3tools/shared/keybindings");
  const keybindings = compileResolvedKeybindingsConfig([
    { key: "ctrl+tab", command: "thread.recentNext" },
    { key: "ctrl+shift+tab", command: "thread.recentPrevious" },
  ]);
  return { ...(await original()), primaryServerKeybindingsAtom: Atom.make(keybindings) };
});
vi.mock(import("./lib/recentThreads"), async (original) => ({
  ...(await original()),
  recordRecentThread: () => undefined,
  orderRecentThreads: () => ({
    refs: shells.map((shell) => ({ environmentId: shell.environmentId, threadId: shell.id })),
    currentListed: true,
  }),
}));
vi.mock(import("./state/entities"), async (original) => ({
  ...(await original()),
  readThreadShell: (ref) => shells.find((shell) => shell.id === ref.threadId) ?? null,
}));

import { registerRecentThreadCommands, useRecentThreadSwitcherStore } from "./recentThreadSwitcher";

function setup() {
  const navigate = vi.fn();
  const router = {
    navigate,
    subscribe: () => () => undefined,
    state: { matches: [], location: { pathname: "/" } },
  };
  const unregister = registerRecentThreadCommands(router as never);
  const opened = () => navigate.mock.calls.map(([target]) => String(target.params.threadId));
  return { opened, [Symbol.dispose]: unregister };
}

function fire(type: "keydown" | "keyup", key: string, init: KeyboardEventInit = {}) {
  const event = new KeyboardEvent(type, { key, bubbles: true, cancelable: true, ...init });
  document.body.dispatchEvent(event);
  return event;
}
const tab = (init: KeyboardEventInit = {}) => fire("keydown", "Tab", { ctrlKey: true, ...init });
const active = () => useRecentThreadSwitcherStore.getState().active;

describe("recent thread switcher", () => {
  it("returns to the previous thread on a tap without showing the list", () => {
    using switcher = setup();

    expect(tab().defaultPrevented).toBe(true);
    expect(active()).toMatchObject({ index: 1, shown: false });
    fire("keyup", "Tab", { ctrlKey: true });
    expect(switcher.opened()).toEqual([]);
    fire("keyup", "Control");

    expect(switcher.opened()).toEqual(["b"]);
    expect(active()).toBeNull();
  });

  it("steps and wraps in both directions while the modifier is held", () => {
    using switcher = setup();

    tab();
    tab();
    expect(active()).toMatchObject({ index: 2, shown: true });
    tab();
    expect(active()).toMatchObject({ index: 0 });
    tab({ shiftKey: true });
    fire("keyup", "Shift", { ctrlKey: true });
    fire("keyup", "Control");

    expect(switcher.opened()).toEqual(["c"]);
  });

  it("stays on the open thread after Escape", () => {
    using switcher = setup();

    tab();
    expect(fire("keydown", "Escape", { ctrlKey: true }).defaultPrevented).toBe(true);
    fire("keyup", "Control");

    expect(active()).toBeNull();
    expect(switcher.opened()).toEqual([]);
  });

  it("opens the choice when the release was never delivered", () => {
    using switcher = setup();

    tab();
    window.dispatchEvent(new PointerEvent("pointermove", { ctrlKey: true }));
    expect(switcher.opened()).toEqual([]);
    window.dispatchEvent(new PointerEvent("pointermove"));

    expect(switcher.opened()).toEqual(["b"]);
  });
});
