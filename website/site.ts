/** Plays the film of the app, and points out the download for this computer. */
const figure = document.querySelector<HTMLElement>(".screen")!;
const picture = figure.querySelector("img")!;
const button = figure.querySelector("button")!;
const video = Object.assign(document.createElement("video"), { muted: true, loop: true, playsInline: true });
video.setAttribute("aria-hidden", "true");

let paused = matchMedia("(prefers-reduced-motion: reduce)").matches;

function show() {
  button.ariaLabel = paused ? "Play the film" : "Pause the film";
  button.toggleAttribute("data-paused", paused);
  if (paused) return video.pause();
  // The browser has picked the picture for this width. The film has the same name.
  const film = picture.currentSrc.replace(/webp$/, "mp4");
  if (video.src !== film) video.src = film;
  video.play().catch(() => {
    // Some phones play nothing by themselves while saving power.
    paused = true;
    show();
  });
}

// Its first moment is the picture, so nothing jumps when it takes over.
video.addEventListener("playing", () => picture.after(video), { once: true });
button.addEventListener("click", () => {
  paused = !paused;
  show();
});
picture.addEventListener("load", show);
button.hidden = false;
if (picture.complete) show();

const { userAgent, maxTouchPoints } = navigator;
// An iPad says it is a Mac, but no Mac has a touch screen.
const system = /Windows/.test(userAgent) ? "windows" : /Macintosh/.test(userAgent) && maxTouchPoints < 2 ? "mac" : /Linux/.test(userAgent) && !/Android/.test(userAgent) ? "linux" : "";
const yours = document.querySelector(`[data-system="${system}"]`);
if (yours) {
  yours.classList.add("is-yours");
  yours.querySelector("em")!.textContent = "Download";
}
