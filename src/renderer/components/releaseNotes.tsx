import type { ReactNode } from 'react';

/**
 * Release notes 渲染管线
 *
 * electron-updater 的 `releaseNotes` 来自 GitHub 的 Atom feed，feed 里的
 * `<content>` 是 GitHub **渲染后的 HTML**（我们的 Release 正文是 Markdown 写的，
 * GitHub 会先渲染成 HTML 再塞进 feed）。所以这里必须先把 HTML 降级回
 * Markdown，再交给下面的 Markdown 渲染器 —— 否则弹窗里会直接显示
 * `<h1>` / `<p>` 这类原始标签。
 *
 * 降级用 DOMParser 而不是正则：能正确处理嵌套标签、实体解码、属性，
 * 且不会引入 dangerouslySetInnerHTML。
 */

const CJK =
  /[\u3400-\u4dbf\u4e00-\u9fff\u3040-\u30ff\u30a1-\u30fc\uac00-\ud7af]/;
const BULLET = /^\s*[-*•]\s+/;
const HEADING = /^\s*#{1,6}\s+/;
const INLINE = /(\*\*[^*]+\*\*|__[^_]+__|`[^`]+`|\[[^\]]+\]\([^)]+\))/g;

/* ────────────────────────── HTML → Markdown ────────────────────────── */

function isHtmlLike(text: string): boolean {
  return /<\/?[a-z][a-z0-9]*(\s[^>]*)?>/i.test(text);
}

function domToMarkdown(root: Node): string {
  const blocks: string[] = [];

  const inlineOf = (node: Node): string => {
    let out = '';
    node.childNodes.forEach((child) => {
      if (child.nodeType === 3 /* TEXT */) {
        out += child.nodeValue ?? '';
        return;
      }
      if (child.nodeType !== 1 /* ELEMENT */) return;
      const el = child as HTMLElement;
      const tag = el.tagName.toLowerCase();
      switch (tag) {
        case 'br':
          out += '\n';
          break;
        case 'strong':
        case 'b':
          out += `**${inlineOf(el)}**`;
          break;
        case 'em':
        case 'i':
          out += `*${inlineOf(el)}*`;
          break;
        case 'del':
        case 's':
          out += `~~${inlineOf(el)}~~`;
          break;
        case 'code':
          out += `\`${el.textContent ?? ''}\``;
          break;
        case 'a': {
          const href = el.getAttribute('href') ?? '';
          const text = inlineOf(el).trim();
          out += href ? `[${text}](${href})` : text;
          break;
        }
        case 'img': {
          const src = el.getAttribute('src') ?? '';
          const alt = el.getAttribute('alt') ?? '';
          out += `![${alt}](${src})`;
          break;
        }
        default:
          out += inlineOf(el);
      }
    });
    return out;
  };

  const walkBlock = (node: Node): void => {
    node.childNodes.forEach((child) => {
      if (child.nodeType === 3 /* TEXT */) {
        const t = (child.nodeValue ?? '').trim();
        if (t) blocks.push(t);
        return;
      }
      if (child.nodeType !== 1 /* ELEMENT */) return;
      const el = child as HTMLElement;
      const tag = el.tagName.toLowerCase();

      switch (tag) {
        case 'h1':
        case 'h2':
        case 'h3':
        case 'h4':
        case 'h5':
        case 'h6': {
          const level = Number(tag[1]);
          const text = inlineOf(el).trim();
          if (text) blocks.push(`${'#'.repeat(level)} ${text}`);
          return;
        }
        case 'p': {
          const text = inlineOf(el).trim();
          if (text) blocks.push(text);
          return;
        }
        case 'hr':
          blocks.push('---');
          return;
        case 'pre': {
          const code = (el.textContent ?? '').trimEnd();
          if (code) blocks.push('```\n' + code + '\n```');
          return;
        }
        case 'blockquote': {
          const inner = domToMarkdown(el)
            .split('\n')
            .map((l) => (l ? `> ${l}` : '>'))
            .join('\n')
            .trim();
          if (inner) blocks.push(inner);
          return;
        }
        case 'ul':
        case 'ol': {
          const ordered = tag === 'ol';
          let idx = 1;
          const items: string[] = [];
          el.childNodes.forEach((li) => {
            if (li.nodeType !== 1) return;
            const liEl = li as HTMLElement;
            if (liEl.tagName.toLowerCase() !== 'li') return;
            const text = inlineOf(liEl)
              .split('\n')
              .map((l) => l.trim())
              .filter(Boolean)
              .join(' ');
            if (text) items.push(ordered ? `${idx++}. ${text}` : `- ${text}`);
          });
          if (items.length) blocks.push(items.join('\n'));
          return;
        }
        case 'table': {
          const rows: string[] = [];
          el.querySelectorAll('tr').forEach((tr) => {
            const cells = Array.from(tr.children)
              .filter((c) => ['td', 'th'].includes(c.tagName.toLowerCase()))
              .map((c) => inlineOf(c).trim());
            if (cells.length) rows.push(`| ${cells.join(' | ')} |`);
          });
          if (rows.length) blocks.push(rows.join('\n'));
          return;
        }
        default: {
          // div / section / span 等容器：递归进去
          const before = blocks.length;
          walkBlock(el);
          // 如果里面只有纯文本（没有块级子元素），当作段落处理
          if (blocks.length === before) {
            const text = inlineOf(el).trim();
            if (text) blocks.push(text);
          }
          return;
        }
      }
    });
  };

  walkBlock(root);
  return blocks.join('\n\n');
}

export function htmlToMarkdown(html: string): string {
  try {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    return domToMarkdown(doc.body);
  } catch {
    return html;
  }
}

/** 把任意来源的 release notes 统一成 Markdown 文本 */
export function normalizeNotes(raw: string): string {
  if (!raw) return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (isHtmlLike(trimmed)) return htmlToMarkdown(trimmed);
  return raw;
}

/* ────────────────────────── Markdown 渲染 ────────────────────────── */

/**
 * 双语 release notes 里同一组列表会同时出现中英文条目，
 * 这里按当前界面语言只保留一份，避免同一个更新说明显示两遍。
 */
function filterByLang(md: string, lang: string): string {
  const wantCJK = /^(zh|ja|ko)/.test(lang);
  const lines = md.split(/\r?\n/);
  const out: string[] = [];
  let i = 0;
  while (i < lines.length) {
    if (BULLET.test(lines[i])) {
      const group: string[] = [];
      while (i < lines.length && BULLET.test(lines[i])) group.push(lines[i++]);
      const mixed =
        group.some((l) => CJK.test(l)) && group.some((l) => !CJK.test(l));
      out.push(
        ...(mixed ? group.filter((l) => CJK.test(l) === wantCJK) : group),
      );
      continue;
    }
    out.push(lines[i++]);
  }
  return out.join('\n');
}

function inline(text: string, key: string): ReactNode[] {
  return text
    .split(INLINE)
    .filter((s) => s !== '')
    .map((part, i) => {
      const k = `${key}-${i}`;
      if (/^\*\*[^*]+\*\*$/.test(part) || /^__[^_]+__$/.test(part))
        return <strong key={k}>{part.slice(2, -2)}</strong>;
      if (/^\*[^*]+\*$/.test(part) || /^_[^_]+_$/.test(part))
        return <em key={k}>{part.slice(1, -1)}</em>;
      if (/^`[^`]+`$/.test(part))
        return (
          <code className="upd-code" key={k}>
            {part.slice(1, -1)}
          </code>
        );
      const link = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(part);
      if (link) return <span key={k}>{link[1]}</span>;
      return <span key={k}>{part}</span>;
    });
}

/** 把 Markdown 渲染成一组 React 节点（无 dangerouslySetInnerHTML） */
export function renderNotes(raw: string, lang: string): ReactNode[] {
  const md = normalizeNotes(raw);
  if (!md.trim()) return [];

  const lines = filterByLang(md, lang).split(/\r?\n/);
  const nodes: ReactNode[] = [];
  let list: string[] = [];
  let key = 0;

  const flushList = () => {
    if (!list.length) return;
    nodes.push(
      <ul className="upd-list" key={`ul-${key++}`}>
        {list.map((item, i) => (
          <li key={i}>{inline(item.replace(BULLET, '').trim(), `i-${key}-${i}`)}</li>
        ))}
      </ul>,
    );
    list = [];
  };

  // 连续的 `>` 行必须合并成一个引用块：HTML 里的 <br> 会被转成换行，
  // 逐行渲染会变成一堆挤在一起的独立方框。
  let quote: string[] = [];
  const flushQuote = () => {
    const parts = quote.filter((q) => q.trim() !== '');
    quote = [];
    if (!parts.length) return;
    nodes.push(
      <blockquote className="upd-quote" key={`q-${key++}`}>
        {parts.map((p, i) => (
          <span key={i}>
            {inline(p, `qi-${key}-${i}`)}
            {i < parts.length - 1 ? <br /> : null}
          </span>
        ))}
      </blockquote>,
    );
  };

  for (let li = 0; li < lines.length; li++) {
    const line = lines[li].replace(/\s+$/, '');
    if (!line.trim()) {
      flushList();
      flushQuote();
      continue;
    }
    if (BULLET.test(line)) {
      flushQuote();
      list.push(line);
      continue;
    }
    if (/^\s*>\s?/.test(line)) {
      flushList();
      quote.push(line.replace(/^\s*>\s?/, ''));
      continue;
    }
    flushList();
    flushQuote();
    if (HEADING.test(line)) {
      const level = (line.match(HEADING)?.[0].trim().length ?? 3) as number;
      const cls = level <= 1 ? 'upd-h upd-h--top' : 'upd-h';
      nodes.push(
        <h3 className={cls} key={`h-${key++}`}>
          {inline(line.replace(HEADING, '').trim(), `hi-${key}`)}
        </h3>,
      );
    } else if (/^\s*(---|\*\*\*|___)\s*$/.test(line)) {
      nodes.push(<div className="upd-hr" key={`hr-${key++}`} />);
    } else if (/^\s*```/.test(line)) {
      // 代码块：``` 开启，逐行收集直到下一个 ```
      const code: string[] = [];
      let j = li + 1;
      for (; j < lines.length; j++) {
        if (/^\s*```/.test(lines[j])) break;
        code.push(lines[j]);
      }
      nodes.push(
        <pre className="upd-pre" key={`pre-${key++}`}>
          {code.join('\n')}
        </pre>,
      );
      li = j; // 跳过代码块内容与结束围栏
    } else {
      nodes.push(
        <p className="upd-p" key={`p-${key++}`}>
          {inline(line.trim(), `pi-${key}`)}
        </p>,
      );
    }
  }
  flushList();
  flushQuote();
  return nodes;
}
