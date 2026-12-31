import { scopedThreadKey, scopeProjectRef } from "@t3tools/client-runtime/environment";
import type { ScopedThreadRef } from "@t3tools/contracts";
import type { MouseEvent } from "react";

import { cn } from "../lib/utils";
import { useRecentThreadSwitcherStore } from "../recentThreadSwitcher";
import { useProject, useThreadShell } from "../state/entities";
import type { SidebarThreadSummary } from "../types";
import { ProjectFavicon } from "./ProjectFavicon";
import { ThreadRowLeadingStatus } from "./ThreadStatusIndicators";

function RecentThreadRow(props: {
  thread: SidebarThreadSummary;
  selected: boolean;
  onPick: () => void;
}) {
  const { thread, selected, onPick } = props;
  const project = useProject(scopeProjectRef(thread.environmentId, thread.projectId));
  // Ctrl is held, so macOS reports a click as a context menu request.
  const pick = (event: MouseEvent) => {
    event.preventDefault();
    onPick();
  };
  return (
    <div
      role="option"
      aria-selected={selected}
      tabIndex={-1}
      onClick={pick}
      onContextMenu={pick}
      className={cn(
        "flex cursor-default select-none items-center gap-3 rounded-lg px-3 py-2",
        selected ? "bg-primary/20 ring-1 ring-inset ring-primary/50" : "hover:bg-accent/50",
      )}
    >
      {project ? <ProjectFavicon project={project} className="size-4 shrink-0" /> : null}
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-sm">{thread.title}</span>
        {project ? (
          <span className="truncate text-xs text-muted-foreground">{project.title}</span>
        ) : null}
      </span>
      <ThreadRowLeadingStatus thread={thread} />
    </div>
  );
}

function RecentThreadOption(props: {
  threadRef: ScopedThreadRef;
  selected: boolean;
  onPick: () => void;
}) {
  const thread = useThreadShell(props.threadRef);
  return thread ? (
    <RecentThreadRow thread={thread} selected={props.selected} onPick={props.onPick} />
  ) : null;
}

function SelectedThreadAnnouncement({ threadRef }: { threadRef: ScopedThreadRef }) {
  const thread = useThreadShell(threadRef);
  return (
    <span aria-live="polite" className="sr-only">
      {thread?.title}
    </span>
  );
}

/** The list shown while Ctrl is held; focus stays where it was, so it is not a dialog. */
export function RecentThreadSwitcher() {
  const active = useRecentThreadSwitcherStore((state) => state.active);
  if (!active?.shown) return null;
  const selectedRef = active.refs[active.index];
  return (
    <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        role="listbox"
        aria-label="Recent threads"
        tabIndex={-1}
        onMouseDown={(event) => event.preventDefault()}
        className="dialog-glass pointer-events-auto w-full max-w-md rounded-2xl border p-1.5 text-foreground"
      >
        {active.refs.map((ref, index) => (
          <RecentThreadOption
            key={scopedThreadKey(ref)}
            threadRef={ref}
            selected={index === active.index}
            onPick={() => active.pick(index)}
          />
        ))}
      </div>
      {selectedRef ? <SelectedThreadAnnouncement threadRef={selectedRef} /> : null}
    </div>
  );
}
