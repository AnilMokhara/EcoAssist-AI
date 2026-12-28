/* =========================================================
   EcoAssist AI — Frontend Logic (Auto Domain Detection)
   ========================================================= */

const API_URL = "https://ecoassistai.vercel.app/api/chat";
const STORAGE_KEY = "ecoassist_chat_history_v1";

// DOM Elements
const sidebar = document.getElementById("sidebar");
const sidebarBackdrop = document.getElementById("sidebarBackdrop");
const openSidebarBtn = document.getElementById("openSidebarBtn");
const closeSidebarBtn = document.getElementById("closeSidebarBtn");
const newChatBtn = document.getElementById("newChatBtn");
const clearHistoryBtn = document.getElementById("clearHistoryBtn");
const historyList = document.getElementById("historyList");
const emptyHistory = document.getElementById("emptyHistory");

const autoDomainText = document.getElementById("autoDomainText");
const welcomeScreen = document.getElementById("welcomeScreen");
const messagesThread = document.getElementById("messagesThread");
const chatContainer = document.getElementById("chatContainer");

const chatForm = document.getElementById("chatForm");
const queryInput = document.getElementById("queryInput");
const sendBtn = document.getElementById("sendBtn");

// Keyword map for automatic domain detection (no dropdown needed)
const DOMAIN_KEYWORDS = {
  "Water Conservation": [
    "water", "tap", "leak", "leaking", "leeking", "faucet", "drip", "shower",
    "bath", "bucket", "rainwater", "harvest", "groundwater", "laundry",
    "washing machine", "irrigation", "garden", "greywater", "aerator", "flush"
  ],
  "Electricity Savings": [
    "electricity", "electric", "power", "bill", "energy", "led", "bulb",
    "light", "standby", "charger", "plug", "ac", "air conditioner", "cooling",
    "fan", "ceiling fan", "fridge", "refrigerator", "solar", "rooftop", "bee", "star"
  ],
  "Waste Management": [
    "waste", "garbage", "trash", "bin", "segregation", "wet waste", "dry waste",
    "compost", "composting", "kitchen waste", "food waste", "e-waste", "electronic",
    "hazardous", "paint", "chemical", "medicine", "burn", "smoke", "single-use", "straw"
  ],
  "Recycling": [
    "recycle", "recycling", "plastic", "pet", "hdpe", "paper", "cardboard",
    "box", "glass", "jar", "metal", "aluminum", "can", "tin", "battery",
    "batteries", "upcycle", "reuse", "rinse", "donate"
  ],
  "Climate Change": [
    "climate", "climate change", "global warming", "co2", "carbon", "footprint",
    "greenhouse", "emissions", "fossil", "heatwave", "flood", "drought", "sea level",
    "public transport", "bus", "train", "metro", "carpool", "tree", "trees", "renewable"
  ]
};

// State
let history = loadHistory();
let activeHistoryId = null;

// Initialize Icons & UI
function init() {
  if (window.lucide) lucide.createIcons();
  renderHistory();
  bindEvents();
}

// Automatically detect the best sustainability domain from query text
function detectDomain(query) {
  const q = query.toLowerCase();
  let bestDomain = "Water Conservation";
  let bestScore = 0;

  for (const [domain, words] of Object.entries(DOMAIN_KEYWORDS)) {
    let score = 0;
    for (const word of words) {
      if (q.includes(word)) {
        score += word.includes(" ") ? 2 : 1; // phrase matches weigh more
      }
    }
    if (score > bestScore) {
      bestScore = score;
      bestDomain = domain;
    }
  }

  return bestScore > 0 ? bestDomain : "Water Conservation";
}

function updateDomainBadge(text) {
  autoDomainText.textContent = text;
}

// LocalStorage Helpers
function loadHistory() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function saveHistory() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(history.slice(0, 30)));
  } catch {
    // ignore storage quota errors
  }
}

// Sidebar & Mobile Drawer
function openSidebar() {
  sidebar.classList.add("open");
  sidebarBackdrop.classList.add("open");
}

function closeSidebar() {
  sidebar.classList.remove("open");
  sidebarBackdrop.classList.remove("open");
}

// Render History Sidebar
function renderHistory() {
  const existing = historyList.querySelectorAll(".history-item");
  existing.forEach((el) => el.remove());

  if (!history.length) {
    emptyHistory.style.display = "block";
    return;
  }

  emptyHistory.style.display