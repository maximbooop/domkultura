# Дом культуры — новостной сайт

Лёгкий новостной сайт для Старошайговского дома культуры на `Node.js + Express + SQLite + Vanilla JS`.

## Что внутри

- Публичная главная страница с лентой новостей.
- Закрытая админ-панель по адресу `/admin`.
- Загрузка до 10 фотографий на пост в папку `uploads/`.
- База SQLite в файле `kultdom.db` или по пути из `DB_PATH`.
- Авторизация администратора через `ADMIN_PASSWORD`.

## Структура

```text
kultdom/
├── server.js
├── index.html
├── style.css
├── script.js
├── admin.html
├── admin.css
├── admin.js
├── package.json
├── README.md
└── uploads/
```

## Локальный запуск

```bash
npm install
ADMIN_PASSWORD=admin2024 npm start
```

По умолчанию сайт откроется на `http://localhost:3000`, админка на `http://localhost:3000/admin`.

## Переменные окружения

- `PORT` — порт сервера.
- `ADMIN_PASSWORD` — пароль администратора. Если не задан, используется `admin2024`.
- `DB_PATH` — путь к SQLite базе. По умолчанию `./kultdom.db`.

При старте создаётся пользователь:

- логин: `admin`
- пароль: значение `ADMIN_PASSWORD`

## API

### `GET /api/posts`

Возвращает все посты от новых к старым. У каждого поста есть массив `photos`.

### `POST /api/login`

Принимает JSON:

```json
{
  "username": "admin",
  "password": "your-password"
}
```

Возвращает:

```json
{
  "success": true,
  "token": "uuid"
}
```

### `POST /api/posts`

Защищённый маршрут. Принимает `multipart/form-data`:

- `title`
- `body`
- `photos` — до 10 изображений, до 10 МБ каждое

Заголовок авторизации:

```text
Authorization: Bearer <token>
```

### `DELETE /api/posts/:id`

Защищённый маршрут. Удаляет пост и связанные фотографии.

### `GET /uploads/:filename`

Публичная выдача загруженных изображений.

## Деплой на Railway

1. Залить папку проекта в новый GitHub репозиторий.
2. На [railway.app](https://railway.app/) открыть `New Project`.
3. Выбрать `Deploy from GitHub` и указать репозиторий.
4. В разделе `Variables` добавить `ADMIN_PASSWORD` со своим паролем. `PORT` Railway выставит сам.
5. Нажать `Deploy`. Обычно через 2 минуты сайт будет готов.
6. Главная страница: `https://домен.railway.app/`
7. Админка: `https://домен.railway.app/admin`
