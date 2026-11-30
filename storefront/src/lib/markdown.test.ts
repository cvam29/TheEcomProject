import assert from "node:assert/strict";
import { test } from "node:test";
import { markdown } from "./markdown.ts";

test("markdown_renders_headings_paragraphs_lists_bold_and_links", () => {
  const src = "# Title\n\nFirst line\nsame paragraph.\n\n## Returns\n- One **bold**\n- Two [mail](mailto:a@b.example)\nAfter the list\n\n### Small";
  assert.equal(
    markdown(src),
    [
      "<h2>Title</h2>",
      "<p>First line same paragraph.</p>",
      "<h2>Returns</h2>",
      '<ul><li>One <strong>bold</strong></li><li>Two <a href="mailto:a@b.example">mail</a></li></ul>',
      "<p>After the list</p>",
      "<h3>Small</h3>",
    ].join("\n"),
  );
});

test("markdown_escapes_html_and_drops_unsafe_links", () => {
  assert.equal(markdown('<script>alert("x")</script>'), "<p>&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;</p>");
  assert.equal(markdown("[a](javascript:void) [b](//evil.example) [c](/help/terms)"), '<p>a b <a href="/help/terms">c</a></p>');
});
