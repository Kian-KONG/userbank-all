import os
import json
import tempfile
import subprocess
from flask import Flask, request, jsonify

app = Flask(__name__)

WORK_DIR = os.environ.get("WORK_DIR", "/data")


@app.route("/health")
def health():
    return jsonify({"status": "ok"})


@app.route("/parse", methods=["POST"])
def parse():
    if "file" not in request.files:
        return jsonify({"error": "No file uploaded"}), 400

    file = request.files["file"]
    filename = file.filename or "document"

    with tempfile.TemporaryDirectory(dir=WORK_DIR) as tmpdir:
        input_path = os.path.join(tmpdir, filename)
        output_dir = os.path.join(tmpdir, "output")
        file.save(input_path)

        try:
            result = subprocess.run(
                ["mineru", "-p", input_path, "-o", output_dir],
                capture_output=True,
                text=True,
                timeout=600,
            )
            if result.returncode != 0:
                return jsonify({"error": result.stderr.strip() or "MinerU failed"}), 500
        except subprocess.TimeoutExpired:
            return jsonify({"error": "MinerU parsing timed out"}), 504

        # Find the markdown output file
        for root, _dirs, files in os.walk(output_dir):
            for f in files:
                if f.endswith(".md"):
                    with open(os.path.join(root, f), encoding="utf-8") as mdf:
                        markdown = mdf.read()
                    return jsonify({"markdown": markdown})

    return jsonify({"error": "No markdown output produced"}), 500


if __name__ == "__main__":
    app.run(host="0.0.0.0", port=8000)
