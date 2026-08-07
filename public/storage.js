export class StorageManager {
  constructor() {
    this.key = 'diaryEntries';
  }

  getAllEntries() {
    const entries = localStorage.getItem(this.key);
    return entries ? JSON.parse(entries).sort((a, b) => new Date(b.date) - new Date(a.date)) : [];
  }

  getEntry(id) {
    const entries = this.getAllEntries();
    return entries.find(entry => entry.id === id);
  }

  addEntry(entry) {
    const entries = this.getAllEntries();
    const newEntry = {
      ...entry,
      id: Date.now().toString(),
      date: new Date().toISOString(),
    };
    entries.push(newEntry);
    this._saveEntries(entries);
    return newEntry;
  }

  updateEntry(id, updatedContent) {
    let entries = this.getAllEntries();
    const entryIndex = entries.findIndex(entry => entry.id === id);
    if (entryIndex > -1) {
      entries[entryIndex] = { ...entries[entryIndex], ...updatedContent, lastModified: new Date().toISOString() };
      this._saveEntries(entries);
      return entries[entryIndex];
    }
    return null;
  }

  deleteEntry(id) {
    let entries = this.getAllEntries();
    const newEntries = entries.filter(entry => entry.id !== id);
    this._saveEntries(newEntries);
  }

  _saveEntries(entries) {
    localStorage.setItem(this.key, JSON.stringify(entries));
  }

  initDummyData() {
    if (this.getAllEntries().length === 0) {
      const dummyEntries = [
        {
          id: '1',
          title: 'First Day',
          content: 'This is my first diary entry! I am excited to start this journey of self-reflection.',
          date: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString(),
          tags: ['personal', 'milestone'],
        },
        {
          id: '2',
          title: 'A Walk in the Park',
          content: 'Today, I took a long walk in the park. The weather was beautiful and the birds were singing. It was very peaceful.',
          date: new Date(Date.now() - 1 * 24 * 60 * 60 * 1000).toISOString(),
          tags: ['nature', 'relax'],
        },
        {
          id: '3',
          title: 'Learned Something New',
          content: 'I spent the afternoon learning about web development. It\'s challenging but very rewarding. I built a small component.',
          date: new Date().toISOString(),
          tags: ['learning', 'coding'],
        },
      ];
      this._saveEntries(dummyEntries);
    }
  }
}