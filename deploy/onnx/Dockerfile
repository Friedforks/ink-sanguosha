FROM registry-1.docker.io/library/python:3.12-slim-bookworm
WORKDIR /app
RUN pip install --no-cache-dir --index-url https://download.pytorch.org/whl/cpu torch==2.9.1 \
    && pip install --no-cache-dir fastapi==0.121.3 uvicorn==0.38.0 numpy==2.2.6 onnxruntime==1.23.2
COPY --chown=65532:65532 serve/server.py serve/online_learner.py ./serve/
COPY --chown=65532:65532 py/model.py ./py/
COPY --chown=65532:65532 checkpoints/ ./checkpoints/
USER 65532:65532
ENV PYTHONDONTWRITEBYTECODE=1 INK_ONLINE_ENABLED=0
CMD ["python","-m","uvicorn","server:app","--app-dir","serve","--host","127.0.0.1","--port","8788","--no-access-log"]
