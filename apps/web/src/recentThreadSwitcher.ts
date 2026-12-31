import type { ScopedThreadRef } from "@t3tools/contracts";
import { isMacPlatform } from "@t3tools/shared/keybindings";
import type { AnyRouter } from "@tanstack/react-router";
import { create } from "zustand";

import { isCommandPaletteOpen } from "./commandPaletteBus";
import { readOpenThreadKey } from "./components/BackgroundThreadAnnouncer";
import { effectiveShortcutsForCommand } from "./keybindings";
import { orderRecentThreads, readRecentThreadKeys, recordRecentThread } from "./lib/recentThreads";
import { isModelPickerOpen } from "./modelPickerVisibility";
import { appAtomRegistry } from "./rpc/atomRegistry";
import { registerCommands, registerMenuAction } from "./shortcuts/dispatcher";
import { readThreadShell } from "./state/entities";
import { primaryServerKeybindingsAtom } from "./state/server";
import { environmentThreadShells } from "./state/threads";
import { buildThreadRouteParams } from "./threadRoutes";

interface RecentThreadSwitch {
  readonly refs: readonly ScopedThreadRef[];
  readonly index: number;
  /** False during a quick tap, which switches without flashing the list. */
  readonly shown: boolean;
  readonly pick: (index: number) => void;
}

export const useRecentThreadSwitcherStore = create<{
  readonly active: RecentThreadSwitch | null;
}>()(() => ({ active: null }));

const SHOW_DELAY_MS = 120;

const HOLD_MODIFIERS = ["ctrlKey", "metaKey", "altKey"] as const;
type HeldModifiers = Readonly<Record<(typeof HOLD_MODIFIERS)[number], boolean>>;

type SwitchCommand = "thread.recentNext" | "thread.recentPrevious";

const wrap = (index: number, count: number) => (index + count) % count;

/**
 * Ctrl+Tab as in a browser that orders tabs by last use: a tap returns to the previous thread;
 * holding the modifier lists recent threads, each press steps, and letting go opens the choice.
 */
export function registerRecentThreadCommands(router: AnyRouter): () => void {
  let session: AbortController | null = null;

  const close = () => {
    session?.abort();
    session = null;
    useRecentThreadSwitcherStore.setState({ active: null });
  };
  const open = (ref: ScopedThreadRef | undefined) => {
    if (!ref || readThreadShell(ref) === null) return;
    void router.navigate({
      to: "/$environmentId/$threadId",
      params: buildThreadRouteParams(ref),
    });
  };
  const pick = (index: number) => {
    const ref = useRecentThreadSwitcherStore.getState().active?.refs[index];
    close();
    open(ref);
  };
  const select = (index: number) => {
    const { active } = useRecentThreadSwitcherStore.getState();
    if (!active) return;
    useRecentThreadSwitcherStore.setState({
      active: { ...active, index: wrap(index, active.refs.length), shown: true },
    });
  };

  const begin = (direction: 1 | -1, held: HeldModifiers) => {
    const { refs, currentListed } = orderRecentThreads({
      threads: appAtomRegistry.get(environmentThreadShells.visibleThreadShellsAtom),
      openKeys: readRecentThreadKeys(),
      currentKey: readOpenThreadKey(router),
    });
    if (refs.length === 0 || (currentListed && refs.length === 1)) return;
    const index = direction === -1 ? refs.length - 1 : currentListed ? 1 : 0;
    // A shortcut without a modifier has no release to wait for.
    if (!HOLD_MODIFIERS.some((modifier) => held[modifier])) {
      open(refs[index]);
      return;
    }

    // An embedded page or browser with focus would keep the modifier's release to itself.
    const focused = document.activeElement;
    if (focused instanceof HTMLElement && focused.matches("iframe, webview")) focused.blur();

    const controller = new AbortController();
    session = controller;
    useRecentThreadSwitcherStore.setState({ active: { refs, index, shown: false, pick } });
    const showTimer = setTimeout(() => {
      const { active } = useRecentThreadSwitcherStore.getState();
      if (active) select(active.index);
    }, SHOW_DELAY_MS);
    controller.signal.addEventListener("abort", () => clearTimeout(showTimer));

    const commitOnRelease = (event: KeyboardEvent | PointerEvent) => {
      if (!HOLD_MODIFIERS.some((modifier) => held[modifier] && !event[modifier])) return;
      pick(useRecentThreadSwitcherStore.getState().active?.index ?? 0);
    };
    const options = { capture: true, signal: controller.signal };
    window.addEventListener("keyup", commitOnRelease, options);
    // Catches a release that another process or window received.
    window.addEventListener("pointermove", commitOnRelease, options);
    window.addEventListener(
      "keydown",
      (event) => {
        if (event.key !== "Escape") return;
        event.preventDefault();
        event.stopImmediatePropagation();
        close();
      },
      options,
    );
    // Not captured: focus moving between elements also dispatches blur through window.
    window.addEventListener("blur", close, { signal: controller.signal });
  };

  const step = (direction: 1 | -1, held: HeldModifiers) => {
    const { active } = useRecentThreadSwitcherStore.getState();
    if (active) select(active.index + direction);
    else begin(direction, held);
  };
  const onKey = (direction: 1 | -1) => (event: KeyboardEvent) => {
    event.preventDefault();
    event.stopPropagation();
    step(direction, event);
  };
  // The focused desktop browser forwards only the command, so the modifiers come from its binding.
  const onForwarded = (direction: 1 | -1, command: SwitchCommand) => () => {
    if (isCommandPaletteOpen()) return;
    const [shortcut] = effectiveShortcutsForCommand(
      appAtomRegistry.get(primaryServerKeybindingsAtom),
      command,
    );
    if (shortcut) {
      const isMac = isMacPlatform(navigator.platform);
      step(direction, {
        ctrlKey: shortcut.ctrlKey || (shortcut.modKey && !isMac),
        metaKey: shortcut.metaKey || (shortcut.modKey && isMac),
        altKey: shortcut.altKey,
      });
    }
  };

  const recordOpenThread = () => {
    const key = readOpenThreadKey(router);
    if (key !== null) recordRecentThread(key);
  };
  recordOpenThread();

  const disposers = [
    router.subscribe("onResolved", recordOpenThread),
    registerCommands(
      { "thread.recentNext": onKey(1), "thread.recentPrevious": onKey(-1) },
      {
        // Ahead of the terminal and the composer, which consume Tab themselves.
        capture: true,
        when: (event) =>
          !isCommandPaletteOpen() &&
          !isModelPickerOpen() &&
          !(event.target instanceof Element && event.target.closest("[data-keybinding-capture]")),
      },
    ),
    registerMenuAction("thread.recentNext", onForwarded(1, "thread.recentNext")),
    registerMenuAction("thread.recentPrevious", onForwarded(-1, "thread.recentPrevious")),
    close,
  ];
  return () => {
    for (const dispose of disposers) dispose();
  };
}
