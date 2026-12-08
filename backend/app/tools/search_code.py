"""Tool: hybrid code search. BM25 (exact words) + FAISS (meaning), merged by rank.

Chunks = one function/class each (from the outline), or 40-line windows for other code.
Embeddings come from Gemini when GEMINI_API_KEY is set, else from a simple local
word-hash (works offline and in tests, but understands meaning less well).
"""

import hashlib
import re
from pathlib import Path
from typing import Protocol

import faiss
import numpy as np
from pydantic import BaseModel
from rank_bm25 import BM25Okapi

from app.config import get_settings
from app.languages.base import LanguageProfile, iter_repo_files
from app.logs import get_logger

log = get_logger("tools.search_code")

EMBEDDING_MODEL = "gemini-embedding-001"
EMBEDDING_DIM = 768
WINDOW_LINES = 40
MAX_FILE_BYTES = 200_000
MAX_CHUNKS = 3000
MAX_CHUNK_CHARS = 6000
RRF_K = 60  # standard constant for reciprocal rank fusion


class Chunk(BaseModel):
    path: str
    start_line: int
    end_line: int
    name: str = ""  # function/class name if the chunk is one
    text: str


class SearchHit(BaseModel):
    """One search result. Lines are real; read_file shows the exact code."""

    path: str
    start_line: int
    end_line: int
    name: str
    score: float
    found_by: list[str]  # "bm25", "vector" or both
    preview: str


class Embedder(Protocol):
    def embed_documents(self, texts: list[str]) -> list[list[float]]: ...
    def embed_query(self, text: str) -> list[float]: ...


class HashEmbedder:
    """Offline fallback: each word adds 1 to a hashed slot. No network, no key."""

    def __init__(self, dim: int = 512) -> None:
        self.dim = dim

    def _one(self, text: str) -> list[float]:
        vec = [0.0] * self.dim
        for token in tokenize(text):
            slot = int(hashlib.md5(token.encode()).hexdigest(), 16) % self.dim
            vec[slot] += 1.0
        return vec

    def embed_documents(self, texts: list[str]) -> list[list[float]]:
        return [self._one(t) for t in texts]

    def embed_query(self, text: str) -> list[float]:
        return self._one(text)


def default_embedder() -> Embedder:
    """Gemini embeddings if the key is set, else the offline HashEmbedder."""
    key = get_settings().gemini_api_key
    if not key.get_secret_value():
        log.warning("GEMINI_API_KEY not set: using offline HashEmbedder for code search")
        return HashEmbedder()
    from langchain_google_genai import GoogleGenerativeAIEmbeddings

    return GoogleGenerativeAIEmbeddings(
        model=EMBEDDING_MODEL, api_key=key, output_dimensionality=EMBEDDING_DIM
    )


_CAMEL = re.compile(r"(?<=[a-z0-9])(?=[A-Z])")
_WORD = re.compile(r"[A-Za-z_][A-Za-z0-9_]*|\d+")


def tokenize(text: str) -> list[str]:
    """Words for BM25. 'cartTotal' and 'cart_total' both give 'cart', 'total' (+ the full word)."""
    tokens: list[str] = []
    for word in _WORD.findall(text):
        lower = word.lower()
        tokens.append(lower)
        parts = [p.lower() for p in _CAMEL.sub("_", word).split("_") if p]
        if len(parts) > 1:
            tokens.extend(parts)
    return tokens


def make_chunks(repo_dir: Path, profile: LanguageProfile) -> list[Chunk]:
    """Split every source file (and its tests) into function-sized chunks."""
    chunks: list[Chunk] = []
    for path in iter_repo_files(repo_dir):
        if not path.endswith(profile.source_extensions):
            continue
        file = repo_dir / path
        if file.stat().st_size > MAX_FILE_BYTES:
            continue
        source = file.read_text(encoding="utf-8", errors="replace")
        chunks.extend(_chunk_file(path, source, profile))
        if len(chunks) >= MAX_CHUNKS:
            log.warning("make_chunks: stopped at %d chunks", MAX_CHUNKS)
            break
    return chunks[:MAX_CHUNKS]


def _chunk_file(path: str, source: str, profile: LanguageProfile) -> list[Chunk]:
    lines = source.splitlines()
    covered: set[int] = set()
    chunks: list[Chunk] = []
    # Top-level functions and classes (methods stay inside their class chunk).
    for item in profile.outline(source, path):
        if item.parent:
            continue
        text = "\n".join(lines[item.start_line - 1 : item.end_line])
        chunks.append(Chunk(path=path, start_line=item.start_line, end_line=item.end_line,
                            name=item.name, text=f"{path}\n{text}"[:MAX_CHUNK_CHARS]))
        covered.update(range(item.start_line, item.end_line + 1))
    # Everything else (imports, constants, scripts) in 40-line windows.
    for start in range(1, len(lines) + 1, WINDOW_LINES):
        end = min(len(lines), start + WINDOW_LINES - 1)
        rest = [n for n in range(start, end + 1) if n not in covered and lines[n - 1].strip()]
        if rest:
            text = "\n".join(lines[rest[0] - 1 : rest[-1]])
            chunks.append(Chunk(path=path, start_line=rest[0], end_line=rest[-1],
                                text=f"{path}\n{text}"[:MAX_CHUNK_CHARS]))
    return chunks


class CodeIndex:
    """BM25 + FAISS index over one repo. Build once per clone, search many times."""

    def __init__(self, chunks: list[Chunk], embedder: Embedder) -> None:
        if not chunks:
            raise ValueError("No code found to index")
        self.chunks = chunks
        self.embedder = embedder
        self.bm25 = BM25Okapi([tokenize(c.text) for c in chunks])
        texts = [c.text for c in chunks]
        try:
            vectors = _normalize(np.array(embedder.embed_documents(texts)))
        except Exception as err:  # noqa: BLE001 - quota/network errors must not stop search
            # Free-tier Gemini allows ~100 embeddings a minute. Keep FAISS working with
            # the offline HashEmbedder instead of crashing the Researcher.
            log.warning("embeddings failed (%s): using offline HashEmbedder", str(err)[:200])
            self.embedder = HashEmbedder()
            vectors = _normalize(np.array(self.embedder.embed_documents(texts)))
        self.faiss = faiss.IndexFlatIP(vectors.shape[1])  # cosine, after normalizing
        self.faiss.add(vectors)

    @classmethod
    def build(
        cls, repo_dir: Path, profile: LanguageProfile, embedder: Embedder | None = None
    ) -> "CodeIndex":
        chunks = make_chunks(repo_dir, profile)
        log.info("index: %s -> %d chunks", repo_dir, len(chunks))
        return cls(chunks, embedder or default_embedder())

    def search(self, query: str, k: int = 8, include_tests: bool = True) -> list[SearchHit]:
        """Top k chunks. Each list gives a rank; rank 1 in either list scores high (RRF)."""
        pool = min(len(self.chunks), max(k * 4, 20))
        bm25_scores = self.bm25.get_scores(tokenize(query))
        bm25_rank = [int(i) for i in np.argsort(-bm25_scores)[:pool] if bm25_scores[i] > 0]
        vector_rank = self._vector_rank(query, pool)

        scores: dict[int, float] = {}
        found_by: dict[int, list[str]] = {}
        for source, ranking in (("bm25", bm25_rank), ("vector", vector_rank)):
            for rank, idx in enumerate(ranking, start=1):
                scores[idx] = scores.get(idx, 0.0) + 1.0 / (RRF_K + rank)
                found_by.setdefault(idx, []).append(source)

        hits: list[SearchHit] = []
        for idx in sorted(scores, key=lambda i: -scores[i]):
            chunk = self.chunks[idx]
            if not include_tests and _looks_like_test(chunk.path):
                continue
            body = chunk.text.split("\n", 1)[-1]
            hits.append(SearchHit(
                path=chunk.path, start_line=chunk.start_line, end_line=chunk.end_line,
                name=chunk.name, score=round(scores[idx], 5), found_by=found_by[idx],
                preview="\n".join(body.splitlines()[:6]),
            ))
            if len(hits) == k:
                break
        log.info("search: %r -> %s", query[:80], [(h.path, h.start_line) for h in hits])
        return hits


    def _vector_rank(self, query: str, pool: int) -> list[int]:
        """FAISS ranking. If the query embedding fails (quota), fall back to BM25 only."""
        try:
            query_vec = _normalize(np.array([self.embedder.embed_query(query)]))
        except Exception as err:  # noqa: BLE001 - quota/network errors must not stop search
            log.warning("query embedding failed (%s): BM25 only", str(err)[:200])
            return []
        _, ids = self.faiss.search(query_vec, pool)
        return [int(i) for i in ids[0] if i >= 0]


def _looks_like_test(path: str) -> bool:
    name = path.rsplit("/", 1)[-1]
    return "test" in path.split("/")[0] or name.startswith("test_") or ".test." in name or (
        ".spec." in name)


def _normalize(vectors: np.ndarray) -> np.ndarray:
    vectors = vectors.astype("float32")
    norms = np.linalg.norm(vectors, axis=1, keepdims=True)
    norms[norms == 0] = 1.0
    return np.ascontiguousarray(vectors / norms)


_INDEXES: dict[str, CodeIndex] = {}


def search_code(
    repo_dir: Path, profile: LanguageProfile, query: str, k: int = 8, include_tests: bool = True
) -> list[SearchHit]:
    """The tool agents call. Builds the index for this clone the first time, then reuses it."""
    key = str(repo_dir.resolve())
    if key not in _INDEXES:
        _INDEXES[key] = CodeIndex.build(repo_dir, profile)
    return _INDEXES[key].search(query, k, include_tests)


def forget_index(repo_dir: Path) -> None:
    """Drop the cached index (call when the clone is deleted)."""
    _INDEXES.pop(str(repo_dir.resolve()), None)
