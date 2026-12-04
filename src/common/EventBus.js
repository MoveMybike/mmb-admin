// Tiny app-wide event bus on top of DOM events.
// on() returns the listener it registered; pass that same listener to remove(), otherwise the
// browser can't find it and it stays attached (the old remove("logout") never removed anything).
const eventBus = {
  on(event, callback) {
    const listener = (e) => callback(e.detail);
    document.addEventListener(event, listener);
    return listener;
  },
  dispatch(event, data) {
    document.dispatchEvent(new CustomEvent(event, { detail: data }));
  },
  remove(event, listener) {
    if (listener) document.removeEventListener(event, listener);
  },
};

export default eventBus;
