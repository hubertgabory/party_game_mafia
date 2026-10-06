import os
from pathlib import Path

def load_env_file(filepath: str = ".env") -> None:
    """
    Load environment variables from a .env file.
    
    Simple parser - supports KEY=value format, ignores comments (#)
    and empty lines. Does NOT override already-set env variables.
    """
    env_path = Path(filepath)
    if not env_path.exists():
        return
    
    with open(env_path, "r", encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if not line or line.startswith("#"):
                continue
            if "=" not in line:
                continue
            
            key, _, value = line.partition("=")
            key = key.strip()
            value = value.strip()
            
            # Remove surrounding quotes if present
            if len(value) >= 2 and value[0] == value[-1] and value[0] in ('"', "'"):
                value = value[1:-1]
            
            os.environ.setdefault(key, value)

# Load .env file at import time
load_env_file()

# =============================================
#  SERVER
# =============================================

HOST: str = os.getenv("HOST", "0.0.0.0")
PORT: int = int(os.getenv("PORT", "8080"))

# =============================================
#  SECURITY
# =============================================

# Maximum HTTP requests per minute per IP
MAX_REQUESTS_PER_MINUTE: int = int(os.getenv("MAX_REQUESTS_PER_MINUTE", "120"))

# Maximum number of registered users
MAX_USERS: int = int(os.getenv("MAX_USERS", "35"))

# Username validation pattern (letters, digits, _, -, 3-20 chars)
USERNAME_PATTERN: str = r"^[a-zA-Z0-9_\-]{3,20}$"

# =============================================
#  GAME SETTINGS
# =============================================

# Cooldown after elimination (in seconds)
MAFIA_VOTE_COOLDOWN_SECONDS: int = int(os.getenv("MAFIA_VOTE_COOLDOWN_SECONDS", "3600"))
CITIZEN_VOTE_COOLDOWN_SECONDS: int = int(os.getenv("CITIZEN_VOTE_COOLDOWN_SECONDS", "3600"))

# Maximum elimination history entries
MAX_HISTORY: int = int(os.getenv("MAX_HISTORY", "100"))

# =============================================
#  DATABASE FILES
# =============================================

DB_NAME: str = "names.json"
DB_CHAT: str = "chat.json"
DB_MAFIA_CHAT: str = "mafia_chat.json"
DB_VOTES: str = "votes.json"
DB_MAFIA_VOTES: str = "mafia_votes.json"
DB_ELIMINATION_HISTORY: str = "elimination_history.json"
DB_QUIZ_CONFIG: str = "quiz_config.json"

# =============================================
#  QUIZ URLS (from .env)
# =============================================

QUIZ_URLS: dict = {
    "quiz1": os.getenv("QUIZ1_URL", "https://example.com/quiz1"),
    "quiz2": os.getenv("QUIZ2_URL", "https://example.com/quiz2"),
    "quiz3": os.getenv("QUIZ3_URL", "https://example.com/quiz3"),
}

# =============================================
#  VALID ROLES
# =============================================

ALLOWED_ROLES: list = ["user", "mafia", "dead", "admin"]