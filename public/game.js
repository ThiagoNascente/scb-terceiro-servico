const socket = io();

// Elementos da UI
const screens = {
    menu: document.getElementById('menuScreen'),
    lobby: document.getElementById('lobbyScreen'),
    game: document.getElementById('gameScreen'),
    end: document.getElementById('endScreen')
};

// Canvas Setup
const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');

let gameState = null;
let animationFrameId;
let wins = localStorage.getItem('faseFinalWins') || 0;
document.getElementById('winCount').innerText = wins;

// --- GERENCIAMENTO DE INTERFACE ---
function showScreen(screenName) {
    Object.values(screens).forEach(s => s.classList.add('hidden'));
    screens[screenName].classList.remove('hidden');
}

function createRoom() {
    const roomName = document.getElementById('roomNameInput').value;
    if (roomName) socket.emit('createRoom', roomName);
}

function joinRoomFromInput() {
    const roomName = document.getElementById('roomNameInput').value;
    if (roomName) socket.emit('joinRoom', roomName);
}

function joinRoom(roomName) {
    socket.emit('joinRoom', roomName);
}

function startGame() {
    socket.emit('startGame');
}

function leaveRoom() {
    socket.disconnect(); // Força a desconexão
    socket.connect(); // Reconecta ao lobby geral
    cancelAnimationFrame(animationFrameId);
    showScreen('menu');
}

function returnToMenu() {
    showScreen('menu');
}

// --- COMUNICAÇÃO COM O SERVIDOR ---
socket.on('updateRoomList', (roomList) => {
    const listElement = document.getElementById('roomList');
    listElement.innerHTML = '';
    roomList.forEach(room => {
        const li = document.createElement('li');
        li.innerHTML = `${room} <button onclick="joinRoom('${room}')">Entrar</button>`;
        listElement.appendChild(li);
    });
});

socket.on('roomCreated', (roomName) => joinRoom(roomName));

socket.on('roomJoined', (data) => {
    document.getElementById('currentRoomName').innerText = data.roomName;
    document.getElementById('playerCount').innerText = data.playerCount;
    showScreen('lobby');
});

socket.on('errorMsg', (msg) => alert(msg));

socket.on('gameStarted', () => {
    showScreen('game');
    gameLoop();
});

socket.on('gameState', (state) => {
    gameState = state;
});

// Evento de Fim de Partida
socket.on('gameOver', (data) => {
    cancelAnimationFrame(animationFrameId); // Para o motor de renderização
    
    if (data.won) {
        document.getElementById('endMessage').innerText = 'Vitória! A Nave Mãe foi destruída!';
        wins++;
        localStorage.setItem('faseFinalWins', wins);
        document.getElementById('winCount').innerText = wins;
    } else {
        document.getElementById('endMessage').innerText = 'Derrota! Todos os jogadores foram destruídos.';
    }
    
    showScreen('end');
});

// --- CONTROLES DE TECLADO ---
// --- CONTROLES DE TECLADO ---
const keys = { a: false, d: false, ArrowLeft: false, ArrowRight: false };

window.addEventListener('keydown', (e) => {
    // Evita que as setas e o espaço rolem a página da web
    if (["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].indexOf(e.code) > -1) {
        e.preventDefault();
    }

    const key = e.key.toLowerCase(); 
    if (keys.hasOwnProperty(key)) keys[key] = true;
    if (e.key === 'ArrowLeft') keys.ArrowLeft = true;
    if (e.key === 'ArrowRight') keys.ArrowRight = true;
    
    if (e.key === ' ' || e.key === 'ArrowUp') {
        socket.emit('shoot');
    }
});

window.addEventListener('keyup', (e) => {
    const key = e.key.toLowerCase();
    if (keys.hasOwnProperty(key)) keys[key] = false;
    if (e.key === 'ArrowLeft') keys.ArrowLeft = false;
    if (e.key === 'ArrowRight') keys.ArrowRight = false;
});

// A FUNÇÃO QUE ESTAVA FALTANDO
function handleInput() {
    if (keys.a || keys.ArrowLeft) socket.emit('move', 'left');
    if (keys.d || keys.ArrowRight) socket.emit('move', 'right');
}

// --- MÉTODOS DE DESENHO (CANVAS) ---

// Triângulos para os jogadores e naves de batalha (inimigos normais)
function drawTriangle(x, y, color, isEnemy = false) {
    ctx.fillStyle = color;
    ctx.beginPath();
    if (isEnemy) {
        // Aponta para baixo
        ctx.moveTo(x, y + 15);
        ctx.lineTo(x - 15, y - 15);
        ctx.lineTo(x + 15, y - 15);
    } else {
        // Aponta para cima
        ctx.moveTo(x, y - 15);
        ctx.lineTo(x - 15, y + 15);
        ctx.lineTo(x + 15, y + 15);
    }
    ctx.fill();
}

// Quadrados para Naves Tanque
function drawTank(x, y) {
    ctx.fillStyle = '#ffaa00'; 
    ctx.fillRect(x - 15, y - 15, 30, 30);
}

// Octógono para a Nave Mãe
function drawMotherShip(x, y) {
    ctx.fillStyle = '#ff0000';
    ctx.beginPath();
    const radius = 50; 
    for (let i = 0; i < 8; i++) {
        // 45 graus para cada vértice do octógono
        const angle = (i * 45) * Math.PI / 180;
        const vx = x + radius * Math.cos(angle);
        const vy = y + radius * Math.sin(angle);
        if (i === 0) ctx.moveTo(vx, vy);
        else ctx.lineTo(vx, vy);
    }
    ctx.closePath();
    ctx.fill();
}

// Círculos para os projéteis
function drawBullet(x, y, radius, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();
}

// --- GAME LOOP ---
function gameLoop() {
    handleInput();

    // Limpa a tela a cada frame
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // Renderiza o estado recebido do servidor
    if (gameState) {
        // 1. Desenha os jogadores
        if (gameState.players) {
            Object.values(gameState.players).forEach(player => {
                if (player.isAlive) {
                    drawTriangle(player.x, player.y, player.color, false);
                }
            });
        }
        
        // 2. Desenha os inimigos
        if (gameState.enemies) {
            gameState.enemies.forEach(enemy => {
                if (enemy.type === 'batalha' || enemy.type === 'formacao') {
                    // Inimigos normais (triângulos apontados para baixo)
                    let cor = enemy.type === 'batalha' ? '#ff0000' : '#ffffff';
                    drawTriangle(enemy.x, enemy.y, cor, true);
                } else if (enemy.type === 'tanque') {
                    drawTank(enemy.x, enemy.y);
                } else if (enemy.type === 'mae') {
                    drawMotherShip(enemy.x, enemy.y);
                }
            });
        }

        // 3. Desenha os projéteis dos jogadores 
        if (gameState.playerBullets) {
            gameState.playerBullets.forEach(bullet => {
                drawBullet(bullet.x, bullet.y, bullet.radius, '#ffff00');
            });
        }

        // 4. Desenha os projéteis dos inimigos 
        if (gameState.enemyBullets) {
            gameState.enemyBullets.forEach(bullet => {
                drawBullet(bullet.x, bullet.y, bullet.radius, '#ff5500');
            });
        }
    }

    animationFrameId = requestAnimationFrame(gameLoop);
}