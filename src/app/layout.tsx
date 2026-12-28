<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>EcoAssist AI — Sustainability Assistant</title>
  <!-- Google Fonts for clean Gemini-like typography -->
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet" />
  <!-- Lucide Icons -->
  <script src="https://unpkg.com/lucide@latest"></script>
  <!-- Stylesheet -->
  <link rel="stylesheet" href="style.css" />
</head>
<body>
  <!-- Ambient Background Glow Orbs (for the glass effect) -->
  <div class="bg-orb orb-1"></div>
  <div class="bg-orb orb-2"></div>
  <div class="bg-orb orb-3"></div>

  <div class="app-shell">
    <!-- Left Glass Sidebar: History & Profile -->
    <aside class="sidebar glass" id="sidebar">
      <div class="sidebar-top">
        <button class="sidebar-toggle-btn" id="closeSidebarBtn" aria-label="Close sidebar">
          <i data-lucide="panel-left-close"></i>
        </button>
        <div class="brand">
          <div class="brand-icon">
            <i data-lucide="leaf"></i>
          </div>
          <span>EcoAssist AI</span>
        </div>
      </div>

      <button class="new-chat-btn glass-btn" id="newChatBtn">
        <i data-lucide="plus"></i>
        <span>New chat</span>
      </button>

      <div class="history-section">
        <div class="history-header">
          <span>Recent</span>
          <button class="clear-history-btn" id="clearHistoryBtn" title="Clear history">
            <i data-lucide="trash-2"></i>
          </button>
        </div>
        <div class="history-list" id="historyList">
          <!-- History items rendered by script.js -->
          <p class="empty-history" id="emptyHistory">No conversations yet.</p>
        </div>
      </div>

      <!-- Profile Card at Bottom -->
      <div class="profile-card glass-subtle">
        <div class="profile-avatar">AD</div>
        <div class="profile-info">
          <div class="profile-name">Akshay Dasari</div>
          <div class="profile-role">LBRCE · AI &amp; ML</div>
        </div>
        <i data-lucide="sparkles" class="profile-badge-icon"></i>
      </div>
    </aside>

    <!-- Mobile Backdrop -->
    <div class="sidebar-backdrop" id="sidebarBackdrop"></div>

    <!-- Main Chat Area -->
    <main class="main-area">
      <!-- Top Minimal Header -->
      <header class="top-bar">
        <div class="top-bar-left">
          <button class="menu-btn glass-btn-icon" id="openSidebarBtn" aria-label="Open sidebar">
            <i data-lucide="menu"></i>
          </button>
          <span class="model-label">EcoAssist <span class="model-pill">Verified KB</span></span>
        </div>
        <div class="auto-domain-indicator glass-subtle" id="autoDomainBadge" title="Domain is detected automatically from your question">
          <i data-lucide="radar"></i>
          <span id="autoDomainText">Auto-detecting domain</span>
        </div>
      </header>

      <!-- Scrollable Chat Container -->
      <section class="chat-container" id="chatContainer">
        <!-- Welcome State (hidden once a message is sent) -->
        <div class="welcome-screen" id="welcomeScreen">
          <div class="welcome-glow">
            <i data-lucide="leaf"></i>
          </div>
          <h1 class="welcome-title">Hello, Akshay</h1>
          <p class="welcome-subtitle">
            Ask anything about water, energy, waste, recycling, or climate change. I'll automatically detect the right sustainability domain and answer from our verified knowledge base.
          </p>

          <!-- Clickable Example Prompts -->
          <div class="suggestion-grid">
            <button class="suggestion-card glass" data-query="How do I fix a leaking tap?">
              <i data-lucide="droplets" class="chip-icon water"></i>
              <span>How do I fix a leaking tap?</span>
            </button>
            <button class="suggestion-card glass" data-query="How can I lower my electricity bill?">
              <i data-lucide="zap" class="chip-icon energy"></i>
              <span>How can I lower my electricity bill?</span>
            </button>
            <button class="suggestion-card glass" data-query="How do I compost kitchen waste?">
              <i data-lucide="recycle" class="chip-icon waste"></i>
              <span>How do I compost kitchen waste?</span>
            </button>
            <button class="suggestion-card glass" data-query="What causes climate change?">
              <i data-lucide="globe" class="chip-icon climate"></i>
              <span>What causes climate change?</span>
            </button>
          </div>
        </div>

        <!-- Dynamic Messages Thread -->
        <div class="messages-thread" id="messagesThread"></div>
      </section>

      <!-- Bottom Floating Glass Input Bar -->
      <footer class="input-wrapper">
        <form class="input-box glass" id="chatForm" autocomplete="off">
          <textarea
            id="queryInput"
            rows="1"
            maxlength="500"
            placeholder="Ask a sustainability question..."
          ></textarea>
          <button type="submit" class="send-btn" id="sendBtn" aria-label="Send message">
            <i data-lucide="arrow-up"></i>
          </button>
        </form>
        <p class="disclaimer">
          Answers, practical tips, and UN SDG tags come strictly from EcoAssist AI's verified knowledge base.
        </p>
      </footer>
    </main>
  </div>

  <!-- JavaScript -->
  <script src="script.js"></script>
</body>
</html>
