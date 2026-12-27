export const $ = id => document.getElementById(id);
export const icon = name => '<svg class="icon" aria-hidden="true"><use href="assets/icons.svg#' + name + '"/></svg>';
export function label(id, name, title) {
  const button = $(id);
  button.innerHTML = icon(name);
  button.title = title;
  button.setAttribute('aria-label', title);
}
let toastTimer;
export function toast(message) {
  clearTimeout(toastTimer);
  $('toast').textContent = message;
  $('toast').hidden = false;
  toastTimer = setTimeout(() => $('toast').hidden = true, 3400);
}