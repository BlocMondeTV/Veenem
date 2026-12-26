// Gestionnaire d'arrière-plan et de visibilité pour VEENEM
// BlocMonde TV 26 • Ouagadougou, Burkina Faso

export interface VeenemSessionState {
  timestamp: number;
  active: boolean;
  lastUrl?: string;
  mediaPlaying?: boolean;
}

export function initBackgroundManager() {
  if (typeof document === 'undefined') return;

  // 1. Détection du changement d'état (quand l'utilisateur quitte ou revient)
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      console.log('VEENEM est passé en arrière-plan.');
      // Sauvegarde de l'état actuel dans le localStorage
      saveCurrentSessionState();
      
      // Déclencher un événement personnalisé si les composants souhaitent réagir
      window.dispatchEvent(new CustomEvent('veenem:background', { detail: { timestamp: Date.now() } }));
    } else {
      console.log('VEENEM est revenu au premier plan. Vérification de la session...');
      // Relancer une vérification de la connexion ou rafraîchir les tokens si nécessaire
      checkAndRestoreSession();

      // Déclencher un événement personnalisé de retour au premier plan
      window.dispatchEvent(new CustomEvent('veenem:foreground', { detail: { timestamp: Date.now() } }));
    }
  });

  // 2. Gestion de la persistance audio / flux si VEENEM émet du son (Media Session API)
  if (typeof navigator !== 'undefined' && 'mediaSession' in navigator) {
    try {
      // Configuration des métadonnées par défaut de la session média
      navigator.mediaSession.metadata = new MediaMetadata({
        title: 'VEENEM — BlocMonde TV 26',
        artist: 'Direct Antenne & Information Souveraine',
        album: 'AES Ouagadougou',
        artwork: [
          { src: '/icons/veenem-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icons/veenem-512.png', sizes: '512x512', type: 'image/png' }
        ]
      });

      navigator.mediaSession.setActionHandler('play', () => {
        console.log('Reprise audio demandée par le système');
        // Rechercher les éléments audio actifs dans la page
        const audioElements = document.querySelectorAll('audio');
        audioElements.forEach((audio) => {
          if (audio.paused && audio.src) {
            audio.play().catch((err) => console.warn('Impossible de reprendre la lecture audio:', err));
          }
        });
        window.dispatchEvent(new CustomEvent('veenem:media_play'));
      });

      navigator.mediaSession.setActionHandler('pause', () => {
        console.log('Pause audio demandée par le système');
        const audioElements = document.querySelectorAll('audio');
        audioElements.forEach((audio) => {
          if (!audio.paused) {
            audio.pause();
          }
        });
        window.dispatchEvent(new CustomEvent('veenem:media_pause'));
      });

      navigator.mediaSession.setActionHandler('stop', () => {
        console.log('Arrêt audio demandé par le système');
        const audioElements = document.querySelectorAll('audio');
        audioElements.forEach((audio) => audio.pause());
        window.dispatchEvent(new CustomEvent('veenem:media_stop'));
      });
    } catch (e) {
      console.warn('Erreur lors de la configuration du gestionnaire MediaSession:', e);
    }
  }
}

export function saveCurrentSessionState() {
  try {
    // Vérifier si un lecteur audio est en cours de lecture
    let isPlaying = false;
    if (typeof document !== 'undefined') {
      const audios = document.querySelectorAll('audio');
      audios.forEach((a) => {
        if (!a.paused) isPlaying = true;
      });
    }

    // Sauvegarde rapide des données importantes de l'assistant
    const currentState: VeenemSessionState = {
      timestamp: Date.now(),
      active: true,
      lastUrl: typeof window !== 'undefined' ? window.location.pathname : '/',
      mediaPlaying: isPlaying
    };
    localStorage.setItem('veenem_last_state', JSON.stringify(currentState));
  } catch (e) {
    console.error('Erreur lors de la sauvegarde en arrière-plan', e);
  }
}

export function checkAndRestoreSession(): boolean {
  try {
    // Vérifie si la session n'a pas expiré pendant que l'app était en arrière-plan
    const lastStateStr = localStorage.getItem('veenem_last_state');
    if (lastStateStr) {
      const lastState: VeenemSessionState = JSON.parse(lastStateStr);
      const elapsedMinutes = (Date.now() - lastState.timestamp) / (1000 * 60);

      // Si l'application est restée en arrière-plan plus de 15 minutes, on le signale
      if (elapsedMinutes > 15) {
        console.log(`Session en arrière-plan de plus de 15 minutes (${elapsedMinutes.toFixed(1)} min), actualisation recommandée.`);
        window.dispatchEvent(new CustomEvent('veenem:session_expired', { detail: { elapsedMinutes } }));
        return false;
      }
    }
    return true;
  } catch (e) {
    console.error('Erreur lors de la vérification de la session en arrière-plan:', e);
    return true;
  }
}

// Appel automatique au chargement
if (typeof window !== 'undefined') {
  initBackgroundManager();
}
