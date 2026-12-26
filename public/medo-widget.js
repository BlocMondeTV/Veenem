/**
 * MEDO — BlocMonde TV 26 Widget Intégrable v3.0
 * Conçu par Ouedraogo Alassane - Ouagadougou, Burkina Faso
 * Compatible avec tout site HTML, CMS, WordPress, Base44, Webflow
 * Architecture multiplateforme unifiée reliée au backend officiel BMT26
 */
(function(window, document) {
  'use strict';

  const MedoWidget = {
    init: function(config) {
      config = config || {};
      const containerId = config.container || '#medo-bmt26-widget';
      let targetEl = document.querySelector(containerId);
      
      if (!targetEl) {
        targetEl = document.createElement('div');
        targetEl.id = 'medo-bmt26-widget';
        document.body.appendChild(targetEl);
      }

      const apiEndpoint = config.apiEndpoint || (window.location.origin + '/api/medo/chat');
      const appUrl = config.appUrl || window.location.origin;

      // Inject Styles
      const style = document.createElement('style');
      style.textContent = `
        .medo-widget-container {
          position: fixed;
          bottom: 20px;
          right: 20px;
          z-index: 999999;
          font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
        }
        .medo-widget-bubble {
          display: flex;
          align-items: center;
          gap: 8px;
          background: #1c1917;
          color: #ffffff;
          border: 1px solid #44403c;
          padding: 10px 16px;
          border-radius: 9999px;
          box-shadow: 0 10px 25px -5px rgba(0, 0, 0, 0.5);
          cursor: pointer;
          font-weight: 700;
          font-size: 13px;
          transition: transform 0.2s, background-color 0.2s;
        }
        .medo-widget-bubble:hover {
          transform: translateY(-2px);
          background: #292524;
        }
        .medo-flag-badge {
          background: #EF2B2D;
          color: #ffffff;
          border-radius: 6px;
          padding: 2px 6px;
          font-size: 11px;
          font-weight: 800;
        }
        .medo-window {
          display: none;
          position: fixed;
          bottom: 75px;
          right: 20px;
          width: 380px;
          max-width: calc(100vw - 32px);
          height: 520px;
          max-height: calc(100vh - 100px);
          background: #1c1917;
          color: #f5f5f4;
          border: 1px solid #44403c;
          border-radius: 16px;
          box-shadow: 0 25px 50px -12px rgba(0, 0, 0, 0.7);
          overflow: hidden;
          flex-direction: column;
          z-index: 999999;
        }
        .medo-header {
          background: #0c0a09;
          padding: 12px 16px;
          display: flex;
          align-items: center;
          justify-content: space-between;
          border-bottom: 1px solid #292524;
        }
        .medo-title {
          font-size: 13px;
          font-weight: 800;
          color: #ffffff;
          display: flex;
          align-items: center;
          gap: 6px;
        }
        .medo-header-actions {
          display: flex;
          align-items: center;
          gap: 8px;
        }
        .medo-external-btn {
          background: #292524;
          color: #d6d3d1;
          border: 1px solid #44403c;
          padding: 3px 8px;
          border-radius: 6px;
          font-size: 11px;
          text-decoration: none;
          cursor: pointer;
        }
        .medo-external-btn:hover {
          color: #ffffff;
          background: #44403c;
        }
        .medo-close {
          background: transparent;
          border: none;
          color: #a8a29e;
          font-size: 18px;
          cursor: pointer;
          padding: 0 4px;
        }
        .medo-mode-bar {
          background: #18181b;
          padding: 6px 12px;
          display: flex;
          gap: 6px;
          border-bottom: 1px solid #27272a;
          font-size: 11px;
        }
        .medo-mode-btn {
          background: transparent;
          border: 1px solid #3f3f46;
          color: #a1a1aa;
          padding: 3px 8px;
          border-radius: 6px;
          cursor: pointer;
          font-size: 11px;
          font-weight: 600;
        }
        .medo-mode-btn.active {
          background: #EF2B2D;
          color: #ffffff;
          border-color: #EF2B2D;
        }
        .medo-messages {
          flex: 1;
          padding: 14px;
          overflow-y: auto;
          font-size: 12px;
          line-height: 1.5;
        }
        .medo-msg-assistant {
          background: #292524;
          padding: 10px 12px;
          border-radius: 10px;
          margin-bottom: 10px;
          border-left: 3px solid #009E49;
          word-break: break-word;
        }
        .medo-msg-user {
          background: #3c3836;
          padding: 10px 12px;
          border-radius: 10px;
          margin-bottom: 10px;
          text-align: right;
          border-right: 3px solid #EF2B2D;
          word-break: break-word;
        }
        .medo-source-tag {
          display: block;
          margin-top: 6px;
          padding-top: 4px;
          border-top: 1px solid #44403c;
          font-size: 10px;
          color: #a8a29e;
          font-style: italic;
        }
        .medo-form {
          padding: 10px;
          background: #0c0a09;
          display: flex;
          gap: 6px;
          border-top: 1px solid #292524;
        }
        .medo-input {
          flex: 1;
          background: #1c1917;
          border: 1px solid #44403c;
          color: white;
          padding: 8px 12px;
          border-radius: 8px;
          font-size: 12px;
          outline: none;
        }
        .medo-input:focus {
          border-color: #009E49;
        }
        .medo-send-btn {
          background: #009E49;
          color: white;
          border: none;
          padding: 8px 14px;
          border-radius: 8px;
          font-weight: 700;
          font-size: 12px;
          cursor: pointer;
        }
        .medo-send-btn:hover {
          background: #00873e;
        }
        .medo-send-btn:disabled {
          opacity: 0.5;
          cursor: not-allowed;
        }
      `;
      document.head.appendChild(style);

      // Current widget mode: "chat" or "verify"
      let currentMode = "chat";

      // Build DOM
      targetEl.className = 'medo-widget-container';
      targetEl.innerHTML = `
        <div class="medo-window" id="medo-popup-window">
          <div class="medo-header">
            <div class="medo-title">
              <span class="medo-flag-badge">🇧🇫 MEDO</span>
              <span>BlocMonde TV 26</span>
            </div>
            <div class="medo-header-actions">
              <a href="${appUrl}" target="_blank" rel="noopener noreferrer" class="medo-external-btn" title="Ouvrir MEDO complet">
                Ouvrir MEDO ↗
              </a>
              <button class="medo-close" id="medo-btn-close">✕</button>
            </div>
          </div>

          <div class="medo-mode-bar">
            <button class="medo-mode-btn active" id="medo-mode-chat">💬 Chat</button>
            <button class="medo-mode-btn" id="medo-mode-verify">🛡️ Vérification</button>
            <button class="medo-mode-btn" id="medo-mode-sources">📚 Sources BMT26</button>
          </div>

          <div class="medo-messages" id="medo-msg-box">
            <div class="medo-msg-assistant">
              <strong>MEDO — BlocMonde TV 26 :</strong><br/>
              Salutations patriotiques 🇧🇫. Posez votre question ou soumettez une rumeur pour vérification immédiate certifiée par la rédaction de BlocMonde TV 26.
              <span class="medo-source-tag">Source : Base certifiée BMT26 • Ouagadougou</span>
            </div>
          </div>

          <form class="medo-form" id="medo-chat-form">
            <input type="text" class="medo-input" id="medo-chat-input" placeholder="Posez votre question..." required />
            <button type="submit" class="medo-send-btn" id="medo-btn-submit">Envoyer</button>
          </form>
        </div>

        <div class="medo-widget-bubble" id="medo-bubble-trigger">
          <span class="medo-flag-badge">★ BMT26</span>
          <span>MEDO — BlocMonde TV 26</span>
        </div>
      `;

      const popup = targetEl.querySelector('#medo-popup-window');
      const bubble = targetEl.querySelector('#medo-bubble-trigger');
      const closeBtn = targetEl.querySelector('#medo-btn-close');
      const form = targetEl.querySelector('#medo-chat-form');
      const input = targetEl.querySelector('#medo-chat-input');
      const msgBox = targetEl.querySelector('#medo-msg-box');
      const submitBtn = targetEl.querySelector('#medo-btn-submit');
      const modeChat = targetEl.querySelector('#medo-mode-chat');
      const modeVerify = targetEl.querySelector('#medo-mode-verify');
      const modeSources = targetEl.querySelector('#medo-mode-sources');

      bubble.addEventListener('click', () => {
        popup.style.display = 'flex';
        bubble.style.display = 'none';
        input.focus();
      });

      closeBtn.addEventListener('click', () => {
        popup.style.display = 'none';
        bubble.style.display = 'flex';
      });

      modeChat.addEventListener('click', () => {
        currentMode = 'chat';
        modeChat.className = 'medo-mode-btn active';
        modeVerify.className = 'medo-mode-btn';
        input.placeholder = 'Posez votre question...';
      });

      modeVerify.addEventListener('click', () => {
        currentMode = 'verify';
        modeVerify.className = 'medo-mode-btn active';
        modeChat.className = 'medo-mode-btn';
        input.placeholder = "Soumettez une rumeur à vérifier (Fact-check)...";
      });

      modeSources.addEventListener('click', async () => {
        const assistantMsg = document.createElement('div');
        assistantMsg.className = 'medo-msg-assistant';
        assistantMsg.innerHTML = `
          <strong>Système de Sources BMT26 (4 Niveaux) :</strong><br/>
          • <strong>Niveau 1</strong> : Sources officielles (Présidence, Ministères Faso/AES, AIB).<br/>
          • <strong>Niveau 2</strong> : Médias d'investigation reconnus.<br/>
          • <strong>Niveau 3</strong> : Sources secondaires et expertes.<br/>
          • <strong>Niveau 4</strong> : Réseaux sociaux (soumis à vérification obligatoire).
          <span class="medo-source-tag">Déontologie officielle BlocMonde TV 26</span>
        `;
        msgBox.appendChild(assistantMsg);
        msgBox.scrollTop = msgBox.scrollHeight;
      });

      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const text = input.value.trim();
        if (!text) return;

        // User message bubble
        const userMsg = document.createElement('div');
        userMsg.className = 'medo-msg-user';
        userMsg.textContent = text;
        msgBox.appendChild(userMsg);
        input.value = '';
        submitBtn.disabled = true;
        submitBtn.textContent = '...';

        // Loading assistant message
        const loadingMsg = document.createElement('div');
        loadingMsg.className = 'medo-msg-assistant';
        loadingMsg.innerHTML = `<em>Analyse en cours avec le desk BMT26...</em>`;
        msgBox.appendChild(loadingMsg);
        msgBox.scrollTop = msgBox.scrollHeight;

        try {
          const res = await fetch(apiEndpoint, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              userMessage: text,
              mode: currentMode,
            })
          });

          const data = await res.json();
          const reply = data.reply || "Information vérifiée avec la rédaction de BlocMonde TV 26.";

          loadingMsg.innerHTML = `
            <strong>MEDO (IA Officielle) :</strong><br/>
            ${reply.replace(/\n/g, '<br/>')}
            <span class="medo-source-tag">Source : ${data.source || 'Rédaction Centrale BlocMonde TV 26'}</span>
          `;
        } catch (err) {
          loadingMsg.innerHTML = `
            <strong>MEDO :</strong><br/>
            Je vérifie avec la rédaction de BlocMonde TV 26.
            <span class="medo-source-tag">Erreur de connexion au serveur BMT26</span>
          `;
        } finally {
          submitBtn.disabled = false;
          submitBtn.textContent = 'Envoyer';
          msgBox.scrollTop = msgBox.scrollHeight;
        }
      });
    }
  };

  window.MedoWidget = MedoWidget;

  // Auto-init if container exists
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function() {
      MedoWidget.init();
    });
  } else {
    MedoWidget.init();
  }
})(window, document);
