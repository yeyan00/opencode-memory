export const UI_CSS = `
* { box-sizing: border-box; margin: 0; padding: 0; }
body {
  font-family: system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
  background: #f5f5f5;
  color: #333;
  line-height: 1.5;
}
.container {
  max-width: 1200px;
  margin: 0 auto;
  padding: 20px;
}
header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 20px;
  padding-bottom: 20px;
  border-bottom: 1px solid #ddd;
}
h1 { font-size: 1.5rem; font-weight: 600; }
.actions { display: flex; gap: 10px; }
.search-bar {
  display: flex;
  gap: 10px;
  margin-bottom: 20px;
}
.search-bar input {
  flex: 1;
  padding: 10px;
  border: 1px solid #ccc;
  border-radius: 4px;
  font-size: 14px;
}
.btn-primary, .btn-secondary, .btn-text, .btn-danger {
  padding: 10px 16px;
  border: none;
  border-radius: 4px;
  cursor: pointer;
  font-size: 14px;
  font-weight: 500;
}
.btn-primary {
  background: #0066cc;
  color: white;
}
.btn-primary:hover { background: #0052a3; }
.btn-secondary {
  background: #e0e0e0;
  color: #333;
}
.btn-secondary:hover { background: #d0d0d0; }
.btn-text {
  background: transparent;
  color: #666;
}
.btn-text:hover { color: #333; }
.btn-danger {
  background: #dc3545;
  color: white;
}
.btn-danger:hover { background: #c82333; }
.loading, .error, .empty {
  text-align: center;
  padding: 40px;
  color: #666;
}
.error { color: #dc3545; }
.hidden { display: none !important; }
.memories-list {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.memory-card {
  background: white;
  border: 1px solid #ddd;
  border-radius: 8px;
  padding: 16px;
}
.memory-card:hover { border-color: #0066cc; }
.memory-header {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  margin-bottom: 8px;
}
.memory-scope {
  font-size: 12px;
  color: #666;
  text-transform: uppercase;
  letter-spacing: 0.5px;
}
.memory-actions {
  display: flex;
  gap: 8px;
}
.memory-content {
  font-size: 14px;
  line-height: 1.5;
  margin-bottom: 8px;
  white-space: pre-wrap;
}
.memory-tags {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}
.tag {
  background: #e8f0fe;
  color: #0066cc;
  padding: 2px 8px;
  border-radius: 12px;
  font-size: 12px;
}
.memory-meta {
  font-size: 12px;
  color: #999;
  margin-top: 8px;
}
.icon-btn {
  background: transparent;
  border: none;
  cursor: pointer;
  padding: 4px 8px;
  font-size: 14px;
  color: #666;
}
.icon-btn:hover { color: #333; }
.modal {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background: rgba(0,0,0,0.5);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 1000;
}
.modal-content {
  background: white;
  padding: 24px;
  border-radius: 8px;
  width: 90%;
  max-width: 500px;
}
.modal-content h2 {
  margin-bottom: 16px;
  font-size: 1.25rem;
}
.form-group {
  margin-bottom: 16px;
}
.form-group label {
  display: block;
  margin-bottom: 4px;
  font-weight: 500;
  font-size: 14px;
}
.form-group input,
.form-group select,
.form-group textarea {
  width: 100%;
  padding: 10px;
  border: 1px solid #ccc;
  border-radius: 4px;
  font-size: 14px;
  font-family: inherit;
}
.form-group textarea {
  resize: vertical;
}
.form-actions {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
  margin-top: 20px;
}
.edit-form {
  margin-top: 12px;
  padding-top: 12px;
  border-top: 1px solid #eee;
}
.edit-form textarea {
  width: 100%;
  padding: 8px;
  border: 1px solid #ccc;
  border-radius: 4px;
  font-size: 14px;
  margin-bottom: 8px;
}
.edit-form input {
  width: 100%;
  padding: 8px;
  border: 1px solid #ccc;
  border-radius: 4px;
  font-size: 14px;
  margin-bottom: 8px;
}
.edit-actions {
  display: flex;
  gap: 8px;
  justify-content: flex-end;
}
`.trim()
