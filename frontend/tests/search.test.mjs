import test from "node:test";
import assert from "node:assert/strict";
import { isPagedResponse, plainSnippet } from "../src/utils/searchHelpers.js";

test("accepts a normal paged response", () => {
  assert.equal(isPagedResponse({ items: [], total: 13 }), true);
});

test("rejects a missing or negative total", () => {
  assert.equal(isPagedResponse({ items: [] }), false);
  assert.equal(isPagedResponse({ items: [], total: -1 }), false);
});

test("removes Markdown images from preview text", () => {
  assert.equal(plainSnippet("Hello ![Image](/media/a.png) world"), "Hello world");
});