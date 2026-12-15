import { isAndroidApp } from "./platform";
import { api, type Learner } from "./api";
import type { Nav } from "./screens";
import { MotionPause } from "./Phone";
import { FocusPanel } from "./FocusPanel";
export function Focus({ learner, nav }: { learner: Learner; nav: Nav }) {
  if (learner.role === "teacher") return null;
  return (
    <FocusPanel
      key={learner.id}
      native={isAndroidApp ? window.FocusDevice : undefined}
      owner={isAndroidApp ? learner.id : undefined}
      role={learner.role}
      storageKey={"originstudy.focus." + learner.id}
      home={nav.home}
      save={(id, seconds, interruptions) => api.focus(learner.id, id, seconds, interruptions)}
      motion={(running, interrupt) => <MotionPause running={running} interrupt={interrupt} />}
    />
  );
}
