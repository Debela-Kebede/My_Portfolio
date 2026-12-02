/**
 * Advanced Code Editor Module
 * Integrates Monaco Editor with GitHub file management
 */

class CodeEditorManager {
  constructor() {
    this.editor = null;
    this.openFiles = new Map();
    this.activeFile = null;
    this.fileTree = [];
    this.repoConfig = null;
    this.authToken = null;
  }

  /**
   * Initialize the Code Editor
   */
  async init(apiClient, repoConfig, authToken) {
    this.apiClient = apiClient;
    this.repoConfig = repoConfig;
    this.authToken = authToken;

    // Wait for Monaco to load
    await this.waitForMonaco();

    // Initialize Monaco Editor
    this.initMonacoEditor();

    // Setup event listeners
    this.setupEventListeners();

    // Load file tree
    await this.loadFileTree();
  }

  /**
   * Wait for Monaco Editor to be available
   */
  waitForMonaco() {
    return new Promise((resolve) => {
      if (window.monaco) {
        resolve();
      } else {
        const checkMonaco = setInterval(() => {
          if (window.monaco) {
            clearInterval(checkMonaco);
            resolve();
          }
        }, 100);
      }
    });
  }

  /**
   * Initialize Monaco Editor instance
   */
  initMonacoEditor() {
    const container = document.getElementById('monacoEditorContainer');
    
    this.editor = monaco.editor.create(container, {
      value: '',
      language: 'plaintext',
      theme: 'vs-dark',
      automaticLayout: true,
      minimap: { enabled: true },
      fontSize: 14,
      lineNumbers: 'on',
      roundedSelection: true,
      scrollBeyondLastLine: false,
      wordWrap: 'on',
      tabSize: 2,
      insertSpaces: true,
      formatOnPaste: true,
      formatOnType: true,
    });

    // Track cursor position
    this.editor.onDidChangeCursorPosition((e) => {
      this.updateEditorStatus(e.position);
    });

    // Track content changes
    this.editor.onDidChangeModelContent(() => {
      if (this.activeFile) {
        this.activeFile.modified = true;
        this.updateTabIndicator(this.activeFile.path);
      }
    });

    // Hide placeholder
    document.getElementById('editorPlaceholder').classList.add('hidden');
  }

  /**
   * Setup all event listeners
   */
  setupEventListeners() {
    // Refresh tree
    document.getElementById('codeRefreshTreeBtn').addEventListener('click', () => {
      this.loadFileTree();
    });

    // New file
    document.getElementById('codeNewFileBtn').addEventListener('click', () => {
      this.createNewFile();
    });

    // New folder
    document.getElementById('codeNewFolderBtn').addEventListener('click', () => {
      this.createNewFolder();
    });

    // File filter
    document.getElementById('codeFileFilter').addEventListener('input', (e) => {
      this.filterFiles(e.target.value);
    });

    // Format code
    document.getElementById('formatCodeBtn').addEventListener('click', () => {
      this.formatCode();
    });

    // Save file
    document.getElementById('saveFileBtn').addEventListener('click', () => {
      this.saveCurrentFile();
    });

    // Preview refresh
    document.getElementById('togglePreviewBtn').addEventListener('click', () => {
      this.refreshPreview();
    });

    // Open preview in new tab
    document.getElementById('openPreviewBtn').addEventListener('click', () => {
      this.openPreviewNewTab();
    });
  }

  /**
   * Load repository file tree from GitHub
   */
  async loadFileTree() {
    try {
      const response = await this.apiClient.get('/api/admin/github/tree');
      
      if (response.ok) {
        const data = await response.json();
        this.fileTree = data.files || [];
        this.renderFileTree();
      } else {
        this.showError('Failed to load file tree');
      }
    } catch (error) {
      console.error('Error loading file tree:', error);
      this.showError('Error loading file tree');
    }
  }

  /**
   * Render file tree in the sidebar
   */
  renderFileTree() {
    const container = document.getElementById('codeFileTree');
    container.innerHTML = '';

    // Group files by directory
    const tree = this.buildTreeStructure(this.fileTree);
    
    // Render tree
    this.renderTreeNode(tree, container, 0);
  }

  /**
   * Build hierarchical tree structure from flat file list
   */
  buildTreeStructure(files) {
    const root = { name: '', children: {}, files: [] };

    files.forEach(file => {
      const parts = file.path.split('/');
      let current = root;

      parts.forEach((part, index) => {
        if (index === parts.length - 1) {
          // It's a file
          current.files.push({ ...file, name: part });
        } else {
          // It's a directory
          if (!current.children[part]) {
            current.children[part] = { name: part, children: {}, files: [] };
          }
          current = current.children[part];
        }
      });
    });

    return root;
  }

  /**
   * Render a tree node recursively
   */
  renderTreeNode(node, container, depth) {
    // Render directories first
    Object.keys(node.children).sort().forEach(dirName => {
      const dir = node.children[dirName];
      
      const folderDiv = document.createElement('div');
      folderDiv.className = 'file-tree-item file-tree-folder';
      folderDiv.style.paddingLeft = `${depth * 12 + 16}px`;
      folderDiv.innerHTML = `
        <i class="fas fa-chevron-right folder-toggle"></i>
        <i class="fas fa-folder file-icon-folder"></i>
        <span class="file-name">${this.escapeHtml(dirName)}</span>
      `;
      
      const childContainer = document.createElement('div');
      childContainer.className = 'file-tree-children hidden';
      
      folderDiv.addEventListener('click', () => {
        folderDiv.classList.toggle('expanded');
        childContainer.classList.toggle('hidden');
      });
      
      container.appendChild(folderDiv);
      container.appendChild(childContainer);
      
      this.renderTreeNode(dir, childContainer, depth + 1);
    });

    // Render files
    node.files.sort((a, b) => a.name.localeCompare(b.name)).forEach(file => {
      const fileDiv = document.createElement('div');
      fileDiv.className = 'file-tree-item';
      fileDiv.style.paddingLeft = `${depth * 12 + 16}px`;
      fileDiv.dataset.path = file.path;
      
      const icon = this.getFileIcon(file.name);
      fileDiv.innerHTML = `
        <i class="${icon.class} ${icon.color}"></i>
        <span class="file-name">${this.escapeHtml(file.name)}</span>
      `;
      
      fileDiv.addEventListener('click', () => {
        this.openFile(file.path);
      });
      
      container.appendChild(fileDiv);
    });
  }

  /**
   * Get appropriate icon for file type
   */
  getFileIcon(filename) {
    const ext = filename.split('.').pop().toLowerCase();
    
    const icons = {
      html: { class: 'fab fa-html5', color: 'file-icon-html' },
      css: { class: 'fab fa-css3-alt', color: 'file-icon-css' },
      js: { class: 'fab fa-js', color: 'file-icon-js' },
      mjs: { class: 'fab fa-js', color: 'file-icon-js' },
      json: { class: 'fas fa-brackets-curly', color: 'file-icon-json' },
      md: { class: 'fab fa-markdown', color: 'file-icon-md' },
      svg: { class: 'fas fa-bezier-curve', color: 'file-icon-svg' },
      jpg: { class: 'fas fa-image', color: 'file-icon-image' },
      jpeg: { class: 'fas fa-image', color: 'file-icon-image' },
      png: { class: 'fas fa-image', color: 'file-icon-image' },
      gif: { class: 'fas fa-image', color: 'file-icon-image' },
      ico: { class: 'fas fa-image', color: 'file-icon-image' },
    };
    
    return icons[ext] || { class: 'fas fa-file', color: '' };
  }

  /**
   * Open a file in the editor
   */
  async openFile(filePath) {
    // Check if already open
    if (this.openFiles.has(filePath)) {
      this.switchToFile(filePath);
      return;
    }

    try {
      // Fetch file content from GitHub
      const response = await this.apiClient.get(`/api/admin/github/files/${encodeURIComponent(filePath)}`);
      
      if (response.ok) {
        const fileData = await response.json();
        
        // Add to open files
        const fileInfo = {
          path: filePath,
          content: fileData.content || '',
          sha: fileData.sha,
          modified: false,
          language: this.detectLanguage(filePath),
        };
        
        this.openFiles.set(filePath, fileInfo);
        this.addEditorTab(fileInfo);
        this.switchToFile(filePath);
        
        // Update preview if HTML
        if (filePath.endsWith('.html')) {
          this.updatePreview(fileData.content);
        }
      } else {
        this.showError(`Failed to open file: ${filePath}`);
      }
    } catch (error) {
      console.error('Error opening file:', error);
      this.showError('Error opening file');
    }
  }

  /**
   * Detect programming language from file path
   */
  detectLanguage(filePath) {
    const ext = filePath.split('.').pop().toLowerCase();
    
    const languages = {
      html: 'html',
      css: 'css',
      js: 'javascript',
      mjs: 'javascript',
      json: 'json',
      md: 'markdown',
      xml: 'xml',
      svg: 'xml',
      yml: 'yaml',
      yaml: 'yaml',
      toml: 'toml',
      sql: 'sql',
      sh: 'shell',
      ps1: 'powershell',
    };
    
    return languages[ext] || 'plaintext';
  }

  /**
   * Add a tab for an open file
   */
  addEditorTab(fileInfo) {
    const container = document.getElementById('editorTabsContainer');
    
    // Remove placeholder if exists
    const placeholder = container.querySelector('.tab-placeholder');
    if (placeholder) {
      placeholder.remove();
    }

    const tab = document.createElement('button');
    tab.className = 'editor-tab';
    tab.dataset.path = fileInfo.path;
    
    const fileName = fileInfo.path.split('/').pop();
    const icon = this.getFileIcon(fileName);
    
    tab.innerHTML = `
      <i class="${icon.class} ${icon.color}"></i>
      <span>${this.escapeHtml(fileName)}</span>
      <span class="tab-close" data-path="${fileInfo.path}">×</span>
    `;
    
    // Click to switch
    tab.addEventListener('click', (e) => {
      if (!e.target.classList.contains('tab-close')) {
        this.switchToFile(fileInfo.path);
      }
    });
    
    // Close tab
    tab.querySelector('.tab-close').addEventListener('click', (e) => {
      e.stopPropagation();
      this.closeFile(fileInfo.path);
    });
    
    container.appendChild(tab);
  }

  /**
   * Switch to a different open file
   */
  switchToFile(filePath) {
    const fileInfo = this.openFiles.get(filePath);
    if (!fileInfo) return;

    this.activeFile = fileInfo;

    // Update editor content and language
    const model = monaco.editor.createModel(fileInfo.content, fileInfo.language);
    this.editor.setModel(model);

    // Update active tab
    document.querySelectorAll('.editor-tab').forEach(tab => {
      tab.classList.toggle('active', tab.dataset.path === filePath);
    });

    // Update active file in tree
    document.querySelectorAll('.file-tree-item').forEach(item => {
      item.classList.toggle('active', item.dataset.path === filePath);
    });

    // Update status bar
    document.getElementById('editorLanguage').innerHTML = `
      <i class="fas fa-code"></i> ${fileInfo.language}
    `;

    // Enable save button
    document.getElementById('saveFileBtn').disabled = false;

    // Update preview if HTML
    if (filePath.endsWith('.html')) {
      this.updatePreview(fileInfo.content);
    }
  }

  /**
   * Close a file
   */
  closeFile(filePath) {
    // Check if modified
    const fileInfo = this.openFiles.get(filePath);
    if (fileInfo && fileInfo.modified) {
      if (!confirm(`${filePath} has unsaved changes. Close anyway?`)) {
        return;
      }
    }

    // Remove from open files
    this.openFiles.delete(filePath);

    // Remove tab
    const tab = document.querySelector(`.editor-tab[data-path="${filePath}"]`);
    if (tab) {
      tab.remove();
    }

    // If was active, switch to another file or show placeholder
    if (this.activeFile && this.activeFile.path === filePath) {
      if (this.openFiles.size > 0) {
        const nextFile = Array.from(this.openFiles.keys())[0];
        this.switchToFile(nextFile);
      } else {
        this.showEditorPlaceholder();
      }
    }
  }

  /**
   * Show editor placeholder
   */
  showEditorPlaceholder() {
    this.activeFile = null;
    this.editor.setValue('');
    document.getElementById('editorPlaceholder').classList.remove('hidden');
    document.getElementById('saveFileBtn').disabled = true;
    
    // Add placeholder tab
    const container = document.getElementById('editorTabsContainer');
    if (container.children.length === 0) {
      container.innerHTML = `
        <div class="tab-placeholder">
          <i class="fas fa-code"></i>
          <span>No files open</span>
        </div>
      `;
    }
  }

  /**
   * Update tab indicator for modified files
   */
  updateTabIndicator(filePath) {
    const tab = document.querySelector(`.editor-tab[data-path="${filePath}"]`);
    if (tab) {
      const fileName = filePath.split('/').pop();
      const fileInfo = this.openFiles.get(filePath);
      const indicator = fileInfo && fileInfo.modified ? ' •' : '';
      tab.querySelector('span:not(.tab-close)').textContent = fileName + indicator;
    }
  }

  /**
   * Update editor status bar
   */
  updateEditorStatus(position) {
    document.getElementById('editorPosition').innerHTML = `
      <i class="fas fa-location-crosshairs"></i> Ln ${position.lineNumber}, Col ${position.column}
    `;
  }

  /**
   * Format current code
   */
  async formatCode() {
    if (!this.activeFile) return;
    
    await this.editor.getAction('editor.action.formatDocument').run();
  }

  /**
   * Save current file to GitHub
   */
  async saveCurrentFile() {
    if (!this.activeFile) return;

    const content = this.editor.getValue();
    const commitMessage = `Update ${this.activeFile.path.split('/').pop()}`;

    try {
      const response = await this.apiClient.put(`/api/admin/github/files/${encodeURIComponent(this.activeFile.path)}`, {
        content,
        message: commitMessage,
        sha: this.activeFile.sha,
        branch: this.repoConfig.default_branch || 'main',
      });

      if (response.ok) {
        const data = await response.json();
        this.activeFile.sha = data.content.sha;
        this.activeFile.modified = false;
        this.updateTabIndicator(this.activeFile.path);
        this.showSuccess('File saved successfully!');
      } else {
        this.showError('Failed to save file');
      }
    } catch (error) {
      console.error('Error saving file:', error);
      this.showError('Error saving file');
    }
  }

  /**
   * Create new file
   */
  async createNewFile() {
    const fileName = prompt('Enter new file name (e.g., newpage.html):');
    if (!fileName) return;

    // Create empty file in editor
    const fileInfo = {
      path: fileName,
      content: '',
      sha: null,
      modified: true,
      language: this.detectLanguage(fileName),
    };

    this.openFiles.set(fileName, fileInfo);
    this.addEditorTab(fileInfo);
    this.switchToFile(fileName);
  }

  /**
   * Create new folder
   */
  async createNewFolder() {
    alert('Create a new file with a path like "newfolder/file.html" to create folders automatically.');
  }

  /**
   * Filter files in tree
   */
  filterFiles(query) {
    const items = document.querySelectorAll('.file-tree-item');
    const lowerQuery = query.toLowerCase();

    items.forEach(item => {
      const fileName = item.querySelector('.file-name').textContent.toLowerCase();
      const matches = fileName.includes(lowerQuery);
      item.style.display = matches ? 'flex' : 'none';
    });
  }

  /**
   * Update live preview
   */
  updatePreview(html) {
    const previewFrame = document.getElementById('previewFrame');
    const placeholder = document.getElementById('previewPlaceholder');
    
    if (html && html.trim()) {
      previewFrame.classList.remove('hidden');
      placeholder.classList.add('hidden');
      
      // Write HTML to iframe
      previewFrame.srcdoc = html;
    } else {
      previewFrame.classList.add('hidden');
      placeholder.classList.remove('hidden');
    }
  }

  /**
   * Refresh preview
   */
  refreshPreview() {
    if (this.activeFile && this.activeFile.path.endsWith('.html')) {
      const content = this.editor.getValue();
      this.updatePreview(content);
    }
  }

  /**
   * Open preview in new tab
   */
  openPreviewNewTab() {
    if (this.activeFile && this.activeFile.path.endsWith('.html')) {
      const content = this.editor.getValue();
      const blob = new Blob([content], { type: 'text/html' });
      const url = URL.createObjectURL(blob);
      window.open(url, '_blank');
    }
  }

  /**
   * Show success message
   */
  showSuccess(message) {
    // Could integrate with existing notification system
    alert(message);
  }

  /**
   * Show error message
   */
  showError(message) {
    // Could integrate with existing notification system
    alert(message);
  }

  /**
   * Escape HTML
   */
  escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
  }
}

// Export for use in app.js
window.CodeEditorManager = CodeEditorManager;
