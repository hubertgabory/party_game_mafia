const API = window.location.origin;
const WS_API = window.location.origin.replace('http', 'ws');

let selectedCandidate = null;
let selectedMafiaCandidate = null;
let gameStatusInterval = null;

let wsChat = null;
let wsMafiaChat = null;
let isChatConnected = false;
let isMafiaChatConnected = false;
let isAdmin = false;

let keyboardVisible = false;
let lastScrollTop = 0;

let quizStatus = {
    quiz1: false,
    quiz2: false,
    quiz3: false
};

// =============================================
//  FETCH HELPER
// =============================================

async function fetchWithAuth(url, options = {}) {
    const response = await fetch(url, {
        ...options,
        headers: {
            'Content-Type': 'application/json',
            ...options.headers
        }
    });
    return response;
}

// =============================================
//  LOGIN / LOGOUT
// =============================================

async function login() {
    const username = document.getElementById("usernameInput").value.trim();
    const password = document.getElementById("passwordInput").value;

    const validUsername = /^[a-zA-Z0-9_\-]{3,20}$/;
    if (!validUsername.test(username)) {
        alert("Username can only contain letters, numbers, _ and -. Length: 3-20 characters.");
        return;
    }

    if (!username || !password) {
        alert("Enter username and password.");
        return;
    }

    try {
        const url = `${API}/user_name/${username}/password/${password}`;

        const res = await fetch(url, {
            method: "POST",
            headers: {
                'Content-Type': 'application/json'
            }
        });

        const data = await res.json();

        if (data.status === "wrong_password") {
            alert("Invalid password");
            return;
        }

        if (data.status === "limit_reached") {
            alert("Maximum of 35 users reached!");
            return;
        }

        if (data.status === "created" || data.status === "logged_in") {
            localStorage.setItem("username", username);
            await showUser();
            await openChat();
        }
    } catch (error) {
        console.error("Login error:", error);
        alert("Server connection error");
    }
}

function logout() {
    if (wsChat) {
        wsChat.close();
        wsChat = null;
    }
    if (wsMafiaChat) {
        wsMafiaChat.close();
        wsMafiaChat = null;
    }
    localStorage.removeItem("username");
    location.reload();
}

// =============================================
//  USER PANEL
// =============================================

async function showUser() {
    const username = localStorage.getItem("username");
    if (!username) return;

    document.getElementById("loginBox").style.display = "none";
    document.getElementById("userPanel").style.display = "flex";
    document.getElementById("userDisplay").innerText = username;
    document.getElementById("userImg").src = "default.jpg";

    try {
        const res = await fetchWithAuth(`${API}/user_name/${username}`);
        const data = await res.json();
        const userRole = data.user?.role || "";

        if (userRole === "admin") {
            isAdmin = true;
            document.getElementById("adminPanelBtn").style.display = "inline-block";
            document.getElementById("mafiaChatBtn").style.display = "inline-block";
            document.getElementById("mafiaVotingBtn").style.display = "inline-block";
        } else {
            isAdmin = false;
            document.getElementById("adminPanelBtn").style.display = "none";

            if (userRole === "mafia") {
                document.getElementById("mafiaChatBtn").style.display = "inline-block";
                document.getElementById("mafiaVotingBtn").style.display = "inline-block";
            } else {
                document.getElementById("mafiaChatBtn").style.display = "none";
                document.getElementById("mafiaVotingBtn").style.display = "none";
            }
        }
    } catch (_) {
        document.getElementById("mafiaChatBtn").style.display = "none";
        document.getElementById("mafiaVotingBtn").style.display = "none";
        document.getElementById("adminPanelBtn").style.display = "none";
    }
}

// =============================================
//  VIEW MANAGEMENT
// =============================================

function hideAllViews() {
    document.getElementById("chatBox").style.display = "none";
    document.getElementById("mafiaChatBox").style.display = "none";
    document.getElementById("profileBox").style.display = "none";
    document.getElementById("usersBox").style.display = "none";
    document.getElementById("otherProfileBox").style.display = "none";
    document.getElementById("votingBox").style.display = "none";
    document.getElementById("mafiaVotingBox").style.display = "none";
    document.getElementById("gameStatusBox").style.display = "none";
    document.getElementById("adminPanelBox").style.display = "none";
    document.getElementById("quizBox").style.display = "none";

    if (gameStatusInterval) {
        clearInterval(gameStatusInterval);
        gameStatusInterval = null;
    }
}

// =============================================
//  WEBSOCKET - GENERAL CHAT
// =============================================

function connectChat() {
    const username = localStorage.getItem("username");
    if (!username) return;

    if (wsChat && wsChat.readyState === WebSocket.OPEN) {
        return;
    }

    wsChat = new WebSocket(`${WS_API}/ws/chat/${username}`);

    wsChat.onopen = function() {
        isChatConnected = true;
        document.getElementById("chatStatus").textContent = "● Online";
        document.getElementById("chatStatus").style.color = "#22c55e";
    };

    wsChat.onmessage = function(event) {
        try {
            const data = JSON.parse(event.data);

            if (data.type === "message") {
                addMessageToChat(data.name, data.message);
            }
        } catch (e) {
            console.error("Message parsing error:", e);
        }
    };

    wsChat.onclose = function() {
        isChatConnected = false;
        document.getElementById("chatStatus").textContent = "● Offline";
        document.getElementById("chatStatus").style.color = "#ef4444";
        setTimeout(connectChat, 5000);
    };

    wsChat.onerror = function(error) {
        console.error("WebSocket error:", error);
    };
}

function addMessageToChat(name, message) {
    const box = document.getElementById("messages");
    const div = document.createElement("div");
    div.className = "msg";
    div.innerText = `${name}: ${message}`;
    box.appendChild(div);
    box.scrollTop = box.scrollHeight;
}

function addSystemMessageToChat(message) {
    const box = document.getElementById("messages");
    const div = document.createElement("div");
    div.className = "msg";
    div.style.color = "#888";
    div.style.fontStyle = "italic";
    div.innerText = message;
    box.appendChild(div);
    box.scrollTop = box.scrollHeight;
}

// =============================================
//  CHAT
// =============================================

async function openChat() {
    hideAllViews();
    document.getElementById("chatBox").style.display = "flex";

    if (!isChatConnected) {
        connectChat();
    }

    await loadMessages();
}

async function loadMessages() {
    try {
        const res = await fetchWithAuth(`${API}/chat/last/15`);
        const data = await res.json();
        const box = document.getElementById("messages");
        box.innerHTML = "";
        if (data.chat) {
            data.chat.forEach(m => {
                addMessageToChat(m.name, m.chat);
            });
        }
        box.scrollTop = box.scrollHeight;
    } catch (error) {
        console.error("Error loading messages:", error);
    }
}

async function sendMsg() {
    const user = localStorage.getItem("username");
    const msg = document.getElementById("msgInput").value.trim();
    if (!msg) return;

    if (wsChat && wsChat.readyState === WebSocket.OPEN) {
        wsChat.send(JSON.stringify({ message: msg }));
        document.getElementById("msgInput").value = "";
    } else {
        try {
            await fetchWithAuth(`${API}/user_name/${user}/chat/${msg}`, { method: "POST" });
            document.getElementById("msgInput").value = "";
            await loadMessages();
        } catch (error) {
            console.error("Error sending message:", error);
            alert("Failed to send message");
        }
    }
}

document.getElementById("msgInput").addEventListener("keydown", function(e) {
    if (e.key === "Enter") {
        e.preventDefault();
        sendMsg();
    }
});

// =============================================
//  WEBSOCKET - MAFIA CHAT
// =============================================

function connectMafiaChat() {
    const username = localStorage.getItem("username");
    if (!username) return;

    if (wsMafiaChat && wsMafiaChat.readyState === WebSocket.OPEN) {
        return;
    }

    wsMafiaChat = new WebSocket(`${WS_API}/ws/mafia_chat/${username}`);

    wsMafiaChat.onopen = function() {
        isMafiaChatConnected = true;
        document.getElementById("mafiaChatStatus").textContent = "● Online";
        document.getElementById("mafiaChatStatus").style.color = "#22c55e";
    };

    wsMafiaChat.onmessage = function(event) {
        try {
            const data = JSON.parse(event.data);

            if (data.type === "message") {
                addMessageToMafiaChat(data.name, data.message);
            }
        } catch (e) {
            console.error("Mafia message parsing error:", e);
        }
    };

    wsMafiaChat.onclose = function() {
        isMafiaChatConnected = false;
        document.getElementById("mafiaChatStatus").textContent = "● Offline";
        document.getElementById("mafiaChatStatus").style.color = "#ef4444";
        setTimeout(connectMafiaChat, 5000);
    };

    wsMafiaChat.onerror = function(error) {
        console.error("Mafia WebSocket error:", error);
    };
}

function addMessageToMafiaChat(name, message) {
    const box = document.getElementById("mafiaMessages");
    const div = document.createElement("div");
    div.className = "msg";
    div.innerText = `${name}: ${message}`;
    box.appendChild(div);
    box.scrollTop = box.scrollHeight;
}

function addSystemMessageToMafiaChat(message) {
    const box = document.getElementById("mafiaMessages");
    const div = document.createElement("div");
    div.className = "msg";
    div.style.color = "#888";
    div.style.fontStyle = "italic";
    div.innerText = message;
    box.appendChild(div);
    box.scrollTop = box.scrollHeight;
}

// =============================================
//  MAFIA CHAT
// =============================================

async function openMafiaChat() {
    hideAllViews();
    document.getElementById("mafiaChatBox").style.display = "flex";

    const username = localStorage.getItem("username");
    try {
        const res = await fetchWithAuth(`${API}/user_name/${username}`);
        const data = await res.json();
        const userRole = data.user?.role || "";

        if (userRole !== "mafia" && userRole !== "admin") {
            alert("You do not have access to the mafia chat!");
            openChat();
            return;
        }
    } catch (error) {
        console.error("Permission check error:", error);
        openChat();
        return;
    }

    if (!isMafiaChatConnected) {
        connectMafiaChat();
    }

    await loadMafiaMessages();
}

async function loadMafiaMessages() {
    try {
        const res = await fetchWithAuth(`${API}/mafia_chat/last/15`);
        const data = await res.json();
        const box = document.getElementById("mafiaMessages");
        box.innerHTML = "";
        if (data.chat) {
            data.chat.forEach(m => {
                addMessageToMafiaChat(m.name, m.chat);
            });
        }
        box.scrollTop = box.scrollHeight;
    } catch (error) {
        console.error("Error loading mafia messages:", error);
    }
}

async function sendMafiaMsg() {
    const user = localStorage.getItem("username");
    const msg = document.getElementById("mafiaMsgInput").value.trim();
    if (!msg) return;

    try {
        const res = await fetchWithAuth(`${API}/user_name/${user}`);
        const data = await res.json();
        const userRole = data.user?.role || "";

        if (userRole !== "mafia" && userRole !== "admin") {
            alert("You do not have permission to write in the mafia chat!");
            return;
        }
    } catch (error) {
        console.error("Permission check error:", error);
        alert("Permission check error");
        return;
    }

    if (wsMafiaChat && wsMafiaChat.readyState === WebSocket.OPEN) {
        wsMafiaChat.send(JSON.stringify({ message: msg }));
        document.getElementById("mafiaMsgInput").value = "";
    } else {
        try {
            await fetchWithAuth(`${API}/user_name/${user}/mafia_chat/${msg}`, { method: "POST" });
            document.getElementById("mafiaMsgInput").value = "";
            await loadMafiaMessages();
        } catch (error) {
            console.error("Error sending mafia message:", error);
            alert("Failed to send message");
        }
    }
}

function closeMafiaChat() {
    document.getElementById("mafiaChatBox").style.display = "none";
    openChat();
}

document.getElementById("mafiaMsgInput").addEventListener("keydown", function(e) {
    if (e.key === "Enter") {
        e.preventDefault();
        sendMafiaMsg();
    }
});

// =============================================
//  MAFIA VOTING
// =============================================

async function openMafiaVoting() {
    hideAllViews();
    const mafiaVotingBox = document.getElementById("mafiaVotingBox");
    mafiaVotingBox.style.display = "flex";

    document.getElementById("mafiaVotingResult").style.display = "none";

    const username = localStorage.getItem("username");
    try {
        const res = await fetchWithAuth(`${API}/user_name/${username}`);
        const data = await res.json();
        const userRole = data.user?.role || "";

        if (userRole !== "mafia" && userRole !== "admin") {
            alert("You do not have access to mafia voting!");
            openChat();
            return;
        }
    } catch (error) {
        console.error("Permission check error:", error);
        openChat();
        return;
    }

    const voteBtn = document.getElementById("mafiaVoteSubmitBtn");
    voteBtn.disabled = false;
    voteBtn.style.background = "#e67e22";
    voteBtn.style.cursor = "pointer";
    voteBtn.textContent = "🗳️ Cast mafia vote";

    await loadMafiaCandidates();
}

async function loadMafiaCandidates() {
    const currentUser = localStorage.getItem("username");

    try {
        const res = await fetchWithAuth(`${API}/user_name`);
        const data = await res.json();

        const list = document.getElementById("mafiaCandidatesList");
        list.innerHTML = "";

        if (data.names && data.names.length > 0) {
            const candidates = data.names.filter(user =>
                user.user_name !== currentUser &&
                user.role !== "dead" &&
                user.role !== "admin"
            );

            if (candidates.length === 0) {
                list.innerHTML = "<div style='color:#999; text-align:center; padding:20px;'>No candidates available</div>";
                return;
            }

            candidates.forEach(user => {
                const div = document.createElement("div");
                div.className = "mafia-candidate-item";
                div.dataset.username = user.user_name;

                div.innerHTML = `
                    <div class="candidate-info">
                        <span><b>${user.user_name}</b></span>
                        <span class="candidate-circle">○</span>
                    </div>
                `;

                div.addEventListener("click", function() {
                    selectMafiaCandidate(this.dataset.username);
                });

                list.appendChild(div);
            });

            selectedMafiaCandidate = null;
        } else {
            list.innerHTML = "<div style='color:#999; text-align:center; padding:20px;'>No users</div>";
        }
    } catch (error) {
        console.error("Error loading mafia candidates:", error);
        alert("Failed to load candidate list");
    }
}

function selectMafiaCandidate(username) {
    document.querySelectorAll('.mafia-candidate-item').forEach(item => {
        item.classList.remove('selected');
        const circle = item.querySelector('.candidate-circle');
        if (circle) {
            circle.textContent = "○";
            circle.style.color = "#ddd";
        }
    });

    document.querySelectorAll('.mafia-candidate-item').forEach(item => {
        if (item.dataset.username === username) {
            item.classList.add('selected');
            const circle = item.querySelector('.candidate-circle');
            if (circle) {
                circle.textContent = "●";
                circle.style.color = "#f39c12";
            }
        }
    });

    selectedMafiaCandidate = username;

    const resultDiv = document.getElementById("mafiaVotingResult");
    resultDiv.style.display = "block";
    resultDiv.className = "info";
    resultDiv.innerHTML = `✅ Selected: <b>${username}</b>`;
}

async function submitMafiaVote() {
    const voter = localStorage.getItem("username");

    if (!selectedMafiaCandidate) {
        const resultDiv = document.getElementById("mafiaVotingResult");
        resultDiv.style.display = "block";
        resultDiv.className = "error";
        resultDiv.innerHTML = "⚠️ Select a candidate first!";
        return;
    }

    if (selectedMafiaCandidate === voter) {
        const resultDiv = document.getElementById("mafiaVotingResult");
        resultDiv.style.display = "block";
        resultDiv.className = "error";
        resultDiv.innerHTML = "⚠️ You cannot vote for yourself!";
        return;
    }

    try {
        const response = await fetchWithAuth(`${API}/vote_mafia/${voter}/${selectedMafiaCandidate}`, {
            method: "POST"
        });

        const data = await response.json();

        const resultDiv = document.getElementById("mafiaVotingResult");
        resultDiv.style.display = "block";

        if (data.status === "ok") {
            resultDiv.className = "success";
            resultDiv.innerHTML = `✅ ${data.message}`;

            const voteBtn = document.getElementById("mafiaVoteSubmitBtn");
            voteBtn.disabled = true;
            voteBtn.style.background = "#95a5a6";
            voteBtn.style.cursor = "not-allowed";
            voteBtn.textContent = "✔️ Voted";

            document.querySelectorAll('.mafia-candidate-item').forEach(item => {
                item.style.cursor = "default";
                item.style.opacity = "0.6";
                item.style.pointerEvents = "none";
            });

        } else {
            resultDiv.className = "error";
            resultDiv.innerHTML = `❌ ${data.message}`;
        }

    } catch (error) {
        const resultDiv = document.getElementById("mafiaVotingResult");
        resultDiv.style.display = "block";
        resultDiv.className = "error";
        resultDiv.innerHTML = `❌ Error: ${error.message}`;
    }
}

function closeMafiaVoting() {
    document.getElementById("mafiaVotingBox").style.display = "none";
    openChat();
}

// =============================================
//  PROFILE
// =============================================

async function openProfile() {
    hideAllViews();
    document.getElementById("profileBox").style.display = "flex";

    const username = localStorage.getItem("username");
    try {
        const res = await fetchWithAuth(`${API}/user_name/${username}`);
        const data = await res.json();
        const user = data.user;

        document.getElementById("profileUser").innerText = user.user_name || "";
        document.getElementById("profileRole").innerText = user.role || "";
        document.getElementById("profilePoints").innerText = user.points ?? 0;
        document.getElementById("profileImg").src = user.img || "default.jpg";
        document.getElementById("profileDescription").innerText = user.description || "";

        const ach = document.getElementById("profileAchievements");
        ach.innerHTML = "";
        if (user.achievements && user.achievements.length) {
            user.achievements.forEach(a => {
                const li = document.createElement("li");
                li.innerText = a;
                ach.appendChild(li);
            });
        } else {
            ach.innerHTML = "<li style='color:#999;'>none</li>";
        }

        document.getElementById("descriptionEditor").style.display = "none";
        document.getElementById("editDescriptionBtn").style.display = "inline-block";
    } catch (error) {
        console.error("Error loading profile:", error);
        alert("Failed to load profile");
    }
}

function editDescription() {
    const current = document.getElementById("profileDescription").innerText;
    document.getElementById("descriptionInput").value = current;
    document.getElementById("descriptionEditor").style.display = "block";
    document.getElementById("editDescriptionBtn").style.display = "none";
}

function cancelDescription() {
    document.getElementById("descriptionEditor").style.display = "none";
    document.getElementById("editDescriptionBtn").style.display = "inline-block";
}

async function saveDescription() {
    const username = localStorage.getItem("username");
    const description = document.getElementById("descriptionInput").value.trim();

    try {
        await fetchWithAuth(`${API}/user_name/${username}/description`, {
            method: "POST",
            body: JSON.stringify({ description })
        });

        document.getElementById("profileDescription").innerText = description;
        document.getElementById("descriptionEditor").style.display = "none";
        document.getElementById("editDescriptionBtn").style.display = "inline-block";
        document.getElementById("descriptionInput").value = "";
    } catch (error) {
        console.error("Error saving description:", error);
        alert("Failed to save description");
    }
}

// =============================================
//  USER LIST
// =============================================

async function openUsersList() {
    hideAllViews();
    document.getElementById("usersBox").style.display = "flex";

    const currentUser = localStorage.getItem("username");
    try {
        const currentRes = await fetchWithAuth(`${API}/user_name/${currentUser}`);
        const currentData = await currentRes.json();
        const myRole = currentData.user?.role || "";

        const res = await fetchWithAuth(`${API}/user_name`);
        const data = await res.json();

        const list = document.getElementById("usersList");
        list.innerHTML = "";

        if (data.names && data.names.length) {
            data.names.forEach(user => {
                const div = document.createElement("div");
                div.style.cursor = "pointer";
                div.style.padding = "6px 0";
                div.style.borderBottom = "1px solid #f0f0f0";
                div.style.display = "flex";
                div.style.justifyContent = "space-between";
                div.style.alignItems = "center";
                div.style.transition = "background 0.15s";

                div.onmouseover = function() {
                    this.style.background = "#f5f5f5";
                };
                div.onmouseout = function() {
                    this.style.background = "transparent";
                };

                div.onclick = function() {
                    viewOtherProfile(user.user_name);
                };

                const nameSpan = document.createElement("span");
                nameSpan.innerHTML = `<b>${user.user_name}</b>`;

                const statusSpan = document.createElement("span");
                if (user.role === "dead") {
                    statusSpan.textContent = "💀";
                    statusSpan.style.color = "#ef4444";
                    statusSpan.style.fontSize = "14px";
                } else if (user.role === "admin") {
                    statusSpan.textContent = "👑";
                    statusSpan.style.fontSize = "14px";
                } else if (user.role === "mafia") {
                    if (myRole.toLowerCase() === "mafia" || myRole.toLowerCase() === "admin") {
                        statusSpan.textContent = "🕵️";
                        statusSpan.style.fontSize = "14px";
                    } else {
                        statusSpan.textContent = "🟢";
                        statusSpan.style.color = "#22c55e";
                        statusSpan.style.fontSize = "14px";
                    }
                } else {
                    statusSpan.textContent = "🟢";
                    statusSpan.style.color = "#22c55e";
                    statusSpan.style.fontSize = "14px";
                }

                div.appendChild(nameSpan);
                div.appendChild(statusSpan);

                list.appendChild(div);
            });
        } else {
            list.innerHTML = "<div style='color:#999;'>No users</div>";
        }
    } catch (error) {
        console.error("Error loading user list:", error);
        alert("Failed to load user list");
    }
}

// =============================================
//  VOTING
// =============================================

async function openVoting() {
    hideAllViews();
    const votingBox = document.getElementById("votingBox");
    votingBox.style.display = "flex";

    document.getElementById("votingResult").style.display = "none";

    const voteBtn = document.getElementById("voteSubmitBtn");
    voteBtn.disabled = false;
    voteBtn.style.background = "#e67e22";
    voteBtn.style.cursor = "pointer";
    voteBtn.textContent = "🗳️ Cast vote";

    await loadCandidates();
}

async function loadCandidates() {
    const currentUser = localStorage.getItem("username");

    try {
        const res = await fetchWithAuth(`${API}/user_name`);
        const data = await res.json();

        const list = document.getElementById("candidatesList");
        list.innerHTML = "";

        if (data.names && data.names.length > 0) {
            const candidates = data.names.filter(user =>
                user.user_name !== currentUser &&
                user.role !== "dead" &&
                user.role !== "admin"
            );

            if (candidates.length === 0) {
                list.innerHTML = "<div style='color:#999; text-align:center; padding:20px;'>No candidates available</div>";
                return;
            }

            candidates.forEach(user => {
                const div = document.createElement("div");
                div.className = "candidate-item";
                div.dataset.username = user.user_name;

                div.innerHTML = `
                    <div class="candidate-info">
                        <span><b>${user.user_name}</b></span>
                        <span class="candidate-circle">○</span>
                    </div>
                `;

                div.addEventListener("click", function() {
                    selectCandidate(this.dataset.username);
                });

                list.appendChild(div);
            });

            selectedCandidate = null;
        } else {
            list.innerHTML = "<div style='color:#999; text-align:center; padding:20px;'>No users</div>";
        }
    } catch (error) {
        console.error("Error loading candidates:", error);
        alert("Failed to load candidate list");
    }
}

function selectCandidate(username) {
    document.querySelectorAll('.candidate-item').forEach(item => {
        item.style.borderColor = "#eee";
        item.style.background = "transparent";
        const circle = item.querySelector('.candidate-circle');
        if (circle) {
            circle.textContent = "○";
            circle.style.color = "#ddd";
        }
    });

    document.querySelectorAll('.candidate-item').forEach(item => {
        if (item.dataset.username === username) {
            item.style.borderColor = "#e67e22";
            item.style.background = "#fef9f0";
            const circle = item.querySelector('.candidate-circle');
            if (circle) {
                circle.textContent = "●";
                circle.style.color = "#e67e22";
            }
        }
    });

    selectedCandidate = username;

    const resultDiv = document.getElementById("votingResult");
    resultDiv.style.display = "block";
    resultDiv.style.background = "#fef9f0";
    resultDiv.style.borderColor = "#e67e22";
    resultDiv.innerHTML = `✅ Selected: <b>${username}</b>`;
}

async function submitVote() {
    const voter = localStorage.getItem("username");

    if (!selectedCandidate) {
        const resultDiv = document.getElementById("votingResult");
        resultDiv.style.display = "block";
        resultDiv.style.background = "#fff3f3";
        resultDiv.style.borderColor = "#e74c3c";
        resultDiv.innerHTML = "⚠️ Select a candidate first!";
        return;
    }

    if (selectedCandidate === voter) {
        const resultDiv = document.getElementById("votingResult");
        resultDiv.style.display = "block";
        resultDiv.style.background = "#fff3f3";
        resultDiv.style.borderColor = "#e74c3c";
        resultDiv.innerHTML = "⚠️ You cannot vote for yourself!";
        return;
    }

    try {
        const response = await fetchWithAuth(`${API}/vote/${voter}/${selectedCandidate}`, {
            method: "POST"
        });

        const data = await response.json();

        const resultDiv = document.getElementById("votingResult");
        resultDiv.style.display = "block";

        if (data.status === "ok") {
            resultDiv.style.background = "#f0f9ff";
            resultDiv.style.borderColor = "#2ecc71";
            resultDiv.innerHTML = `✅ ${data.message}`;

            const voteBtn = document.getElementById("voteSubmitBtn");
            voteBtn.disabled = true;
            voteBtn.style.background = "#95a5a6";
            voteBtn.style.cursor = "not-allowed";
            voteBtn.textContent = "✔️ Voted";

            document.querySelectorAll('.candidate-item').forEach(item => {
                item.style.cursor = "default";
                item.style.opacity = "0.7";
            });

        } else {
            resultDiv.style.background = "#fff3f3";
            resultDiv.style.borderColor = "#e74c3c";
            resultDiv.innerHTML = `❌ ${data.message}`;
        }

    } catch (error) {
        const resultDiv = document.getElementById("votingResult");
        resultDiv.style.display = "block";
        resultDiv.style.background = "#fff3f3";
        resultDiv.style.borderColor = "#e74c3c";
        resultDiv.innerHTML = `❌ Error: ${error.message}`;
    }
}

function closeVoting() {
    document.getElementById("votingBox").style.display = "none";
    openChat();
}

// =============================================
//  RELOAD AND GAME STATUS
// =============================================

async function reloadUserData() {
    try {
        const response = await fetchWithAuth(`${API}/reload_data`, { method: "POST" });
        const data = await response.json();

        await showUser();

        if (document.getElementById("chatBox").style.display === "flex") {
            await openChat();
        }

        alert("Data refreshed!");
    } catch (error) {
        console.error("Refresh error:", error);
        alert("Failed to refresh data");
    }
}

async function openGameStatus() {
    hideAllViews();
    document.getElementById("gameStatusBox").style.display = "flex";

    await refreshGameStatus();

    if (gameStatusInterval) {
        clearInterval(gameStatusInterval);
    }
    gameStatusInterval = setInterval(refreshGameStatus, 10000);
}

function updateGameStatusUI(data) {
    document.getElementById("gameStatusTime").textContent = `🕐 ${data.timestamp}`;

    const eliminationList = document.getElementById("eliminationList");
    const eliminations = data.history?.eliminations || [];
    document.getElementById("eliminationCount").textContent = eliminations.length;

    if (eliminations.length === 0) {
        eliminationList.innerHTML = `<div style="color:#94a3b8; font-size:13px; padding:4px 0;">No eliminations</div>`;
    } else {
        const lastThree = eliminations.slice(-3).reverse();
        eliminationList.innerHTML = lastThree.map(e => `
            <div class="elimination-item">
                <span class="time">${e.timestamp.split(' ')[1]}</span>
                ⚰️ <b>${e.player}</b>
            </div>
        `).join('');
    }

    const aliveList = document.getElementById("aliveList");
    const alive = data.players?.alive_list || [];
    document.getElementById("aliveCount").textContent = `● Alive: ${alive.length}`;

    if (alive.length === 0) {
        aliveList.innerHTML = `<span style="color:#94a3b8; font-size:13px;">No alive players</span>`;
    } else {
        aliveList.innerHTML = alive.map(name => `
            <span class="alive-tag">${name}</span>
        `).join('');
    }

    const cooldownList = document.getElementById("cooldownList");
    const mafiaCooldown = data.cooldowns?.mafia || {};
    const citizenCooldown = data.cooldowns?.citizen || {};

    let cooldownHTML = '';

    if (mafiaCooldown.active) {
        cooldownHTML += `
            <div class="cooldown-item">
                <span class="label">🕵️ Mafia voting</span>
                <span class="value active">⏳ ${mafiaCooldown.remaining_minutes}m ${mafiaCooldown.remaining_seconds_display}s</span>
            </div>
        `;
    } else {
        cooldownHTML += `
            <div class="cooldown-item">
                <span class="label">🕵️ Mafia voting</span>
                <span class="value inactive">✅ Available</span>
            </div>
        `;
    }

    if (citizenCooldown.active) {
        cooldownHTML += `
            <div class="cooldown-item">
                <span class="label">🗳️ Citizen voting</span>
                <span class="value active">⏳ ${citizenCooldown.remaining_minutes}m ${citizenCooldown.remaining_seconds_display}s</span>
            </div>
        `;
    } else {
        cooldownHTML += `
            <div class="cooldown-item">
                <span class="label">🗳️ Citizen voting</span>
                <span class="value inactive">✅ Available</span>
            </div>
        `;
    }

    cooldownList.innerHTML = cooldownHTML;

    const gameOverDiv = document.getElementById("gameOverMessage");
    if (data.game?.is_over) {
        gameOverDiv.style.display = "block";
        gameOverDiv.textContent = data.game.message || "🎮 Game over!";

        if (data.game.winner === "mafia") {
            gameOverDiv.style.background = "#fef2f2";
            gameOverDiv.style.borderColor = "#fecaca";
            gameOverDiv.style.color = "#991b1b";
        } else if (data.game.winner === "citizens") {
            gameOverDiv.style.background = "#f0fdf4";
            gameOverDiv.style.borderColor = "#bbf7d0";
            gameOverDiv.style.color = "#14532d";
        } else {
            gameOverDiv.style.background = "#fefce8";
            gameOverDiv.style.borderColor = "#fde68a";
            gameOverDiv.style.color = "#92400e";
        }
    } else {
        gameOverDiv.style.display = "none";
    }
}

async function refreshGameStatus() {
    try {
        const response = await fetchWithAuth(`${API}/game_status`);
        const data = await response.json();

        if (data.status === "ok") {
            updateGameStatusUI(data);
        }
    } catch (error) {
        console.error("Error loading game status:", error);
    }
}

// =============================================
//  ADMIN PANEL
// =============================================

async function openAdminPanel() {
    hideAllViews();
    document.getElementById("adminPanelBox").style.display = "flex";

    const username = localStorage.getItem("username");
    const checkRes = await fetchWithAuth(`${API}/admin/${username}/check`);
    const checkData = await checkRes.json();

    if (!checkData.is_admin) {
        showAdminMessage("You do not have administrator permissions!", "error");
        return;
    }

    await loadAdminUserList();
}

async function loadAdminUserList() {
    const username = localStorage.getItem("username");

    try {
        const response = await fetchWithAuth(`${API}/admin/${username}/users`);
        const data = await response.json();

        if (data.status === "ok") {
            renderAdminUserList(data.users);
        } else {
            showAdminMessage("Error loading users", "error");
        }
    } catch (error) {
        console.error("Error loading admin list:", error);
        showAdminMessage("Server connection error", "error");
    }
}

function renderAdminUserList(users) {
    const container = document.getElementById("adminUserList");
    const currentUser = localStorage.getItem("username");

    let html = `<form id="adminPointsForm" style="margin:0;">`;

    users.forEach(user => {
        const isCurrentUser = user.user_name === currentUser;
        const roleColors = {
            'admin': '#8b5cf6',
            'mafia': '#ef4444',
            'user': '#3b82f6',
            'dead': '#6b7280'
        };
        const roleColor = roleColors[user.role] || '#6b7280';

        html += `
            <div style="display:flex; align-items:center; gap:6px; padding:4px 0; border-bottom:1px solid #eef2f6; flex-wrap:wrap;">
                <span style="font-weight:600; font-size:13px; min-width:55px;">${user.user_name}</span>
                <span style="font-size:11px; color:${roleColor}; background:${roleColor}20; padding:0 8px; border-radius:10px;">${user.role}</span>
                <span style="font-size:12px; color:#64748b; min-width:30px;">${user.points || 0}pts</span>

                <div style="display:flex; gap:4px; margin-left:auto; align-items:center;">
                    <input type="number"
                           class="admin-points-input"
                           data-username="${user.user_name}"
                           value="${user.points || 0}"
                           min="0"
                           style="width:50px; padding:2px 4px; border:1px solid #ccc; border-radius:4px; font-size:12px; text-align:center;">

                    <select class="admin-role-select"
                            data-username="${user.user_name}"
                            style="padding:1px 4px; border:1px solid #ccc; border-radius:4px; font-size:11px; background:white; ${isCurrentUser ? 'opacity:0.5;' : ''}"
                            ${isCurrentUser ? 'disabled' : ''}>
                        <option value="user" ${user.role === 'user' ? 'selected' : ''}>User</option>
                        <option value="mafia" ${user.role === 'mafia' ? 'selected' : ''}>Mafia</option>
                        <option value="dead" ${user.role === 'dead' ? 'selected' : ''}>Dead</option>
                        <option value="admin" ${user.role === 'admin' ? 'selected' : ''}>Admin</option>
                    </select>
                    <button type="button"
                            onclick="saveUserRole('${user.user_name}')"
                            style="padding:2px 8px; border:none; border-radius:4px; background:#3b82f6; color:white; cursor:pointer; font-size:10px; ${isCurrentUser ? 'display:none;' : ''}">
                        💾
                    </button>
                </div>
            </div>
        `;
    });

    html += `
        <div style="display:flex; gap:8px; margin-top:8px; flex-wrap:wrap;">
            <button type="submit" style="flex:1; padding:6px; border:none; border-radius:6px; background:#22c55e; color:white; font-weight:600; cursor:pointer; font-size:13px;">
                💾 Save points
            </button>
            <button type="button" onclick="refreshAdminList()" style="flex:1; padding:6px; border:none; border-radius:6px; background:#3b82f6; color:white; font-weight:600; cursor:pointer; font-size:13px;">
                🔄 Refresh
            </button>
        </div>
    </form>
    `;

    container.innerHTML = html;

    document.getElementById("adminPointsForm").addEventListener('submit', function(e) {
        e.preventDefault();
        saveAllPoints();
    });
}

async function saveAllPoints() {
    const admin = localStorage.getItem("username");
    const inputs = document.querySelectorAll('.admin-points-input');
    const changes = [];

    inputs.forEach(input => {
        const username = input.dataset.username;
        const newPoints = parseInt(input.value) || 0;
        changes.push({ username, points: newPoints });
    });

    if (changes.length === 0) {
        showAdminMessage("No changes to save", "error");
        return;
    }

    if (!confirm(`Are you sure you want to update points for ${changes.length} users?`)) {
        return;
    }

    let successCount = 0;
    let errorCount = 0;

    for (const change of changes) {
        const currentUser = localStorage.getItem("username");
        if (change.username === currentUser) continue;

        try {
            const res = await fetchWithAuth(`${API}/user_name/${change.username}`);
            const data = await res.json();
            if (!data.exists) continue;

            const currentPoints = data.user.points || 0;
            const diff = change.points - currentPoints;

            if (diff === 0) continue;

            let response;
            if (diff > 0) {
                response = await fetchWithAuth(`${API}/admin/${admin}/points/${change.username}/add/${diff}`, { method: "POST" });
            } else {
                response = await fetchWithAuth(`${API}/admin/${admin}/points/${change.username}/subtract/${Math.abs(diff)}`, { method: "POST" });
            }

            const result = await response.json();
            if (result.status === "ok") {
                successCount++;
            } else {
                errorCount++;
                console.error(`Error for ${change.username}:`, result.message);
            }
        } catch (error) {
            errorCount++;
            console.error(`Error for ${change.username}:`, error);
        }
    }

    if (errorCount === 0 && successCount > 0) {
        showAdminMessage(`Updated points for ${successCount} users!`, "success");
        await loadAdminUserList();
        await showUser();
    } else if (successCount > 0 && errorCount > 0) {
        showAdminMessage(`Updated ${successCount} users, errors for ${errorCount}`, "info");
        await loadAdminUserList();
    } else if (errorCount > 0) {
        showAdminMessage(`Errors for ${errorCount} users`, "error");
    } else {
        showAdminMessage("No changes to save", "info");
    }
}

async function adminAddPoints(username) {
    const admin = localStorage.getItem("username");
    const amount = prompt(`How many points to add for ${username}?`, "1");
    if (amount === null) return;

    const numAmount = parseInt(amount);
    if (isNaN(numAmount) || numAmount <= 0) {
        showAdminMessage("Enter a valid number!", "error");
        return;
    }

    try {
        const response = await fetchWithAuth(`${API}/admin/${admin}/points/${username}/add/${numAmount}`, { method: "POST" });
        const data = await response.json();

        if (data.status === "ok") {
            showAdminMessage(`${data.message}`, "success");
            await loadAdminUserList();
        } else {
            showAdminMessage(`${data.message}`, "error");
        }
    } catch (error) {
        console.error("Error in adminAddPoints:", error);
        showAdminMessage("Server connection error", "error");
    }
}

async function adminSubtractPoints(username) {
    const admin = localStorage.getItem("username");
    const amount = prompt(`How many points to subtract for ${username}?`, "1");
    if (amount === null) return;

    const numAmount = parseInt(amount);
    if (isNaN(numAmount) || numAmount <= 0) {
        showAdminMessage("Enter a valid number!", "error");
        return;
    }

    try {
        const response = await fetchWithAuth(`${API}/admin/${admin}/points/${username}/subtract/${numAmount}`, { method: "POST" });
        const data = await response.json();

        if (data.status === "ok") {
            showAdminMessage(`${data.message}`, "success");
            await loadAdminUserList();
        } else {
            showAdminMessage(`${data.message}`, "error");
        }
    } catch (error) {
        console.error("Error in adminSubtractPoints:", error);
        showAdminMessage("Server connection error", "error");
    }
}

async function adminChangeRole(username, newRole) {
    const admin = localStorage.getItem("username");

    if (username === admin) {
        showAdminMessage("You cannot change your own role!", "error");
        await loadAdminUserList();
        return;
    }

    if (!confirm(`Are you sure you want to change ${username}'s role to ${newRole}?`)) {
        await loadAdminUserList();
        return;
    }

    try {
        const response = await fetchWithAuth(`${API}/admin/${admin}/role/${username}/set/${newRole}`, {
            method: "POST"
        });
        const data = await response.json();

        if (data.status === "ok") {
            showAdminMessage(`${data.message}`, "success");
            await loadAdminUserList();
            await showUser();
        } else {
            showAdminMessage(`${data.message}`, "error");
            await loadAdminUserList();
        }
    } catch (error) {
        showAdminMessage("Server connection error", "error");
        await loadAdminUserList();
    }
}

function showAdminMessage(message, type) {
    const div = document.getElementById("adminMessage");
    div.style.display = "block";
    div.textContent = message;

    if (type === "success") {
        div.style.background = "#f0fdf4";
        div.style.border = "1px solid #bbf7d0";
        div.style.color = "#14532d";
    } else if (type === "error") {
        div.style.background = "#fef2f2";
        div.style.border = "1px solid #fecaca";
        div.style.color = "#991b1b";
    } else {
        div.style.background = "#f0f9ff";
        div.style.border = "1px solid #bae6fd";
        div.style.color = "#0c4a6e";
    }

    setTimeout(() => {
        div.style.display = "none";
    }, 5000);
}

function closeAdminPanel() {
    document.getElementById("adminPanelBox").style.display = "none";
    openChat();
}

async function saveSingleRole(username, newRole) {
    const admin = localStorage.getItem("username");

    if (username === admin) {
        showAdminMessage("You cannot change your own role!", "error");
        await loadAdminUserList();
        return;
    }

    if (!confirm(`Are you sure you want to change ${username}'s role to ${newRole}?`)) {
        await loadAdminUserList();
        return;
    }

    try {
        const response = await fetchWithAuth(`${API}/admin/${admin}/role/${username}/set/${newRole}`, { method: "POST" });
        const data = await response.json();

        if (data.status === "ok") {
            showAdminMessage(`${data.message}`, "success");
            await loadAdminUserList();
            await showUser();
        } else {
            showAdminMessage(`${data.message}`, "error");
            await loadAdminUserList();
        }
    } catch (error) {
        showAdminMessage("Server connection error", "error");
        await loadAdminUserList();
    }
}

async function refreshAdminList() {
    await loadAdminUserList();
}

// =============================================
//  ELIMINATION HISTORY CLEAR
// =============================================

async function clearEliminationHistory() {
    const username = localStorage.getItem("username");

    try {
        const checkRes = await fetchWithAuth(`${API}/admin/${username}/check`);
        const checkData = await checkRes.json();

        if (!checkData.is_admin) {
            showAdminMessage("You do not have administrator permissions!", "error");
            return;
        }
    } catch (error) {
        showAdminMessage("Permission check error", "error");
        return;
    }

    if (!confirm("Are you sure you want to clear the entire elimination history? This cannot be undone!")) {
        return;
    }

    try {
        const response = await fetchWithAuth(`${API}/elimination_history`, { method: "DELETE" });
        const data = await response.json();

        if (data.status === "ok") {
            showAdminMessage(`${data.message}`, "success");

            if (document.getElementById("gameStatusBox").style.display === "flex") {
                await refreshGameStatus();
            }
        } else {
            showAdminMessage(`${data.message}`, "error");
        }
    } catch (error) {
        console.error("Error clearing history:", error);
        showAdminMessage("Server connection error", "error");
    }
}

// =============================================
//  QUIZ PANEL
// =============================================

let quizConfig = {
    quiz1: { active: false, url: 'https://example.com/quiz1' },
    quiz2: { active: false, url: 'https://example.com/quiz2' },
    quiz3: { active: false, url: 'https://example.com/quiz3' }
};

async function openQuizzes() {
    hideAllViews();
    document.getElementById("quizBox").style.display = "flex";
    await loadQuizStatus();
}

async function loadQuizStatus() {
    try {
        const response = await fetchWithAuth(`${API}/quiz/status`);
        const data = await response.json();

        if (data.status === "ok") {
            for (const [quizId, status] of Object.entries(data.quiz_status)) {
                if (quizConfig[quizId]) {
                    quizConfig[quizId].active = status;
                }
                if (data.quiz_urls && data.quiz_urls[quizId]) {
                    quizConfig[quizId].url = data.quiz_urls[quizId];
                }
            }
            updateQuizUI();

            const username = localStorage.getItem("username");
            const userRes = await fetchWithAuth(`${API}/user_name/${username}`);
            const userData = await userRes.json();

            if (userData.user && userData.user.role === "admin") {
                document.getElementById("quiz1Toggle").style.display = "inline-block";
                document.getElementById("quiz2Toggle").style.display = "inline-block";
                document.getElementById("quiz3Toggle").style.display = "inline-block";
                document.getElementById("adminQuizControls").style.display = "flex";
                document.getElementById("quizStatusInfo").textContent = "👑 Admin mode";
            } else {
                document.getElementById("quiz1Toggle").style.display = "none";
                document.getElementById("quiz2Toggle").style.display = "none";
                document.getElementById("quiz3Toggle").style.display = "none";
                document.getElementById("adminQuizControls").style.display = "none";
                document.getElementById("quizStatusInfo").textContent = "";
            }
        }
    } catch (error) {
        console.error("Error loading quiz status:", error);
    }
}

function updateQuizUI() {
    for (const [quizId, config] of Object.entries(quizConfig)) {
        updateSingleQuiz(quizId, config.url, config.active);
    }
}

function updateSingleQuiz(quizId, url, isActive) {
    const statusSpan = document.getElementById(`${quizId}Status`);
    const link = document.getElementById(`${quizId}Link`);
    const toggleBtn = document.getElementById(`${quizId}Toggle`);

    if (isActive) {
        statusSpan.textContent = '(✅ active)';
        statusSpan.style.color = '#22c55e';
        link.style.background = '#22c55e';
        link.style.cursor = 'pointer';
        link.style.pointerEvents = 'auto';
        link.style.opacity = '1';
        link.href = url;
        if (toggleBtn) {
            toggleBtn.textContent = '🔒 Deactivate';
            toggleBtn.style.background = '#ef4444';
        }
    } else {
        statusSpan.textContent = '(🔒 inactive)';
        statusSpan.style.color = '#94a3b8';
        link.style.background = '#94a3b8';
        link.style.cursor = 'default';
        link.style.pointerEvents = 'none';
        link.style.opacity = '0.6';
        link.href = '#';
        if (toggleBtn) {
            toggleBtn.textContent = '🔓 Activate';
            toggleBtn.style.background = '#3b82f6';
        }
    }
}

async function toggleQuiz(quizId) {
    const username = localStorage.getItem("username");

    try {
        const checkRes = await fetchWithAuth(`${API}/admin/${username}/check`);
        const checkData = await checkRes.json();

        if (!checkData.is_admin) {
            showAdminMessage("You do not have administrator permissions!", "error");
            return;
        }
    } catch (error) {
        showAdminMessage("Permission check error", "error");
        return;
    }

    try {
        const response = await fetchWithAuth(`${API}/quiz/toggle/${quizId}`, {
            method: "POST"
        });
        const data = await response.json();

        if (data.status === "ok") {
            if (quizConfig[quizId]) {
                quizConfig[quizId].active = data.active;
                if (data.url) {
                    quizConfig[quizId].url = data.url;
                }
            }
            updateQuizUI();
            showAdminMessage(`${data.message}`, "success");
        } else {
            showAdminMessage(`${data.message}`, "error");
        }
    } catch (error) {
        console.error("Error toggling quiz:", error);
        showAdminMessage("Server connection error", "error");
    }
}

async function resetAllQuizzes() {
    const username = localStorage.getItem("username");

    try {
        const checkRes = await fetchWithAuth(`${API}/admin/${username}/check`);
        const checkData = await checkRes.json();

        if (!checkData.is_admin) {
            showAdminMessage("You do not have administrator permissions!", "error");
            return;
        }
    } catch (error) {
        showAdminMessage("Permission check error", "error");
        return;
    }

    if (!confirm("Are you sure you want to deactivate all quizzes?")) {
        return;
    }

    try {
        const response = await fetchWithAuth(`${API}/quiz/reset_all`, { method: "POST" });
        const data = await response.json();

        if (data.status === "ok") {
            await loadQuizStatus();
            showAdminMessage(`${data.message}`, "success");
        } else {
            showAdminMessage(`${data.message}`, "error");
        }
    } catch (error) {
        console.error("Error resetting quizzes:", error);
        showAdminMessage("Server connection error", "error");
    }
}

async function activateAllQuizzes() {
    const username = localStorage.getItem("username");

    try {
        const checkRes = await fetchWithAuth(`${API}/admin/${username}/check`);
        const checkData = await checkRes.json();

        if (!checkData.is_admin) {
            showAdminMessage("You do not have administrator permissions!", "error");
            return;
        }
    } catch (error) {
        showAdminMessage("Permission check error", "error");
        return;
    }

    if (!confirm("Are you sure you want to activate all quizzes?")) {
        return;
    }

    try {
        const response = await fetchWithAuth(`${API}/quiz/activate_all`, { method: "POST" });
        const data = await response.json();

        if (data.status === "ok") {
            await loadQuizStatus();
            showAdminMessage(`${data.message}`, "success");
        } else {
            showAdminMessage(`${data.message}`, "error");
        }
    } catch (error) {
        console.error("Error activating quizzes:", error);
        showAdminMessage("Server connection error", "error");
    }
}

async function saveUserRole(username) {
    const admin = localStorage.getItem("username");

    const select = document.querySelector(`.admin-role-select[data-username="${username}"]`);
    if (!select) {
        showAdminMessage("Select not found for this user", "error");
        return;
    }

    const newRole = select.value;
    const currentUser = localStorage.getItem("username");

    if (username === currentUser) {
        showAdminMessage("You cannot change your own role!", "error");
        return;
    }

    if (!confirm(`Are you sure you want to change ${username}'s role to ${newRole}?`)) {
        return;
    }

    try {
        const response = await fetchWithAuth(`${API}/admin/${admin}/role/${username}/set/${newRole}`, {
            method: "POST"
        });
        const data = await response.json();

        if (data.status === "ok") {
            showAdminMessage(`${data.message}`, "success");
            await loadAdminUserList();
            await showUser();
        } else {
            showAdminMessage(`${data.message}`, "error");
        }
    } catch (error) {
        console.error("Error changing role:", error);
        showAdminMessage("Server connection error", "error");
    }
}

// =============================================
//  MOBILE - KEYBOARD HANDLING
// =============================================

function scrollToActiveElement() {
    const activeElement = document.activeElement;
    if (!activeElement) return;

    const tag = activeElement.tagName;
    if (tag !== 'INPUT' && tag !== 'TEXTAREA') return;

    setTimeout(() => {
        try {
            const rect = activeElement.getBoundingClientRect();
            const viewportHeight = window.innerHeight;

            if (rect.bottom > viewportHeight - 20) {
                const box = document.querySelector('.box');
                if (box) {
                    const scrollOffset = rect.bottom - viewportHeight + 60;
                    box.scrollTop += scrollOffset;
                }

                activeElement.scrollIntoView({
                    behavior: 'smooth',
                    block: 'center'
                });
            }
        } catch (e) {
            // Ignore errors
        }
    }, 400);
}

document.addEventListener('focusin', function(e) {
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') {
        keyboardVisible = true;
        document.body.classList.add('keyboard-open');
        scrollToActiveElement();
    }
});

document.addEventListener('focusout', function(e) {
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') {
        setTimeout(() => {
            keyboardVisible = false;
            document.body.classList.remove('keyboard-open');
        }, 300);
    }
});

window.addEventListener('orientationchange', function() {
    setTimeout(scrollToActiveElement, 500);
});

let lastWindowHeight = window.innerHeight;
window.addEventListener('resize', function() {
    const currentHeight = window.innerHeight;
    const heightDiff = Math.abs(currentHeight - lastWindowHeight);

    if (heightDiff > 100) {
        if (currentHeight < lastWindowHeight) {
            keyboardVisible = true;
            document.body.classList.add('keyboard-open');
            setTimeout(scrollToActiveElement, 300);
        } else {
            keyboardVisible = false;
            document.body.classList.remove('keyboard-open');
            const box = document.querySelector('.box');
            if (box) {
                box.scrollTop = 0;
            }
        }
        lastWindowHeight = currentHeight;
    }
});

// =============================================
//  CHAT AUTO-SCROLL
// =============================================

const originalSendMsgFn = sendMsg;
const originalSendMafiaMsgFn = sendMafiaMsg;

sendMsg = async function() {
    await originalSendMsgFn();
    setTimeout(() => {
        const messages = document.getElementById('messages');
        if (messages) {
            messages.scrollTop = messages.scrollHeight;
        }
        const input = document.getElementById('msgInput');
        if (input) {
            input.focus();
            setTimeout(scrollToActiveElement, 200);
        }
    }, 150);
};

sendMafiaMsg = async function() {
    await originalSendMafiaMsgFn();
    setTimeout(() => {
        const messages = document.getElementById('mafiaMessages');
        if (messages) {
            messages.scrollTop = messages.scrollHeight;
        }
        const input = document.getElementById('mafiaMsgInput');
        if (input) {
            input.focus();
            setTimeout(scrollToActiveElement, 200);
        }
    }, 150);
};

// =============================================
//  KEYBOARD HIDE
// =============================================

function hideKeyboard() {
    const activeElement = document.activeElement;
    if (activeElement && (activeElement.tagName === 'INPUT' || activeElement.tagName === 'TEXTAREA')) {
        activeElement.blur();
    }

    if (window.navigator.userAgent.includes('iPhone') ||
        window.navigator.userAgent.includes('iPad')) {
        const tempInput = document.createElement('input');
        tempInput.style.cssText = 'position:fixed;top:-1000px;left:-1000px;opacity:0;';
        document.body.appendChild(tempInput);
        tempInput.focus();
        tempInput.blur();
        document.body.removeChild(tempInput);
    }

    const box = document.querySelector('.box');
    if (box) {
        box.scrollTop = 0;
    }
}

// =============================================
//  OTHER USER PROFILE
// =============================================

async function viewOtherProfile(username) {
    const currentUser = localStorage.getItem("username");
    if (username === currentUser) {
        openProfile();
        return;
    }

    try {
        const res = await fetchWithAuth(`${API}/user_name/${username}`);
        const data = await res.json();

        if (!data.exists) {
            alert("User does not exist!");
            return;
        }

        const user = data.user;

        document.getElementById("usersBox").style.display = "none";
        document.getElementById("otherProfileBox").style.display = "flex";

        document.getElementById("otherProfileUser").innerText = user.user_name || "";
        document.getElementById("otherProfilePoints").innerText = user.points ?? 0;
        document.getElementById("otherProfileImg").src = user.img || "default.jpg";
        document.getElementById("otherProfileDescription").innerText = user.description || "No description";

        const ach = document.getElementById("otherProfileAchievements");
        ach.innerHTML = "";
        if (user.achievements && user.achievements.length) {
            user.achievements.forEach(a => {
                const li = document.createElement("li");
                li.innerText = a;
                ach.appendChild(li);
            });
        } else {
            ach.innerHTML = "<li style='color:#999;'>none</li>";
        }

    } catch (error) {
        console.error("Error loading profile:", error);
        alert("Failed to load user profile");
    }
}

function closeOtherProfile() {
    document.getElementById("otherProfileBox").style.display = "none";
    document.getElementById("usersBox").style.display = "flex";
}

// =============================================
//  WINDOW ASSIGNMENTS
// =============================================

window.adminAddPoints = adminAddPoints;
window.adminSubtractPoints = adminSubtractPoints;
window.adminChangeRole = adminChangeRole;
window.loadAdminUserList = loadAdminUserList;
window.renderAdminUserList = renderAdminUserList;
window.refreshAdminList = refreshAdminList;
window.toggleQuiz = toggleQuiz;
window.resetAllQuizzes = resetAllQuizzes;
window.activateAllQuizzes = activateAllQuizzes;

// =============================================
//  INIT
// =============================================

(async function init() {
    const username = localStorage.getItem("username");
    if (username) {
        await showUser();
        await openChat();
    } else {
        document.getElementById("loginBox").style.display = "flex";
        document.getElementById("userPanel").style.display = "none";
    }
})();