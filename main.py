from fastapi import FastAPI, WebSocket, WebSocketDisconnect, Request
from pydantic import BaseModel
import uvicorn
import json
import os
from typing import List, Dict
import time
from fastapi.middleware.cors import CORSMiddleware
import threading
import logging
from fastapi.middleware.trustedhost import TrustedHostMiddleware
from collections import defaultdict
from fastapi.responses import JSONResponse, FileResponse, Response
from fastapi.staticfiles import StaticFiles
import sys
import io
import re

from config import (
    CITIZEN_VOTE_COOLDOWN_SECONDS,
    DB_CHAT,
    DB_ELIMINATION_HISTORY,
    DB_MAFIA_CHAT,
    DB_MAFIA_VOTES,
    DB_NAME,
    DB_QUIZ_CONFIG,
    DB_VOTES,
    MAX_HISTORY,
    MAX_REQUESTS_PER_MINUTE,
    MAX_USERS,
    MAFIA_VOTE_COOLDOWN_SECONDS,
    QUIZ_URLS
)

if sys.stdout.encoding != 'utf-8':
    sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8')
if sys.stderr.encoding != 'utf-8':
    sys.stderr = io.TextIOWrapper(sys.stderr.buffer, encoding='utf-8')

app = FastAPI()

app.add_middleware(
    TrustedHostMiddleware,
    allowed_hosts=["*"],
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.mount("/static", StaticFiles(directory="."), name="static")

logging.basicConfig(
    filename='app.log',
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s'
)

class DescriptionRequest(BaseModel):
    description: str

class ConnectionManager:
    def __init__(self):
        self.active_connections: Dict[str, List[WebSocket]] = {
            "chat": [],
            "mafia_chat": []
        }

    async def connect(self, websocket: WebSocket, room: str):
        await websocket.accept()
        if room not in self.active_connections:
            self.active_connections[room] = []
        self.active_connections[room].append(websocket)

    def disconnect(self, websocket: WebSocket, room: str):
        if room in self.active_connections:
            if websocket in self.active_connections[room]:
                self.active_connections[room].remove(websocket)

    async def broadcast(self, message: dict, room: str):
        if room not in self.active_connections:
            return

        message_json = json.dumps(message, ensure_ascii=False)
        disconnected = []

        for connection in self.active_connections[room]:
            try:
                await connection.send_text(message_json)
            except Exception as e:
                print(f"WebSocket send error: {e}")
                disconnected.append(connection)

        for conn in disconnected:
            self.disconnect(conn, room)

    def get_connection_count(self, room: str) -> int:
        return len(self.active_connections.get(room, []))

manager = ConnectionManager()

request_counts = defaultdict(list)

last_mafia_vote_time = None
mafia_cooldown_until = 0
citizen_cooldown_until = 0

def safe_load_json(filename, default):
    if os.path.exists(filename):
        try:
            with open(filename, 'r', encoding='utf-8') as f:
                return json.load(f)
        except (json.JSONDecodeError, UnicodeDecodeError) as e:
            print(f"Error loading {filename}: {e}")
            print(f"Creating backup as {filename}.bak")
            try:
                import shutil
                shutil.copy2(filename, f"{filename}.bak")
            except:
                pass
            print(f"Creating new file {filename}")
            return default
    return default

names_db = safe_load_json(DB_NAME, [])
chat_db = safe_load_json(DB_CHAT, [])
mafia_chat_db = safe_load_json(DB_MAFIA_CHAT, [])
votes_db = safe_load_json(DB_VOTES, {})
mafia_votes_db = safe_load_json(DB_MAFIA_VOTES, {})
elimination_history = safe_load_json(DB_ELIMINATION_HISTORY, [])

print(f"Loaded {len(names_db)} users")
print(f"Loaded {len(chat_db)} messages")

def save_to_file_name():
    with open(DB_NAME, 'w', encoding='utf-8') as f:
        json.dump(names_db, f, ensure_ascii=False, indent=4)

def save_to_file_chat():
    with open(DB_CHAT, 'w', encoding='utf-8') as f:
        json.dump(chat_db, f, ensure_ascii=False, indent=4)

def save_to_file_mafia_chat():
    with open(DB_MAFIA_CHAT, "w", encoding='utf-8') as f:
        json.dump(mafia_chat_db, f, ensure_ascii=False, indent=4)

def save_votes():
    with open(DB_VOTES, 'w', encoding='utf-8') as f:
        json.dump(votes_db, f, ensure_ascii=False, indent=4)

def save_mafia_votes():
    with open(DB_MAFIA_VOTES, 'w', encoding='utf-8') as f:
        json.dump(mafia_votes_db, f, ensure_ascii=False, indent=4)

def save_elimination_history():
    with open(DB_ELIMINATION_HISTORY, 'w', encoding='utf-8') as f:
        json.dump(elimination_history, f, ensure_ascii=False, indent=4)

def find_user(user_name: str):
    return next(
        (user for user in names_db if user["user_name"] == user_name),
        None
    )

def get_alive_users():
    return [user for user in names_db if user.get("role") != "dead" and user.get("role") != "admin"]

def get_mafia_users():
    return [user for user in names_db if user.get("role") == "mafia"]

def is_user_alive(user_name: str) -> bool:
    user = find_user(user_name)
    if user is None:
        return False
    return user.get("role") != "dead"

def is_user_mafia(user_name: str) -> bool:
    user = find_user(user_name)
    if user is None:
        return False
    return user.get("role") == "mafia"

def check_and_eliminate(votes_db_to_check, votes_type="mafia"):
    if not votes_db_to_check:
        return {"status": "no_votes", "message": "No votes cast"}

    vote_counts = {}
    for target in votes_db_to_check.values():
        vote_counts[target] = vote_counts.get(target, 0) + 1

    if votes_type == "mafia":
        possible_voters = [user for user in names_db if user.get("role") == "mafia" and user.get("role") != "dead"]
        total_possible_votes = len(possible_voters)
    else:
        possible_voters = [user for user in names_db if user.get("role") != "dead" and user.get("role") != "admin"]
        total_possible_votes = len(possible_voters)

    votes_cast = len(votes_db_to_check)
    remaining_votes = total_possible_votes - votes_cast

    max_votes = max(vote_counts.values())
    top_candidates = [name for name, count in vote_counts.items() if count == max_votes]

    if max_votes > total_possible_votes / 2:
        eliminated = top_candidates[0]
        return eliminate_player(
            eliminated,
            vote_counts,
            votes_cast,
            total_possible_votes,
            "majority",
            votes_db_to_check,
            votes_type
        )

    if len(top_candidates) == 1:
        sorted_counts = sorted(vote_counts.items(), key=lambda x: x[1], reverse=True)
        if len(sorted_counts) >= 2:
            first = sorted_counts[0]
            second = sorted_counts[1]

            if second[1] + remaining_votes < first[1]:
                eliminated = top_candidates[0]
                return eliminate_player(
                    eliminated,
                    vote_counts,
                    votes_cast,
                    total_possible_votes,
                    "mathematical_certainty",
                    votes_db_to_check,
                    votes_type
                )

    return {
        "status": "no_decision",
        "message": "No decision reached.",
        "vote_counts": vote_counts,
        "votes_cast": votes_cast,
        "total_possible_votes": total_possible_votes,
        "remaining_votes": remaining_votes,
        "max_votes": max_votes,
        "top_candidates": top_candidates,
        "votes_type": votes_type
    }

def eliminate_player(player_name, vote_counts, votes_cast, total_possible_votes, reason, votes_db_to_check, votes_type="mafia"):
    user = find_user(player_name)
    if user is None:
        return {"status": "error", "message": f"User '{player_name}' does not exist"}

    if user.get("role") == "dead":
        return {"status": "error", "message": f"User '{player_name}' is already dead"}

    if user.get("role") == "admin":
        return {"status": "error", "message": f"Administrator '{player_name}' cannot be eliminated!"}

    user["role"] = "dead"
    save_to_file_name()

    votes_db_to_check.clear()

    if votes_type == "mafia":
        save_mafia_votes()
    else:
        save_votes()

    mafia_count = len([u for u in names_db if u.get("role") == "mafia"])
    alive_count = len([u for u in names_db if u.get("role") != "dead" and u.get("role") != "admin"])
    citizens_count = alive_count - mafia_count

    add_elimination_to_history(
        player_name=player_name,
        votes_type=votes_type,
        vote_counts=vote_counts,
        total_votes=votes_cast,
        reason=reason,
        remaining_alive=alive_count
    )

    result = {
        "status": "eliminated",
        "message": f"{player_name} has been eliminated!",
        "eliminated": player_name,
        "votes": vote_counts,
        "votes_cast": votes_cast,
        "total_possible_votes": total_possible_votes,
        "reason": reason,
        "votes_type": votes_type,
        "remaining_alive": alive_count,
        "remaining_mafia": mafia_count,
        "remaining_citizens": citizens_count
    }

    if mafia_count >= citizens_count and alive_count > 0:
        result["game_over"] = True
        result["game_over_message"] = "Mafia wins! All opponents have been eliminated."

    return result

def add_elimination_to_history(player_name, votes_type, vote_counts, total_votes, reason, remaining_alive):
    global elimination_history

    entry = {
        "timestamp": time.strftime('%Y-%m-%d %H:%M:%S'),
        "player": player_name,
        "votes_type": votes_type,
        "vote_counts": vote_counts,
        "total_votes": total_votes,
        "reason": reason,
        "remaining_alive": remaining_alive
    }

    elimination_history.append(entry)

    if len(elimination_history) > MAX_HISTORY:
        elimination_history = elimination_history[-MAX_HISTORY:]

    save_elimination_history()

def load_quiz_config():
    if os.path.exists(DB_QUIZ_CONFIG):
        try:
            with open(DB_QUIZ_CONFIG, 'r', encoding='utf-8') as f:
                return json.load(f)
        except (json.JSONDecodeError, UnicodeDecodeError) as e:
            print(f"Error loading {DB_QUIZ_CONFIG}: {e}")
            default = {
                "quiz1": {"active": False, "url": QUIZ_URLS["quiz1"]},
                "quiz2": {"active": False, "url": QUIZ_URLS["quiz2"]},
                "quiz3": {"active": False, "url": QUIZ_URLS["quiz3"]}
            }
            save_quiz_config(default)
            return default
    else:
        default = {
            "quiz1": {"active": False, "url": "https://example.com/quiz1"},
            "quiz2": {"active": False, "url": "https://example.com/quiz2"},
            "quiz3": {"active": False, "url": "https://example.com/quiz3"}
        }
        save_quiz_config(default)
        return default

def save_quiz_config(data=None):
    global quiz_config
    if data is None:
        data = quiz_config
    with open(DB_QUIZ_CONFIG, 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False, indent=4)

quiz_config = load_quiz_config()

def monitor_votes():
    global mafia_cooldown_until, citizen_cooldown_until

    print("Vote monitor started (checking every 60s)")
    print("Cooldown after elimination: Mafia - 1h, Citizens - 30min")

    while True:
        current_time = time.time()

        try:
            if current_time >= mafia_cooldown_until:
                if mafia_votes_db:
                    result = check_and_eliminate(mafia_votes_db, "mafia")
                    if result.get("status") == "eliminated":
                        mafia_cooldown_until = current_time + MAFIA_VOTE_COOLDOWN_SECONDS
                        print(f"[MAFIA] {result['message']}")
                        print(f"   Votes: {result['votes']}")
                        print(f"   Alive remaining: {result['remaining_alive']}")
                        print(f"   Mafia remaining: {result['remaining_mafia']}")
                        print(f"   Mafia cooldown: 1 hour (until {time.strftime('%H:%M:%S', time.localtime(mafia_cooldown_until))})")
                        if result.get("game_over"):
                            print(f"{result['game_over_message']}")
            else:
                remaining = int(mafia_cooldown_until - current_time)
                remaining_minutes = remaining // 60
                remaining_seconds = remaining % 60
                if mafia_votes_db:
                    print(f"[MAFIA] Cooldown: {remaining_minutes}m {remaining_seconds}s remaining")

            if current_time >= citizen_cooldown_until:
                if votes_db:
                    result = check_and_eliminate(votes_db, "citizen")
                    if result.get("status") == "eliminated":
                        citizen_cooldown_until = current_time + CITIZEN_VOTE_COOLDOWN_SECONDS
                        print(f"[CITIZENS] {result['message']}")
                        print(f"   Votes: {result['votes']}")
                        print(f"   Alive remaining: {result['remaining_alive']}")
                        print(f"   Citizen cooldown: 30 minutes (until {time.strftime('%H:%M:%S', time.localtime(citizen_cooldown_until))})")
                        if result.get("game_over"):
                            print(f"{result['game_over_message']}")
            else:
                remaining = int(citizen_cooldown_until - current_time)
                remaining_minutes = remaining // 60
                remaining_seconds = remaining % 60
                if votes_db:
                    print(f"[CITIZENS] Cooldown: {remaining_minutes}m {remaining_seconds}s remaining")

        except Exception as e:
            print(f"Error in vote monitor: {e}")

        time.sleep(60)

def reset_mafia_cooldown():
    global mafia_cooldown_until
    mafia_cooldown_until = 0
    print("Mafia cooldown reset")
    return {"status": "ok", "message": "Mafia cooldown reset"}

def reset_citizen_cooldown():
    global citizen_cooldown_until
    citizen_cooldown_until = 0
    print("Citizen cooldown reset")
    return {"status": "ok", "message": "Citizen cooldown reset"}

def get_cooldown_status():
    current_time = time.time()

    mafia_remaining = max(0, int(mafia_cooldown_until - current_time))
    citizen_remaining = max(0, int(citizen_cooldown_until - current_time))

    return {
        "mafia": {
            "active": mafia_cooldown_until > current_time,
            "remaining_seconds": mafia_remaining,
            "remaining_minutes": mafia_remaining // 60,
            "remaining_seconds_display": mafia_remaining % 60
        },
        "citizen": {
            "active": citizen_cooldown_until > current_time,
            "remaining_seconds": citizen_remaining,
            "remaining_minutes": citizen_remaining // 60,
            "remaining_seconds_display": citizen_remaining % 60
        }
    }

def start_monitor():
    monitor_thread = threading.Thread(target=monitor_votes, daemon=True)
    monitor_thread.start()
    print("Vote monitor started in background")

@app.exception_handler(ConnectionResetError)
async def connection_reset_handler(request, exc):
    logging.warning(f"Connection reset by peer: {exc}")
    return JSONResponse(
        status_code=499,
        content={"message": "Client disconnected"}
    )

@app.exception_handler(UnicodeEncodeError)
async def unicode_error_handler(request, exc):
    logging.error(f"Unicode error: {exc}")
    return JSONResponse(
        status_code=400,
        content={"error": "Invalid characters in input", "message": str(exc)}
    )

@app.exception_handler(Exception)
async def generic_exception_handler(request, exc):
    logging.error(f"Unhandled exception: {exc}")
    return JSONResponse(
        status_code=500,
        content={"error": "Internal Server Error"}
    )

@app.get("/favicon.ico")
async def favicon():
    return Response(status_code=204)

@app.get("/")
async def serve_index():
    try:
        return FileResponse("index.html")
    except ConnectionResetError:
        return JSONResponse(status_code=499, content={"message": "Client disconnected"})
    except Exception as e:
        logging.error(f"Error serving index: {e}")
        return JSONResponse(status_code=500, content={"error": "Internal Server Error"})

@app.get("/style.css")
async def serve_css():
    try:
        return FileResponse("style.css", media_type="text/css")
    except ConnectionResetError:
        return JSONResponse(status_code=499, content={"message": "Client disconnected"})
    except Exception as e:
        logging.error(f"Error serving CSS: {e}")
        return JSONResponse(status_code=500, content={"error": "Internal Server Error"})

@app.get("/script.js")
async def serve_js():
    try:
        return FileResponse("script.js", media_type="application/javascript")
    except ConnectionResetError:
        return JSONResponse(status_code=499, content={"message": "Client disconnected"})
    except Exception as e:
        logging.error(f"Error serving JS: {e}")
        return JSONResponse(status_code=500, content={"error": "Internal Server Error"})

@app.get("/default.jpg")
async def serve_image():
    try:
        return FileResponse("default.jpg", media_type="image/jpeg")
    except ConnectionResetError:
        return JSONResponse(status_code=499, content={"message": "Client disconnected"})
    except Exception as e:
        logging.error(f"Error serving image: {e}")
        return JSONResponse(status_code=500, content={"error": "Internal Server Error"})

@app.get("/api")
def template():
    return {
        "message": "API for managing user list (with file storage)",
        "file": DB_NAME,
        "endpoints": {
            "GET /user_name": "Get all usernames",
            "GET /user_name/{name}": "Check if username exists",
            "POST /user_name": "Add new username (JSON: {'user_name': 'John'})",
            "DELETE /user_name/{name}": "Remove username from list"
        }
    }

@app.middleware("http")
async def rate_limit(request: Request, call_next):
    client_ip = request.client.host
    now = time.time()

    request_counts[client_ip] = [t for t in request_counts[client_ip] if now - t < 60]

    if len(request_counts[client_ip]) >= MAX_REQUESTS_PER_MINUTE:
        return JSONResponse(
            status_code=429,
            content={"error": "Too Many Requests", "message": "Request limit exceeded"}
        )

    request_counts[client_ip].append(now)
    return await call_next(request)

@app.middleware("http")
async def log_requests(request: Request, call_next):
    logging.info(f"{request.method} {request.url.path} from {request.client.host}")
    return await call_next(request)

@app.get("/user_name")
def get_all_names():
    return {"names": names_db, "count": len(names_db)}

@app.get("/chat")
def get_chat():
    return {"chat": chat_db}

@app.get("/mafia_chat")
def get_mafia_chat():
    return {
        "chat": mafia_chat_db,
        "count": len(mafia_chat_db)
    }

@app.get("/chat/last/{limit}")
def get_last_chat(limit: int):
    return {
        "chat": chat_db[-limit:],
        "count": len(chat_db),
        "returned": min(limit, len(chat_db))
    }

@app.get("/mafia_chat/last/{limit}")
def get_last_mafia_chat(limit: int):
    return {
        "chat": mafia_chat_db[-limit:],
        "count": len(mafia_chat_db),
        "returned": min(limit, len(mafia_chat_db))
    }

@app.get("/user_name/{user_name}")
def get_specific_name(user_name: str):
    user = find_user(user_name)
    if user:
        return {
            "message": "Exist",
            "exists": True,
            "user": user
        }
    return {
        "message": "Not exist",
        "exists": False
    }

@app.post("/user_name/{user_name}/password/{password}")
def login_or_register(user_name: str, password: str):
    if not re.match(r'^[a-zA-Z0-9_\-]{3,20}$', user_name):
        return {
            "status": "error",
            "message": "Username can only contain letters, numbers, _ and -. Length: 3-20 characters."
        }

    user = find_user(user_name)

    if user is None:
        next_id = max([user["id"] for user in names_db], default=0) + 1
        if len(names_db) >= MAX_USERS:
            return {
                "status": "limit_reached",
                "message": "Maximum of 35 users reached. Cannot create a new account."
            }

        new_user = {
            "id": next_id,
            "user_name": user_name,
            "password": password,
            "img": "default.jpg",
            "role": "user",
            "points": 0,
            "achievements": [],
            "description": "",
        }

        names_db.append(new_user)
        save_to_file_name()

        return {
            "status": "created",
            "message": f"User {user_name} created"
        }

    if user["password"] == password:
        return {
            "status": "logged_in",
            "message": f"Welcome back {user_name}"
        }

    return {
        "status": "wrong_password",
        "message": f"User {user_name} already exists"
    }

@app.delete("/user_name/{user_name}")
def delete_name(user_name: str):
    user = find_user(user_name)
    if user:
        names_db.remove(user)
        save_to_file_name()
        return {
            "message": f"{user_name} deleted",
            "deleted": True
        }
    return {
        "message": f"{user_name} not found",
        "deleted": False
    }

@app.delete("/chat")
def clear_chat():
    chat_db.clear()
    save_to_file_chat()
    return {
        "message": "Chat cleared",
        "deleted": True,
        "count": 0
    }

@app.delete("/mafia_chat")
def clear_mafia_chat():
    mafia_chat_db.clear()
    save_to_file_mafia_chat()
    return {
        "message": "Mafia chat cleared",
        "deleted": True
    }

@app.post("/user_name/{user_name}/chat/{msg}")
def add_chat(user_name: str, msg: str):
    if not find_user(user_name):
        return {
            "message": f"User {user_name} does not exist",
            "chat_added": False
        }

    entry = {
        "name": user_name,
        "chat": msg
    }

    chat_db.append(entry)
    save_to_file_chat()

    return {
        "message": "Chat added",
        "chat_added": True,
        "data": entry,
        "total_count": len(chat_db)
    }

@app.post("/user_name/{user_name}/mafia_chat/{msg}")
def add_mafia_chat(user_name: str, msg: str):
    user = find_user(user_name)
    if user is None:
        return {
            "message": f"User {user_name} does not exist",
            "chat_added": False
        }

    if user["role"] != "mafia" and user["role"] != "admin":
        return {
            "message": "Access denied",
            "chat_added": False
        }

    entry = {
        "name": user_name,
        "chat": msg
    }

    mafia_chat_db.append(entry)
    save_to_file_mafia_chat()

    return {
        "message": "Mafia chat added",
        "chat_added": True,
        "data": entry,
        "total_count": len(mafia_chat_db)
    }

@app.post("/user_name/{user_name}/description")
def update_description(user_name: str, request: DescriptionRequest):
    user = find_user(user_name)
    if user is None:
        return {
            "updated": False,
            "message": f"User {user_name} does not exist"
        }

    user["description"] = request.description
    save_to_file_name()

    return {
        "updated": True,
        "message": "Description updated",
        "description": request.description
    }

@app.post("/vote/{voter}/{target}")
def cast_vote(voter: str, target: str):
    voter_user = find_user(voter)
    target_user = find_user(target)

    if voter_user is None:
        return {"status": "error", "message": f"Voter '{voter}' does not exist."}
    if target_user is None:
        return {"status": "error", "message": f"Candidate '{target}' does not exist."}

    if voter_user.get("role") == "dead":
        return {"status": "error", "message": f"User '{voter}' is dead and cannot vote."}

    if voter_user.get("role") == "admin":
        return {"status": "error", "message": "Administrator cannot vote."}

    if target_user.get("role") == "dead":
        return {"status": "error", "message": f"Candidate '{target}' is dead and cannot be selected."}

    if target_user.get("role") == "admin":
        return {"status": "error", "message": "Administrator cannot be selected in voting."}

    if voter == target:
        return {"status": "error", "message": "Cannot vote for yourself."}

    if voter in votes_db:
        return {"status": "error", "message": f"User '{voter}' has already voted."}

    votes_db[voter] = target
    save_votes()

    return {
        "status": "ok",
        "message": f"Vote from '{voter}' for '{target}' has been recorded.",
        "vote": {voter: target}
    }

@app.get("/votes")
def get_votes():
    counts = {}
    for target in votes_db.values():
        counts[target] = counts.get(target, 0) + 1

    sorted_counts = dict(sorted(counts.items(), key=lambda item: item[1], reverse=True))

    return {
        "votes": votes_db,
        "counts": sorted_counts,
        "total_votes": len(votes_db)
    }

@app.delete("/votes")
def reset_votes():
    global votes_db
    votes_db.clear()
    save_votes()
    return {"status": "ok", "message": "All votes have been reset."}

@app.post("/vote_mafia/{voter}/{target}")
def cast_mafia_vote(voter: str, target: str):
    voter_user = find_user(voter)
    target_user = find_user(target)

    if voter_user is None:
        return {"status": "error", "message": f"Voter '{voter}' does not exist."}
    if target_user is None:
        return {"status": "error", "message": f"Candidate '{target}' does not exist."}

    if voter_user.get("role") == "dead":
        return {"status": "error", "message": f"User '{voter}' is dead and cannot vote."}

    if voter_user.get("role") == "admin":
        return {"status": "error", "message": "Administrator cannot vote."}

    if target_user.get("role") == "dead":
        return {"status": "error", "message": f"Candidate '{target}' is dead and cannot be selected."}

    if target_user.get("role") == "admin":
        return {"status": "error", "message": "Administrator cannot be selected in mafia voting."}

    if voter_user.get("role") != "mafia":
        return {"status": "error", "message": "Only mafia members can vote in mafia voting."}

    if last_mafia_vote_time is not None:
        time_since_last_vote = time.time() - last_mafia_vote_time
        if time_since_last_vote < MAFIA_VOTE_COOLDOWN_SECONDS:
            remaining = int(MAFIA_VOTE_COOLDOWN_SECONDS - time_since_last_vote)
            remaining_minutes = remaining // 60
            remaining_seconds = remaining % 60
            return {
                "status": "error",
                "message": f"Mafia voting is available hourly. Wait {remaining_minutes}m {remaining_seconds}s."
            }

    if voter == target:
        return {"status": "error", "message": "Cannot vote for yourself."}

    if voter in mafia_votes_db:
        return {"status": "error", "message": f"User '{voter}' has already voted in this mafia voting."}

    mafia_votes_db[voter] = target
    save_mafia_votes()

    return {
        "status": "ok",
        "message": f"Mafia vote from '{voter}' for '{target}' has been recorded.",
        "vote": {voter: target},
        "total_votes": len(mafia_votes_db)
    }

@app.get("/votes_mafia")
def get_mafia_votes():
    counts = {}
    for target in mafia_votes_db.values():
        counts[target] = counts.get(target, 0) + 1

    sorted_counts = dict(sorted(counts.items(), key=lambda item: item[1], reverse=True))

    return {
        "votes": mafia_votes_db,
        "counts": sorted_counts,
        "total_votes": len(mafia_votes_db)
    }

@app.delete("/mafia_votes")
def reset_mafia_votes():
    global mafia_votes_db
    mafia_votes_db.clear()
    save_mafia_votes()
    return {"status": "ok", "message": "All mafia votes have been reset."}

@app.websocket("/ws/chat/{username}")
async def websocket_chat(websocket: WebSocket, username: str):
    room = "chat"

    user = find_user(username)
    if user is None:
        await websocket.close(code=1008, reason="User not found")
        return

    if user.get("role") == "dead":
        await websocket.close(code=1008, reason="User is dead")
        return

    await manager.connect(websocket, room)

    await manager.broadcast({
        "type": "system",
        "message": f"{username} joined the chat",
        "user_count": manager.get_connection_count(room)
    }, room)

    try:
        while True:
            data = await websocket.receive_text()

            try:
                message_data = json.loads(data)
                msg_text = message_data.get("message", "")
            except:
                msg_text = data

            if not msg_text.strip():
                continue

            entry = {
                "name": username,
                "chat": msg_text.strip()
            }
            chat_db.append(entry)
            save_to_file_chat()

            await manager.broadcast({
                "type": "message",
                "name": username,
                "message": msg_text.strip(),
                "timestamp": time.time()
            }, room)

    except WebSocketDisconnect:
        manager.disconnect(websocket, room)

        await manager.broadcast({
            "type": "system",
            "message": f"{username} left the chat",
            "user_count": manager.get_connection_count(room)
        }, room)

@app.websocket("/ws/mafia_chat/{username}")
async def websocket_mafia_chat(websocket: WebSocket, username: str):
    room = "mafia_chat"

    user = find_user(username)
    if user is None:
        await websocket.close(code=1008, reason="User not found")
        return

    if user.get("role") != "mafia" and user.get("role") != "admin":
        await websocket.close(code=1008, reason="Not authorized")
        return

    if user.get("role") == "dead":
        await websocket.close(code=1008, reason="User is dead")
        return

    await manager.connect(websocket, room)

    await manager.broadcast({
        "type": "system",
        "message": f"{username} joined the mafia chat",
        "user_count": manager.get_connection_count(room)
    }, room)

    try:
        while True:
            data = await websocket.receive_text()

            try:
                message_data = json.loads(data)
                msg_text = message_data.get("message", "")
            except:
                msg_text = data

            if not msg_text.strip():
                continue

            entry = {
                "name": username,
                "chat": msg_text.strip()
            }
            mafia_chat_db.append(entry)
            save_to_file_mafia_chat()

            await manager.broadcast({
                "type": "message",
                "name": username,
                "message": msg_text.strip(),
                "timestamp": time.time()
            }, room)

    except WebSocketDisconnect:
        manager.disconnect(websocket, room)

        await manager.broadcast({
            "type": "system",
            "message": f"{username} left the mafia chat",
            "user_count": manager.get_connection_count(room)
        }, room)

@app.get("/ws/status")
def get_websocket_status():
    return {
        "chat": {
            "connections": manager.get_connection_count("chat"),
            "active": manager.get_connection_count("chat") > 0
        },
        "mafia_chat": {
            "connections": manager.get_connection_count("mafia_chat"),
            "active": manager.get_connection_count("mafia_chat") > 0
        }
    }

@app.post("/reload_data")
def reload_data():
    global names_db, chat_db, mafia_chat_db, votes_db, mafia_votes_db

    if os.path.exists(DB_NAME):
        with open(DB_NAME, 'r', encoding='utf-8') as f:
            names_db = json.load(f)

    if os.path.exists(DB_CHAT):
        with open(DB_CHAT, 'r', encoding='utf-8') as f:
            chat_db = json.load(f)

    if os.path.exists(DB_MAFIA_CHAT):
        with open(DB_MAFIA_CHAT, 'r', encoding='utf-8') as f:
            mafia_chat_db = json.load(f)

    if os.path.exists(DB_VOTES):
        with open(DB_VOTES, 'r', encoding='utf-8') as f:
            votes_db = json.load(f)

    if os.path.exists(DB_MAFIA_VOTES):
        with open(DB_MAFIA_VOTES, 'r', encoding='utf-8') as f:
            mafia_votes_db = json.load(f)

    return {
        "status": "ok",
        "message": "Data reloaded",
        "users": len(names_db)
    }

@app.get("/cooldown/status")
def get_cooldown():
    return get_cooldown_status()

@app.post("/cooldown/reset_mafia")
def reset_mafia():
    return reset_mafia_cooldown()

@app.post("/cooldown/reset_citizen")
def reset_citizen():
    return reset_citizen_cooldown()

@app.post("/cooldown/reset_all")
def reset_all_cooldowns():
    global mafia_cooldown_until, citizen_cooldown_until
    mafia_cooldown_until = 0
    citizen_cooldown_until = 0
    return {"status": "ok", "message": "All cooldowns reset"}

@app.get("/game_status")
def get_game_status():
    current_time = time.time()

    alive_users = [u for u in names_db if u.get("role") != "dead" and u.get("role") != "admin"]
    dead_users = [u for u in names_db if u.get("role") == "dead"]
    mafia_users = [u for u in names_db if u.get("role") == "mafia" and u.get("role") != "dead"]
    citizens = [u for u in names_db if u.get("role") == "user" and u.get("role") != "dead"]

    mafia_remaining = max(0, int(mafia_cooldown_until - current_time))
    citizen_remaining = max(0, int(citizen_cooldown_until - current_time))

    mafia_votes_active = len(mafia_votes_db) > 0
    citizen_votes_active = len(votes_db) > 0

    mafia_vote_counts = {}
    if mafia_votes_db:
        for target in mafia_votes_db.values():
            mafia_vote_counts[target] = mafia_vote_counts.get(target, 0) + 1

    citizen_vote_counts = {}
    if votes_db:
        for target in votes_db.values():
            citizen_vote_counts[target] = citizen_vote_counts.get(target, 0) + 1

    game_over = False
    game_over_message = None
    winner = None

    alive_count = len(alive_users)
    mafia_count = len([u for u in alive_users if u.get("role") == "mafia"])
    citizen_count = alive_count - mafia_count

    if alive_count == 0:
        game_over = True
        game_over_message = "All players are dead! Draw!"
        winner = "draw"
    elif mafia_count == 0:
        game_over = True
        game_over_message = "Citizens win! All mafia members have been eliminated!"
        winner = "citizens"
    elif mafia_count >= citizen_count:
        game_over = True
        game_over_message = "Mafia wins! Number of mafia is equal to or greater than number of citizens!"
        winner = "mafia"

    mafia_cooldown_active = mafia_cooldown_until > current_time
    citizen_cooldown_active = citizen_cooldown_until > current_time

    next_check = time.strftime('%H:%M:%S', time.localtime(current_time + 60))

    last_eliminations = elimination_history[-10:] if elimination_history else []

    return {
        "status": "ok",
        "timestamp": time.strftime('%Y-%m-%d %H:%M:%S', time.localtime(current_time)),

        "players": {
            "total": len(names_db),
            "alive": alive_count,
            "dead": len(dead_users),
            "mafia_alive": mafia_count,
            "citizens_alive": citizen_count,
            "alive_list": [u["user_name"] for u in alive_users],
            "dead_list": [u["user_name"] for u in dead_users],
            "mafia_list": [u["user_name"] for u in mafia_users],
            "citizen_list": [u["user_name"] for u in citizens]
        },

        "cooldowns": {
            "mafia": {
                "active": mafia_cooldown_active,
                "remaining_seconds": mafia_remaining,
                "remaining_minutes": mafia_remaining // 60,
                "remaining_seconds_display": mafia_remaining % 60,
                "expires_at": time.strftime('%H:%M:%S', time.localtime(mafia_cooldown_until)) if mafia_cooldown_active else None
            },
            "citizen": {
                "active": citizen_cooldown_active,
                "remaining_seconds": citizen_remaining,
                "remaining_minutes": citizen_remaining // 60,
                "remaining_seconds_display": citizen_remaining % 60,
                "expires_at": time.strftime('%H:%M:%S', time.localtime(citizen_cooldown_until)) if citizen_cooldown_active else None
            }
        },

        "voting": {
            "mafia": {
                "active": mafia_votes_active,
                "total_votes": len(mafia_votes_db),
                "vote_counts": mafia_vote_counts,
                "voters": list(mafia_votes_db.keys())
            },
            "citizen": {
                "active": citizen_votes_active,
                "total_votes": len(votes_db),
                "vote_counts": citizen_vote_counts,
                "voters": list(votes_db.keys())
            }
        },

        "game": {
            "is_over": game_over,
            "winner": winner,
            "message": game_over_message,
            "next_check_at": next_check
        },

        "history": {
            "eliminations": last_eliminations,
            "total": len(elimination_history)
        }
    }

@app.get("/elimination_history")
def get_elimination_history():
    return {
        "status": "ok",
        "total": len(elimination_history),
        "history": elimination_history
    }

@app.get("/elimination_history/last/{limit}")
def get_last_eliminations(limit: int):
    if limit <= 0:
        return {"status": "error", "message": "Limit must be greater than 0"}

    last_entries = elimination_history[-limit:] if limit > 0 else []

    return {
        "status": "ok",
        "total": len(elimination_history),
        "returned": len(last_entries),
        "history": last_entries
    }

@app.delete("/elimination_history")
def clear_elimination_history():
    global elimination_history
    elimination_history.clear()
    save_elimination_history()
    return {
        "status": "ok",
        "message": "Elimination history has been cleared"
    }

@app.post("/admin/{admin_name}/points/{target_name}/add/{amount}")
def add_points(admin_name: str, target_name: str, amount: int):
    admin_user = find_user(admin_name)
    if admin_user is None:
        return {"status": "error", "message": f"Admin '{admin_name}' does not exist."}

    if admin_user.get("role") != "admin":
        return {"status": "error", "message": "Only administrator can add points."}

    target_user = find_user(target_name)
    if target_user is None:
        return {"status": "error", "message": f"User '{target_name}' does not exist."}

    target_user["points"] = target_user.get("points", 0) + amount
    save_to_file_name()

    return {
        "status": "ok",
        "message": f"Added {amount} points to '{target_name}'",
        "target": target_name,
        "new_points": target_user["points"],
        "admin": admin_name
    }

@app.post("/admin/{admin_name}/points/{target_name}/subtract/{amount}")
def subtract_points(admin_name: str, target_name: str, amount: int):
    admin_user = find_user(admin_name)
    if admin_user is None:
        return {"status": "error", "message": f"Admin '{admin_name}' does not exist."}

    if admin_user.get("role") != "admin":
        return {"status": "error", "message": "Only administrator can subtract points."}

    target_user = find_user(target_name)
    if target_user is None:
        return {"status": "error", "message": f"User '{target_name}' does not exist."}

    current_points = target_user.get("points", 0)
    new_points = max(0, current_points - amount)
    target_user["points"] = new_points
    save_to_file_name()

    return {
        "status": "ok",
        "message": f"Subtracted {amount} points from '{target_name}'",
        "target": target_name,
        "old_points": current_points,
        "new_points": new_points,
        "admin": admin_name
    }

@app.post("/admin/{admin_name}/role/{target_name}/set/{new_role}")
def set_user_role(admin_name: str, target_name: str, new_role: str):
    admin_user = find_user(admin_name)
    if admin_user is None:
        return {"status": "error", "message": f"Admin '{admin_name}' does not exist."}

    if admin_user.get("role") != "admin":
        return {"status": "error", "message": "Only administrator can change roles."}

    target_user = find_user(target_name)
    if target_user is None:
        return {"status": "error", "message": f"User '{target_name}' does not exist."}

    allowed_roles = ["user", "mafia", "dead", "admin"]
    if new_role not in allowed_roles:
        return {
            "status": "error",
            "message": f"Invalid role. Allowed: {', '.join(allowed_roles)}"
        }

    old_role = target_user.get("role", "user")
    target_user["role"] = new_role
    save_to_file_name()

    return {
        "status": "ok",
        "message": f"Changed role of '{target_name}' from '{old_role}' to '{new_role}'",
        "target": target_name,
        "old_role": old_role,
        "new_role": new_role,
        "admin": admin_name
    }

@app.get("/admin/{admin_name}/users")
def get_all_users_for_admin(admin_name: str):
    admin_user = find_user(admin_name)
    if admin_user is None:
        return {"status": "error", "message": f"Admin '{admin_name}' does not exist."}

    if admin_user.get("role") != "admin":
        return {"status": "error", "message": "Only administrator can view all users."}

    users_safe = []
    for user in names_db:
        user_copy = user.copy()
        user_copy.pop("password", None)
        users_safe.append(user_copy)

    return {
        "status": "ok",
        "users": users_safe,
        "count": len(users_safe),
        "admin": admin_name
    }

@app.get("/admin/{admin_name}/check")
def check_admin_status(admin_name: str):
    user = find_user(admin_name)
    if user is None:
        return {
            "status": "error",
            "is_admin": False,
            "message": f"User '{admin_name}' does not exist."
        }

    is_admin = user.get("role") == "admin"

    return {
        "status": "ok",
        "is_admin": is_admin,
        "username": admin_name,
        "role": user.get("role", "user")
    }

@app.get("/quiz/config")
def get_quiz_config_endpoint():
    global quiz_config
    return {
        "status": "ok",
        "config": quiz_config
    }

@app.get("/quiz/status")
def get_quiz_status():
    global quiz_config
    status = {}
    urls = {}
    for quiz_id, config in quiz_config.items():
        status[quiz_id] = config.get("active", False)
        urls[quiz_id] = config.get("url", "")

    return {
        "status": "ok",
        "quiz_status": status,
        "quiz_urls": urls
    }

@app.get("/quiz/{quiz_id}")
def get_single_quiz(quiz_id: str):
    global quiz_config
    if quiz_id not in quiz_config:
        return {"status": "error", "message": f"Quiz '{quiz_id}' does not exist"}

    return {
        "status": "ok",
        "quiz_id": quiz_id,
        "config": quiz_config[quiz_id]
    }

@app.post("/quiz/toggle/{quiz_id}")
def toggle_quiz(quiz_id: str):
    global quiz_config
    if quiz_id not in quiz_config:
        return {"status": "error", "message": f"Quiz '{quiz_id}' does not exist"}

    quiz_config[quiz_id]["active"] = not quiz_config[quiz_id]["active"]
    save_quiz_config()

    status = "activated" if quiz_config[quiz_id]["active"] else "deactivated"

    return {
        "status": "ok",
        "message": f"Quiz {quiz_id} has been {status}",
        "quiz_id": quiz_id,
        "active": quiz_config[quiz_id]["active"],
        "url": quiz_config[quiz_id].get("url", "")
    }

@app.post("/quiz/set/{quiz_id}/{value}")
def set_quiz_status(quiz_id: str, value: bool):
    global quiz_config
    if quiz_id not in quiz_config:
        return {"status": "error", "message": f"Quiz '{quiz_id}' does not exist"}

    quiz_config[quiz_id]["active"] = value
    save_quiz_config()

    status = "active" if value else "inactive"

    return {
        "status": "ok",
        "message": f"Quiz {quiz_id} set to {status}",
        "quiz_id": quiz_id,
        "active": quiz_config[quiz_id]["active"],
        "url": quiz_config[quiz_id].get("url", "")
    }

@app.post("/quiz/update/{quiz_id}/url")
async def update_quiz_url(quiz_id: str, request: Request):
    global quiz_config
    if quiz_id not in quiz_config:
        return {"status": "error", "message": f"Quiz '{quiz_id}' does not exist"}

    try:
        data = await request.json()
        new_url = data.get("url", "")
        quiz_config[quiz_id]["url"] = new_url
        save_quiz_config()

        return {
            "status": "ok",
            "message": f"URL for quiz {quiz_id} has been updated",
            "quiz_id": quiz_id,
            "url": new_url
        }
    except Exception as e:
        return {"status": "error", "message": f"Error updating URL: {str(e)}"}

@app.post("/quiz/reset_all")
def reset_all_quizzes():
    global quiz_config
    for quiz_id in quiz_config:
        quiz_config[quiz_id]["active"] = False
    save_quiz_config()
    return {"status": "ok", "message": "All quizzes have been deactivated"}

@app.post("/quiz/activate_all")
def activate_all_quizzes():
    global quiz_config
    for quiz_id in quiz_config:
        quiz_config[quiz_id]["active"] = True
    save_quiz_config()
    return {"status": "ok", "message": "All quizzes have been activated"}

if __name__ == "__main__":
    start_monitor()
    uvicorn.run(
        app,
        host="0.0.0.0",
        port=8080,
    )