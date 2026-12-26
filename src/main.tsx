import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import CrashScreen from "./components/CrashScreen";
import { connectBackend } from "./lib/backend";
import { markTitleBar } from "./lib/desktop";

markTitleBar();

connectBackend().then((backend) =>
  ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
    <React.StrictMode>
      <CrashScreen>
        <App backend={backend} />
      </CrashScreen>
    </React.StrictMode>,
  ),
);
