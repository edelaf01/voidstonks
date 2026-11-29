export function setIntervalVisible(fn, ms) {
  if (typeof document === "undefined") return setInterval(fn, ms);
  let last = Date.now();
  const run = () => {
    last = Date.now();
    return fn();
  };
  const id = setInterval(() => {
    if (document.hidden) return;
    run();
  }, ms);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && Date.now() - last >= ms) run();
  });
  return id;
}
