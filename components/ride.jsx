import {createRoot} from 'react-dom/client';
import {Avatar} from '@astryxdesign/core/Avatar';
import {Theme} from '@astryxdesign/core/theme';
import '@astryxdesign/core/reset.css';
import '@astryxdesign/core/astryx.css';
import {themes,defaultThemeSlug} from './astryx-themes.js';

// Isolate the design system from the map and its attribution controls.
const mounts = new WeakMap();
function mount(host, children) {
  let root = mounts.get(host);
  if (!root) {
    const shadow = host.attachShadow({mode:'open'});
    const style = document.createElement('link');
    style.rel='stylesheet';
    style.href=new URL('ride.css',import.meta.url).href;
    const body = document.createElement('section');
    shadow.append(style,body);
    root=createRoot(body);
    mounts.set(host,root);
  }
  root.render(<Theme theme={themes[defaultThemeSlug]} mode="light">{children}</Theme>);
}
export function renderAvatar(host, name, url) {
  mount(host, <Avatar name={name} src={url || undefined} size={48} tooltip={false} />);
}
export function clear(host) {
  mounts.get(host)?.render(null);
}
