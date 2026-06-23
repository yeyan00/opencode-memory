import { describe, expect, test } from "bun:test"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { renderUI } from "../../src/web/ui-html"

describe("UI HTML", () => {
  test("renders complete HTML document", () => {
    const html = renderUI()
    expect(html).toContain("<!DOCTYPE html>")
    expect(html).toContain("<html lang=\"en\">")
    expect(html).toContain("</html>")
  })

  test("contains all required UI elements", () => {
    const html = renderUI()
    expect(html).toContain("id=\"memoriesList\"")
    expect(html).toContain("id=\"searchInput\"")
    expect(html).toContain("id=\"modal\"")
    expect(html).toContain("id=\"deleteModal\"")
    expect(html).toContain("id=\"memoryForm\"")
    expect(html).toContain("id=\"scopeSelect\"")
    expect(html).toContain("id=\"contentInput\"")
    expect(html).toContain("id=\"tagsInput\"")
  })

  test("contains scope options", () => {
    const html = renderUI()
    expect(html).toContain('value="global"')
    expect(html).toContain('value="user"')
    expect(html).toContain('value="project"')
    expect(html).toContain('value="session"')
  })

  test("contains CSS styles", () => {
    const html = renderUI()
    expect(html).toContain("<style>")
    expect(html).toContain(".container")
    expect(html).toContain(".memory-card")
    expect(html).toContain(".btn-primary")
  })

  test("contains JavaScript", () => {
    const html = renderUI()
    expect(html).toContain("<script>")
    expect(html).toContain("fetchMemories")
    expect(html).toContain("createMemory")
    expect(html).toContain("updateMemory")
    expect(html).toContain("deleteMemory")
  })

  test("no emoji icons", () => {
    const html = renderUI()
    // Check for common emoji ranges
    const hasEmoji = /[\u{1F600}-\u{1F64F}]|[\u{1F300}-\u{1F5FF}]|[\u{1F680}-\u{1F6FF}]|[\u{1F1E0}-\u{1F1FF}]|[\u{2600}-\u{26FF}]|[\u{2700}-\u{27BF}]/u.test(html)
    expect(hasEmoji).toBe(false)
  })

  test("client script does not use innerHTML for rendering memory data", () => {
    const source = readFileSync(join(import.meta.dir, "../../src/web/ui-js.ts"), "utf8")
    expect(source).not.toContain("innerHTML")
  })
})
