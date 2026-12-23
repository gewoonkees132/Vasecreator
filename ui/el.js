/**
 * An element for the top bar, the cards and the Designs screen (the panels
 * use `h` of ui/controls.js, which sets properties).
 * @param {string} tag
 * @param {Record<string, unknown>} [props] `class`, `text`, `html` (markup of our own, such as an icon) and listeners
 *   (`onclick`); any other is an attribute, an empty one when true and none when false or null
 * @param {(Node | string)[]} [children]
 */
export function el(tag, props = {}, children = []) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') node.className = v;
    else if (k === 'html') node.innerHTML = v;
    else if (k === 'text') node.textContent = v;
    else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else if (v === true) node.setAttribute(k, '');
    else if (v !== false && v != null) node.setAttribute(k, v);
  }
  for (const c of children) node.append(c);
  return node;
}
