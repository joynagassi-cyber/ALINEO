function safePrefix(value: string) {
  const normalized = value.replace(/[^A-Za-z0-9_-]/g, "");
  return `${normalized || "alineo-svg"}-`;
}

/** Prefix fragment IDs and their references so separate inline SVGs cannot collide. */
export function scopeSvgIds(svg: string, namespace: string) {
  const prefix = safePrefix(namespace);
  let scoped = svg.replace(/\bid\s*=\s*(["'])([^"']+)\1/g, (_match, quote: string, id: string) => {
    return `id=${quote}${prefix}${id}${quote}`;
  });
  scoped = scoped.replace(
    /url\(\s*(["']?)#([^\s)'" ]+)\1\s*\)/g,
    (_match, quote: string, id: string) => {
      return `url(${quote}#${prefix}${id}${quote})`;
    },
  );
  scoped = scoped.replace(
    /((?:xlink:)?href\s*=\s*)(["'])#([^"']+)\2/g,
    (_match, attribute: string, quote: string, id: string) =>
      `${attribute}${quote}#${prefix}${id}${quote}`,
  );
  scoped = scoped.replace(
    /\b(aria-labelledby|aria-describedby)\s*=\s*(["'])([^"']+)\2/g,
    (_match, attribute: string, quote: string, ids: string) =>
      `${attribute}=${quote}${ids
        .split(/\s+/)
        .map((id) => `${prefix}${id}`)
        .join(" ")}${quote}`,
  );
  return scoped;
}
