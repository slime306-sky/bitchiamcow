from flask import Flask

from . import chat, groups, items, ptt, screen
from .database import DEFAULT_DATABASE, initialize
from .http import MAX_FILE, check_origin, error, headers
from .routes import share


def create_app(config=None):
    app = Flask(__name__, static_folder=None)
    app.config.from_mapping(
        DATABASE=DEFAULT_DATABASE,
        MAX_CONTENT_LENGTH=MAX_FILE + 1024**2,
        MAX_FORM_MEMORY_SIZE=512 * 1024,
        MAX_FORM_PARTS=4,
    )
    if config is not None:
        app.config.update(config)

    app.before_request(check_origin)
    app.after_request(headers)
    for status in (400, 403, 404, 409, 413):
        app.register_error_handler(status, error)
    app.register_blueprint(share)

    with app.app_context():
        initialize()
    return app
