import { createRoot } from "react-dom/client";
import { FocusPanel, type Native } from "./FocusPanel";
const native = (window as unknown as { FocusDevice: Native }).FocusDevice;
createRoot(document.getElementById("app")!).render(<FocusPanel native={native} role="student" />);
