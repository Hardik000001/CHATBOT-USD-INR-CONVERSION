import re
import sqlite3
import unicodedata
from contextlib import closing
from pathlib import Path
from typing import Any


DB_PATH = Path(__file__).resolve().parent / "memory.db"
MEMORY_CATEGORIES = {
    "name",
    "preference",
    "personal",
    "fact",
    "goal",
    "conversation",
}
_IGNORED_TERMS = {
    "a",
    "about",
    "all",
    "am",
    "an",
    "and",
    "are",
    "as",
    "at",
    "be",
    "do",
    "for",
    "forget",
    "have",
    "i",
    "is",
    "it",
    "me",
    "my",
    "of",
    "please",
    "that",
    "the",
    "to",
    "was",
    "what",
    "when",
    "where",
    "who",
    "why",
    "with",
    "you",
}


def _database_path(path: str | Path | None = None) -> Path:
    return Path(path) if path is not None else DB_PATH


def _connect(path: str | Path | None = None) -> sqlite3.Connection:
    connection = sqlite3.connect(_database_path(path), timeout=5)
    connection.row_factory = sqlite3.Row
    return connection


def _normalize(value: str) -> str:
    normalized = unicodedata.normalize("NFKC", value).casefold()
    return " ".join(normalized.split())


def _terms(value: str) -> set[str]:
    return {
        term
        for term in re.findall(r"\w+", _normalize(value))
        if term not in _IGNORED_TERMS and len(term) > 1
    }


def initialize_database(path: str | Path | None = None) -> None:
    database_path = _database_path(path)
    database_path.parent.mkdir(parents=True, exist_ok=True)

    with closing(_connect(database_path)) as connection, connection:
        connection.execute(
            """
            CREATE TABLE IF NOT EXISTS memories (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id TEXT NOT NULL,
                category TEXT NOT NULL,
                content TEXT NOT NULL,
                normalized_content TEXT NOT NULL,
                created_at TEXT NOT NULL DEFAULT (
                    strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
                ),
                UNIQUE (user_id, category, normalized_content)
            )
            """
        )
        connection.execute(
            """
            CREATE INDEX IF NOT EXISTS memories_by_user
            ON memories (user_id, created_at DESC)
            """
        )


def save_memory(
    user_id: str,
    category: str,
    content: str,
    path: str | Path | None = None,
) -> bool:
    if category not in MEMORY_CATEGORIES:
        raise ValueError(f"Unsupported memory category: {category}")

    content = " ".join(content.split())
    normalized_content = _normalize(content)
    if not user_id or not content or len(content) > 500:
        return False

    with closing(_connect(path)) as connection, connection:
        cursor = connection.execute(
            """
            INSERT OR IGNORE INTO memories
                (user_id, category, content, normalized_content)
            VALUES (?, ?, ?, ?)
            """,
            (user_id, category, content, normalized_content),
        )
        return cursor.rowcount == 1


def list_memories(user_id: str, path: str | Path | None = None) -> list[dict[str, Any]]:
    with closing(_connect(path)) as connection:
        rows = connection.execute(
            """
            SELECT id, category, content, created_at
            FROM memories
            WHERE user_id = ?
            ORDER BY created_at DESC, id DESC
            """,
            (user_id,),
        ).fetchall()
    return [dict(row) for row in rows]


def find_relevant_memories(
    user_id: str,
    query: str,
    limit: int = 8,
    path: str | Path | None = None,
) -> list[dict[str, Any]]:
    query_terms = _terms(query)
    if not query_terms:
        return []

    matches: list[tuple[int, dict[str, Any]]] = []
    for item in list_memories(user_id, path):
        memory_terms = _terms(f"{item['category']} {item['content']}")
        score = len(query_terms & memory_terms)
        if item["category"] == "name" and "name" in query_terms:
            score += 2
        if score:
            matches.append((score, item))

    matches.sort(
        key=lambda match: (match[0], match[1]["created_at"], match[1]["id"]),
        reverse=True,
    )
    return [item for _, item in matches[:limit]]


def delete_memory(
    user_id: str,
    memory_id: int,
    path: str | Path | None = None,
) -> bool:
    with closing(_connect(path)) as connection, connection:
        cursor = connection.execute(
            "DELETE FROM memories WHERE user_id = ? AND id = ?",
            (user_id, memory_id),
        )
        return cursor.rowcount == 1


def delete_by_category(
    user_id: str,
    category: str,
    path: str | Path | None = None,
) -> int:
    with closing(_connect(path)) as connection, connection:
        cursor = connection.execute(
            "DELETE FROM memories WHERE user_id = ? AND category = ?",
            (user_id, category),
        )
        return cursor.rowcount


def delete_matching_memories(
    user_id: str,
    query: str,
    path: str | Path | None = None,
) -> list[dict[str, Any]]:
    query_terms = _terms(query)
    if not query_terms:
        return []

    matches = [
        item
        for item in list_memories(user_id, path)
        if query_terms.issubset(_terms(f"{item['category']} {item['content']}"))
    ]
    if not matches:
        return []

    ids = [item["id"] for item in matches]
    placeholders = ", ".join("?" for _ in ids)
    with closing(_connect(path)) as connection, connection:
        connection.execute(
            f"DELETE FROM memories WHERE user_id = ? AND id IN ({placeholders})",
            (user_id, *ids),
        )
    return matches


def clear_memories(user_id: str, path: str | Path | None = None) -> int:
    with closing(_connect(path)) as connection, connection:
        cursor = connection.execute(
            "DELETE FROM memories WHERE user_id = ?",
            (user_id,),
        )
        return cursor.rowcount
