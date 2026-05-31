const loginView = document.getElementById('login-view');
const panelView = document.getElementById('panel-view');
const loginForm = document.getElementById('login-form');
const loginError = document.getElementById('login-error');
const postForm = document.getElementById('post-form');
const bannerForm = document.getElementById('banner-form');
const postError = document.getElementById('post-error');
const bannerError = document.getElementById('banner-error');
const submitButton = document.getElementById('submit-button');
const bannerSubmitButton = document.getElementById('banner-submit-button');
const adminPostsList = document.getElementById('admin-posts-list');
const adminBannersList = document.getElementById('admin-banners-list');
const previewList = document.getElementById('preview-list');
const bannerPreview = document.getElementById('banner-preview');
const photosInput = document.getElementById('photos-input');
const bannerImageInput = document.getElementById('banner-image-input');
const logoutButton = document.getElementById('logout-button');

let selectedFiles = [];
let selectedBannerFile = null;

function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function formatDate(dateString) {
  if (!dateString) {
    return 'Без даты';
  }

  return new Intl.DateTimeFormat('ru-RU', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(dateString));
}

function showPanel() {
  loginView.hidden = true;
  panelView.hidden = false;
}

function showLogin() {
  panelView.hidden = true;
  loginView.hidden = false;
}

function authHeaders() {
  return {};
}

function parseLinksTextarea(value) {
  return value
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const [label, ...urlParts] = line.split('|');
      return {
        label: String(label || '').trim(),
        url: String(urlParts.join('|') || '').trim(),
      };
    })
    .filter((link) => link.label && link.url);
}

function resetFileInput() {
  const dataTransfer = new DataTransfer();
  selectedFiles.forEach((file) => dataTransfer.items.add(file));
  photosInput.files = dataTransfer.files;
}

function renderPreviews() {
  previewList.innerHTML = selectedFiles
    .map((file, index) => {
      const url = URL.createObjectURL(file);
      return `
        <div class="preview-item">
          <img src="${url}" alt="${escapeHtml(file.name)}" />
          <button
            class="preview-remove"
            type="button"
            data-preview-index="${index}"
            aria-label="Удалить фото"
          >
            ×
          </button>
        </div>
      `;
    })
    .join('');
}

function renderBannerPreview() {
  if (!selectedBannerFile) {
    bannerPreview.innerHTML = '';
    return;
  }

  const url = URL.createObjectURL(selectedBannerFile);
  bannerPreview.innerHTML = `
    <div class="preview-item">
      <img src="${url}" alt="${escapeHtml(selectedBannerFile.name)}" />
      <button class="preview-remove" type="button" id="remove-banner-preview" aria-label="Удалить баннер">×</button>
    </div>
  `;
}

function updateSelectedFiles(fileList) {
  selectedFiles = Array.from(fileList).slice(0, 10);
  resetFileInput();
  renderPreviews();
}

async function fetchJson(url) {
  const response = await fetch(url);

  if (!response.ok) {
    throw new Error('Не удалось загрузить данные');
  }

  return response.json();
}

function renderAdminPosts(posts) {
  if (!posts.length) {
    adminPostsList.innerHTML = '<div class="empty-admin">Постов пока нет</div>';
    return;
  }

  adminPostsList.innerHTML = posts
    .map((post) => {
      const preview = post.photos[0]
        ? `<img class="admin-post-thumb" src="/uploads/${encodeURIComponent(post.photos[0])}" alt="${escapeHtml(post.title)}" />`
        : '<div class="admin-post-thumb admin-post-thumb--empty">без фото</div>';

      return `
        <div class="admin-post-row">
          <div class="admin-post-date">${formatDate(post.published_at || post.created_at)}<br />${post.read_time_minutes} мин</div>
          <div>
            <div class="admin-post-title">${escapeHtml(post.title)}</div>
            <div class="admin-post-subtitle">${post.links.length ? `${post.links.length} ссылок` : 'без ссылок'}</div>
          </div>
          ${preview}
          <button class="edit-button" type="button" data-edit-post-id="${post.id}" data-post-title="${escapeHtml(post.title)}" data-post-body="${escapeHtml(post.body)}" data-post-links="${escapeHtml(post.links.map(l => l.label + ' | ' + l.url).join('\n'))}" data-post-read-time="${post.read_time_minutes}" data-post-published="${post.published_at || ''}">Редактировать</button>
          <button class="delete-button" type="button" data-post-id="${post.id}">Удалить</button>
        </div>
      `;
    })
    .join('');
}

function renderAdminBanners(banners) {
  if (!banners.length) {
    adminBannersList.innerHTML = '<div class="empty-admin">Баннеров пока нет</div>';
    return;
  }

  adminBannersList.innerHTML = banners
    .map((banner) => {
      const preview = banner.image_filename
        ? `<img class="admin-post-thumb" src="/uploads/${encodeURIComponent(banner.image_filename)}" alt="${escapeHtml(banner.title)}" />`
        : '<div class="admin-post-thumb admin-post-thumb--empty">без фото</div>';

      return `
        <div class="admin-banner-row">
          <div class="admin-banner-date">${formatDate(banner.event_date || banner.created_at)}</div>
          <div>
            <div class="admin-banner-title">${escapeHtml(banner.title)}</div>
            <div class="admin-banner-subtitle">${escapeHtml(banner.text)}</div>
          </div>
          ${preview}
          <button class="delete-button" type="button" data-banner-id="${banner.id}">Удалить</button>
        </div>
      `;
    })
    .join('');
}

async function refreshDashboard() {
  const [posts, banners] = await Promise.all([fetchJson('/api/posts'), fetchJson('/api/banners')]);
  renderAdminPosts(posts);
  renderAdminBanners(banners);
}

loginForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  loginError.hidden = true;

  const formData = new FormData(loginForm);
  const payload = {
    username: formData.get('username'),
    password: formData.get('password'),
  };

  try {
    const response = await fetch('/api/login', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });

    if (!response.ok) {
      throw new Error('auth');
    }

    const result = await response.json();
    showPanel();
    await refreshDashboard();
  } catch (_error) {
    loginError.hidden = false;
  }
});

photosInput.addEventListener('change', (event) => {
  updateSelectedFiles(event.target.files);
});

bannerImageInput.addEventListener('change', (event) => {
  selectedBannerFile = event.target.files[0] || null;
  renderBannerPreview();
});

previewList.addEventListener('click', (event) => {
  const button = event.target.closest('[data-preview-index]');

  if (!button) {
    return;
  }

  const index = Number(button.dataset.previewIndex);
  selectedFiles.splice(index, 1);
  resetFileInput();
  renderPreviews();
});

bannerPreview.addEventListener('click', (event) => {
  const button = event.target.closest('#remove-banner-preview');

  if (!button) {
    return;
  }

  selectedBannerFile = null;
  bannerImageInput.value = '';
  renderBannerPreview();
});

postForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  postError.hidden = true;
  submitButton.disabled = true;
  submitButton.textContent = 'Публикация...';

  const formData = new FormData();
  formData.append('title', document.getElementById('title-input').value.trim());
  formData.append('body', document.getElementById('body-input').value.trim());
  formData.append('published_at', document.getElementById('published-at-input').value.trim());
  formData.append('read_time_minutes', document.getElementById('read-time-input').value.trim() || '3');
  formData.append('links_json', JSON.stringify(parseLinksTextarea(document.getElementById('links-input').value)));
  selectedFiles.forEach((file) => formData.append('photos', file));

  try {
    const response = await fetch('/api/posts', {
      method: 'POST',
      headers: authHeaders(),
      body: formData,
    });

    if (response.status === 401) {
      showLogin();
      throw new Error('Сессия истекла. Войдите снова.');
    }

    const result = await response.json();

    if (!response.ok) {
      throw new Error(result.error || 'Не удалось опубликовать пост');
    }

    postForm.reset();
    selectedFiles = [];
    renderPreviews();
    await refreshDashboard();
  } catch (error) {
    postError.textContent = error.message;
    postError.hidden = false;
  } finally {
    submitButton.disabled = false;
    submitButton.textContent = 'Опубликовать пост';
  }
});

bannerForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  bannerError.hidden = true;
  bannerSubmitButton.disabled = true;
  bannerSubmitButton.textContent = 'Сохраняем...';

  const formData = new FormData();
  formData.append('title', document.getElementById('banner-title-input').value.trim());
  formData.append('text', document.getElementById('banner-text-input').value.trim());
  formData.append('event_date', document.getElementById('banner-date-input').value.trim());
  formData.append('link_url', document.getElementById('banner-link-input').value.trim());

  if (selectedBannerFile) {
    formData.append('image', selectedBannerFile);
  }

  try {
    const response = await fetch('/api/banners', {
      method: 'POST',
      headers: authHeaders(),
      body: formData,
    });

    if (response.status === 401) {
      showLogin();
      throw new Error('Сессия истекла. Войдите снова.');
    }

    const result = await response.json();

    if (!response.ok) {
      throw new Error(result.error || 'Не удалось сохранить баннер');
    }

    bannerForm.reset();
    selectedBannerFile = null;
    renderBannerPreview();
    await refreshDashboard();
  } catch (error) {
    bannerError.textContent = error.message;
    bannerError.hidden = false;
  } finally {
    bannerSubmitButton.disabled = false;
    bannerSubmitButton.textContent = 'Добавить баннер';
  }
});

adminPostsList.addEventListener('click', async (event) => {
  const button = event.target.closest('[data-post-id]');

  if (!button) {
    return;
  }

  const postId = button.dataset.postId;
  const confirmed = window.confirm('Удалить этот пост и все фотографии?');

  if (!confirmed) {
    return;
  }

  try {
    const response = await fetch(`/api/posts/${postId}`, {
      method: 'DELETE',
      headers: authHeaders(),
    });

    if (response.status === 401) {
      showLogin();
      return;
    }

    if (!response.ok) {
      throw new Error('Не удалось удалить пост');
    }

    await refreshDashboard();
  } catch (error) {
    window.alert(error.message);
  }
});

adminBannersList.addEventListener('click', async (event) => {
  const button = event.target.closest('[data-banner-id]');

  if (!button) {
    return;
  }

  const bannerId = button.dataset.bannerId;
  const confirmed = window.confirm('Удалить баннер с главной страницы?');

  if (!confirmed) {
    return;
  }

  try {
    const response = await fetch(`/api/banners/${bannerId}`, {
      method: 'DELETE',
      headers: authHeaders(),
    });

    if (response.status === 401) {
      showLogin();
      return;
    }

    if (!response.ok) {
      throw new Error('Не удалось удалить баннер');
    }

    await refreshDashboard();
  } catch (error) {
    window.alert(error.message);
  }
});

logoutButton.addEventListener('click', async () => {
  try {
    await fetch('/api/logout', {
      method: 'POST',
    });
  } catch (_error) {
    // Ignore network errors on logout and still return to the login view.
  }

  showLogin();
});

// ── Edit post modal ──────────────────────────────────────────────

let editingPostId = null;

function openEditModal(post) {
  editingPostId = post.id;
  document.getElementById('edit-title-input').value = post.title;
  document.getElementById('edit-body-input').value = post.body;
  document.getElementById('edit-read-time-input').value = post.readTime;
  document.getElementById('edit-published-at-input').value = post.published || '';
  document.getElementById('edit-links-input').value = post.links;
  document.getElementById('edit-error').hidden = true;
  document.getElementById('edit-modal').hidden = false;
}

function closeEditModal() {
  document.getElementById('edit-modal').hidden = true;
  editingPostId = null;
}

adminPostsList.addEventListener('click', (event) => {
  const button = event.target.closest('[data-edit-post-id]');
  if (!button) return;

  openEditModal({
    id: button.dataset.editPostId,
    title: button.dataset.postTitle,
    body: button.dataset.postBody,
    links: button.dataset.postLinks,
    readTime: button.dataset.postReadTime,
    published: button.dataset.postPublished,
  });
});

document.getElementById('edit-cancel-button').addEventListener('click', closeEditModal);

document.getElementById('edit-modal').addEventListener('click', (event) => {
  if (event.target === document.getElementById('edit-modal')) closeEditModal();
});

document.getElementById('edit-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const saveBtn = document.getElementById('edit-save-button');
  const errorEl = document.getElementById('edit-error');
  errorEl.hidden = true;
  saveBtn.disabled = true;
  saveBtn.textContent = 'Сохраняем...';

  const payload = {
    title: document.getElementById('edit-title-input').value.trim(),
    body: document.getElementById('edit-body-input').value.trim(),
    published_at: document.getElementById('edit-published-at-input').value.trim() || null,
    read_time_minutes: Number(document.getElementById('edit-read-time-input').value.trim()) || 3,
    links: parseLinksTextarea(document.getElementById('edit-links-input').value),
  };

  try {
    const response = await fetch(`/api/posts/${editingPostId}`, {
      method: 'PUT',
      headers: { ...authHeaders(), 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    if (response.status === 401) { showLogin(); return; }
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || 'Не удалось сохранить пост');

    closeEditModal();
    await refreshDashboard();
  } catch (error) {
    errorEl.textContent = error.message;
    errorEl.hidden = false;
  } finally {
    saveBtn.disabled = false;
    saveBtn.textContent = 'Сохранить';
  }
});

async function bootstrap() {
  try {
    const response = await fetch('/api/session');

    if (!response.ok) {
      showLogin();
      return;
    }

    showPanel();
    await refreshDashboard();
  } catch (_error) {
    showLogin();
  }
}

bootstrap();
