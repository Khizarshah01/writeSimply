/**
 * Opens the app in a browser tab, in one tab at a time: every tab writes all
 * notes at once, so a second one would undo what the first has saved.
 */
import "./online.css";

const NOTES = "writesimply-online";
/** Long enough for the browser to answer, too short to notice. */
const PATIENCE = 250;

const open = () => import("../../src/main");

// The bars come back when the mouse moves. A finger has none, so a touch counts as that.
window.addEventListener("pointerdown", ({ pointerType }) => {
  if (pointerType !== "mouse") window.dispatchEvent(new MouseEvent("mousemove", { movementX: 1 }));
});

// The app shows why a note couldn't be saved. The browser's own words help nobody.
const { setItem } = Storage.prototype;
Storage.prototype.setItem = function (key, value) {
  try {
    setItem.call(this, key, value);
  } catch {
    throw "this browser has no room left for notes. Export what you want to keep.";
  }
};

if (!navigator.locks) void open();
else {
  const notice = document.getElementById("elsewhere")!;
  const waiting = setTimeout(() => (notice.hidden = false), PATIENCE);
  // Granted at once, or as soon as the other tab is closed. Kept until this one is.
  void navigator.locks.request(NOTES, async () => {
    clearTimeout(waiting);
    notice.remove();
    await open();
    await new Promise(() => {});
  });
}
