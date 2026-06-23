import { UI_CSS } from "./ui-css"
import { UI_JS } from "./ui-js"

export const UI_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>OpenCode Memory Manager</title>
  <style>${UI_CSS}</style>
</head>
<body>
  <div class="container">
    <header>
      <h1>OpenCode Memory Manager</h1>
      <div class="actions">
        <button id="refreshBtn" class="btn-secondary">Refresh</button>
        <button id="addBtn" class="btn-primary">Add Memory</button>
      </div>
    </header>
    
    <div class="search-bar">
      <input type="text" id="searchInput" placeholder="Search memories..." />
      <button id="searchBtn" class="btn-secondary">Search</button>
      <button id="clearSearchBtn" class="btn-text">Clear</button>
    </div>
    
    <div id="loading" class="loading hidden">Loading...</div>
    <div id="error" class="error hidden"></div>
    <div id="empty" class="empty hidden">No memories found.</div>
    
    <div id="memoriesList" class="memories-list"></div>
  </div>
  
  <div id="modal" class="modal hidden">
    <div class="modal-content">
      <h2 id="modalTitle">Add Memory</h2>
      <form id="memoryForm">
        <div class="form-group">
          <label for="scopeSelect">Scope</label>
          <select id="scopeSelect">
            <option value="global">Global</option>
            <option value="user">User</option>
            <option value="project" selected>Project</option>
            <option value="session">Session</option>
          </select>
        </div>
        <div class="form-group">
          <label for="contentInput">Content</label>
          <textarea id="contentInput" rows="4" required></textarea>
        </div>
        <div class="form-group">
          <label for="tagsInput">Tags (comma-separated)</label>
          <input type="text" id="tagsInput" placeholder="tag1, tag2, tag3" />
        </div>
        <div class="form-actions">
          <button type="button" id="cancelBtn" class="btn-secondary">Cancel</button>
          <button type="submit" class="btn-primary">Save</button>
        </div>
      </form>
    </div>
  </div>
  
  <div id="deleteModal" class="modal hidden">
    <div class="modal-content">
      <h2>Delete Memory</h2>
      <p>Are you sure you want to delete this memory?</p>
      <div class="form-actions">
        <button id="cancelDeleteBtn" class="btn-secondary">Cancel</button>
        <button id="confirmDeleteBtn" class="btn-danger">Delete</button>
      </div>
    </div>
  </div>
  
  <script>${UI_JS}</script>
</body>
</html>`

export function renderUI(): string {
  return UI_HTML
}
