const express = require('express');
const sqlite3 = require('sqlite3').verbose();
const bodyParser = require('body-parser');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const DB_PATH = process.env.DB_PATH || './kultdom.db';
const UPLOADS_DIR = path.join(__dirname, 'uploads');
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'admin2024';
fs.mkdirSync(UPLOADS_DIR, { recursive: true });

const db = new sqlite3.Database(DB_PATH);

app.use(bodyParser.json());
app.use(bodyParser.urlencoded({ extended: true }));
app.use('/uploads', express.static(UPLOADS_DIR));
app.use(express.static(__dirname));

function run(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.run(sql, params, function onRun(err) {
      if (err) {
        reject(err);
        return;
      }

      resolve(this);
    });
  });
}

function get(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.get(sql, params, (err, row) => {
      if (err) {
        reject(err);
        return;
      }

      resolve(row);
    });
  });
}

function all(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.all(sql, params, (err, rows) => {
      if (err) {
        reject(err);
        return;
      }

      resolve(rows);
    });
  });
}

function parseLinksJson(rawLinks) {
  if (!rawLinks) {
    return [];
  }

  try {
    const parsed = JSON.parse(rawLinks);
    if (!Array.isArray(parsed)) {
      return [];
    }

    return parsed
      .map((link) => ({
        label: String(link.label || '').trim(),
        url: String(link.url || '').trim(),
      }))
      .filter((link) => link.label && link.url);
  } catch (_error) {
    return [];
  }
}

function parseCookies(req) {
  const cookieHeader = req.headers.cookie || '';

  return cookieHeader
    .split(';')
    .map((part) => part.trim())
    .filter(Boolean)
    .reduce((accumulator, part) => {
      const separatorIndex = part.indexOf('=');
      const key = separatorIndex >= 0 ? part.slice(0, separatorIndex) : part;
      const value = separatorIndex >= 0 ? part.slice(separatorIndex + 1) : '';
      accumulator[key] = decodeURIComponent(value);
      return accumulator;
    }, {});
}

function setSessionCookie(res, token) {
  const maxAge = 7 * 24 * 60 * 60;
  res.setHeader('Set-Cookie', `admin_token=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}`);
}

function clearSessionCookie(res) {
  res.setHeader('Set-Cookie', 'admin_token=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0');
}

async function ensureColumn(tableName, columnName, definition) {
  const columns = await all(`PRAGMA table_info(${tableName})`);
  const hasColumn = columns.some((column) => column.name === columnName);

  if (!hasColumn) {
    await run(`ALTER TABLE ${tableName} ADD COLUMN ${columnName} ${definition}`);
  }
}

async function requireAuth(req, res, next) {
  const authHeader = req.headers.authorization || '';
  const cookies = parseCookies(req);
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : cookies.admin_token || null;

  try {
    if (!token) {
      res.status(401).json({ success: false, error: 'Unauthorized' });
      return;
    }

    const session = await get(
      `
        SELECT admin_sessions.token, admins.id, admins.username
        FROM admin_sessions
        JOIN admins ON admins.id = admin_sessions.admin_id
        WHERE admin_sessions.token = ?
      `,
      [token]
    );

    if (!session) {
      res.status(401).json({ success: false, error: 'Unauthorized' });
      return;
    }

    req.user = { id: session.id, username: session.username, token: session.token };
    next();
  } catch (error) {
    console.error('Authorization failed:', error);
    res.status(500).json({ success: false, error: 'Authorization failed' });
  }
}

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    cb(null, UPLOADS_DIR);
  },
  filename: (_req, file, cb) => {
    const extension = path.extname(file.originalname) || '.jpg';
    cb(null, `${Date.now()}-${crypto.randomUUID()}${extension.toLowerCase()}`);
  },
});

const upload = multer({
  storage,
  limits: {
    fileSize: 10 * 1024 * 1024,
    files: 11,
  },
  fileFilter: (_req, file, cb) => {
    if (!file.mimetype.startsWith('image/')) {
      cb(new Error('Only image files are allowed'));
      return;
    }

    cb(null, true);
  },
});

async function fetchPosts() {
  const posts = await all(
    `
      SELECT id, title, body, created_at, published_at, read_time_minutes
      FROM posts
      ORDER BY datetime(COALESCE(published_at, created_at)) DESC, id DESC
    `
  );

  if (!posts.length) {
    return [];
  }

  const photos = await all(
    `
      SELECT post_id, filename, sort_order
      FROM post_photos
      ORDER BY post_id ASC, sort_order ASC, id ASC
    `
  );
  const links = await all(
    `
      SELECT post_id, label, url, sort_order
      FROM post_links
      ORDER BY post_id ASC, sort_order ASC, id ASC
    `
  );

  const photosByPostId = new Map();
  const linksByPostId = new Map();

  for (const photo of photos) {
    const postPhotos = photosByPostId.get(photo.post_id) || [];
    postPhotos.push(photo.filename);
    photosByPostId.set(photo.post_id, postPhotos);
  }

  for (const link of links) {
    const postLinks = linksByPostId.get(link.post_id) || [];
    postLinks.push({ label: link.label, url: link.url });
    linksByPostId.set(link.post_id, postLinks);
  }

  return posts.map((post) => ({
    ...post,
    photos: photosByPostId.get(post.id) || [],
    links: linksByPostId.get(post.id) || [],
  }));
}

async function fetchPostById(postId) {
  const posts = await fetchPosts();
  return posts.find((post) => post.id === postId) || null;
}

async function fetchBanners() {
  return all(
    `
      SELECT id, title, text, event_date, link_url, image_filename, created_at
      FROM banners
      ORDER BY datetime(COALESCE(event_date, created_at)) DESC, id DESC
    `
  );
}

async function seedDemoPosts() {
  const demoPosts = [
    {
      title: 'Праздничная программа для жителей села',
      body:
        'В Доме культуры прошла праздничная программа для жителей и гостей села. В этот день со сцены звучали песни, тёплые поздравления и слова благодарности. Зрители поддерживали артистов аплодисментами, а атмосфера получилась по-настоящему душевной и объединяющей.',
      createdAt: '2026-05-09 12:00:00',
      publishedAt: '2026-05-09 12:00:00',
      readTimeMinutes: 3,
      links: [{ label: 'Сообщество ВКонтакте', url: 'https://vk.ru/kultura_shaigovo' }],
    },
    {
      title: 'Творческий мастер-класс для детей',
      body:
        'В кружковой комнате Дома культуры состоялся мастер-класс для детей. Участники создавали яркие поделки, знакомились с новыми техниками и помогали друг другу. Такие встречи развивают фантазию, аккуратность и интерес к совместному творчеству.',
      createdAt: '2026-05-05 15:30:00',
      publishedAt: '2026-05-05 15:30:00',
      readTimeMinutes: 2,
      links: [{ label: 'Следить за анонсами', url: 'https://vk.ru/kultura_shaigovo' }],
    },
  ];

  for (const demoPost of demoPosts) {
    const created = await run(
      'INSERT INTO posts (title, body, created_at, published_at, read_time_minutes) VALUES (?, ?, ?, ?, ?)',
      [
        demoPost.title,
        demoPost.body,
        demoPost.createdAt,
        demoPost.publishedAt,
        demoPost.readTimeMinutes,
      ]
    );

    for (let index = 0; index < demoPost.links.length; index += 1) {
      await run(
        'INSERT INTO post_links (post_id, label, url, sort_order) VALUES (?, ?, ?, ?)',
        [created.lastID, demoPost.links[index].label, demoPost.links[index].url, index]
      );
    }
  }
}

async function seedDemoBanners() {
  const posts = await all('SELECT id, title FROM posts ORDER BY datetime(COALESCE(published_at, created_at)) DESC, id DESC');
  const firstPostId = posts[0]?.id || 1;
  const secondPostId = posts[1]?.id || firstPostId;
  const demoBanners = [
    {
      title: 'Концертная программа выходного дня',
      text:
        'Приглашаем жителей и гостей села на тёплый вечер музыки, творческих номеров и встреч с любимыми коллективами.',
      eventDate: '2026-05-18 18:00:00',
      linkUrl: `/posts/${firstPostId}`,
      imageFilename: '',
    },
    {
      title: 'Семейный мастер-класс в Доме культуры',
      text:
        'Совместное творчество для детей и родителей: бумага, декор, настроение и новые идеи для домашнего вдохновения.',
      eventDate: '2026-05-21 15:00:00',
      linkUrl: `/posts/${secondPostId}`,
      imageFilename: '',
    },
  ];

  for (const banner of demoBanners) {
    await run(
      `
        INSERT INTO banners (title, text, event_date, link_url, image_filename)
        VALUES (?, ?, ?, ?, ?)
      `,
      [banner.title, banner.text, banner.eventDate, banner.linkUrl, banner.imageFilename]
    );
  }
}

async function initializeDatabase() {
  await run('PRAGMA foreign_keys = ON');

  await run(`
    CREATE TABLE IF NOT EXISTS posts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `);

  await ensureColumn('posts', 'published_at', 'TEXT');
  await ensureColumn('posts', 'read_time_minutes', 'INTEGER NOT NULL DEFAULT 3');

  await run(`
    CREATE TABLE IF NOT EXISTS post_photos (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      post_id INTEGER NOT NULL,
      filename TEXT NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0,
      FOREIGN KEY (post_id) REFERENCES posts(id) ON DELETE CASCADE
    )
  `);

  await run(`
    CREATE TABLE IF NOT EXISTS post_links (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      post_id INTEGER NOT NULL,
      label TEXT NOT NULL,
      url TEXT NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0,
      FOREIGN KEY (post_id) REFERENCES posts(id) ON DELETE CASCADE
    )
  `);

  await run(`
    CREATE TABLE IF NOT EXISTS banners (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      text TEXT NOT NULL,
      event_date TEXT,
      link_url TEXT,
      image_filename TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `);

  await run(`
    CREATE TABLE IF NOT EXISTS admins (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL UNIQUE,
      password TEXT NOT NULL
    )
  `);

  await run(`
    CREATE TABLE IF NOT EXISTS admin_sessions (
      token TEXT PRIMARY KEY,
      admin_id INTEGER NOT NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (admin_id) REFERENCES admins(id) ON DELETE CASCADE
    )
  `);

  await run(
    `
      INSERT INTO admins (username, password)
      VALUES (?, ?)
      ON CONFLICT(username) DO UPDATE SET password = excluded.password
    `,
    ['admin', ADMIN_PASSWORD]
  );

  const postCountRow = await get('SELECT COUNT(*) AS count FROM posts');
  const bannerCountRow = await get('SELECT COUNT(*) AS count FROM banners');

  if ((postCountRow?.count || 0) === 0) {
    await seedDemoPosts();
  }

  if ((bannerCountRow?.count || 0) === 0) {
    await seedDemoBanners();
  }
}

app.get('/api/posts', async (_req, res) => {
  try {
    const posts = await fetchPosts();
    res.json(posts);
  } catch (error) {
    console.error('Failed to fetch posts:', error);
    res.status(500).json({ success: false, error: 'Failed to fetch posts' });
  }
});

app.get('/api/posts/:id', async (req, res) => {
  const postId = Number(req.params.id);

  if (!Number.isInteger(postId) || postId <= 0) {
    res.status(400).json({ success: false, error: 'Invalid post id' });
    return;
  }

  try {
    const post = await fetchPostById(postId);

    if (!post) {
      res.status(404).json({ success: false, error: 'Post not found' });
      return;
    }

    res.json(post);
  } catch (error) {
    console.error('Failed to fetch post:', error);
    res.status(500).json({ success: false, error: 'Failed to fetch post' });
  }
});

app.get('/api/banners', async (_req, res) => {
  try {
    const banners = await fetchBanners();
    res.json(banners);
  } catch (error) {
    console.error('Failed to fetch banners:', error);
    res.status(500).json({ success: false, error: 'Failed to fetch banners' });
  }
});

app.post('/api/login', async (req, res) => {
  const username = String(req.body.username || '').trim();
  const password = String(req.body.password || '');

  if (!username || !password) {
    res.status(400).json({ success: false, error: 'Username and password are required' });
    return;
  }

  try {
    const admin = await get(
      'SELECT id, username FROM admins WHERE username = ? AND password = ?',
      [username, password]
    );

    if (!admin) {
      res.status(401).json({ success: false, error: 'Invalid credentials' });
      return;
    }

    const token = crypto.randomUUID();
    await run('INSERT INTO admin_sessions (token, admin_id) VALUES (?, ?)', [token, admin.id]);
    setSessionCookie(res, token);

    res.json({ success: true, token });
  } catch (error) {
    console.error('Login failed:', error);
    res.status(500).json({ success: false, error: 'Login failed' });
  }
});

app.get('/api/session', requireAuth, async (req, res) => {
  res.json({ success: true, user: { id: req.user.id, username: req.user.username } });
});

app.post('/api/logout', requireAuth, async (req, res) => {
  try {
    await run('DELETE FROM admin_sessions WHERE token = ?', [req.user.token]);
    clearSessionCookie(res);
    res.json({ success: true });
  } catch (error) {
    console.error('Logout failed:', error);
    res.status(500).json({ success: false, error: 'Logout failed' });
  }
});

app.post('/api/posts', requireAuth, upload.array('photos', 10), async (req, res) => {
  const title = String(req.body.title || '').trim();
  const body = String(req.body.body || '').trim();
  const publishedAt = String(req.body.published_at || '').trim();
  const readTimeMinutes = Math.max(1, Number(req.body.read_time_minutes) || 1);
  const links = parseLinksJson(req.body.links_json);
  const files = req.files || [];

  if (!title || !body) {
    for (const file of files) {
      fs.unlink(file.path, () => {});
    }
    res.status(400).json({ success: false, error: 'Title and body are required' });
    return;
  }

  try {
    await run('BEGIN');
    const result = await run(
      'INSERT INTO posts (title, body, published_at, read_time_minutes) VALUES (?, ?, ?, ?)',
      [title, body, publishedAt || null, readTimeMinutes]
    );

    for (let index = 0; index < files.length; index += 1) {
      await run(
        'INSERT INTO post_photos (post_id, filename, sort_order) VALUES (?, ?, ?)',
        [result.lastID, files[index].filename, index]
      );
    }

    for (let index = 0; index < links.length; index += 1) {
      await run(
        'INSERT INTO post_links (post_id, label, url, sort_order) VALUES (?, ?, ?, ?)',
        [result.lastID, links[index].label, links[index].url, index]
      );
    }

    await run('COMMIT');
    const createdPost = await fetchPostById(result.lastID);
    res.status(201).json({ success: true, post: createdPost });
  } catch (error) {
    await run('ROLLBACK').catch(() => {});
    for (const file of files) {
      fs.unlink(file.path, () => {});
    }
    console.error('Failed to create post:', error);
    res.status(500).json({ success: false, error: 'Failed to create post' });
  }
});

app.post('/api/banners', requireAuth, upload.single('image'), async (req, res) => {
  const title = String(req.body.title || '').trim();
  const text = String(req.body.text || '').trim();
  const eventDate = String(req.body.event_date || '').trim();
  const linkUrl = String(req.body.link_url || '').trim();
  const imageFilename = req.file ? req.file.filename : '';

  if (!title || !text) {
    if (req.file) {
      fs.unlink(req.file.path, () => {});
    }
    res.status(400).json({ success: false, error: 'Title and text are required' });
    return;
  }

  try {
    await run(
      'INSERT INTO banners (title, text, event_date, link_url, image_filename) VALUES (?, ?, ?, ?, ?)',
      [title, text, eventDate || null, linkUrl || null, imageFilename]
    );

    const banners = await fetchBanners();
    res.status(201).json({ success: true, banner: banners[0] });
  } catch (error) {
    if (req.file) {
      fs.unlink(req.file.path, () => {});
    }
    console.error('Failed to create banner:', error);
    res.status(500).json({ success: false, error: 'Failed to create banner' });
  }
});


app.put('/api/posts/:id', requireAuth, async (req, res) => {
  const postId = Number(req.params.id);

  if (!Number.isInteger(postId) || postId <= 0) {
    res.status(400).json({ success: false, error: 'Invalid post id' });
    return;
  }

  const title = String(req.body.title || '').trim();
  const body = String(req.body.body || '').trim();
  const publishedAt = req.body.published_at ? String(req.body.published_at).trim() : null;
  const readTimeMinutes = Math.max(1, Number(req.body.read_time_minutes) || 1);
  const links = Array.isArray(req.body.links) ? req.body.links : [];

  if (!title || !body) {
    res.status(400).json({ success: false, error: 'Title and body are required' });
    return;
  }

  try {
    const existing = await get('SELECT id FROM posts WHERE id = ?', [postId]);
    if (!existing) {
      res.status(404).json({ success: false, error: 'Post not found' });
      return;
    }

    await run('BEGIN');
    await run(
      'UPDATE posts SET title = ?, body = ?, published_at = ?, read_time_minutes = ? WHERE id = ?',
      [title, body, publishedAt || null, readTimeMinutes, postId]
    );
    await run('DELETE FROM post_links WHERE post_id = ?', [postId]);
    for (let index = 0; index < links.length; index += 1) {
      await run(
        'INSERT INTO post_links (post_id, label, url, sort_order) VALUES (?, ?, ?, ?)',
        [postId, links[index].label, links[index].url, index]
      );
    }
    await run('COMMIT');

    const updatedPost = await fetchPostById(postId);
    res.json({ success: true, post: updatedPost });
  } catch (error) {
    await run('ROLLBACK').catch(() => {});
    console.error('Failed to update post:', error);
    res.status(500).json({ success: false, error: 'Failed to update post' });
  }
});

app.delete('/api/posts/:id', requireAuth, async (req, res) => {
  const postId = Number(req.params.id);

  if (!Number.isInteger(postId) || postId <= 0) {
    res.status(400).json({ success: false, error: 'Invalid post id' });
    return;
  }

  try {
    const post = await get('SELECT id FROM posts WHERE id = ?', [postId]);

    if (!post) {
      res.status(404).json({ success: false, error: 'Post not found' });
      return;
    }

    const photos = await all('SELECT filename FROM post_photos WHERE post_id = ?', [postId]);
    await run('DELETE FROM posts WHERE id = ?', [postId]);

    for (const photo of photos) {
      fs.unlink(path.join(UPLOADS_DIR, photo.filename), () => {});
    }

    res.json({ success: true });
  } catch (error) {
    console.error('Failed to delete post:', error);
    res.status(500).json({ success: false, error: 'Failed to delete post' });
  }
});

app.delete('/api/banners/:id', requireAuth, async (req, res) => {
  const bannerId = Number(req.params.id);

  if (!Number.isInteger(bannerId) || bannerId <= 0) {
    res.status(400).json({ success: false, error: 'Invalid banner id' });
    return;
  }

  try {
    const banner = await get('SELECT image_filename FROM banners WHERE id = ?', [bannerId]);

    if (!banner) {
      res.status(404).json({ success: false, error: 'Banner not found' });
      return;
    }

    await run('DELETE FROM banners WHERE id = ?', [bannerId]);

    if (banner.image_filename) {
      fs.unlink(path.join(UPLOADS_DIR, banner.image_filename), () => {});
    }

    res.json({ success: true });
  } catch (error) {
    console.error('Failed to delete banner:', error);
    res.status(500).json({ success: false, error: 'Failed to delete banner' });
  }
});

app.get('/', (_req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

app.get('/admin', (_req, res) => {
  res.sendFile(path.join(__dirname, 'admin.html'));
});

app.get('/admin/', (_req, res) => {
  res.sendFile(path.join(__dirname, 'admin.html'));
});

app.get('/posts/:id', (_req, res) => {
  res.sendFile(path.join(__dirname, 'post.html'));
});

app.use((error, _req, res, _next) => {
  if (error instanceof multer.MulterError) {
    const status = error.code === 'LIMIT_FILE_SIZE' || error.code === 'LIMIT_FILE_COUNT' ? 400 : 500;
    res.status(status).json({ success: false, error: error.message });
    return;
  }

  if (error) {
    res.status(400).json({ success: false, error: error.message || 'Request failed' });
    return;
  }

  res.status(500).json({ success: false, error: 'Unknown error' });
});

initializeDatabase()
  .then(() => {
    app.listen(PORT, () => {
      console.log(`Server is running on http://localhost:${PORT}`);
    });
  })
  .catch((error) => {
    console.error('Failed to initialize database:', error);
    process.exit(1);
  });
