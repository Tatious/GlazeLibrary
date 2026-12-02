import { useId } from "react";
import { useLocation } from "react-router-dom";
import { Panel, SegmentedControl, type SegmentOption } from "@tatious/ui";
import { designSwitchHref, type Design } from "../lib/designSwitch";

const OPTIONS: readonly SegmentOption<Design>[] = [
  { value: "new", label: "New" },
  { value: "classic", label: "Classic (previous design)" },
];

/** Settings panel for switching to the classic design; this page is always the new one. */
export function DesignSwitch() {
  const location = useLocation();
  const captionId = useId();
  return (
    <Panel title="Design">
      <div className="account-stack">
        <SegmentedControl
          ariaLabel="Design"
          ariaDescribedBy={captionId}
          fill
          value="new"
          options={OPTIONS}
          onValueChange={(design) => {
            // A full page load: the server serves the other build.
            if (design === "classic") window.location.assign(designSwitchHref("classic", location));
          }}
        />
        <p id={captionId} className="ds-text-caption account-muted">
          The previous look, with a link back in its corner.
        </p>
      </div>
    </Panel>
  );
}
