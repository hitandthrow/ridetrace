export const $ = id => document.getElementById(id);
const build = document.documentElement.dataset.build;
const sprite = 'assets/icons.svg' + (build ? '?v=' + build : '');
export const icon = name => '<svg class="icon" aria-hidden="true"><use href="' + sprite + '#' + name + '"/></svg>';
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