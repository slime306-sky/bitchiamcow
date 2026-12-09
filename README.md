# bitch im cow

A Flask app for sharing files, clipboard images and text across devices, with a shared group chat. Anyone who can reach the app can read and post. Browsers can remove their own uploads and messages.

## Run with Docker

```sh
docker build -t pocket-share .
docker run --rm -p 127.0.0.1:8000:8000 -v pocket-share-data:/data pocket-share
```

Open http://localhost:8000/share/bitchiamcow/. Use an HTTPS reverse proxy for access from other devices. The included Compose file connects to the existing external `nextcloud_edge` network and keeps the database in the `uploads` volume.

## Run locally

Requires Python 3.11 or later. Create and activate a virtual environment, then run:

```sh
python -m pip install -r requirements.txt
python -m flask --app app run
```

Open http://localhost:5000/share/bitchiamcow/. SQLite data lives in `data/` locally and `/data` in Docker. Set `SHARE_DATA` to use a different directory.

## Project layout

- `app.py` is the Gunicorn and Flask entry point.
- `pocket_share/__init__.py` creates and configures the application.
- `pocket_share/database.py` initializes SQLite and migrates existing databases.
- `pocket_share/items.py` handles uploads, downloads, previews and shared notes.
- `pocket_share/chat.py` handles messaging and sender-owned deletion.
- `pocket_share/templates/` and `pocket_share/static/` contain the frontend.
