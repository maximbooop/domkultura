const postsContainer = document.getElementById('posts-container');
const bannersContainer = document.getElementById('banners-container');

function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function formatDate(dateString, withTime = false) {
  if (!dateString) {
    return '';
  }

  const date = new Date(dateString);

  return new Intl.DateTimeFormat('ru-RU', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    ...(withTime ? { hour: '2-digit', minute: '2-digit' } : {}),
  }).format(date);
}

function renderPhotos(photos, title) {
  if (!photos || photos.length === 0) {
    return '';
  }

  if (photos.length === 1) {
    return `
      <img
        class="post-photo-single"
        src="/uploads/${encodeURIComponent(photos[0])}"
        alt="${title}"
        loading="lazy"
      />
    `;
  }

  return `
    <div class="post-gallery" aria-label="Фотогалерея">
      ${photos
        .map(
          (filename, index) => `
            <img
              src="/uploads/${encodeURIComponent(filename)}"
              alt="${title} — фото ${index + 1}"
              loading="lazy"
            />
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

function renderPosts(posts) {
  if (!posts.length) {
    postsContainer.innerHTML = '<div class="empty-state">Новостей пока нет</div>';
    return;
  }

  postsContainer.innerHTML = posts
    .map(
      (post) => `
        <article class="post-card">
          <div class="post-card__meta">
            <span>${formatDate(post.published_at || post.created_at, true)}</span>
            <span>${post.read_time_minutes} мин чтения</span>
          </div>
          <h2 class="post-card__title">${escapeHtml(post.title)}</h2>
          ${renderPhotos(post.photos, escapeHtml(post.title))}
          <p class="post-card__body">${escapeHtml(post.body)}</p>
          ${renderLinks(post.links)}
          <div class="post-card__actions">
            <a class="read-more-link" href="/posts/${post.id}">Открыть публикацию</a>
          </div>
        </article>
      `
    )
    .join('');
}

function renderBanners(banners) {
  if (!banners.length) {
    bannersContainer.innerHTML = '<div class="empty-state">Баннеры пока не добавлены</div>';
    return;
  }

  bannersContainer.innerHTML = banners
    .map((banner) => {
      const href = banner.link_url || '#';
      const bannerImage = banner.image_filename
        ? `<img class="banner-card__image" src="/uploads/${encodeURIComponent(banner.image_filename)}" alt="${escapeHtml(banner.title)}" />`
        : '';

      return `
        <a class="banner-card ${banner.image_filename ? 'banner-card--with-image' : ''}" href="${escapeHtml(href)}">
          ${bannerImage}
          <div class="banner-card__content">
            ${banner.event_date ? `<div class="banner-card__date">${formatDate(banner.event_date, true)}</div>` : ''}
            <h3 class="banner-card__title">${escapeHtml(banner.title)}</h3>
            <p class="banner-card__text">${escapeHtml(banner.text)}</p>
          </div>
        </a>
      `;
    })
    .join('');
}

async function loadHomePage() {
  try {
    const [postsResponse, bannersResponse] = await Promise.all([fetch('/api/posts'), fetch('/api/banners')]);

    if (!postsResponse.ok || !bannersResponse.ok) {
      throw new Error('Не удалось загрузить данные сайта');
    }

    const posts = await postsResponse.json();
    const banners = await bannersResponse.json();

    renderPosts(posts);
    renderBanners(banners);
  } catch (error) {
    postsContainer.innerHTML = `<div class="empty-state">${error.message}</div>`;
    bannersContainer.innerHTML = `<div class="empty-state">${error.message}</div>`;
  }
}

loadHomePage();
