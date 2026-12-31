import { parseScopedThreadKey, scopedThreadKey } from "@t3tools/client-runtime/environment";
import { isListedThreadLineage, type ScopedThreadRef } from "@t3tools/contracts";
import * as Schema from "effect/Schema";

import { resolveSidebarRowThreadId } from "../components/Sidebar.logic";
import { getLocalStorageItem, setLocalStorageItem } from "../hooks/useLocalStorage";
import type { SidebarThreadSummary } from "../types";

const RECENT_THREADS_STORAGE_KEY = "t3code:recent-threads:v1";
const RecentThreadKeys = Schema.Array(Schema.String);
// Longer than the switcher's list, so archived and deleted threads do not leave it short.
const MAX_STORED_THREADS = 50;

/** Dia's Ctrl+Tab lists five tabs. */
export const RECENT_THREAD_LIMIT = 5;

export function readRecentThreadKeys(): readonly string[] {
  try {
    return getLocalStorageItem(RECENT_THREADS_STORAGE_KEY, RecentThreadKeys) ?? [];
  } catch {
    return [];
  }
}

export function recordRecentThread(threadKey: string): void {
  const previous = readRecentThreadKeys();
  if (previous[0] === threadKey) return;
  try {
    setLocalStorageItem(
      RECENT_THREADS_STORAGE_KEY,
      [threadKey, ...previous.filter((key) => key !== threadKey)].slice(0, MAX_STORED_THREADS),
      RecentThreadKeys,
    );
  } catch (error) {
    console.error("Could not save the recent threads.", error);
  }
}

type RecentThreadCandidate = Pick<
  SidebarThreadSummary,
  "id" | "environmentId" | "lineage" | "archivedAt" | "lastVisitedAt"
>;

/**
 * Threads by last use, the open one first. `openKeys` is this client's own order; threads it has
 * not opened yet follow by the server's visit time.
 */
export function orderRecentThreads(input: {
  readonly threads: readonly RecentThreadCandidate[];
  readonly openKeys: readonly string[];
  readonly currentKey: string | null;
}): { readonly refs: readonly ScopedThreadRef[]; readonly currentListed: boolean } {
  const { threads, openKeys, currentKey } = input;
  const listed = new Map<string, ScopedThreadRef>();
  for (const thread of threads) {
    if (thread.archivedAt !== null || !isListedThreadLineage(thread.lineage)) continue;
    const ref = { environmentId: thread.environmentId, threadId: thread.id };
    listed.set(scopedThreadKey(ref), ref);
  }
  // Subagents and side chats count as their parent, as in the sidebar.
  const rowKey = (key: string) => {
    if (listed.has(key)) return key;
    const ref = parseScopedThreadKey(key);
    if (ref === null) return key;
    const threadId = resolveSidebarRowThreadId(ref.threadId, ref.environmentId, threads);
    return scopedThreadKey({ environmentId: ref.environmentId, threadId });
  };
  const visitedKeys = threads
    .filter((thread) => thread.lastVisitedAt != null)
    .toSorted((a, b) => Date.parse(b.lastVisitedAt ?? "") - Date.parse(a.lastVisitedAt ?? ""))
    .map((thread) => scopedThreadKey({ environmentId: thread.environmentId, threadId: thread.id }));
  const currentRowKey = currentKey === null ? null : rowKey(currentKey);
  const ordered = new Set([
    ...(currentRowKey === null ? [] : [currentRowKey]),
    ...openKeys.map(rowKey),
    ...visitedKeys,
  ]);
  return {
    refs: [...ordered].flatMap((key) => listed.get(key) ?? []).slice(0, RECENT_THREAD_LIMIT),
    currentListed: currentRowKey !== null && listed.has(currentRowKey),
  };
}
