FROM python:3.11-alpine
WORKDIR /app
COPY server.py .
EXPOSE 8889
USER nobody
CMD ["python", "-u", "server.py"]
