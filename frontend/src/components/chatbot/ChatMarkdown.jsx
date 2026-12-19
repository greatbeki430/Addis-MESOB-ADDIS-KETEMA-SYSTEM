// frontend/src/components/chatbot/ChatMarkdown.jsx
// Safe markdown renderer for chat messages.
// Escape-first strategy: ALL input HTML is escaped before markdown transforms,
// so the only tags in the output are the ones WE generate.

import { useMemo } from "react";
import { C, F } from "../../styles/theme";

const escapeHtml = (str = "") =>
  str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

// Safe inline renderer: escape, then apply markdown with our own tags only.
const renderInline = (raw = "") => {
  let t = escapeHtml(raw);
  // inline code first so its content isn't re-processed
  t = t.replace(/`([^`]+)`/g, '<code class="cm-code">$1</code>');
  t = t.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  t = t.replace(/(^|[^*])\*([^*]+)\*/g, "$1<em>$2</em>");
  // links: only http(s), never javascript:
  t = t.replace(
    /\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g,
    '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>',
  );
  return t;
};

const MiniTable = ({ rows }) => {
  const header = rows[0];
  const body = rows
    .slice(1)
    .filter((r) => !r.every((c) => /^:?-{2,}:?$/.test(c.trim())));
  return (
    <div
      style={{
        overflowX: "auto",
        margin: "8px 0",
        borderRadius: 8,
        border: `1px solid ${C.border}`,
      }}
    >
      <table
        style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}
      >
        <thead>
          <tr>
            {header.map((cell, i) => (
              <th
                key={i}
                style={{
                  padding: "6px 10px",
                  background: "#EEF3FF",
                  color: C.dark,
                  fontSize: 11,
                  fontWeight: 700,
                  textAlign: "left",
                  borderBottom: `1px solid ${C.border}`,
                }}
                dangerouslySetInnerHTML={{ __html: renderInline(cell) }}
              />
            ))}
          </tr>
        </thead>
        <tbody>
          {body.map((row, ri) => (
            <tr key={ri}>
              {row.map((cell, ci) => (
                <td
                  key={ci}
                  style={{
                    padding: "6px 10px",
                    color: "#1E293B",
                    borderBottom:
                      ri < body.length - 1 ? `1px solid ${C.border}55` : "none",
                  }}
                  dangerouslySetInnerHTML={{ __html: renderInline(cell) }}
                />
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};

const ChatMarkdown = ({ content = "" }) => {
  const elements = useMemo(() => {
    const lines = content.split("\n");
    const out = [];
    let tableRows = [];
    let inTable = false;

    const flushTable = (key) => {
      if (tableRows.length) out.push(<MiniTable key={key} rows={tableRows} />);
      tableRows = [];
      inTable = false;
    };

    lines.forEach((line, i) => {
      const trimmed = line.trim();

      if (trimmed.startsWith("|") && trimmed.endsWith("|")) {
        inTable = true;
        tableRows.push(
          trimmed
            .slice(1, -1)
            .split("|")
            .map((c) => c.trim()),
        );
        return;
      }
      if (inTable) flushTable(`table-${i}`);

      if (!trimmed) {
        out.push(<div key={`sp-${i}`} style={{ height: 4 }} />);
        return;
      }
      if (trimmed === "---") {
        out.push(
          <hr
            key={`hr-${i}`}
            style={{
              border: "none",
              borderTop: `1px solid ${C.border}`,
              margin: "8px 0",
            }}
          />,
        );
        return;
      }
      if (/^#{1,3}\s/.test(trimmed)) {
        const level = trimmed.match(/^#+/)[0].length;
        out.push(
          <div
            key={`h-${i}`}
            style={{
              margin: "12px 0 4px",
              fontSize: level === 1 ? 16 : level === 2 ? 14.5 : 13.5,
              fontWeight: 700,
              color: C.dark,
              fontFamily: F.sans,
            }}
            dangerouslySetInnerHTML={{
              __html: renderInline(trimmed.replace(/^#+\s*/, "")),
            }}
          />,
        );
        return;
      }
      if (trimmed.startsWith("- ") || trimmed.startsWith("• ")) {
        out.push(
          <div
            key={`li-${i}`}
            style={{ display: "flex", gap: 6, margin: "2px 0", paddingLeft: 8 }}
          >
            <span style={{ color: C.primary, flexShrink: 0 }}>•</span>
            <span
              style={{ fontSize: 13, color: "#1E293B", lineHeight: 1.55 }}
              dangerouslySetInnerHTML={{
                __html: renderInline(trimmed.replace(/^[-•]\s*/, "")),
              }}
            />
          </div>,
        );
        return;
      }
      const ol = trimmed.match(/^(\d+)\.\s+(.+)/);
      if (ol) {
        out.push(
          <div
            key={`ol-${i}`}
            style={{ display: "flex", gap: 6, margin: "2px 0", paddingLeft: 8 }}
          >
            <span
              style={{
                color: C.muted,
                fontWeight: 700,
                minWidth: 16,
                flexShrink: 0,
                fontSize: 12.5,
              }}
            >
              {ol[1]}.
            </span>
            <span
              style={{ fontSize: 13, color: "#1E293B", lineHeight: 1.55 }}
              dangerouslySetInnerHTML={{ __html: renderInline(ol[2]) }}
            />
          </div>,
        );
        return;
      }
      if (trimmed.startsWith("> ")) {
        out.push(
          <div
            key={`bq-${i}`}
            style={{
              margin: "4px 0",
              padding: "6px 12px",
              borderLeft: `3px solid ${C.gold}`,
              background: "#FBF6E3",
              borderRadius: "0 6px 6px 0",
              fontSize: 12.5,
              color: C.dark,
            }}
            dangerouslySetInnerHTML={{ __html: renderInline(trimmed.slice(2)) }}
          />,
        );
        return;
      }
      out.push(
        <p
          key={`p-${i}`}
          style={{
            margin: "4px 0",
            fontSize: 13,
            color: "#1E293B",
            lineHeight: 1.6,
          }}
          dangerouslySetInnerHTML={{ __html: renderInline(trimmed) }}
        />,
      );
    });

    if (inTable) flushTable("table-end");
    return out;
  }, [content]);

  return (
    <div>
      {elements}
      <style>{`
        .cm-code {
          background: ${C.bg};
          color: ${C.primary};
          padding: 1px 5px;
          border-radius: 4px;
          font-size: 11.5px;
          font-family: monospace;
        }
        a { color: ${C.primary}; text-decoration: underline; }
      `}</style>
    </div>
  );
};

export default ChatMarkdown;
