import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import { EnvironmentId, ThreadId } from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import { makeThreadFixture } from "../test-fixtures";
import { orderRecentThreads, RECENT_THREAD_LIMIT } from "./recentThreads";

const environmentId = EnvironmentId.make("environment-recent");
const key = (id: string) => scopedThreadKey({ environmentId, threadId: ThreadId.make(id) });
const thread = (id: string, overrides: Partial<Parameters<typeof makeThreadFixture>[0]> = {}) =>
  makeThreadFixture({ id: ThreadId.make(id), environmentId, ...overrides });
const order = (input: Parameters<typeof orderRecentThreads>[0]) => {
  const { refs, currentListed } = orderRecentThreads(input);
  return { ids: refs.map((ref) => String(ref.threadId)), currentListed };
};

describe("orderRecentThreads", () => {
  it("puts the open thread first, then this client's order, then server visits", () => {
    const threads = [
      thread("never"),
      thread("visited-old", { lastVisitedAt: "2026-01-01T00:00:00.000Z" }),
      thread("visited-new", { lastVisitedAt: "2026-01-02T00:00:00.000Z" }),
      thread("a"),
      thread("b"),
    ];
    expect(
      order({ threads, openKeys: [key("a"), key("gone"), key("b")], currentKey: key("b") }),
    ).toEqual({ ids: ["b", "a", "visited-new", "visited-old"], currentListed: true });
  });

  it("counts a side chat as its parent and leaves out archived threads", () => {
    const parentId = ThreadId.make("parent");
    const threads = [
      thread("parent"),
      thread("side", {
        lineage: {
          rootThreadId: parentId,
          parentThreadId: parentId,
          relationshipToParent: "subagent",
        },
      }),
      thread("archived", { archivedAt: "2026-01-01T00:00:00.000Z" }),
      thread("a"),
    ];
    expect(
      order({
        threads,
        openKeys: [key("side"), key("archived"), key("a"), key("parent")],
        currentKey: key("side"),
      }),
    ).toEqual({ ids: ["parent", "a"], currentListed: true });
  });

  it("reports a page outside the list and caps the list", () => {
    const threads = Array.from({ length: 8 }, (_, index) => thread(`t${index}`));
    const result = order({
      threads,
      openKeys: threads.map((item) => key(item.id)),
      currentKey: null,
    });
    expect(result.currentListed).toBe(false);
    expect(result.ids).toHaveLength(RECENT_THREAD_LIMIT);
  });
});
