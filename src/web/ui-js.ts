export const UI_JS = `
(function() {
  const API_BASE = '';
  let memories = [];
  let deletingId = null;

  const byId = (id) => document.getElementById(id);
  const elements = {
    loading: byId('loading'),
    error: byId('error'),
    empty: byId('empty'),
    memoriesList: byId('memoriesList'),
    searchInput: byId('searchInput'),
    modal: byId('modal'),
    deleteModal: byId('deleteModal'),
    modalTitle: byId('modalTitle'),
    memoryForm: byId('memoryForm'),
    scopeSelect: byId('scopeSelect'),
    contentInput: byId('contentInput'),
    tagsInput: byId('tagsInput'),
  };

  function textElement(tag, className, text) {
    const element = document.createElement(tag);
    if (className) element.className = className;
    element.textContent = text;
    return element;
  }

  function actionButton(label, className, id, onClick) {
    const button = textElement('button', className, label);
    button.dataset.id = id;
    button.addEventListener('click', () => onClick(id));
    return button;
  }

  async function requestJSON(path, options) {
    const response = await fetch(API_BASE + path, options);
    if (!response.ok) throw new Error('Request failed');
    return await response.json();
  }

  async function fetchMemories() {
    showLoading();
    try {
      const data = await requestJSON('/api/memories');
      memories = data.memories || [];
      renderMemories();
    } catch (err) {
      showError(errorMessage(err));
    }
  }

  async function searchMemories(query) {
    showLoading();
    try {
      const data = await requestJSON('/api/search?q=' + encodeURIComponent(query));
      memories = data.memories || [];
      renderMemories();
    } catch (err) {
      showError(errorMessage(err));
    }
  }

  async function createMemory(data) {
    return await requestJSON('/api/memories', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
  }

  async function updateMemory(id, data) {
    return await requestJSON('/api/memories/' + encodeURIComponent(id), {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
  }

  async function deleteMemory(id) {
    const response = await fetch(API_BASE + '/api/memories/' + encodeURIComponent(id), { method: 'DELETE' });
    if (!response.ok) throw new Error('Delete failed');
  }

  function renderMemories() {
    hideLoading();
    hideError();
    elements.memoriesList.replaceChildren();

    if (memories.length === 0) {
      elements.empty.classList.remove('hidden');
      return;
    }

    elements.empty.classList.add('hidden');
    elements.memoriesList.replaceChildren(...memories.map(renderMemoryCard));
  }

  function renderMemoryCard(memory) {
    const card = document.createElement('div');
    card.className = 'memory-card';
    card.dataset.id = memory.id;

    const header = document.createElement('div');
    header.className = 'memory-header';
    header.appendChild(textElement('span', 'memory-scope', memory.scope.kind));

    const actions = document.createElement('div');
    actions.className = 'memory-actions';
    actions.appendChild(actionButton('Edit', 'icon-btn edit-btn', memory.id, startEdit));
    actions.appendChild(actionButton('Delete', 'icon-btn delete-btn', memory.id, confirmDelete));
    header.appendChild(actions);

    card.appendChild(header);
    card.appendChild(textElement('div', 'memory-content', memory.content));
    if (memory.tags.length > 0) card.appendChild(renderTags(memory.tags));
    card.appendChild(textElement('div', 'memory-meta', 'Updated: ' + new Date(memory.updatedAt || memory.createdAt).toLocaleString()));
    return card;
  }

  function renderTags(tags) {
    const wrapper = document.createElement('div');
    wrapper.className = 'memory-tags';
    for (const tag of tags) wrapper.appendChild(textElement('span', 'tag', tag));
    return wrapper;
  }

  function startEdit(id) {
    const memory = memories.find((item) => item.id === id);
    const card = cardFor(id);
    if (!memory || !card || card.querySelector('.edit-form')) return;

    const form = document.createElement('div');
    form.className = 'edit-form';
    const textarea = document.createElement('textarea');
    textarea.rows = 3;
    textarea.value = memory.content;
    const input = document.createElement('input');
    input.type = 'text';
    input.placeholder = 'Tags (comma-separated)';
    input.value = memory.tags.join(', ');
    const actions = document.createElement('div');
    actions.className = 'edit-actions';
    actions.appendChild(actionButton('Cancel', 'btn-secondary cancel-edit-btn', id, cancelEdit));
    actions.appendChild(actionButton('Save', 'btn-primary save-edit-btn', id, saveEdit));
    form.append(textarea, input, actions);

    setCardView(card, 'none');
    card.appendChild(form);
  }

  function cancelEdit(id) {
    const card = cardFor(id);
    if (!card) return;
    const form = card.querySelector('.edit-form');
    if (form) form.remove();
    setCardView(card, '');
  }

  async function saveEdit(id) {
    const card = cardFor(id);
    const textarea = card && card.querySelector('.edit-form textarea');
    const input = card && card.querySelector('.edit-form input');
    if (!textarea || !input) return;

    const content = textarea.value.trim();
    if (!content) {
      alert('Content is required');
      return;
    }

    try {
      await updateMemory(id, { content, tags: splitTags(input.value) });
      await fetchMemories();
    } catch (err) {
      showError(errorMessage(err));
    }
  }

  function confirmDelete(id) {
    deletingId = id;
    elements.deleteModal.classList.remove('hidden');
  }

  async function doDelete() {
    if (!deletingId) return;
    try {
      await deleteMemory(deletingId);
      deletingId = null;
      elements.deleteModal.classList.add('hidden');
      await fetchMemories();
    } catch (err) {
      showError(errorMessage(err));
    }
  }

  function cardFor(id) {
    return document.querySelector('.memory-card[data-id="' + CSS.escape(id) + '"]');
  }

  function setCardView(card, display) {
    const content = card.querySelector('.memory-content');
    const tags = card.querySelector('.memory-tags');
    if (content) content.style.display = display;
    if (tags) tags.style.display = display;
  }

  function splitTags(value) {
    return value.split(',').map((tag) => tag.trim()).filter(Boolean);
  }

  function errorMessage(err) {
    return err instanceof Error ? err.message : String(err);
  }

  function showModal() {
    elements.modalTitle.textContent = 'Add Memory';
    elements.memoryForm.reset();
    elements.modal.classList.remove('hidden');
  }

  function hideModal() { elements.modal.classList.add('hidden'); }
  function showLoading() { elements.loading.classList.remove('hidden'); elements.error.classList.add('hidden'); }
  function hideLoading() { elements.loading.classList.add('hidden'); }
  function showError(message) { hideLoading(); elements.error.textContent = message; elements.error.classList.remove('hidden'); }
  function hideError() { elements.error.classList.add('hidden'); }

  byId('addBtn').addEventListener('click', showModal);
  byId('cancelBtn').addEventListener('click', hideModal);
  byId('refreshBtn').addEventListener('click', fetchMemories);
  byId('searchBtn').addEventListener('click', runSearch);
  byId('clearSearchBtn').addEventListener('click', () => { elements.searchInput.value = ''; fetchMemories(); });
  byId('cancelDeleteBtn').addEventListener('click', () => { deletingId = null; elements.deleteModal.classList.add('hidden'); });
  byId('confirmDeleteBtn').addEventListener('click', doDelete);

  elements.searchInput.addEventListener('keypress', (event) => { if (event.key === 'Enter') runSearch(); });
  elements.memoryForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const content = elements.contentInput.value.trim();
    if (!content) {
      alert('Content is required');
      return;
    }
    try {
      await createMemory({ scope: elements.scopeSelect.value, content, tags: splitTags(elements.tagsInput.value) });
      hideModal();
      await fetchMemories();
    } catch (err) {
      showError(errorMessage(err));
    }
  });

  function runSearch() {
    const query = elements.searchInput.value.trim();
    if (query) searchMemories(query);
    else fetchMemories();
  }

  fetchMemories();
})();
`.trim()
