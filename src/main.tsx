import React from "react";
import ReactDOM from "react-dom/client";
import App from "./Studio";
import "./studio.css";
import "./editor-chrome.css";
import "@fontsource/noto-sans-sc/400.css";
import "@fontsource/noto-sans-sc/700.css";
import "@fontsource/noto-serif-sc/400.css";
import "@fontsource/noto-serif-sc/700.css";
import "@fontsource/nunito/400.css";
import "@fontsource/nunito/700.css";
import { loadAgentConfig } from "./agentConfig";
// Remove credentials from older installations even if the assistant stays closed.
loadAgentConfig();
ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
