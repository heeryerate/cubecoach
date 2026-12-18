type Child = Node | string | false | undefined;

/** Makes an element. Props starting with "on" are listeners, the rest are attributes. */
export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K, props: Record<string, string | boolean | ((e: any) => void) | undefined> = {}, ...children: Child[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (v === true) el.setAttribute(k, '');
    else if (v) el.setAttribute(k, v);
  }
  el.append(...children.filter((c): c is Node | string => c !== false && c !== undefined));
  return el;
}
