/* 把 Skill 和 Kanon 写法的 Markdown 变成网页，只认它们用到的写法：标题、段落、列表、表格、代码块、行内代码、粗体。
 * 遇到不认识的写法就报错，免得悄悄显示成乱的。 */
'use strict';
const esc = (s) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
function inline(s) { // 先把代码抽出来，里面的星号不当粗体；粗体里可以夹代码
  const codes = [], text = esc(s).replace(/`([^`]+)`/g, (_, x) => `\0${codes.push(x) - 1}\0`);
  return text.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/\0(\d+)\0/g, (_, i) => `<code>${codes[i]}</code>`);
}
const cells = (row) => row.split('|').slice(1, -1).map((x) => x.trim());

module.exports = function markdown(text) {
  const lines = text.split('\n'), out = [];
  const take = (test) => { const got = []; while (lines.length && test(lines[0])) got.push(lines.shift()); return got; };
  while (lines.length) {
    const line = lines[0];
    if (!line.trim()) { lines.shift(); continue; }
    const code = line.match(/^```(\w+)$/), head = line.match(/^(#{1,3}) (.*)$/), list = line.match(/^(-|\d+\.) /);
    if (code) {
      lines.shift();
      out.push(`<pre class="${code[1]}" tabindex="0">${esc(take((x) => x !== '```').join('\n'))}</pre>`);
      lines.shift();
    } else if (head) {
      lines.shift();
      out.push(`<h${head[1].length + 1}>${inline(head[2])}</h${head[1].length + 1}>`);
    } else if (list) {
      const tag = list[1] === '-' ? 'ul' : 'ol', mark = tag === 'ul' ? /^- / : /^\d+\. /;
      out.push(`<${tag}>${take((x) => mark.test(x)).map((x) => `<li>${inline(x.replace(mark, ''))}</li>`).join('')}</${tag}>`);
    } else if (line[0] === '|') {
      const [top, , ...rows] = take((x) => x[0] === '|').map(cells);
      out.push(`<div class="table"><table><thead><tr>${top.map((x) => `<th>${inline(x)}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((x) => `<td>${inline(x)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`);
    } else if (/^( |>|\* |_|<|!)/.test(line)) throw new Error(`markdown.cjs 不认识这一行：${line}`);
    else out.push(`<p>${take((x) => x.trim() && !/^(```|#|- |\d+\. |\|)/.test(x)).map(inline).join('<br>')}</p>`);
  }
  return out.join('\n');
};
