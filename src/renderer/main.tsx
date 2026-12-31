import React from "react";
import { createRoot } from "react-dom/client";
import { SETTINGS_HASH } from "../shared/settings";
import App from "./App";
import Settings from "./components/Settings";

const container = document.getElementById("root");
if (!container) {
  throw new Error("Root element not found");
}
const root = createRoot(container);
root.render(window.location.hash === SETTINGS_HASH ? <Settings /> : <App />);
