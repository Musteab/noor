FROM python:3.12-slim
WORKDIR /app
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
COPY requirements.txt ./
COPY noor_ai/requirements.txt noor_ai/requirements.txt
RUN pip install --no-cache-dir -r requirements.txt
COPY noor_ai/ noor_ai/
COPY noor_recognition/ noor_recognition/
COPY noor_server/ noor_server/
# Load the complete English corpus for the noncommercial hackathon demo image.
RUN python -m noor_recognition.fetch_corpus
EXPOSE 8000
CMD ["uvicorn", "noor_server.app:app", "--host", "0.0.0.0", "--port", "8000", "--no-access-log", "--log-level", "warning"]
