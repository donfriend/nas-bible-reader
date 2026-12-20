FROM python:3.12-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY app.py ./
COPY bible ./bible
COPY scripts ./scripts
ENV NAS_BIBLE_DATA=/data NAS_BIBLE_HOST=0.0.0.0 NAS_BIBLE_PORT=5001 PYTHONUNBUFFERED=1
VOLUME /data
EXPOSE 5001
RUN useradd --uid 1000 --create-home reader && mkdir -p /data && chown reader /data
USER reader
CMD ["sh", "-c", "python scripts/fetch_data.py ${FETCH_STRONGS:+--strongs} && exec python app.py"]
