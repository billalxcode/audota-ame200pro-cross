import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";

// Block the webview's right-click menu everywhere in the app.
document.addEventListener("contextmenu", (event) => {
  event.preventDefault();
});

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
