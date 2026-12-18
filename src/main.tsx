import { ConvexProvider, ConvexReactClient } from "convex/react";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { sound } from "./audio/sound";
import "./index.css";

const convex = new ConvexReactClient(import.meta.env.VITE_CONVEX_URL as string);

// Browsers only allow sound after a touch or a key press, so listen for the first one anywhere.
const wake = () => sound.unlock();
addEventListener("pointerdown", wake);
addEventListener("keydown", wake);

// The canvas paints words into pictures, so the display font has to be there first.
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
