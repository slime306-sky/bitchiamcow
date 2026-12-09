FROM python:3.13-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt \
    && useradd --uid 10001 --no-create-home share \
    && install -o share -g share -d /data
COPY app.py .
COPY pocket_share pocket_share
ENV PYTHONDONTWRITEBYTECODE=1 SHARE_DATA=/data
USER share
CMD ["gunicorn","--bind","0.0.0.0:8000","--worker-class","gthread","--threads","4","--timeout","180","app:app"]
