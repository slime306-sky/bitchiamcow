FROM node:22-alpine AS frontend-builder
WORKDIR /frontend
COPY frontend/package.json frontend/package-lock.json* ./
RUN npm ci --no-audit --no-fund || npm install --no-audit --no-fund
COPY frontend/ ./
RUN npm run build

FROM python:3.13-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt \
    && useradd --uid 10001 --no-create-home share \
    && install -o share -g share -d /data
COPY app.py .
COPY pocket_share pocket_share
COPY --from=frontend-builder /pocket_share/static/dist pocket_share/static/dist
ENV PYTHONDONTWRITEBYTECODE=1 SHARE_DATA=/data
USER share
CMD ["gunicorn","--bind","0.0.0.0:8000","--worker-class","gthread","--threads","64","--timeout","180","--no-control-socket","app:app"]
