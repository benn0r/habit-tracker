import { Fragment } from "react";

type Tags = Record<string, (content: string) => React.ReactNode>;
const DEFAULT_TAGS: Tags = {
  b: (content) => <strong>{content}</strong>,
  code: (content) => <code>{content}</code>,
};

/** Renders the simple, unnested tags of a translated message, such as <b>…</b>. */
export function rich(text: string, tags: Tags = {}) {
  return text.split(/(<(\w+)>.*?<\/\2>)/g).map((part, index, parts) => {
    // Every tagged part is followed by its captured tag name.
    if (index % 3 === 2) return null;
    if (index % 3 === 0) return part;
    const name = parts[index + 1];
    const render = tags[name] || DEFAULT_TAGS[name];
    const content = part.slice(name.length + 2, -(name.length + 3));
    return <Fragment key={index}>{render ? render(content) : content}</Fragment>;
  });
}
