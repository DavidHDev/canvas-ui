export function createRectCache(element: Element) {
  let current = element.getBoundingClientRect();

  const refresh = () => {
    current = element.getBoundingClientRect();
  };

  /* an ancestor that slides or scales in (a page-enter animation) moves the
     element without resizing or scrolling anything */
  const settle = (event: Event) => {
    if (event.target instanceof Node && event.target.contains(element)) {
      refresh();
    }
  };

  const observer = new ResizeObserver(refresh);
  observer.observe(element);
  window.addEventListener("resize", refresh, { passive: true });
  window.addEventListener("scroll", refresh, {
    capture: true,
    passive: true,
  });
  document.addEventListener("animationend", settle, true);
  document.addEventListener("transitionend", settle, true);

  return {
    get current() {
      return current;
    },
    destroy() {
      observer.disconnect();
      window.removeEventListener("resize", refresh);
      window.removeEventListener("scroll", refresh, true);
      document.removeEventListener("animationend", settle, true);
      document.removeEventListener("transitionend", settle, true);
    },
  };
}
