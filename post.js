const postRoot = document.getElementById('post-root');
const postId = Number(window.location.pathname.split('/').pop());

function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function formatDate(dateString) {
  const date = new Date(dateString);

  return new Intl.DateTimeFormat('ru-RU', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

function renderPhotos(photos, title) {
  if (!photos?.length) {
    return '';
  }

  if (photos.length === 1) {
    return `<img class="post-photo-single" src="/uploads/${encodeURIComponent(photos[0])}" alt="${title}" loading="lazy" />`;
  }

  return `
    <div class="post-gallery" aria-label="Фотогалерея">
      ${photos
        .map(
          (filename, index) => `
            <img src="/uploads/${encodeURIComponent(filename)}" alt="${title} — фото ${index + 1}" loading="lazy" />
          `
        )
        .join('')}
    </div>
  `;
}

function renderLinks(links) {
  if (!links?.length) {
    return '';
  }

  return `
    <div class="post-links">
      ${links
        .map(
          (link) => `
            <a class="post-link-chip" href="${escapeHtml(link.url)}" target="_blank" rel="noreferrer noopener">
              ${escapeHtml(link.label)}
            </a>
          `
        )
        .join('')}
    </div>
  `;
}

function renderShareLinks(post) {
  const postUrl = window.location.href;
  const shareText = `${post.title} — Дом культуры`;

  const links = [
    { label: 'VK', url: `https://vk.com/share.php?url=${encodeURIComponent(postUrl)}` },
  ];

  return links
    .map(
      (link) => `
        <a class="share-link" href="${link.url}" target="_blank" rel="noreferrer noopener">
          ${link.label}
        </a>
      `
    )
    .join('');
}

function renderPost(post) {
  document.title = `${post.title} | Дом культуры`;
  postRoot.innerHTML = `
    <article class="post-detail">
      <h1 class="post-detail__title">${escapeHtml(post.title)}</h1>
      <div class="post-meta">
        <span>${formatDate(post.published_at || post.created_at)}</span>
        <span>${post.read_time_minutes} мин чтения</span>
      </div>
      ${renderPhotos(post.photos, escapeHtml(post.title))}
      <p class="post-detail__body">${escapeHtml(post.body)}</p>
      ${renderLinks(post.links)}
    </article>
    <aside class="detail-aside">
      <h3>Поделиться публикацией</h3>
      <p class="detail-aside__meta">Отправьте новость в соцсети или мессенджеры.</p>
      <div class="share-links">
        ${renderShareLinks(post)}
      </div>
    </aside>
  `;
}

async function loadPost() {
  if (!Number.isInteger(postId) || postId <= 0) {
    postRoot.innerHTML = '<div class="empty-state">Некорректная ссылка на публикацию</div>';
    return;
  }

  try {
    const response = await fetch(`/api/posts/${postId}`);

    if (!response.ok) {
      throw new Error('Публикация не найдена');
    }

    const post = await response.json();
    renderPost(post);
  } catch (error) {
    postRoot.innerHTML = `<div class="empty-state">${error.message}</div>`;
  }
}

loadPost();
