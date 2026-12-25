// The frame the harness puts around text from outside, a file's lines or what a command printed, so that the model takes it
// for data: a line `<quoted source="command output">` before it and a line `</quoted>` behind it. The two lines say nothing
// to a person, so what the chat shows is what stands between them. A closing tag inside the text arrives broken, `<\/quoted`,
// and is put together again here.

/** @typedef {{ source: string, data: string, start: number, from: number, to: number, end: number | null }} Quote */

/**
 * The quotes a text holds, in their order: the source each names, the text between its tags as its writer wrote it, and where
 * in the text its tag starts, its text runs `from` and `to`, and its closing tag ends; `end` is null for a last one that nothing closes.
 * @param {string} text
 * @returns {Quote[]}
 */
function quotesIn(text) {
  const found = [];
  const opening = /<quoted\b(?:\s+source="([^"]*)")?[^>]*>\r?\n?/gi;
  const closing = /\r?\n?<\/quoted>/gi;
  for (let open; (open = opening.exec(text));) {
    const from = closing.lastIndex = open.index + open[0].length;
    const close = closing.exec(text);
    const to = close ? close.index : text.length;
    const end = close ? to + close[0].length : null;
    found.push({ source: open[1] || "", data: text.slice(from, to).replace(/<\\\/quoted/gi, "</quoted"), start: open.index, from, to, end });
    if (end === null) break;
    opening.lastIndex = end;
  }
  return found;
}

/**
 * A call's text without the two lines of the harness's frame, all else as it is. The frame is the text's first line, or stands
 * under a heading of one line that names what is quoted: a file's path, `grep`, or a command's end before its output. A
 * line of the same form anywhere else is the text's own and stays.
 * @param {string} text
 * @returns {string}
 */
function withoutFrame(text) {
  const [quote] = quotesIn(text);
  if (!quote || quote.end === null) return text;
  const heading = text.slice(0, quote.start);
  const after = text.slice(quote.end);
  const ownLines = /^<quoted source="[^"\n]+">\n$/.test(text.slice(quote.start, quote.from))
    && text.slice(quote.to, quote.end) === "\n</quoted>" && (!after || after.startsWith("\n"));
  const headed = !heading || (heading.indexOf("\n") === heading.length - 1
    && (quote.source === "command output" || heading.replace(/"/g, "'").startsWith(quote.source)));
  return ownLines && headed ? heading + quote.data + after : text;
}

export { quotesIn, withoutFrame };
