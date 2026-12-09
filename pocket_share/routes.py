from flask import Blueprint

from .http import BASE

share = Blueprint("share", __name__, static_folder="static", url_prefix=BASE)
