import { ConvexProvider, ConvexReactClient } from "convex/react";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { sound } from "./audio/sound";
import "./index.css";

const convex = new ConvexReactClient(import.meta.env.VITE_CONVEX_URL as string);

// Browsers only allow sound after a touch or a key press, so listen for the first one anywhere.
const wake = () => sound.unlock();
// A finger only counts once it lifts, a mouse as soon as it presses.
for (const gesture of ["pointerdown", "pointerup", "touchend", "click", "keydown"]) addEventListener(gesture, wake);

// The canvas paints words into pictures, so the display font has to be there first.
// Until then the first screen in index.html stays up, so the wait is yellow, not a blank page.
const font = document.fonts.load('20px "Dela Gothic One"').catch(() => []);
void Promise.race([font, new Promise((done) => setTimeout(done, 1500))]).then(() => {
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <ConvexProvider client={convex}>
        <App />
      </ConvexProvider>
    </StrictMode>,
  );
});
