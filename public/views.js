export class ViewManager {
  constructor(storage) {
    this.storage = storage;
    this.container = document.getElementById('view-container');
    this.app = null; // Will be set from DiaryApp
  }

  setApp(app) {
    this.app = app;
  }

  showView(view, params = {}) {
    this.container.innerHTML = '';
    switch (view) {
      case 'dashboard':
        this.renderDashboard();
        break;
      case 'all-entries':
        this.renderAllEntries();
        break;
      case 'add-entry':
        this.renderEntryForm();
        break;
      case 'edit-entry':
        this.renderEntryForm(params.id);
        break;
      case 'view-entry':
        this.renderEntryDetail(params.id);
        break;
      case 'search':
        this.renderSearch();
        break;
      case 'settings':
        this.renderSettings();
        break;
      default:
        this.container.innerHTML = `<h2>View not found</h2>`;
    }
  }

  renderDashboard() {
    const entries = this.storage.getAllEntries();
    const recentEntries = entries.slice(0, 3);
    this.container.innerHTML = `
      <div class="view-header">
        <h2>Dashboard</h2>
        <p>Welcome back! Here are your most recent entries.</p>
      </div>
      <div class="entry-list">
        ${recentEntries.length > 0 ? recentEntries.map(entry => this.getEntryCardHTML(entry)).join('') : '<p>No entries yet. Add one!</p>'}
      </div>
    `;
    this.addEntryCardEventListeners();
  }

  renderAllEntries() {
    const entries = this.storage.getAllEntries();
    this.container.innerHTML = `
      <div class="view-header">
        <h2>All Entries</h2>
      </div>
      <div class="entry-list">
        ${entries.length > 0 ? entries.map(entry => this.getEntryCardHTML(entry)).join('') : '<p>No entries found.</p>'}
      </div>
    `;
    this.addEntryCardEventListeners();
  }

  renderEntryForm(id = null) {
    const isEditing = id !== null;
    const entry = isEditing ? this.storage.getEntry(id) : null;

    this.container.innerHTML = `
      <div class="view-header">
        <h2>${isEditing ? 'Edit Entry' : 'Add New Entry'}</h2>
      </div>
      <form id="entry-form" class="entry-form">
        <input type="hidden" name="id" value="${id || ''}">
        <div class="form-group">
          <label for="title">Title</label>
          <input type="text" id="title" name="title" required value="${entry ? entry.title : ''}">
        </div>
        <div class="form-group">
          <label for="content">Content</label>
          <textarea id="content" name="content" rows="10" required>${entry ? entry.content : ''}</textarea>
        </div>
        <div class="form-group">
          <label for="tags">Tags (comma-separated)</label>
          <input type="text" id="tags" name="tags" value="${entry && entry.tags ? entry.tags.join(', ') : ''}">
        </div>
        <div class="form-actions">
          <button type="submit" class="btn-primary">${isEditing ? 'Update Entry' : 'Save Entry'}</button>
          ${isEditing ? `<button type="button" id="delete-btn" class="btn-danger">Delete</button>` : ''}
        </div>
      </form>
    `;

    document.getElementById('entry-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const formData = new FormData(e.target);
      const data = Object.fromEntries(formData.entries());
      const entryData = {
        title: data.title,
        content: data.content,
        tags: data.tags.split(',').map(tag => tag.trim()).filter(Boolean),
      };

      if (isEditing) {
        this.storage.updateEntry(id, entryData);
      } else {
        this.storage.addEntry(entryData);
      }
      this.app.navigateToView('all-entries');
    });

    if (isEditing) {
      document.getElementById('delete-btn').addEventListener('click', () => {
        if (confirm('Are you sure you want to delete this entry?')) {
          this.storage.deleteEntry(id);
          this.app.navigateToView('all-entries');
        }
      });
    }
  }

  renderEntryDetail(id) {
    const entry = this.storage.getEntry(id);
    if (!entry) {
      this.container.innerHTML = `<p>Entry not found.</p>`;
      return;
    }
    this.container.innerHTML = `
      <div class="view-header">
        <h2>${entry.title}</h2>
        <p class="entry-meta">
          ${new Date(entry.date).toLocaleDateString()}
          ${entry.tags && entry.tags.length > 0 ? `| Tags: ${entry.tags.join(', ')}` : ''}
        </p>
      </div>
      <div class="entry-content">
        ${entry.content.replace(/\n/g, '<br>')}
      </div>
       <div class="form-actions">
          <button type="button" class="btn-primary" id="edit-entry-btn" data-id="${entry.id}">Edit</button>
       </div>
    `;
    document.getElementById('edit-entry-btn').addEventListener('click', (e) => {
        this.app.navigateToView('edit-entry', { id: e.target.dataset.id });
    });
  }

  getEntryCardHTML(entry) {
    return `
      <div class="entry-card" data-id="${entry.id}">
        <h3>${entry.title}</h3>
        <p>${entry.content.substring(0, 100)}...</p>
        <div class="entry-meta">
          <span>${new Date(entry.date).toLocaleDateString()}</span>
        </div>
      </div>
    `;
  }

  addEntryCardEventListeners() {
    this.container.querySelectorAll('.entry-card').forEach(card => {
      card.addEventListener('click', (e) => {
        const id = e.currentTarget.dataset.id;
        this.app.navigateToView('view-entry', { id });
      });
    });
  }

  renderSearch() { /* Implementation for search can be added here */ }
  renderSettings() { /* Implementation for settings can be added here */ }
}