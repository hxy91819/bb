import {
  extractThinkingStatusLine,
  formatThinkingStatusLabel,
} from "@bb/thread-view";
import { ActivityMotion } from "@bb/shared-ui/activity-motion";
import { cn } from "@bb/shared-ui/lib/utils";
import { ExpandableTimelineRow } from "./ExpandableTimelineRow.js";
import { TimelineReasoningDetail } from "./TimelineReasoningDetail.js";
import { TimelineStatusIndicator } from "./TimelineStatusIndicator.js";

const INDICATOR_HEADER_CLASS_NAME = "min-h-7 items-center";

interface TimelineWorkingIndicatorProps {
  label?: string;
  isThinking?: boolean;
  details?: string;
  reasoningId?: string;
}

export function workingIndicatorLabel({
  label,
  isThinking = false,
  details,
}: Pick<
  TimelineWorkingIndicatorProps,
  "label" | "isThinking" | "details"
>): string {
  if (label !== undefined) {
    return label;
  }
  if (isThinking) {
    return formatThinkingStatusLabel(extractThinkingStatusLine(details));
  }
  return "Working...";
}

export function TimelineWorkingIndicator({
  label,
  isThinking = false,
  details,
  reasoningId,
}: TimelineWorkingIndicatorProps) {
  const statusLine =
    label === undefined && isThinking
      ? extractThinkingStatusLine(details)
      : null;
  const resolvedLabel = workingIndicatorLabel({ label, isThinking, details });
  const hasDetails = (details?.trim().length ?? 0) > 0;

  if (isThinking || hasDetails) {
    const segments =
      statusLine !== null
        ? [
            { text: "Thinking", em: false, shimmer: true, truncate: false },
            {
              text: "·",
              em: false,
              shimmer: false,
              truncate: false,
              accent: "subtle" as const,
            },
            { text: statusLine, em: false, shimmer: false, truncate: true },
          ]
        : [{ text: resolvedLabel, em: false, shimmer: true, truncate: true }];
    return (
      <div className="mt-4">
        <ExpandableTimelineRow
          reasoningExpansionKey={reasoningId}
          expandable={hasDetails}
          headerClassName={INDICATOR_HEADER_CLASS_NAME}
          title={{
            segments,
            decorations: [],
            tone: "default",
            action: null,
            plain: resolvedLabel,
          }}
          renderBody={() => (
            <TimelineReasoningDetail
              text={details ?? ""}
              streaming={isThinking}
            />
          )}
        />
      </div>
    );
  }

  return (
    <TimelineStatusIndicator
      label={<ActivityMotion motion="shine">{resolvedLabel}</ActivityMotion>}
      className={cn("mt-4 flex", INDICATOR_HEADER_CLASS_NAME)}
    />
  );
}
