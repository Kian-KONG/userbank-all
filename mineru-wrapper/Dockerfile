FROM opendatalab/mineru:latest-cpu

RUN pip install flask

COPY wrapper.py /app/wrapper.py

WORKDIR /data
EXPOSE 8000

CMD ["python", "/app/wrapper.py"]
