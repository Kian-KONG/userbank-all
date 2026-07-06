import asyncio
import base64
import glob
import json
import os
import tempfile

import fitz

from src.core.config import Settings


class MineruService:
    def __init__(self, settings: Settings) -> None:
        self._settings = settings

    async def parse(self, pdf_bytes: bytes) -> dict:
        python = self._settings.mineru_python
        with tempfile.TemporaryDirectory() as tmpdir:
            pdf_path = os.path.join(tmpdir, "input.pdf")
            with open(pdf_path, "wb") as f:
                f.write(pdf_bytes)

            out_dir = os.path.join(tmpdir, "out")
            os.makedirs(out_dir, exist_ok=True)

            proc = await asyncio.create_subprocess_exec(
                python,
                "-m",
                "mineru.cli.client",
                "-p",
                pdf_path,
                "-o",
                out_dir,
                "-m",
                "auto",
                "-b",
                "pipeline",
                "-l",
                "ch",
                stdout=asyncio.subprocess.PIPE,
                stderr=asyncio.subprocess.PIPE,
            )
            try:
                _, stderr = await asyncio.wait_for(
                    proc.communicate(), timeout=self._settings.mineru_timeout
                )
            except asyncio.TimeoutError:
                proc.kill()
                raise RuntimeError("MinerU timed out")

            if proc.returncode != 0:
                err = stderr.decode("utf-8", errors="replace")[-500:]
                raise RuntimeError(
                    f"MinerU failed (exit {proc.returncode}): {err}"
                )

            mid_json = None
            for fp in glob.glob(f"{tmpdir}/**/*_middle.json", recursive=True):
                try:
                    with open(fp) as f:
                        mid_json = json.load(f)
                except Exception:
                    pass
                break

            markdown = ""
            for fp in glob.glob(f"{tmpdir}/**/*.md", recursive=True):
                try:
                    with open(fp) as f:
                        markdown = f.read()
                except Exception:
                    pass
                break

            pages = []
            doc = fitz.open(pdf_path)
            for page_num in range(len(doc)):
                page = doc[page_num]
                pix = page.get_pixmap(matrix=fitz.Matrix(2.0, 2.0))
                image_b64 = base64.b64encode(pix.tobytes("png")).decode("utf-8")
                pages.append(
                    {
                        "page_number": page_num + 1,
                        "text": page.get_text().strip(),
                        "image_base64": image_b64,
                    }
                )
            doc.close()

        return {
            "pages": pages,
            "markdown": markdown,
            "page_count": len(pages),
            "middle_json": mid_json,
        }

    async def render(self, pdf_bytes: bytes) -> dict:
        doc = fitz.open(stream=pdf_bytes, filetype="pdf")
        pages = []
        for page_num in range(len(doc)):
            page = doc[page_num]
            pix = page.get_pixmap(matrix=fitz.Matrix(2.0, 2.0))
            image_b64 = base64.b64encode(pix.tobytes("png")).decode("utf-8")
            pages.append(
                {
                    "page_number": page_num + 1,
                    "text": page.get_text().strip(),
                    "image_base64": image_b64,
                }
            )
        doc.close()
        return {"pages": pages, "page_count": len(pages)}
