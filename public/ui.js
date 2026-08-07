export class UIManager {
  constructor(storage, viewManager) {
    this.storage = storage;
    this.viewManager = viewManager;
    this.modal = document.getElementById('modal');
    this.modalTitle = document.getElementById('modal-title');
    this.modalBody = document.getElementById('modal-body');
  }

  showModal(title, content) {
    this.modalTitle.textContent = title;
    if (typeof content === 'string') {
      this.modalBody.innerHTML = content;
    } else {
      this.modalBody.innerHTML = '';
      this.modalBody.appendChild(content);
    }
    this.modal.classList.remove('hidden');
  }

  hideModal() {
    this.modal.classList.add('hidden');
  }
}